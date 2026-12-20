/**
 * Carrega do banco os registros do relatório geral (entrada de `buildGeneralReport`).
 *
 * - Lê de 1000 em 1000 linhas (limite do servidor por consulta), então nada fica de fora.
 * - Só busca as datas necessárias: o período escolhido mais o período anterior de mesmo
 *   tamanho (para a comparação), além do que a programação e a carência de hoje precisam.
 * - Qualquer falha vira erro com o nome do que não pôde ser lido: o relatório nunca sai
 *   pela metade parecendo completo. Tabela que não existe no banco (módulo não instalado)
 *   conta como vazia, igual à Central de relatórios.
 */
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isNetworkError } from "@/lib/errors";
import { addDays } from "./gestation";
import { comparisonPeriods } from "./zootech";
import { fromMonitoring, GENERAL_DEATH_RECORD } from "./mortality";
import type {
  RBatch,
  RBatchEvent,
  RBatchFeed,
  RBreeding,
  RDiagnosis,
  RFeedMovement,
  RFeedProduct,
  RFinance,
  RGeneralDeath,
  RGestationEvent,
  RHealthEvent,
  RLitter,
  RLitterEvent,
  RMedication,
  RMedicine,
  RMonitoring,
  RPen,
  RPiglet,
  RPrescription,
  RProfile,
  RSow,
  RSowEvent,
  RStockItem,
  RStockMovement,
  RVaccination,
  RVisit,
  ReportInput,
} from "./general-report";

/** Linhas por consulta (o servidor devolve no máximo 1000). */
export const REPORT_PAGE = 1000;
/** Litters por consulta ao buscar os leitões identificados (mantém a URL curta). */
const IDS_PER_QUERY = 80;

type DbError = { message: string; code?: string };
type PageResult = PromiseLike<{ data: unknown; error: DbError | null }>;

/** Tabela ausente no banco: o módulo não foi instalado, então não há o que mostrar. */
export function isMissingTable(error: DbError) {
  return error.code === "42P01" || error.code === "PGRST205";
}

/**
 * Lê todas as páginas de uma consulta, na ordem estável que a própria consulta define.
 * `label` diz o que estava sendo lido, para a mensagem de erro.
 */
export async function fetchPages<T>(
  label: string,
  page: (from: number, to: number) => PageResult,
  pageSize = REPORT_PAGE,
): Promise<T[]> {
  const out: T[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await page(start, start + pageSize - 1);
    if (error) {
      if (isMissingTable(error)) return [];
      // "TypeError: Failed to fetch" não diz nada para quem está na granja.
      const why = isNetworkError(error)
        ? "sem conexão com a internet. Confira o sinal e tente de novo"
        : error.message;
      throw new Error(`Não foi possível ler ${label}: ${why}`);
    }
    const rows = (Array.isArray(data) ? data : []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
}

/** Datas que o carregamento precisa cobrir. */
export function reportWindow(from: string, to: string, today: string) {
  const { previous } = comparisonPeriods(from, to);
  return {
    /** Começo do período anterior (comparação). */
    since: previous.from,
    until: to,
    today,
    /** Fim da programação (hoje + 6 dias). */
    weekEnd: addDays(today, 6),
    /** Coberturas desde aqui: cobre o diagnóstico de quem foi coberta antes do período. */
    breedingsSince: addDays(previous.from, -160),
    /** Tratamentos encerrados desde aqui ainda podem estar em carência hoje. */
    withdrawalSince: addDays(today, -400),
  };
}

/** Separa, nos monitoramentos, as mortes de leitões lançadas no geral (sem porca). */
export function splitMonitoring(
  rows: (RMonitoring & { notes: string | null; created_by: string | null; created_at: string })[],
) {
  const generalDeaths: RGeneralDeath[] = [];
  const monitoring: RMonitoring[] = [];
  for (const r of rows) {
    const general =
      r.monitoring_type === GENERAL_DEATH_RECORD.monitoring_type &&
      r.indicator === GENERAL_DEATH_RECORD.indicator &&
      r.production_phase === GENERAL_DEATH_RECORD.production_phase &&
      Number(r.deaths) > 0;
    if (general) generalDeaths.push(fromMonitoring({ ...r, deaths: Number(r.deaths) }));
    else
      monitoring.push({
        id: r.id,
        monitoring_date: r.monitoring_date,
        monitoring_type: r.monitoring_type,
        indicator: r.indicator,
        production_phase: r.production_phase,
        animals_observed: r.animals_observed,
        animals_affected: r.animals_affected,
        deaths: r.deaths,
      });
  }
  return { generalDeaths, monitoring };
}

/** Pedaços de até `size` itens. */
export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

// Construtor de consulta mínimo, sem depender dos tipos gerados de cada tabela.
type Query = {
  gte(column: string, value: string): Query;
  lte(column: string, value: string): Query;
  or(filters: string): Query;
  in(column: string, values: string[]): Query;
  order(column: string): Query;
  range(from: number, to: number): PageResult;
};
const table = (name: string, columns: string) =>
  (supabase.from(name as never) as unknown as { select(columns: string): Query }).select(columns);
/** Todas as linhas de uma tabela (com filtro opcional), ordenadas pelo id para paginar. */
const read = <T>(label: string, name: string, columns: string, filter?: (q: Query) => Query) =>
  fetchPages<T>(label, (a, b) => {
    const q = table(name, columns);
    return (filter ? filter(q) : q).order("id").range(a, b);
  });
const between = (column: string, a: string, b: string) =>
  `and(${column}.gte.${a},${column}.lte.${b})`;
const inWindow = (column: string, a: string, b: string) => (q: Query) =>
  q.gte(column, a).lte(column, b);

/** Leitura paginada de uma tabela e filtro de datas, para outras telas de análise. */
export { read as readRows, inWindow as dateWindow };

/** Tudo o que o relatório usa, menos o financeiro (que tem consulta própria). */
export async function loadReportInput(p: {
  from: string;
  to: string;
  today: string;
}): Promise<Omit<ReportInput, "finance">> {
  const w = reportWindow(p.from, p.to, p.today);
  const litters = read<RLitter>(
    "as leitegadas",
    "litters",
    "id, sow_id, pen_id, farrowing_date, status, born_total, born_alive, stillborn, mummified, deaths, transfers_in, transfers_out, weaned, weaning_date, responsible, created_by",
  );
  // Leitões identificados só das leitegadas que nasceram ou desmamaram nas datas do relatório
  // (peso ao nascer e ao desmame).
  const piglets = litters.then(async (ls) => {
    const inW = (x: string | null) => !!x && x >= w.since && x <= w.until;
    const ids = ls.filter((l) => inW(l.farrowing_date) || inW(l.weaning_date)).map((l) => l.id);
    const parts = await Promise.all(
      chunk(ids, IDS_PER_QUERY).map((part) =>
        read<RPiglet>(
          "os leitões identificados",
          "piglet_identifications",
          "id, litter_id, birth_date, birth_weight_kg, weaning_date, weaning_weight_kg",
          (q) => q.in("litter_id", part),
        ),
      ),
    );
    return parts.flat();
  });
  const [
    sows,
    pens,
    profiles,
    breedings,
    diagnoses,
    gestationEvents,
    litterRows,
    litterEvents,
    pigletRows,
    monitoringRows,
    sowEvents,
    vaccinations,
    medications,
    prescriptions,
    medicines,
    healthEvents,
    visits,
    feeds,
    feedMovements,
    stockItems,
    stockMovements,
    batches,
    batchEvents,
    batchFeed,
  ] = await Promise.all([
    read<RSow>("as matrizes", "sows", "id, ear_tag, status, archived_at, entry_date, origin"),
    read<RPen>("as baias", "farm_pens", "id, code"),
    read<RProfile>("os usuários", "profiles", "id, display_name"),
    // Coberturas recentes e todas as que ainda estão em andamento (programação de partos).
    read<RBreeding>(
      "as coberturas",
      "breedings",
      "id, sow_id, breeding_date, breeding_type, boar, semen_code, services_count, cycle_status, pregnancy_check, responsible, created_by",
      (q) => q.or(`breeding_date.gte.${w.breedingsSince},cycle_status.eq.ativo`),
    ),
    read<RDiagnosis>(
      "os diagnósticos de gestação",
      "pregnancy_diagnoses",
      "id, breeding_id, sow_id, diagnosis_date, result, method, responsible, created_by",
      inWindow("diagnosis_date", w.since, w.until),
    ),
    read<RGestationEvent>(
      "as ocorrências da gestação",
      "gestation_events",
      "id, sow_id, event_date, event_type, loss_count, possible_cause, notes",
      inWindow("event_date", w.since, w.until),
    ),
    litters,
    read<RLitterEvent>(
      "os lançamentos das leitegadas",
      "litter_events",
      "id, litter_id, event_type, event_date, quantity, cause, weight_kg, note, destination, piglet_id, responsible, created_by",
      inWindow("event_date", w.since, w.until),
    ),
    piglets,
    read<RMonitoring & { notes: string | null; created_by: string | null; created_at: string }>(
      "os monitoramentos e mortes no geral",
      "monitoring_records",
      "id, monitoring_date, monitoring_type, indicator, production_phase, animals_observed, animals_affected, deaths, notes, created_by, created_at",
      inWindow("monitoring_date", w.since, w.until),
    ),
    read<RSowEvent>(
      "os lançamentos das matrizes",
      "sow_events",
      "id, sow_id, event_type, event_date, destination, notes",
      inWindow("event_date", w.since, w.until),
    ),
    // Vacinas do período e as que têm próxima dose marcada para os próximos 7 dias.
    read<RVaccination>(
      "as vacinações",
      "vaccination_records",
      "id, vaccination_date, vaccine_name, animal_scope, target_group, sow_id, litter_id, animals_vaccinated, next_due_date, responsible, created_by",
      (q) =>
        q.or(
          `${between("vaccination_date", w.since, w.until)},${between("next_due_date", w.today, w.weekEnd)}`,
        ),
    ),
    // Tratamentos do período e os encerrados há pouco (podem estar em carência hoje).
    read<RMedication>(
      "os medicamentos aplicados",
      "medication_records",
      "id, administration_start, administration_end, product_name, animal_scope, sow_id, litter_id, animals_treated, route, withdrawal_days, is_antimicrobial, responsible, created_by",
      (q) =>
        q.or(
          `${between("administration_start", w.since, w.until)},administration_end.gte.${w.withdrawalSince}`,
        ),
    ),
    read<RPrescription>(
      "as prescrições veterinárias",
      "veterinary_treatment_records",
      "id, start_date, end_date, medication_id, animal_group, animals_treated, veterinarian_name, status, withdrawal_meat_until, responsible",
      (q) =>
        q.or(`${between("start_date", w.since, w.until)},withdrawal_meat_until.gte.${w.today}`),
    ),
    read<RMedicine>("a farmácia", "farm_medications", "id, name"),
    read<RHealthEvent>(
      "as ocorrências sanitárias",
      "health_events",
      "id, event_date, sector, production_phase, clinical_signs, affected_count, death_count, severity, status",
      inWindow("event_date", w.since, w.until),
    ),
    read<RVisit>(
      "as visitas técnicas",
      "farm_visit_reports",
      "id, visit_date, visitor_name, visitor_role, findings, recommendations",
      inWindow("visit_date", w.since, w.until),
    ),
    read<RFeedProduct>("as rações", "feed_products", "id, name, phase, stock_kg, minimum_stock_kg"),
    read<RFeedMovement>(
      "as movimentações de ração",
      "feed_movements",
      "id, product_id, movement_type, movement_date, quantity_kg",
      inWindow("movement_date", w.since, w.until),
    ),
    read<RStockItem>(
      "os materiais",
      "stock_items",
      "id, name, unit, current_stock, minimum_stock, active",
    ),
    read<RStockMovement>(
      "as movimentações de materiais",
      "stock_movements",
      "id, item_id, movement_type, movement_date, quantity",
      inWindow("movement_date", w.since, w.until),
    ),
    read<RBatch>("os lotes", "production_batches", "id, name, phase, status, current_headcount"),
    read<RBatchEvent>(
      "os lançamentos dos lotes",
      "batch_events",
      "id, batch_id, event_type, event_date, quantity",
      inWindow("event_date", w.since, w.until),
    ),
    read<RBatchFeed>(
      "a ração dos lotes",
      "batch_feed_movements",
      "id, batch_id, movement_type, movement_date, quantity",
      inWindow("movement_date", w.since, w.until),
    ),
  ]);
  const { generalDeaths, monitoring } = splitMonitoring(monitoringRows);
  return {
    sows,
    pens,
    profiles,
    breedings,
    diagnoses,
    gestationEvents,
    litters: litterRows,
    litterEvents,
    piglets: pigletRows,
    generalDeaths,
    monitoring,
    sowEvents,
    vaccinations,
    medications,
    prescriptions,
    medicines,
    healthEvents,
    visits,
    feeds,
    feedMovements,
    stockItems,
    stockMovements,
    batches,
    batchEvents,
    batchFeed,
  };
}

/**
 * Lançamentos financeiros que podem cair no período ou no anterior. O relatório decide pela
 * data de caixa (pago: data do pagamento; pendente: vencimento), que é sempre uma destas três.
 */
export function loadReportFinance(p: { from: string; to: string; today: string }) {
  const w = reportWindow(p.from, p.to, p.today);
  return read<RFinance>(
    "o financeiro",
    "finance_entries",
    "id, entry_type, category, amount, status, entry_date, due_date, paid_at, description, counterpart",
    (q) =>
      q.or(
        [
          between("entry_date", w.since, w.until),
          between("due_date", w.since, w.until),
          between("paid_at", w.since, w.until),
        ].join(","),
      ),
  );
}

export const generalReportDataQuery = (from: string, to: string, today: string) =>
  queryOptions({
    queryKey: ["relatorio-geral", "dados", from, to, today],
    queryFn: () => loadReportInput({ from, to, today }),
    staleTime: 30_000,
  });

export const generalReportFinanceQuery = (from: string, to: string, today: string) =>
  queryOptions({
    queryKey: ["relatorio-geral", "financeiro", from, to, today],
    queryFn: () => loadReportFinance({ from, to, today }),
    staleTime: 30_000,
  });

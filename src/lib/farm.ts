import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { readAll, readAllOrEmpty } from "@/lib/pages";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { isCountedLitter, livePiglets } from "@/lib/farm/litter-status";
import {
  fromMonitoring,
  GENERAL_DEATH_RECORD,
  WEANING_GAP_NOTE,
  weaningGapNote,
  type GeneralDeath,
} from "@/lib/farm/mortality";
import { MILL_RECORD, type MillRow } from "@/lib/farm/feed-mill";
export { isCountedLitter, livePiglets } from "@/lib/farm/litter-status";

export type Sow = Database["public"]["Tables"]["sows"]["Row"];
export type Breeding = Database["public"]["Tables"]["breedings"]["Row"];
export type Litter = Database["public"]["Tables"]["litters"]["Row"];
export type LitterEvent = Database["public"]["Tables"]["litter_events"]["Row"];
export type SowEvent = Database["public"]["Tables"]["sow_events"]["Row"];
export type Task = Database["public"]["Tables"]["tasks"]["Row"];

export const SOW_STATUS: Record<string, { label: string; tone: string }> = {
  vazia: { label: "Vazia", tone: "text-muted-foreground" },
  coberta: { label: "Coberta", tone: "text-info" },
  gestante: { label: "Gestante", tone: "text-cyan" },
  lactante: { label: "Lactante", tone: "text-ok-glow" },
  descartada: { label: "Descartada", tone: "text-destructive" },
  morta: { label: "Morte registrada", tone: "text-destructive" },
  transferida: { label: "Transferida", tone: "text-warn" },
};

export const SOW_EVENT_LABEL: Record<string, string> = {
  retorno_cio: "Retorno ao cio",
  descarte: "Descarte / retirada",
  morte: "Morte",
  transferencia: "Transferência",
  reativacao: "Retorno ao plantel",
  observacao: "Observação",
};

export const LITTER_EVENT_LABEL: Record<string, string> = {
  morte: "Morte",
  transferencia_saida: "Transferência de saída",
  transferencia_entrada: "Adoção / transferência de entrada",
  pesagem: "Pesagem média",
  observacao: "Observação",
  desmame: "Desmame",
};

export const PRIORITY: Record<string, { label: string; tone: string }> = {
  alta: { label: "Alta", tone: "text-destructive" },
  media: { label: "Média", tone: "text-warn" },
  baixa: { label: "Baixa", tone: "text-info" },
};

export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function addDaysISO(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Número com vírgula decimal (jeito brasileiro), para mostrar na tela: 24.5 → "24,5". */
export function fmtDec(value: number, digits = 1) {
  return value.toFixed(digits).replace(".", ",");
}

/** Número com até `max` casas, sem zeros sobrando: 6.2 → "6,2"; 1.455 → "1,46". */
export function fmtNum(value: number, max = 2) {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: max });
}

export function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return (data ?? []) as T;
}

/** Todas as matrizes, inclusive cadastros arquivados (exclusão lógica). */
export const allSowsQuery = queryOptions({
  queryKey: ["sows", "all"],
  queryFn: () =>
    readAll<Sow>((a, b) =>
      supabase.from("sows").select("*").order("ear_tag").order("id").range(a, b),
    ),
});

/** Tira os cadastros arquivados (duplicados/errados). */
const activeSows = (rows: Sow[]) => rows.filter((s) => !s.archived_at);
/**
 * Matrizes do plantel: sem cadastros arquivados (duplicados/errados), que
 * ficam fora de listas e indicadores mas continuam acessíveis na ficha.
 * Filtro no cliente para funcionar também antes da migration 0016. Usa a mesma
 * leitura (e a mesma chave) da lista completa, para não baixar as porcas duas vezes.
 */
export const sowsQuery = queryOptions({
  ...allSowsQuery,
  select: activeSows,
});
export const breedingsQuery = queryOptions({
  queryKey: ["breedings"],
  queryFn: () =>
    readAll<Breeding>((a, b) =>
      supabase
        .from("breedings")
        .select("*")
        .order("breeding_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const littersQuery = queryOptions({
  queryKey: ["litters"],
  queryFn: () =>
    readAll<Litter>((a, b) =>
      supabase
        .from("litters")
        .select("*")
        .order("farrowing_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const litterEventsQuery = queryOptions({
  queryKey: ["litter_events"],
  queryFn: () =>
    readAll<LitterEvent>((a, b) =>
      supabase
        .from("litter_events")
        .select("*")
        .order("event_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const sowEventsQuery = queryOptions({
  queryKey: ["sow_events"],
  queryFn: () =>
    readAll<SowEvent>((a, b) =>
      supabase
        .from("sow_events")
        .select("*")
        .order("event_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const tasksQuery = queryOptions({
  queryKey: ["tasks"],
  queryFn: () =>
    readAll<Task>((a, b) =>
      supabase
        .from("tasks")
        .select("*")
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("id")
        .range(a, b),
    ),
});
export const profilesQuery = queryOptions({
  queryKey: ["profiles"],
  queryFn: () =>
    readAll<{ id: string; display_name: string }>((a, b) =>
      supabase.from("profiles").select("id, display_name").order("id").range(a, b),
    ),
});

// ---- Mortes de leitões lançadas no geral (sem porca) ----
// Ficam no monitoramento sanitário (tabela que já existe no banco): tipo sanitário, indicador
// mortalidade, fase Maternidade. Assim o lançamento funciona sem migração nova.
/** Mortes no geral a partir de uma data (sem data: todas), mais novas primeiro. */
export async function fetchGeneralDeaths(since?: string): Promise<GeneralDeath[]> {
  const rows = await readAll<Parameters<typeof fromMonitoring>[0]>((a, b) => {
    let q = supabase
      .from("monitoring_records")
      .select("id, monitoring_date, deaths, notes, created_by, created_at")
      .eq("monitoring_type", GENERAL_DEATH_RECORD.monitoring_type)
      .eq("indicator", GENERAL_DEATH_RECORD.indicator)
      .eq("production_phase", GENERAL_DEATH_RECORD.production_phase)
      .gt("deaths", 0);
    if (since) q = q.gte("monitoring_date", since);
    return q
      .order("monitoring_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .range(a, b);
  });
  return rows.map(fromMonitoring);
}

/**
 * Desmame com menos leitões do que a conta da porca (mortes lançadas no geral): antes do
 * desmame, lança a diferença como morte desta leitegada, com a nota "Faltaram no desmame".
 * Assim o desmame fecha a conta no banco atual, sem migração. Essas mortes ficam na leitegada,
 * mas não entram no total de mortes do período (já foram lançadas no geral).
 * Devolve o erro do banco, ou null (também quando não há diferença).
 */
export async function recordWeaningGap(p: {
  litterId: string;
  registered: number;
  weaned: number;
  date: string;
  responsible?: string | null;
}) {
  const gap = p.registered - p.weaned;
  if (!Number.isInteger(gap) || gap <= 0) return null;
  const { error } = await supabase.from("litter_events").insert({
    litter_id: p.litterId,
    event_type: "morte",
    quantity: gap,
    event_date: p.date,
    cause: WEANING_GAP_NOTE,
    note: weaningGapNote(p.registered, p.weaned),
    responsible: p.responsible ?? null,
  });
  return error;
}

/**
 * O desmame lançado fora do passo a passo também conclui a tarefa "Desmame previsto" (criada no
 * parto pelo passo a passo). Se não der, a tarefa só continua aberta para concluir à mão.
 */
export async function closeWeaningTask(litterId: string) {
  await supabase
    .from("tasks")
    .update({ status: "concluida" })
    .eq("litter_id", litterId)
    .eq("status", "pendente")
    .like("title", "Desmame previsto%");
}

export const COUNT_CHANGED =
  "A contagem de leitões mudou (lançamento novo ou aguardando internet).";

/**
 * Antes de desmamar: a contagem da tela ainda é a do servidor? Devolve as leitegadas que mudaram
 * (senão a diferença viraria "Faltaram no desmame" contando a mesma morte duas vezes).
 */
export async function changedLitters(qc: QueryClient, shown: { id: string; live: number }[]) {
  // Sem sinal, o React Query deixaria a leitura esperando e o desmame sairia sozinho depois.
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    throw new Error("O desmame precisa de internet para ser confirmado.");
  const fresh = await qc.fetchQuery({ ...littersQuery, staleTime: 0, networkMode: "always" });
  return shown.filter((s) => {
    const l = fresh.find((x) => x.id === s.id);
    return !l || livePiglets(l) !== s.live;
  });
}

/** Últimos 2 anos de mortes no geral (a chave começa por monitoring_records: atualiza junto). */
export const pigletDeathsQuery = queryOptions({
  queryKey: ["monitoring_records", "mortes_no_geral"],
  queryFn: () =>
    fetchGeneralDeaths(new Date(Date.now() - 730 * 86_400_000).toISOString().slice(0, 10)),
});

export type FinanceEntry = Database["public"]["Tables"]["finance_entries"]["Row"];
export type InventoryCheck = Database["public"]["Tables"]["inventory_checks"]["Row"];
export type Pen = Database["public"]["Tables"]["farm_pens"]["Row"];
export type PenRecord = Database["public"]["Tables"]["pen_records"]["Row"];
export const financeQuery = queryOptions({
  queryKey: ["finance_entries"],
  queryFn: () =>
    readAll<FinanceEntry>((a, b) =>
      supabase
        .from("finance_entries")
        .select("*")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const inventoryQuery = queryOptions({
  queryKey: ["inventory_checks"],
  queryFn: () =>
    readAll<InventoryCheck>((a, b) =>
      supabase
        .from("inventory_checks")
        .select("*")
        .order("check_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
/** Eventos dos lotes (entradas, saídas, mortes), todos em páginas: lotes e mortalidade usam os mesmos. */
export const batchEventsQuery = queryOptions({
  queryKey: ["batch_events"],
  queryFn: () =>
    readAll<Database["public"]["Tables"]["batch_events"]["Row"]>((a, b) =>
      supabase
        .from("batch_events")
        .select("*")
        .order("event_date", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const pensQuery = queryOptions({
  queryKey: ["farm_pens"],
  queryFn: () =>
    readAll<Pen>((a, b) =>
      supabase.from("farm_pens").select("*").order("sector").order("code").order("id").range(a, b),
    ),
});
export const penRecordsQuery = queryOptions({
  queryKey: ["pen_records", "plain"],
  queryFn: () =>
    readAll<PenRecord>((a, b) =>
      supabase
        .from("pen_records")
        .select("*")
        .order("event_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});

// As leituras abaixo ficam aqui porque o aparelho as baixa para as telas abrirem sem internet
// (src/components/farm/OfflineData.tsx).

/** Caderno das baias, com o nome da baia e da ração. As 3000 anotações mais recentes. */
export const penDiaryQuery = queryOptions({
  queryKey: ["pen_records"],
  queryFn: () =>
    readAll<
      PenRecord & {
        farm_pens: { code: string; sector: string } | null;
        feed_products: { name: string } | null;
      }
    >(
      (a, b) =>
        supabase
          .from("pen_records")
          .select("*,farm_pens(code,sector),feed_products(name)")
          .order("event_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      3000,
    ),
});

/** Últimas 100 entradas e saídas de ração. */
export const recentFeedMovementsQuery = queryOptions({
  queryKey: ["feed_movements"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("feed_movements")
      .select("*,feed_products(name),farm_pens(code)")
      .order("movement_date", { ascending: false })
      .limit(100);
    if (error) throw error;
    return data ?? [];
  },
});

/** Milho da fábrica de ração: todos os lançamentos (a chave começa por monitoring_records). */
export const feedMillQuery = queryOptions({
  queryKey: ["monitoring_records", "fabrica_racao"],
  queryFn: () =>
    readAll<MillRow>((a, b) =>
      supabase
        .from("monitoring_records")
        .select("id, monitoring_date, notes, created_at")
        .eq("indicator", MILL_RECORD.indicator)
        .order("monitoring_date")
        .order("id")
        .range(a, b),
    ),
});

/** Lotes inteiros (telas de lotes e de desempenho). */
export const productionBatchesQuery = queryOptions({
  queryKey: ["production_batches"],
  queryFn: () =>
    readAll<Database["public"]["Tables"]["production_batches"]["Row"]>((a, b) =>
      supabase
        .from("production_batches")
        .select("*")
        .order("entry_date", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});

/** Lotes resumidos (agenda, mapa de baias e mortalidade): a tela de lotes guarda o lote inteiro. */
export const batchSummaryQuery = queryOptions({
  queryKey: ["production_batches", "resumo"],
  queryFn: () =>
    readAll<
      Pick<
        Database["public"]["Tables"]["production_batches"]["Row"],
        "id" | "name" | "pen" | "phase" | "current_headcount" | "status" | "entry_date"
      >
    >((a, b) =>
      supabase
        .from("production_batches")
        .select("id,name,pen,phase,current_headcount,status,entry_date")
        .order("name")
        .order("id")
        .range(a, b),
    ),
});

/** Retornos de ocorrências sanitárias (agenda). Tabela ausente vira lista vazia. */
export const healthFollowUpsQuery = queryOptions({
  queryKey: ["health_events", "agenda"],
  staleTime: 60_000,
  queryFn: () =>
    readAllOrEmpty<
      Pick<
        Database["public"]["Tables"]["health_events"]["Row"],
        "id" | "follow_up_date" | "clinical_signs" | "status"
      >
    >((a, b) =>
      supabase
        .from("health_events")
        .select("id,follow_up_date,clinical_signs,status")
        .order("id")
        .range(a, b),
    ),
});

/** Programação de ração do desmame. */
export const weaningSchedulesQuery = queryOptions({
  queryKey: ["weaning_feed_schedules"],
  queryFn: () =>
    readAll<Database["public"]["Tables"]["weaning_feed_schedules"]["Row"]>((a, b) =>
      supabase
        .from("weaning_feed_schedules")
        .select("*")
        .order("weaning_date", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});

export type Boar = Database["public"]["Tables"]["boars"]["Row"];
export type PregnancyDiagnosis = Database["public"]["Tables"]["pregnancy_diagnoses"]["Row"];
export type GestationEvent = Database["public"]["Tables"]["gestation_events"]["Row"];
export const boarsQuery = queryOptions({
  queryKey: ["boars"],
  queryFn: () =>
    readAll<Boar>((a, b) =>
      supabase.from("boars").select("*").order("code").order("id").range(a, b),
    ),
});
export const diagnosesQuery = queryOptions({
  queryKey: ["pregnancy_diagnoses"],
  queryFn: () =>
    readAll<PregnancyDiagnosis>((a, b) =>
      supabase
        .from("pregnancy_diagnoses")
        .select("*")
        .order("diagnosis_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const gestationEventsQuery = queryOptions({
  queryKey: ["gestation_events"],
  queryFn: () =>
    readAll<GestationEvent>((a, b) =>
      supabase
        .from("gestation_events")
        .select("*")
        .order("event_date", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});

export type Piglet = Database["public"]["Tables"]["piglet_identifications"]["Row"];
/** Leitões identificados (mesma chave e ordem usadas na tela de marcação). */
export const pigletsQuery = queryOptions({
  queryKey: ["piglet_identifications"],
  queryFn: () =>
    readAll<Piglet>((a, b) =>
      supabase
        .from("piglet_identifications")
        .select("*")
        .order("australian_number", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});

/**
 * Só os leitões vivos (os que ainda recebem manejo): telas do galpão e início. A lista completa
 * cresce a cada parto e passa de vários MB depois de alguns anos.
 */
export const activePigletsQuery = queryOptions({
  queryKey: ["piglet_identifications", "ativos"],
  queryFn: () => pigletsByStatus("ativo"),
});

/** Só os leitões mortos (nome do leitão na tela de mortalidade). */
export const deadPigletsQuery = queryOptions({
  queryKey: ["piglet_identifications", "mortos"],
  queryFn: () => pigletsByStatus("morto"),
});

function pigletsByStatus(status: string) {
  return readAll<Piglet>((a, b) =>
    supabase
      .from("piglet_identifications")
      .select("*")
      .eq("status", status)
      .order("australian_number", { ascending: false })
      .order("id")
      .range(a, b),
  );
}

export type Supplier = Database["public"]["Tables"]["suppliers"]["Row"];
export type StockItem = Database["public"]["Tables"]["stock_items"]["Row"];
export type StockMovement = Database["public"]["Tables"]["stock_movements"]["Row"];
export const suppliersQuery = queryOptions({
  queryKey: ["suppliers"],
  queryFn: () =>
    readAll<Supplier>((a, b) =>
      supabase.from("suppliers").select("*").order("name").order("id").range(a, b),
    ),
});
export const stockItemsQuery = queryOptions({
  queryKey: ["stock_items"],
  queryFn: () =>
    readAll<StockItem>((a, b) =>
      supabase.from("stock_items").select("*").order("name").order("id").range(a, b),
    ),
});
export const stockMovementsQuery = queryOptions({
  queryKey: ["stock_movements"],
  queryFn: () =>
    readAll<StockMovement>(
      (a, b) =>
        supabase
          .from("stock_movements")
          .select("*")
          .order("movement_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      10000,
    ),
});
/** Mesmas chaves usadas nas telas de ração e farmácia. */
export const feedProductsQuery = queryOptions({
  queryKey: ["feed_products"],
  queryFn: () =>
    readAll<Database["public"]["Tables"]["feed_products"]["Row"]>((a, b) =>
      supabase.from("feed_products").select("*").order("name").order("id").range(a, b),
    ),
});
export const medicationsQuery = queryOptions({
  queryKey: ["farm_medications"],
  queryFn: () =>
    readAll<Database["public"]["Tables"]["farm_medications"]["Row"]>((a, b) =>
      supabase.from("farm_medications").select("*").order("name").order("id").range(a, b),
    ),
});
export const medicationLotsQuery = queryOptions({
  queryKey: ["farm_medication_lots"],
  queryFn: () =>
    readAll<Database["public"]["Tables"]["farm_medication_lots"]["Row"]>((a, b) =>
      supabase
        .from("farm_medication_lots")
        .select("*")
        .order("expiry_date")
        .order("id")
        .range(a, b),
    ),
});

export type HealthProtocol = Database["public"]["Tables"]["health_protocols"]["Row"];
export const healthProtocolsQuery = queryOptions({
  queryKey: ["health_protocols"],
  queryFn: () =>
    readAll<HealthProtocol>((a, b) =>
      supabase.from("health_protocols").select("*").order("name").order("id").range(a, b),
    ),
});

export type SemenBatch = Database["public"]["Tables"]["semen_batches"]["Row"];
export type HeatDetection = Database["public"]["Tables"]["heat_detections"]["Row"];
export type SowCondition = Database["public"]["Tables"]["sow_condition_records"]["Row"];
export type FeedPlan = Database["public"]["Tables"]["feed_plans"]["Row"];
export const semenBatchesQuery = queryOptions({
  queryKey: ["semen_batches"],
  queryFn: () =>
    readAll<SemenBatch>((a, b) =>
      supabase
        .from("semen_batches")
        .select("*")
        .order("received_date", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const heatDetectionsQuery = queryOptions({
  queryKey: ["heat_detections"],
  queryFn: () =>
    readAll<HeatDetection>(
      (a, b) =>
        supabase
          .from("heat_detections")
          .select("*")
          .order("started_at", { ascending: false })
          .order("id")
          .range(a, b),
      10000,
    ),
});
export const sowConditionQuery = queryOptions({
  queryKey: ["sow_condition_records"],
  queryFn: () =>
    readAll<SowCondition>((a, b) =>
      supabase
        .from("sow_condition_records")
        .select("*")
        .order("record_date", { ascending: false })
        .order("id")
        .range(a, b),
    ),
});
export const feedPlansQuery = queryOptions({
  queryKey: ["feed_plans"],
  queryFn: () =>
    readAll<FeedPlan>((a, b) =>
      supabase
        .from("feed_plans")
        .select("*")
        .order("category")
        .order("day_from")
        .order("id")
        .range(a, b),
    ),
});

export type IssueReport = Database["public"]["Tables"]["issue_reports"]["Row"];
export type ShiftHandover = Database["public"]["Tables"]["shift_handovers"]["Row"];
export const issueReportsQuery = queryOptions({
  queryKey: ["issue_reports"],
  queryFn: () =>
    unwrap<IssueReport[]>(
      supabase
        .from("issue_reports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300),
    ),
});
export const shiftHandoversQuery = queryOptions({
  queryKey: ["shift_handovers"],
  queryFn: () =>
    unwrap<ShiftHandover[]>(
      supabase
        .from("shift_handovers")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
    ),
});
/** Registros de auditoria de um dia (RLS: só administrador/gerente da mesma granja). */
export const dailyActivityQuery = (day: string) =>
  queryOptions({
    queryKey: ["audit-day", day],
    queryFn: () => {
      const start = new Date(`${day}T00:00:00`);
      const end = new Date(start.getTime() + 86_400_000);
      return readAll<{
        actor_id: string | null;
        table_name: string;
        action: string;
        occurred_at: string;
      }>(
        (a, b) =>
          supabase
            .from("audit_logs")
            .select("actor_id, table_name, action, occurred_at")
            .gte("occurred_at", start.toISOString())
            .lt("occurred_at", end.toISOString())
            .order("occurred_at")
            .order("id")
            .range(a, b),
        5000,
      );
    },
  });

export type Farm = Database["public"]["Tables"]["farms"]["Row"];
/** A granja do usuário (RLS devolve só a própria). */
export const farmQuery = queryOptions({
  queryKey: ["farm"],
  queryFn: async () =>
    (await unwrap<Farm[]>(supabase.from("farms").select("*").limit(1)))[0] ?? null,
});

export type Favorite = Database["public"]["Tables"]["user_favorites"]["Row"];
/** Favoritos do próprio usuário (RLS: cada um vê só os seus). */
export const favoritesQuery = queryOptions({
  queryKey: ["user_favorites"],
  queryFn: () =>
    readAll<Favorite>((a, b) =>
      supabase.from("user_favorites").select("*").order("created_at").order("id").range(a, b),
    ),
});

export type VaccinationRecord = Database["public"]["Tables"]["vaccination_records"]["Row"];

/** Vacinas (todas as categorias e datas) nas colunas da agenda e da conta das próximas doses. */
export type VaccineScheduleRecord = Pick<
  VaccinationRecord,
  | "id"
  | "vaccine_name"
  | "next_due_date"
  | "sow_id"
  | "litter_id"
  | "animal_scope"
  | "piglet_identifier"
  | "target_group"
  | "pen_id"
  | "vaccination_date"
  | "notes"
>;
/**
 * Uma leitura só para a agenda, o sino de lembretes e a conta das próximas doses (antes eram
 * duas leituras das mesmas colunas). A conta das doses filtra os últimos dias no aparelho.
 */
export const vaccineScheduleQuery = queryOptions({
  queryKey: ["vaccination_records", "agenda"],
  staleTime: 60_000,
  queryFn: () =>
    readAll<VaccineScheduleRecord>((a, b) =>
      supabase
        .from("vaccination_records")
        .select(
          "id, vaccine_name, next_due_date, sow_id, litter_id, animal_scope, piglet_identifier, target_group, pen_id, vaccination_date, notes",
        )
        .order("id")
        .range(a, b),
    ),
});

/** Vacinações individuais de matrizes, mais recente primeiro (vacinação desc, id). */
export function sowVaccinationsOf(rows: VaccineScheduleRecord[]) {
  return rows
    .filter((r) => r.animal_scope === "matriz")
    .sort(
      (a, b) => b.vaccination_date.localeCompare(a.vaccination_date) || a.id.localeCompare(b.id),
    );
}
/** Vacinações individuais de matrizes (para o mapa de vacinação), da leitura única. */
export const sowVaccinationsQuery = queryOptions({
  ...vaccineScheduleQuery,
  select: sowVaccinationsOf,
});

export type SowWeighing = Database["public"]["Tables"]["sow_weighings"]["Row"];
/** Histórico de pesagens das matrizes (mais recente primeiro). */
export const sowWeighingsQuery = queryOptions({
  queryKey: ["sow_weighings"],
  queryFn: () =>
    readAll<SowWeighing>(
      (a, b) =>
        supabase
          .from("sow_weighings")
          .select("*")
          .order("weighed_on", { ascending: false })
          .order("id")
          .range(a, b),
      10000,
    ),
});

/** Tratamentos (todas as categorias) nas colunas que a agenda e o calendário automático usam. */
export type MedicationScheduleRecord = {
  id: string;
  product_name: string;
  administration_start: string;
  administration_end: string | null;
  sow_id: string | null;
  litter_id: string | null;
  animal_scope: string;
};
/** Uma leitura só para a agenda, o sino de lembretes e os tratamentos de matrizes e leitegadas. */
export const medicationScheduleQuery = queryOptions({
  queryKey: ["medication_records", "agenda"],
  staleTime: 60_000,
  queryFn: () =>
    readAll<MedicationScheduleRecord>((a, b) =>
      supabase
        .from("medication_records")
        .select(
          "id, product_name, administration_start, administration_end, sow_id, litter_id, animal_scope",
        )
        .order("id")
        .range(a, b),
    ),
});

/** Só matrizes, mais recente primeiro (mesma ordem da leitura antiga: início desc, id). */
export function sowMedicationsOf(rows: MedicationScheduleRecord[]) {
  return rows
    .filter((r) => r.animal_scope === "matriz")
    .sort(
      (a, b) =>
        b.administration_start.localeCompare(a.administration_start) || a.id.localeCompare(b.id),
    )
    .map((r) => ({
      sow_id: r.sow_id,
      product_name: r.product_name,
      administration_start: r.administration_start,
    }));
}

/** Tratamentos das matrizes (vermífugo etc.), para o calendário automático. */
export const sowMedicationsQuery = queryOptions({
  ...medicationScheduleQuery,
  select: sowMedicationsOf,
});

/** Vacinas aplicadas em leitegadas, mais recente primeiro. */
export function litterVaccinesOf(rows: VaccineScheduleRecord[]) {
  return rows
    .filter((r) => r.litter_id !== null)
    .sort(
      (a, b) => b.vaccination_date.localeCompare(a.vaccination_date) || a.id.localeCompare(b.id),
    )
    .map((r) => ({
      litter_id: r.litter_id,
      vaccine_name: r.vaccine_name,
      vaccination_date: r.vaccination_date,
      next_due_date: r.next_due_date,
    }));
}

/** Tratamentos aplicados em leitegadas, mais recente primeiro. */
export function litterMedicationsOf(rows: MedicationScheduleRecord[]) {
  return rows
    .filter((r) => r.litter_id !== null)
    .sort(
      (a, b) =>
        b.administration_start.localeCompare(a.administration_start) || a.id.localeCompare(b.id),
    )
    .map((r) => ({
      litter_id: r.litter_id,
      product_name: r.product_name,
      administration_start: r.administration_start,
    }));
}

/**
 * Aplicações feitas em leitegadas (vacinas e tratamentos), para o mapa das leitegadas. Sai das
 * leituras únicas de vacinas e tratamentos (já no aparelho), sem baixar tudo de novo.
 */
export const litterHealthQuery = queryOptions({
  queryKey: ["vaccination_records", "leitegadas"],
  queryFn: async ({ client }) => {
    // Espera as outras invalidações do mesmo gesto (vacinas e depois remédios): sem isso, os
    // remédios ainda pareceriam frescos e o ferro recém-registrado não apareceria.
    await Promise.resolve();
    const [v, m] = await Promise.all([
      client.fetchQuery(vaccineScheduleQuery),
      client.fetchQuery(medicationScheduleQuery),
    ]);
    return { vacs: litterVaccinesOf(v), meds: litterMedicationsOf(m) };
  },
});

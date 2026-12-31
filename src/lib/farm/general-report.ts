/**
 * Relatório geral da granja num período escolhido (de/até): resumo em texto, destaques,
 * indicadores comparados com o período anterior e tabelas por área.
 *
 * Função pura: recebe os registros já carregados e devolve o documento. A tela, o PDF e a
 * planilha desenham o mesmo documento, então os números nunca divergem entre eles.
 * Só usa o que foi lançado no sistema: sem registro, a tabela diz que não houve e o
 * indicador fica "—". Nada é estimado, exceto as datas de referência da programação,
 * que são marcadas como previsão.
 */
import type { Cell } from "@/lib/export";
import { addDays, daysBetween } from "./gestation";
import {
  ageBand,
  GENERAL_DEATH_SOW,
  maternityIndicators,
  mortalityRows,
  sumBy,
  weekdayOf,
  type MortalityRow,
} from "./maternity";
import { deathsBetween, litterBase, litterLosses, litterMortalityPct } from "./mortality";
import { DEFAULT_WEANING_AGE, nextWeekday, weaningList } from "./weaning-day";
import { cashDate } from "./finance";
import { comparisonPeriods } from "./zootech";
import { CLINICAL_INDICATORS, MONITORING_TYPES } from "./manual-sanitario";
import { MILL_RECORD } from "./feed-mill";

// ---------------------------------------------------------------- registros de entrada

type Id = { id: string };
type Who = { responsible?: string | null; created_by?: string | null };
export type RSow = Id & {
  ear_tag: string;
  status: string;
  archived_at: string | null;
  entry_date: string | null;
  origin?: string | null;
};
export type RPen = Id & { code: string };
export type RProfile = Id & { display_name: string };
export type RBreeding = Id &
  Who & {
    sow_id: string;
    breeding_date: string;
    breeding_type: string;
    boar: string | null;
    semen_code: string | null;
    services_count: number | null;
    cycle_status: string;
    pregnancy_check: string;
  };
export type RDiagnosis = Id &
  Who & {
    breeding_id: string;
    sow_id: string;
    diagnosis_date: string;
    result: string;
    method: string;
  };
export type RGestationEvent = Id & {
  sow_id: string;
  event_date: string;
  event_type: string;
  loss_count: number | null;
  possible_cause: string | null;
  notes: string | null;
};
export type RLitter = Id &
  Who & {
    sow_id: string;
    pen_id: string | null;
    farrowing_date: string;
    status: string;
    born_total: number;
    born_alive: number;
    stillborn: number;
    mummified: number | null;
    deaths: number;
    transfers_in: number;
    transfers_out: number;
    weaned: number | null;
    weaning_date: string | null;
  };
export type RLitterEvent = Id &
  Who & {
    litter_id: string;
    event_type: string;
    event_date: string;
    quantity: number;
    cause: string | null;
    weight_kg: number | null;
    note: string | null;
    destination?: string | null;
    piglet_id?: string | null;
  };
export type RPiglet = {
  litter_id: string;
  birth_date: string | null;
  birth_weight_kg: number | null;
  weaning_date: string | null;
  weaning_weight_kg: number | null;
};
export type RGeneralDeath = Id & {
  death_date: string;
  quantity: number;
  cause: string | null;
  notes: string | null;
  created_by: string | null;
};
export type RMonitoring = Id & {
  monitoring_date: string;
  monitoring_type: string;
  indicator: string;
  production_phase: string | null;
  animals_observed: number;
  animals_affected: number;
  deaths: number;
};
export type RSowEvent = Id & {
  sow_id: string;
  event_type: string;
  event_date: string;
  destination: string | null;
  notes: string | null;
};
export type RVaccination = Id &
  Who & {
    vaccination_date: string;
    vaccine_name: string;
    animal_scope: string;
    target_group: string;
    sow_id: string | null;
    litter_id: string | null;
    animals_vaccinated: number;
    next_due_date: string | null;
  };
export type RMedication = Id &
  Who & {
    administration_start: string;
    administration_end?: string | null;
    product_name: string;
    animal_scope: string;
    sow_id: string | null;
    litter_id: string | null;
    animals_treated: number;
    route: string | null;
    withdrawal_days: number;
    is_antimicrobial: boolean;
  };
/** Prescrição veterinária transcrita (Farmácia › Tratamentos prescritos). */
export type RPrescription = Id & {
  start_date: string;
  end_date: string | null;
  medication_id: string | null;
  animal_group: string | null;
  animals_treated: number | null;
  veterinarian_name: string | null;
  status: string;
  withdrawal_meat_until: string | null;
  responsible: string | null;
};
/** Medicamento cadastrado na farmácia (só o nome, para as prescrições). */
export type RMedicine = Id & { name: string };
export type RHealthEvent = Id & {
  event_date: string;
  sector: string;
  production_phase: string | null;
  clinical_signs: string;
  affected_count: number;
  death_count: number;
  severity: string;
  status: string;
};
export type RVisit = Id & {
  visit_date: string;
  visitor_name: string;
  visitor_role: string | null;
  findings: string | null;
  recommendations: string | null;
};
export type RFeedProduct = Id & {
  name: string;
  phase: string;
  stock_kg: number;
  minimum_stock_kg: number;
};
export type RFeedMovement = Id & {
  product_id: string;
  movement_type: string;
  movement_date: string;
  quantity_kg: number;
};
export type RStockItem = Id & {
  name: string;
  unit: string;
  current_stock: number;
  minimum_stock: number;
  active: boolean;
};
export type RStockMovement = Id & {
  item_id: string;
  movement_type: string;
  movement_date: string;
  quantity: number;
};
export type RFinance = Id & {
  entry_type: string;
  category: string;
  amount: number;
  status: string;
  entry_date: string;
  due_date: string | null;
  paid_at: string | null;
  description: string | null;
  counterpart: string | null;
};
export type RBatch = Id & { name: string; phase: string; status: string; current_headcount: number };
export type RBatchEvent = Id & {
  batch_id: string;
  event_type: string;
  event_date: string;
  quantity: number;
};
export type RBatchFeed = {
  batch_id: string | null;
  movement_type: string;
  movement_date: string;
  quantity: number;
};

/** Registros que o relatório usa. Tabelas por data precisam cobrir o período anterior também. */
export type ReportInput = {
  sows: RSow[];
  pens: RPen[];
  profiles: RProfile[];
  breedings: RBreeding[];
  diagnoses: RDiagnosis[];
  gestationEvents: RGestationEvent[];
  litters: RLitter[];
  litterEvents: RLitterEvent[];
  piglets: RPiglet[];
  generalDeaths: RGeneralDeath[];
  /** Monitoramentos sanitários, sem as mortes lançadas no geral. */
  monitoring: RMonitoring[];
  sowEvents: RSowEvent[];
  vaccinations: RVaccination[];
  medications: RMedication[];
  prescriptions: RPrescription[];
  medicines: RMedicine[];
  healthEvents: RHealthEvent[];
  visits: RVisit[];
  feeds: RFeedProduct[];
  feedMovements: RFeedMovement[];
  stockItems: RStockItem[];
  stockMovements: RStockMovement[];
  finance: RFinance[];
  batches: RBatch[];
  batchEvents: RBatchEvent[];
  batchFeed: RBatchFeed[];
};

// ---------------------------------------------------------------- documento de saída

export const REPORT_SECTIONS = [
  { id: "indicadores", label: "Indicadores com o período anterior" },
  { id: "reproducao", label: "Reprodução" },
  { id: "partos", label: "Partos" },
  { id: "maternidade", label: "Maternidade e mortes de leitões" },
  { id: "desmame", label: "Desmame" },
  { id: "sanidade", label: "Sanidade" },
  { id: "racao", label: "Ração e estoque" },
  { id: "lotes", label: "Lotes (creche e terminação)" },
  { id: "plantel", label: "Plantel e matrizes" },
  { id: "financeiro", label: "Financeiro" },
  { id: "programacao", label: "Programação dos próximos 7 dias" },
] as const;
export type SectionId = (typeof REPORT_SECTIONS)[number]["id"];
export const ALL_SECTIONS: SectionId[] = REPORT_SECTIONS.map((s) => s.id);

/** Como cada coluna é mostrada. Os números ficam crus no documento (a planilha soma). */
export type ColFormat = "text" | "int" | "dec1" | "dec2" | "pct" | "money";
/** Linha comum ou linha de grupo (título que ocupa a largura toda). */
export type TableRow = Cell[] | { group: string };
export type ReportTable = {
  title: string;
  header: string[];
  format: ColFormat[];
  rows: TableRow[];
  /** Linhas de total, em negrito no fim. */
  foot?: Cell[][] | undefined;
  note?: string | undefined;
  /** Frase mostrada quando não há linhas. */
  empty: string;
  /** Larguras relativas sugeridas. */
  widths?: number[] | undefined;
  /** Alinhamento por coluna; sem isso, números à direita e textos à esquerda. */
  align?: ("left" | "right")[] | undefined;
};
export type ReportBlock =
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; table: ReportTable }
  /** Barras horizontais (ex.: quilos por ração); `text` é o que aparece ao lado da barra. */
  | { kind: "bars"; title: string; items: { label: string; value: number; text: string }[] };
export type ReportSection = { id: string; title: string; blocks: ReportBlock[] };
export type Highlight = { label: string; value: string; detail: string };
export type GeneralReport = {
  title: string;
  farmName: string;
  from: string;
  to: string;
  days: number;
  previous: { from: string; to: string };
  /** false quando nada foi lançado no período anterior (aí não há comparação). */
  compared?: boolean | undefined;
  today: string;
  generatedAt: string;
  author: string;
  highlights: Highlight[];
  sections: ReportSection[];
  /** false quando não há nenhum lançamento no período. */
  hasData: boolean;
  /** Outros relatórios no mesmo formato (ex.: fábrica de ração) trocam estes textos. */
  headerLines?: string[] | undefined;
  headerLabel?: string | undefined;
  signatures?: [string, string] | undefined;
  /** Rodapé depois de "Gerado em…" (padrão: "Somente dados lançados no sistema"). */
  footerNote?: string | undefined;
};

export type ReportOptions = {
  from: string;
  to: string;
  today: string;
  farmName: string;
  author: string;
  /** Data e hora já escritas (ex.: 13/12/2026 às 15:42). */
  generatedAt: string;
  gestationDays: number;
  weaningAgeDays: number | null;
  sections: readonly SectionId[];
};

/** Linhas máximas por tabela de detalhe (períodos longos). */
export const DETAIL_LIMIT = 400;
/** Maior período aceito, em dias. */
export const MAX_REPORT_DAYS = 366;

// ---------------------------------------------------------------- formatação pt-BR

const NF = [0, 1, 2].map(
  (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }),
);
export function fmtNumber(v: number, digits: 0 | 1 | 2 = 0) {
  return NF[digits]!.format(v);
}
export function fmtMoney(v: number) {
  return `${v < 0 ? "-" : ""}R$ ${NF[2]!.format(Math.abs(v))}`;
}
export function fmtCell(v: Cell, f: ColFormat): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") return v;
  switch (f) {
    case "int":
      return fmtNumber(v, 0);
    case "dec1":
      return fmtNumber(v, 1);
    case "dec2":
      return fmtNumber(v, 2);
    case "pct":
      return `${fmtNumber(v, 1)}%`;
    case "money":
      return fmtMoney(v);
    default:
      return Number.isInteger(v) ? fmtNumber(v, 0) : fmtNumber(v, 2);
  }
}
/** dd/mm/aaaa */
export function brDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
const brShort = (iso: string) => brDate(iso).slice(0, 5);
const round = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d));
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const count = <T>(xs: T[], f: (x: T) => boolean) => xs.reduce((a, x) => a + (f(x) ? 1 : 0), 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** "1 parto" / "3 partos" */
const pl = (n: number, one: string, many: string) => `${fmtNumber(n)} ${n === 1 ? one : many}`;
/** "a, b e c" */
export function joinPt(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}
const pctText = (v: number | null) => (v === null ? "—" : `${fmtNumber(v, 1)}%`);
/** Média já escrita com as casas certas (a coluna de inteiros não arredonda 11,5 para 12). */
const avgText = (v: number | null | undefined, digits: 1 | 2 = 1) =>
  v === null || v === undefined || !Number.isFinite(v) ? null : fmtNumber(v, digits);
const byTag = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });
const lower1 = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const cap1 = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** Junta textos sem repetir o mesmo (ex.: setor e fase iguais); "—" quando não há nenhum. */
const joinDistinct = (parts: (string | null | undefined)[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const t = p?.trim();
    const k = t?.toLocaleLowerCase("pt-BR");
    if (!t || !k || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out.join(" · ") || "—";
};

// ---------------------------------------------------------------- rótulos

const BREEDING_TYPE: Record<string, string> = {
  monta_natural: "Monta natural",
  inseminacao: "Inseminação",
  reinseminacao: "Reinseminação",
  complementar: "Complementar",
};
const AI_TYPES = new Set(["inseminacao", "reinseminacao"]);
const DX_RESULT: Record<string, string> = {
  positivo: "Positivo",
  negativo: "Negativo",
  inconclusivo: "Inconclusivo",
  pendente: "Sem diagnóstico",
};
const DX_METHOD: Record<string, string> = {
  ultrassom: "Ultrassom",
  veterinario: "Avaliação veterinária",
  retorno_cio: "Retorno ao cio observado",
  outro: "Outro",
};
const GEST_EVENT: Record<string, string> = {
  aborto: "Aborto",
  suspeita_aborto: "Suspeita de aborto",
  perda_gestacional: "Perda gestacional",
  morte_matriz: "Morte da matriz",
  outra: "Outra ocorrência na gestação",
};
const GEST_LOSS = new Set(["aborto", "perda_gestacional"]);
const SOW_MOVE: Record<string, string> = {
  descarte: "Descarte / retirada",
  morte: "Morte",
  transferencia: "Transferência",
  reativacao: "Retorno ao plantel",
};
const SOW_STATUS: Record<string, string> = {
  vazia: "Vazia",
  coberta: "Coberta",
  gestante: "Gestante",
  lactante: "Lactante",
};
const OUT_OF_HERD = new Set(["morta", "descartada", "transferida"]);
/** Singular e plural das situações, para o texto ("1 gestante", "3 vazias"). */
const HERD_WORD: Record<string, [string, string]> = {
  Vazia: ["vazia", "vazias"],
  Coberta: ["coberta", "cobertas"],
  Gestante: ["gestante", "gestantes"],
  Lactante: ["lactante", "lactantes"],
  "Outra situação": ["em outra situação", "em outra situação"],
};
const SEVERITY: Record<string, string> = {
  observacao: "Observação",
  moderada: "Moderada",
  grave: "Grave",
  emergencia: "Emergência",
};
const PRESCRIPTION_STATUS: Record<string, string> = {
  prescrito: "Prescrito",
  em_andamento: "Em andamento",
  concluido: "Concluído",
  suspenso_pelo_veterinario: "Suspenso pelo veterinário",
};
const HEALTH_STATUS: Record<string, string> = {
  aberto: "Aberta",
  em_avaliacao: "Em avaliação",
  aguardando_exame: "Aguardando exame",
  em_acompanhamento: "Em acompanhamento",
  encerrado: "Encerrada",
};
const SCOPE: Record<string, string> = {
  grupo: "Grupo",
  matriz: "Matriz",
  leitegada: "Leitegada",
  leitao: "Leitão",
};
const MONITORING_TYPE = new Map<string, string>(MONITORING_TYPES.map((t) => [t.id, t.title]));
const INDICATOR = new Map<string, string>(CLINICAL_INDICATORS.map((t) => [t.id, t.title]));
/** Faixas de idade na mesma ordem e com o mesmo texto da ficha de mortalidade. */
const AGE_BANDS = [0, 2, 5, 10, 20].map(ageBand);

// ---------------------------------------------------------------- números de um período

type Ctx = {
  d: ReportInput;
  litters: RLitter[];
  litterById: Map<string, RLitter>;
  events: RLitterEvent[];
  weaningEvents: RLitterEvent[];
};

function makeCtx(d: ReportInput): Ctx {
  const litterById = new Map(d.litters.map((l) => [l.id, l]));
  // Eventos de leitegada cancelada não contam (a leitegada foi lançada por engano).
  const events = d.litterEvents.filter((e) => {
    const l = litterById.get(e.litter_id);
    return !!l && l.status !== "cancelada";
  });
  return {
    d,
    litters: d.litters.filter((l) => l.status !== "cancelada"),
    litterById,
    events,
    weaningEvents: events.filter((e) => e.event_type === "desmame"),
  };
}

/** Todos os números de um intervalo, para o período e para o período anterior. */
function periodNumbers(c: Ctx, from: string, to: string) {
  const d = c.d;
  const inR = (x: string | null | undefined) => !!x && x.slice(0, 10) >= from && x.slice(0, 10) <= to;
  const br = d.breedings.filter((b) => inR(b.breeding_date));
  const dx = d.diagnoses.filter((x) => inR(x.diagnosis_date));
  const pos = count(dx, (x) => x.result === "positivo");
  const neg = count(dx, (x) => x.result === "negativo");
  const farrowed = c.litters.filter((l) => inR(l.farrowing_date));
  const weaned = c.litters.filter((l) => inR(l.weaning_date));
  const mi = maternityIndicators(
    c.litters as never,
    d.piglets as never,
    c.weaningEvents as never,
    from,
    to,
  );
  const deaths = deathsBetween(c.events, d.generalDeaths, from, to);
  const vacc = d.vaccinations.filter((v) => inR(v.vaccination_date));
  const meds = d.medications.filter((m) => inR(m.administration_start));
  const fin = d.finance.filter((e) => inR(cashDate(e as never)));
  const paid = fin.filter((e) => e.status === "pago");
  const pending = fin.filter((e) => e.status === "pendente");
  const money = (xs: RFinance[], type: string) =>
    sum(
      xs.filter((e) => e.entry_type === type),
      (e) => Number(e.amount),
    );
  const income = money(paid, "receita");
  const expense = money(paid, "despesa");
  return {
    breedings: br.length,
    sowsBred: new Set(br.map((b) => b.sow_id)).size,
    ai: count(br, (b) => AI_TYPES.has(b.breeding_type)),
    natural: count(br, (b) => b.breeding_type === "monta_natural"),
    diagnoses: dx.length,
    positive: pos,
    negative: neg,
    conception: pos + neg > 0 ? (pos / (pos + neg)) * 100 : null,
    returns: count(d.sowEvents, (e) => e.event_type === "retorno_cio" && inR(e.event_date)),
    gestLosses: count(d.gestationEvents, (e) => GEST_LOSS.has(e.event_type) && inR(e.event_date)),
    farrowings: farrowed.length,
    bornTotal: sum(farrowed, (l) => l.born_total),
    bornAlive: sum(farrowed, (l) => l.born_alive),
    stillborn: sum(farrowed, (l) => l.stillborn),
    mummified: sum(farrowed, (l) => l.mummified ?? 0),
    alivePerLitter: mi.bornAlivePerLitter.value,
    totalPerLitter: mi.bornTotalPerLitter.value,
    stillbornRate: mi.stillbornRate.value,
    mummifiedRate: mi.mummifiedRate.value,
    birthWeight: mi.birthWeight,
    deaths,
    weanedLitters: weaned.length,
    weanedPiglets: sum(weaned, (l) => l.weaned ?? 0),
    weanedPerLitter: mi.weanedPerLitter.value,
    weaningAge: mi.weaningAgeDays.value,
    weaningWeight: mi.weaningWeight,
    preWeaning: mi.preWeaningMortality,
    vaccinations: vacc.length,
    vaccinated: sum(vacc, (v) => v.animals_vaccinated),
    treatments: meds.length,
    treated: sum(meds, (m) => m.animals_treated),
    antimicrobial: count(meds, (m) => m.is_antimicrobial),
    prescriptions: count(d.prescriptions, (x) => inR(x.start_date)),
    healthEvents: count(d.healthEvents, (h) => inR(h.event_date)),
    visits: count(d.visits, (v) => inR(v.visit_date)),
    feedIn: sum(
      d.feedMovements.filter((m) => m.movement_type === "entrada" && inR(m.movement_date)),
      (m) => Number(m.quantity_kg),
    ),
    feedUse: sum(
      d.feedMovements.filter((m) => m.movement_type === "consumo" && inR(m.movement_date)),
      (m) => Number(m.quantity_kg),
    ),
    batchFeedUse: sum(
      d.batchFeed.filter((m) => m.movement_type === "saida" && inR(m.movement_date)),
      (m) => Number(m.quantity),
    ),
    discards: count(d.sowEvents, (e) => e.event_type === "descarte" && inR(e.event_date)),
    sowDeaths: count(d.sowEvents, (e) => e.event_type === "morte" && inR(e.event_date)),
    sowEntries: count(d.sows, (s) => !s.archived_at && inR(s.entry_date)),
    income,
    expense,
    result: income - expense,
    pendingIn: money(pending, "receita"),
    pendingOut: money(pending, "despesa"),
    financeEntries: fin.length,
  };
}

// ---------------------------------------------------------------- montagem

/** Lançamentos de um intervalo (a data de entrada das matrizes é só cadastro e não conta). */
function recordCount(n: ReturnType<typeof periodNumbers>) {
  return (
    n.breedings +
    n.diagnoses +
    n.returns +
    n.gestLosses +
    n.farrowings +
    n.deaths.total +
    n.weanedLitters +
    n.vaccinations +
    n.treatments +
    n.prescriptions +
    n.healthEvents +
    n.visits +
    n.feedIn +
    n.feedUse +
    n.batchFeedUse +
    n.discards +
    n.sowDeaths +
    n.financeEntries
  );
}

export function buildGeneralReport(d: ReportInput, o: ReportOptions): GeneralReport {
  const c = makeCtx(d);
  const include = new Set<SectionId>(o.sections);
  const { previous } = comparisonPeriods(o.from, o.to);
  const days = daysBetween(o.from, o.to) + 1;
  const cur = periodNumbers(c, o.from, o.to);
  const prev = periodNumbers(c, previous.from, previous.to);
  // Sem nenhum lançamento antes (o 1º ano de uso, por exemplo), "antes 0" pareceria um dado.
  const compared = recordCount(prev) > 0;
  const inR = (x: string | null | undefined) =>
    !!x && x.slice(0, 10) >= o.from && x.slice(0, 10) <= o.to;

  const tags = new Map(d.sows.map((s) => [s.id, s.ear_tag]));
  const tag = (id: string | null | undefined) => (id ? (tags.get(id) ?? "?") : "—");
  const names = new Map(d.profiles.map((p) => [p.id, p.display_name]));
  const who = (r: Who) =>
    r.responsible?.trim() || (r.created_by ? names.get(r.created_by) : undefined) || "—";
  const pens = new Map(d.pens.map((p) => [p.id, p.code]));
  const appliedTo = (r: {
    animal_scope: string;
    sow_id: string | null;
    litter_id: string | null;
    target_group?: string;
  }) => {
    // No banco, registro de leitegada ou de leitão também guarda a matriz: a leitegada vem antes.
    if (r.litter_id || r.animal_scope === "leitegada" || r.animal_scope === "leitao") {
      const sow = (r.litter_id ? c.litterById.get(r.litter_id)?.sow_id : null) ?? r.sow_id;
      const who = r.animal_scope === "leitao" ? "Leitão" : "Leitegada";
      return sow ? `${who} da matriz ${tag(sow)}` : who;
    }
    if (r.sow_id) return `Matriz ${tag(r.sow_id)}`;
    const group = r.target_group?.trim();
    return group ? cap1(group) : (SCOPE[r.animal_scope] ?? "—");
  };

  // Carência em andamento hoje, pelo mesmo critério da tela de Sanidade: fim do tratamento +
  // dias de carência lançados; nas prescrições, a data "carência carne até" transcrita.
  const medName = new Map(d.medicines.map((m) => [m.id, m.name]));
  const withdrawal = [
    ...d.medications.flatMap((m) =>
      m.administration_end
        ? [
            {
              product: m.product_name,
              target: appliedTo(m),
              end: m.administration_end,
              until: addDays(m.administration_end, Number(m.withdrawal_days) || 0),
            },
          ]
        : [],
    ),
    ...d.prescriptions.flatMap((x) =>
      x.withdrawal_meat_until
        ? [
            {
              product: (x.medication_id && medName.get(x.medication_id)) || "Medicamento não vinculado",
              target: x.animal_group?.trim() || "—",
              end: x.end_date,
              until: x.withdrawal_meat_until,
            },
          ]
        : [],
    ),
  ]
    .filter((w) => w.until >= o.today)
    .sort((a, b) => a.until.localeCompare(b.until) || a.product.localeCompare(b.product));

  // Mortes de leitões do período (na porca e no geral), linha a linha.
  const deathRows: MortalityRow[] = mortalityRows(
    c.events as never,
    c.litters as never,
    (id) => tag(id),
    (id) => (id ? (pens.get(id) ?? "—") : "—"),
    () => "",
    o.from,
    o.to,
    d.generalDeaths,
  );
  const deathResp = new Map<string, string>();
  for (const e of c.events) deathResp.set(e.id, who(e));
  for (const g of d.generalDeaths) deathResp.set(g.id, who({ created_by: g.created_by }));

  const sections: ReportSection[] = [];
  const dataNotes: string[] = [];
  const limit = <T>(rows: T[], what: string): { rows: T[]; note?: string } =>
    rows.length > DETAIL_LIMIT
      ? {
          rows: rows.slice(0, DETAIL_LIMIT),
          note: `Mostrando ${fmtNumber(DETAIL_LIMIT)} de ${fmtNumber(rows.length)} ${what}. A lista completa está na Central de relatórios.`,
        }
      : { rows };

  // ------------------------------------------------ resumo em texto
  const summary: string[] = [];
  const periodText = `${brDate(o.from)} a ${brDate(o.to)}`;
  summary.push(
    `Este relatório reúne o que foi lançado no sistema de ${periodText} (${pl(days, "dia", "dias")}). ` +
      (compared
        ? `As comparações usam o período anterior de mesmo tamanho, de ${brDate(previous.from)} a ${brDate(previous.to)}.`
        : `Nada foi lançado no período anterior (de ${brDate(previous.from)} a ${brDate(previous.to)}), por isso não há comparação.`),
  );
  if (include.has("reproducao")) {
    const parts: string[] = [];
    if (cur.breedings) {
      const kinds = [
        cur.ai ? pl(cur.ai, "por inseminação", "por inseminação") : "",
        cur.natural ? pl(cur.natural, "por monta natural", "por monta natural") : "",
      ].filter(Boolean);
      parts.push(
        `Foram registradas ${pl(cur.breedings, "cobertura", "coberturas")} em ${pl(cur.sowsBred, "matriz", "matrizes")}` +
          (kinds.length ? ` (${joinPt(kinds)})` : "") +
          ".",
      );
    } else parts.push("Não houve coberturas lançadas no período.");
    if (cur.diagnoses)
      parts.push(
        `${cap1(pl(cur.diagnoses, "diagnóstico de gestação foi feito", "diagnósticos de gestação foram feitos"))}: ` +
          `${pl(cur.positive, "positivo", "positivos")} e ${pl(cur.negative, "negativo", "negativos")}` +
          (cur.conception === null ? "." : `, taxa de concepção de ${pctText(cur.conception)}.`),
      );
    const occ = [
      cur.returns ? pl(cur.returns, "retorno ao cio", "retornos ao cio") : "",
      cur.gestLosses ? pl(cur.gestLosses, "perda na gestação", "perdas na gestação") : "",
    ].filter(Boolean);
    if (occ.length) parts.push(`Também houve ${joinPt(occ)}.`);
    summary.push(parts.join(" "));
  }
  if (include.has("partos")) {
    if (cur.farrowings) {
      let t =
        `Houve ${pl(cur.farrowings, "parto", "partos")}, com ${pl(cur.bornTotal, "leitão nascido", "leitões nascidos")}: ` +
        `${pl(cur.bornAlive, "vivo", "vivos")} (${fmtNumber(cur.alivePerLitter ?? 0, 1)} por parto), ` +
        `${pl(cur.stillborn, "natimorto", "natimortos")} (${pctText(cur.stillbornRate)} dos nascidos) e ` +
        `${pl(cur.mummified, "mumificado", "mumificados")} (${pctText(cur.mummifiedRate)}).`;
      if (cur.birthWeight.value !== null)
        t += ` O peso médio ao nascer foi de ${fmtNumber(cur.birthWeight.value, 2)} kg (${pl(cur.birthWeight.n, "leitão pesado", "leitões pesados")}).`;
      summary.push(t);
    } else summary.push("Não houve partos lançados no período.");
  }
  if (include.has("maternidade")) {
    const dt = cur.deaths;
    if (dt.total) {
      const causes = sumBy(
        deathRows.filter((r) => r.cause !== "Não informado"),
        (r) => r.cause,
        (r) => r.quantity,
      )
        .slice(0, 3)
        .map(([k, v]) => `${lower1(k)} (${fmtNumber(v)})`);
      const launched = (n: number) => `${fmtNumber(n)} ${n === 1 ? "lançado" : "lançados"}`;
      const split = [
        dt.perSow ? `${launched(dt.perSow)} na leitegada da porca` : "",
        dt.general ? `${launched(dt.general)} no geral` : "",
      ].filter(Boolean);
      summary.push(
        `${dt.total === 1 ? "Morreu" : "Morreram"} ${pl(dt.total, "leitão", "leitões")} na maternidade` +
          (split.length > 1 ? `: ${joinPt(split)}.` : split.length ? ` (${split[0]}).` : ".") +
          (causes.length ? ` Motivos mais anotados: ${joinPt(causes)}.` : ""),
      );
    } else summary.push("Não houve mortes de leitões lançadas no período.");
  }
  if (include.has("desmame")) {
    if (cur.weanedLitters) {
      const extra = [
        cur.weaningAge !== null ? `aos ${fmtNumber(cur.weaningAge, 0)} dias de idade` : "",
        cur.weaningWeight.value !== null
          ? `com ${fmtNumber(cur.weaningWeight.value, 2)} kg em média`
          : "",
      ].filter(Boolean);
      summary.push(
        `${cur.weanedLitters === 1 ? "Foi desmamada" : "Foram desmamadas"} ${pl(cur.weanedLitters, "leitegada", "leitegadas")}, com ${pl(cur.weanedPiglets, "leitão", "leitões")} ` +
          `(${fmtNumber(cur.weanedPerLitter ?? 0, 1)} por leitegada${extra.length ? `, ${joinPt(extra)}` : ""}).` +
          (cur.preWeaning.value !== null
            ? ` A mortalidade até o desmame dessas leitegadas foi de ${pctText(cur.preWeaning.value)}.`
            : ""),
      );
    } else summary.push("Não houve desmames lançados no período.");
  }
  if (include.has("sanidade")) {
    const parts = [
      cur.vaccinations
        ? `${pl(cur.vaccinations, "vacinação", "vacinações")} (${pl(cur.vaccinated, "animal", "animais")})`
        : "",
      cur.treatments
        ? `${pl(cur.treatments, "tratamento", "tratamentos")}${cur.antimicrobial ? ` (${fmtNumber(cur.antimicrobial)} com antimicrobiano)` : ""}`
        : "",
      cur.prescriptions
        ? pl(cur.prescriptions, "prescrição veterinária", "prescrições veterinárias")
        : "",
      cur.healthEvents
        ? pl(cur.healthEvents, "ocorrência sanitária", "ocorrências sanitárias")
        : "",
      cur.visits ? pl(cur.visits, "visita técnica", "visitas técnicas") : "",
    ].filter(Boolean);
    summary.push(
      (parts.length
        ? `Na sanidade houve ${joinPt(parts)}.`
        : "Não houve registros de sanidade no período.") +
        (withdrawal.length
          ? ` Hoje ${withdrawal.length === 1 ? "1 tratamento está" : `${fmtNumber(withdrawal.length)} tratamentos estão`} em período de carência.`
          : ""),
    );
  }
  if (include.has("racao")) {
    const low = belowMinimum(d).length;
    const use = cur.feedUse + cur.batchFeedUse;
    const t = use
      ? `Foram lançados ${fmtNumber(use)} kg de ração consumida` +
        (cur.feedIn ? ` e ${fmtNumber(cur.feedIn)} kg de entrada de ração.` : ".")
      : cur.feedIn
        ? `Não houve consumo de ração lançado; entraram ${fmtNumber(cur.feedIn)} kg de ração.`
        : "Não houve movimentação de ração lançada no período.";
    summary.push(
      t +
        (low
          ? ` Hoje ${low === 1 ? "1 item está" : `${fmtNumber(low)} itens estão`} abaixo do estoque mínimo.`
          : ""),
    );
  }
  if (include.has("plantel")) {
    const herd = herdNow(d);
    const moves = [
      cur.sowEntries ? pl(cur.sowEntries, "entrada", "entradas") : "",
      cur.discards ? pl(cur.discards, "descarte", "descartes") : "",
      cur.sowDeaths ? pl(cur.sowDeaths, "morte de matriz", "mortes de matrizes") : "",
    ].filter(Boolean);
    summary.push(
      `Hoje o plantel tem ${pl(herd.total, "matriz ativa", "matrizes ativas")}` +
        (herd.total
          ? `: ${joinPt(herd.rows.filter(([, n]) => n > 0).map(([k, n]) => `${fmtNumber(n)} ${HERD_WORD[k]?.[n === 1 ? 0 : 1] ?? lower1(k)}`))}.`
          : ".") +
        (moves.length
          ? ` No período houve ${joinPt(moves)}.`
          : " Não houve entradas, descartes nem mortes de matrizes no período."),
    );
  }
  if (include.has("financeiro")) {
    summary.push(
      cur.financeEntries
        ? `No financeiro, entraram ${fmtMoney(cur.income)} e saíram ${fmtMoney(cur.expense)} em lançamentos pagos, ` +
            `resultado de ${fmtMoney(cur.result)}.` +
            (cur.pendingIn || cur.pendingOut
              ? ` Ficaram pendentes ${fmtMoney(cur.pendingOut)} a pagar e ${fmtMoney(cur.pendingIn)} a receber com vencimento no período.`
              : "")
        : "Não há lançamentos financeiros no período.",
    );
  }
  {
    const cmp = (
      [
        ["partos", cur.farrowings, prev.farrowings, "partos"],
        ["nascidos vivos", cur.bornAlive, prev.bornAlive, "partos"],
        ["leitões desmamados", cur.weanedPiglets, prev.weanedPiglets, "desmame"],
        ["mortes de leitões", cur.deaths.total, prev.deaths.total, "maternidade"],
        ["coberturas", cur.breedings, prev.breedings, "reproducao"],
      ] as const
    ).filter(([, a, b, area]) => include.has(area) && (a || b));
    if (compared && cmp.length)
      summary.push(
        `Em relação ao período anterior: ${joinPt(cmp.map(([k, a, b]) => `${k} ${fmtNumber(a)} (antes ${fmtNumber(b)})`))}.`,
      );
  }
  sections.push({
    id: "resumo",
    title: "Resumo do período",
    blocks: summary.map((text) => ({ kind: "p", text })),
  });

  // ------------------------------------------------ indicadores
  if (include.has("indicadores")) {
    type Kind = "int" | "dec1" | "dec2" | "pct" | "money";
    const fmtK = (v: number | null, k: Kind) =>
      v === null ? "—" : fmtCell(k === "int" ? Math.round(v) : v, k);
    const delta = (a: number | null, b: number | null, k: Kind) => {
      if (a === null || b === null) return "—";
      const digits = k === "int" ? 0 : k === "dec2" || k === "money" ? 2 : 1;
      const diff = Number((a - b).toFixed(digits));
      if (diff === 0) return "igual";
      const sign = diff > 0 ? "+" : "-";
      const abs = Math.abs(diff);
      if (k === "money") return `${sign}${fmtMoney(abs)}`;
      return `${sign}${fmtNumber(abs, digits as 0 | 1 | 2)}${k === "pct" ? " p.p." : ""}`;
    };
    const rows: TableRow[] = [];
    const line = (name: string, a: number | null, b: number | null, k: Kind, basis: string) =>
      rows.push(
        compared
          ? [name, fmtK(a, k), fmtK(b, k), delta(a, b, k), basis]
          : [name, fmtK(a, k), basis],
      );
    if (include.has("reproducao")) {
      rows.push({ group: "Reprodução" });
      line("Coberturas", cur.breedings, prev.breedings, "int", "lançamentos de cobertura");
      line("Matrizes cobertas", cur.sowsBred, prev.sowsBred, "int", "matrizes diferentes");
      line("Diagnósticos positivos", cur.positive, prev.positive, "int", "diagnósticos do período");
      line("Diagnósticos negativos", cur.negative, prev.negative, "int", "diagnósticos do período");
      line(
        "Taxa de concepção",
        cur.conception,
        prev.conception,
        "pct",
        "positivos ÷ (positivos + negativos)",
      );
      line("Retornos ao cio", cur.returns, prev.returns, "int", "retornos anotados");
      line(
        "Perdas na gestação",
        cur.gestLosses,
        prev.gestLosses,
        "int",
        "abortos e perdas anotados",
      );
    }
    if (include.has("partos")) {
      rows.push({ group: "Partos" });
      line("Partos", cur.farrowings, prev.farrowings, "int", "partos lançados");
      line("Nascidos totais", cur.bornTotal, prev.bornTotal, "int", "soma dos partos");
      line("Nascidos vivos", cur.bornAlive, prev.bornAlive, "int", "soma dos partos");
      line("Nascidos vivos por parto", cur.alivePerLitter, prev.alivePerLitter, "dec1", "média");
      line("Nascidos totais por parto", cur.totalPerLitter, prev.totalPerLitter, "dec1", "média");
      line(
        "Natimortos",
        cur.stillbornRate,
        prev.stillbornRate,
        "pct",
        "natimortos ÷ nascidos totais",
      );
      line(
        "Mumificados",
        cur.mummifiedRate,
        prev.mummifiedRate,
        "pct",
        "mumificados ÷ nascidos totais",
      );
      line(
        "Peso médio ao nascer (kg)",
        cur.birthWeight.value,
        prev.birthWeight.value,
        "dec2",
        `leitões pesados (${fmtNumber(cur.birthWeight.n)})`,
      );
    }
    if (include.has("maternidade")) {
      rows.push({ group: "Maternidade" });
      line(
        "Mortes de leitões",
        cur.deaths.total,
        prev.deaths.total,
        "int",
        "na porca + no geral",
      );
      line(
        "Lançadas na leitegada da porca",
        cur.deaths.perSow,
        prev.deaths.perSow,
        "int",
        "sem a diferença do desmame",
      );
      line("Lançadas no geral", cur.deaths.general, prev.deaths.general, "int", "sem porca");
    }
    if (include.has("desmame")) {
      rows.push({ group: "Desmame" });
      line(
        "Leitegadas desmamadas",
        cur.weanedLitters,
        prev.weanedLitters,
        "int",
        "desmames lançados",
      );
      line("Leitões desmamados", cur.weanedPiglets, prev.weanedPiglets, "int", "soma");
      line(
        "Desmamados por leitegada",
        cur.weanedPerLitter,
        prev.weanedPerLitter,
        "dec1",
        "média",
      );
      line("Idade ao desmame (dias)", cur.weaningAge, prev.weaningAge, "dec1", "média");
      line(
        "Peso médio ao desmame (kg)",
        cur.weaningWeight.value,
        prev.weaningWeight.value,
        "dec2",
        "pesagens lançadas",
      );
      line(
        "Mortalidade até o desmame",
        cur.preWeaning.value,
        prev.preWeaning.value,
        "pct",
        "perdas ÷ leitões da porca",
      );
    }
    if (include.has("sanidade")) {
      rows.push({ group: "Sanidade" });
      line("Vacinações", cur.vaccinations, prev.vaccinations, "int", "lançamentos");
      line("Animais vacinados", cur.vaccinated, prev.vaccinated, "int", "soma");
      line("Tratamentos", cur.treatments, prev.treatments, "int", "lançamentos");
      line("Com antimicrobiano", cur.antimicrobial, prev.antimicrobial, "int", "tratamentos");
      if (cur.prescriptions || prev.prescriptions)
        line("Prescrições veterinárias", cur.prescriptions, prev.prescriptions, "int", "registradas");
      line("Ocorrências sanitárias", cur.healthEvents, prev.healthEvents, "int", "abertas");
    }
    if (include.has("racao")) {
      rows.push({ group: "Ração" });
      line(
        "Ração consumida (kg)",
        cur.feedUse + cur.batchFeedUse,
        prev.feedUse + prev.batchFeedUse,
        "int",
        "consumo + saídas para lotes",
      );
      line("Entrada de ração (kg)", cur.feedIn, prev.feedIn, "int", "entradas lançadas");
    }
    if (include.has("plantel")) {
      rows.push({ group: "Plantel" });
      line("Entradas de matrizes", cur.sowEntries, prev.sowEntries, "int", "data de entrada");
      line("Descartes de matrizes", cur.discards, prev.discards, "int", "descartes lançados");
      line("Mortes de matrizes", cur.sowDeaths, prev.sowDeaths, "int", "mortes lançadas");
    }
    if (include.has("financeiro")) {
      rows.push({ group: "Financeiro (pagos)" });
      line("Receitas", cur.income, prev.income, "money", "data do pagamento");
      line("Despesas", cur.expense, prev.expense, "money", "data do pagamento");
      line("Resultado", cur.result, prev.result, "money", "receitas − despesas");
    }
    const shared = { rows, empty: "Escolha ao menos uma área para ver os indicadores." };
    const periodTitle = `Período: ${brDate(o.from)} a ${brDate(o.to)}`;
    sections.push({
      id: "indicadores",
      title: compared ? "Indicadores com o período anterior" : "Indicadores",
      blocks: [
        {
          kind: "table",
          table: compared
            ? {
                ...shared,
                title: `${periodTitle} · Anterior: ${brDate(previous.from)} a ${brDate(previous.to)}`,
                header: ["Indicador", "Período", "Anterior", "Variação", "Como é contado"],
                format: ["text", "text", "text", "text", "text"],
                note: "“—” = sem registro para calcular. A comparação só vale se o período anterior também foi lançado por completo.",
                widths: [30, 15, 15, 14, 26],
                align: ["left", "right", "right", "right", "left"],
              }
            : {
                ...shared,
                title: periodTitle,
                header: ["Indicador", "Período", "Como é contado"],
                format: ["text", "text", "text"],
                note: "“—” = sem registro para calcular.",
                widths: [40, 20, 40],
                align: ["left", "right", "left"],
              },
        },
      ],
    });
  }

  // ------------------------------------------------ reprodução
  if (include.has("reproducao")) {
    const br = d.breedings
      .filter((b) => inR(b.breeding_date))
      .sort(
        (a, b) => a.breeding_date.localeCompare(b.breeding_date) || byTag(tag(a.sow_id), tag(b.sow_id)),
      );
    const breedingById = new Map(d.breedings.map((b) => [b.id, b]));
    const dx = d.diagnoses
      .filter((x) => inR(x.diagnosis_date))
      .sort((a, b) => a.diagnosis_date.localeCompare(b.diagnosis_date));
    const occ: { date: string; row: Cell[] }[] = [
      ...d.sowEvents
        .filter((e) => e.event_type === "retorno_cio" && inR(e.event_date))
        .map((e) => ({
          date: e.event_date,
          row: [brDate(e.event_date), tag(e.sow_id), "Retorno ao cio", e.notes?.trim() || "—"],
        })),
      ...d.gestationEvents
        .filter((e) => inR(e.event_date))
        .map((e) => ({
          date: e.event_date,
          row: [
            brDate(e.event_date),
            tag(e.sow_id),
            GEST_EVENT[e.event_type] ?? e.event_type,
            [
              e.loss_count ? pl(e.loss_count, "leitão", "leitões") : "",
              e.possible_cause?.trim() ?? "",
              e.notes?.trim() ?? "",
            ]
              .filter(Boolean)
              .join(" · ") || "—",
          ] as Cell[],
        })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    const brL = limit(br, "coberturas");
    sections.push({
      id: "reproducao",
      title: "Reprodução",
      blocks: [
        {
          kind: "table",
          table: {
            title: "Coberturas e inseminações",
            header: ["Data", "Matriz", "Tipo", "Reprodutor / sêmen", "Doses/serviços", "Responsável"],
            format: ["text", "text", "text", "text", "int", "text"],
            rows: brL.rows.map((b) => [
              brDate(b.breeding_date),
              tag(b.sow_id),
              BREEDING_TYPE[b.breeding_type] ?? b.breeding_type,
              joinDistinct([b.boar, b.semen_code]),
              b.services_count ?? null,
              who(b),
            ]),
            foot: br.length
              ? [["Total", pl(new Set(br.map((b) => b.sow_id)).size, "matriz", "matrizes"), pl(br.length, "cobertura", "coberturas"), "", null, ""]]
              : undefined,
            note: brL.note,
            empty: "Nenhuma cobertura lançada no período.",
            widths: [13, 12, 17, 26, 12, 20],
          },
        },
        {
          kind: "table",
          table: {
            title: "Diagnósticos de gestação",
            header: ["Data", "Matriz", "Resultado", "Método", "Dias após a cobertura", "Responsável"],
            format: ["text", "text", "text", "text", "int", "text"],
            rows: dx.map((x) => {
              const b = breedingById.get(x.breeding_id);
              return [
                brDate(x.diagnosis_date),
                tag(x.sow_id),
                DX_RESULT[x.result] ?? x.result,
                DX_METHOD[x.method] ?? x.method,
                b ? daysBetween(b.breeding_date, x.diagnosis_date) : null,
                who(x),
              ];
            }),
            note:
              dx.length && cur.conception !== null
                ? `Taxa de concepção no período: ${pctText(cur.conception)} (${fmtNumber(cur.positive)} positivos de ${fmtNumber(cur.positive + cur.negative)} com resultado).`
                : undefined,
            empty: "Nenhum diagnóstico de gestação lançado no período.",
            widths: [13, 12, 14, 24, 15, 22],
          },
        },
        {
          kind: "table",
          table: {
            title: "Retornos ao cio e ocorrências na gestação",
            header: ["Data", "Matriz", "Ocorrência", "Detalhes"],
            format: ["text", "text", "text", "text"],
            rows: occ.map((x) => x.row),
            empty: "Nenhum retorno ao cio ou ocorrência na gestação lançado no período.",
            widths: [13, 12, 25, 50],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ partos
  if (include.has("partos")) {
    // Ordem de parto: posição do parto no histórico da matriz (partos não cancelados).
    const order = new Map<string, number>();
    const bySow = new Map<string, RLitter[]>();
    for (const l of c.litters) bySow.set(l.sow_id, [...(bySow.get(l.sow_id) ?? []), l]);
    for (const list of bySow.values())
      [...list]
        .sort((a, b) => a.farrowing_date.localeCompare(b.farrowing_date))
        .forEach((l, i) => order.set(l.id, i + 1));
    const farrowed = c.litters
      .filter((l) => inR(l.farrowing_date))
      .sort(
        (a, b) =>
          a.farrowing_date.localeCompare(b.farrowing_date) || byTag(tag(a.sow_id), tag(b.sow_id)),
      );
    const L = limit(farrowed, "partos");
    const n = farrowed.length;
    const firsts = count(farrowed, (l) => order.get(l.id) === 1);
    sections.push({
      id: "partos",
      title: "Partos",
      blocks: [
        ...(n
          ? [
              {
                kind: "p" as const,
                text:
                  `${cap1(pl(n, "parto lançado", "partos lançados"))}` +
                  (firsts ? `, ${firsts === 1 ? "1 de primípara" : `${fmtNumber(firsts)} de primíparas`} (primeiro parto no sistema)` : "") +
                  `. Média de ${fmtNumber(cur.totalPerLitter ?? 0, 1)} nascidos totais e ${fmtNumber(cur.alivePerLitter ?? 0, 1)} vivos por parto.`,
              },
            ]
          : []),
        {
          kind: "table",
          table: {
            title: "Partos do período",
            header: ["Data", "Matriz", "Parto nº", "Baia", "Total", "Vivos", "Natimortos", "Mumificados", "Responsável"],
            format: ["text", "text", "int", "text", "int", "int", "int", "int", "text"],
            rows: L.rows.map((l) => [
              brDate(l.farrowing_date),
              tag(l.sow_id),
              order.get(l.id) ?? null,
              l.pen_id ? (pens.get(l.pen_id) ?? "—") : "—",
              l.born_total,
              l.born_alive,
              l.stillborn,
              l.mummified ?? 0,
              who(l),
            ]),
            foot: n
              ? [
                  ["Total", pl(n, "parto", "partos"), null, "", cur.bornTotal, cur.bornAlive, cur.stillborn, cur.mummified, ""],
                  [
                    "Média por parto",
                    "",
                    null,
                    "",
                    avgText(cur.totalPerLitter),
                    avgText(cur.alivePerLitter),
                    avgText(cur.stillborn / n),
                    avgText(cur.mummified / n),
                    "",
                  ],
                ]
              : undefined,
            note: L.note,
            empty: "Nenhum parto lançado no período.",
            widths: [12, 10, 8, 10, 8, 8, 11, 12, 21],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ maternidade e mortes
  if (include.has("maternidade")) {
    const total = sum(deathRows, (r) => r.quantity);
    // Do motivo mais anotado ao menos anotado; "Não informado" sempre por último.
    const byCause = sumBy(deathRows, (r) => r.cause, (r) => r.quantity).sort(
      (a, b) => Number(a[0] === "Não informado") - Number(b[0] === "Não informado") || b[1] - a[1],
    );
    const perSowRows = deathRows.filter((r) => r.sow !== GENERAL_DEATH_SOW);
    const byAge = new Map<string, number>();
    for (const r of perSowRows) byAge.set(r.ageBand, (byAge.get(r.ageBand) ?? 0) + r.quantity);
    // Por dia (até 31 dias) ou por mês (períodos maiores), sempre com os dias sem morte.
    const daily = days <= 31;
    const buckets: { key: string; label: Cell[]; sow: number; gen: number }[] = [];
    if (daily)
      for (let i = 0; i < days; i++) {
        const day = addDays(o.from, i);
        buckets.push({ key: day, label: [brDate(day), weekdayOf(day)], sow: 0, gen: 0 });
      }
    else
      for (let m = o.from.slice(0, 7); m <= o.to.slice(0, 7); m = addDays(`${m}-28`, 7).slice(0, 7))
        buckets.push({ key: m, label: [`${m.slice(5)}/${m.slice(0, 4)}`], sow: 0, gen: 0 });
    const bucket = new Map(buckets.map((b) => [b.key, b]));
    for (const r of deathRows) {
      const b = bucket.get(daily ? r.date : r.date.slice(0, 7));
      if (!b) continue;
      if (r.sow === GENERAL_DEATH_SOW) b.gen += r.quantity;
      else b.sow += r.quantity;
    }
    const chrono = [...deathRows].sort((a, b) => a.date.localeCompare(b.date) || byTag(a.sow, b.sow));
    const D = limit(chrono, "lançamentos de morte");
    const nowLitters = c.litters.filter((l) => l.status === "maternidade");
    const nowPiglets = sum(nowLitters, (l) => Math.max(0, litterBase(l) - l.deaths));
    sections.push({
      id: "maternidade",
      title: "Maternidade e mortes de leitões",
      blocks: [
        {
          kind: "p",
          text:
            (total
              ? `${cap1(pl(total, "leitão morreu", "leitões morreram"))} no período: ${fmtNumber(cur.deaths.perSow)} lançados na leitegada da porca e ${fmtNumber(cur.deaths.general)} no geral (sem porca).`
              : "Nenhuma morte de leitão foi lançada no período.") +
            ` Hoje há ${pl(nowLitters.length, "leitegada", "leitegadas")} na maternidade, com ${pl(nowPiglets, "leitão", "leitões")} pela conta das porcas.`,
        },
        {
          kind: "table",
          table: {
            title: "Mortes por motivo",
            header: ["Motivo anotado", "Leitões", "% das mortes"],
            format: ["text", "int", "pct"],
            rows: byCause.map(([k, v]) => [k, v, round(total ? (v / total) * 100 : null)]),
            foot: total ? [["Total", total, 100]] : undefined,
            note: "Motivos são observações da equipe, não diagnóstico veterinário.",
            empty: "Nenhuma morte de leitão lançada no período.",
            widths: [60, 20, 20],
          },
        },
        {
          kind: "table",
          table: {
            title: daily ? "Mortes por dia" : "Mortes por mês",
            header: daily
              ? ["Data", "Dia", "Na porca", "No geral", "Total"]
              : ["Mês", "Na porca", "No geral", "Total"],
            format: daily ? ["text", "text", "int", "int", "int"] : ["text", "int", "int", "int"],
            rows: buckets.map((b) => [...b.label, b.sow, b.gen, b.sow + b.gen]),
            foot: [
              daily
                ? ["Total", "", cur.deaths.perSow, cur.deaths.general, cur.deaths.total]
                : ["Total", cur.deaths.perSow, cur.deaths.general, cur.deaths.total],
            ],
            empty: "Sem dias no período.",
            widths: daily ? [22, 22, 18, 18, 20] : [40, 20, 20, 20],
          },
        },
        {
          kind: "table",
          table: {
            title: "Idade dos leitões mortos (lançados na porca)",
            header: ["Idade", "Leitões"],
            format: ["text", "int"],
            rows: AGE_BANDS.filter((b) => byAge.has(b)).map((b) => [b, byAge.get(b) ?? 0]),
            note: "Mortes lançadas no geral não têm porca nem data de parto, por isso ficam sem idade.",
            empty: "Nenhuma morte lançada na leitegada da porca no período.",
            widths: [60, 40],
          },
        },
        {
          kind: "table",
          table: {
            title: "Lançamentos de morte",
            header: ["Data", "Matriz", "Leitões", "Idade (dias)", "Motivo", "Lançado por"],
            format: ["text", "text", "int", "int", "text", "text"],
            rows: D.rows.map((r) => [
              brDate(r.date),
              r.sow,
              r.quantity,
              r.ageDays,
              r.cause,
              deathResp.get(r.id) ?? "—",
            ]),
            note: D.note,
            empty: "Nenhuma morte de leitão lançada no período.",
            widths: [13, 13, 10, 12, 30, 22],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ desmame
  if (include.has("desmame")) {
    const weaned = c.litters
      .filter((l) => inR(l.weaning_date))
      .sort(
        (a, b) =>
          (a.weaning_date ?? "").localeCompare(b.weaning_date ?? "") ||
          byTag(tag(a.sow_id), tag(b.sow_id)),
      );
    const weanEvent = new Map(c.weaningEvents.map((e) => [e.litter_id, e]));
    const pigletW = new Map<string, number[]>();
    for (const p of d.piglets)
      if (p.weaning_weight_kg)
        pigletW.set(p.litter_id, [...(pigletW.get(p.litter_id) ?? []), Number(p.weaning_weight_kg)]);
    const weight = (l: RLitter) =>
      round(avg(pigletW.get(l.id) ?? []) ?? weanEvent.get(l.id)?.weight_kg ?? null, 2);
    const base = sum(weaned, litterBase);
    const losses = sum(weaned, litterLosses);
    const W = limit(weaned, "desmames");
    sections.push({
      id: "desmame",
      title: "Desmame",
      blocks: [
        {
          kind: "table",
          table: {
            title: "Leitegadas desmamadas no período",
            header: ["Data", "Matriz", "Idade (dias)", "Leitões da porca", "Desmamados", "Perdas", "Mortalidade", "Peso médio (kg)"],
            format: ["text", "text", "int", "int", "int", "int", "pct", "dec2"],
            rows: W.rows.map((l) => [
              brDate(l.weaning_date),
              tag(l.sow_id),
              daysBetween(l.farrowing_date, l.weaning_date ?? l.farrowing_date),
              litterBase(l),
              l.weaned ?? null,
              litterLosses(l),
              round(litterMortalityPct(l)),
              weight(l),
            ]),
            foot: weaned.length
              ? [
                  [
                    "Total",
                    pl(weaned.length, "leitegada", "leitegadas"),
                    null,
                    base,
                    cur.weanedPiglets,
                    losses,
                    round(base ? (losses / base) * 100 : null),
                    null,
                  ],
                  [
                    "Média",
                    "",
                    avgText(cur.weaningAge),
                    avgText(base / weaned.length),
                    avgText(cur.weanedPerLitter),
                    avgText(losses / weaned.length),
                    null,
                    avgText(cur.weaningWeight.value, 2),
                  ],
                ]
              : undefined,
            note: "Leitões da porca = nascidos vivos + adotados − cedidos. Perdas = tudo o que não saiu no desmame (inclui a diferença “Faltaram no desmame”).",
            empty: "Nenhum desmame lançado no período.",
            widths: [12, 11, 10, 14, 13, 10, 13, 17],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ sanidade
  if (include.has("sanidade")) {
    const vacc = d.vaccinations
      .filter((v) => inR(v.vaccination_date))
      .sort((a, b) => a.vaccination_date.localeCompare(b.vaccination_date));
    const meds = d.medications
      .filter((m) => inR(m.administration_start))
      .sort((a, b) => a.administration_start.localeCompare(b.administration_start));
    const health = d.healthEvents
      .filter((h) => inR(h.event_date))
      .sort((a, b) => a.event_date.localeCompare(b.event_date));
    // O milho da fábrica de ração usa a mesma tabela, mas não é monitoramento sanitário.
    const mon = d.monitoring
      .filter((m) => inR(m.monitoring_date) && m.indicator !== MILL_RECORD.indicator)
      .sort((a, b) => a.monitoring_date.localeCompare(b.monitoring_date));
    const visits = d.visits
      .filter((v) => inR(v.visit_date))
      .sort((a, b) => a.visit_date.localeCompare(b.visit_date));
    const presc = d.prescriptions
      .filter((x) => inR(x.start_date))
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    const V = limit(vacc, "vacinações");
    const M = limit(meds, "tratamentos");
    const blocks: ReportBlock[] = [
      {
        kind: "table",
        table: {
          title: "Vacinações",
          header: ["Data", "Vacina", "Aplicada em", "Animais", "Responsável"],
          format: ["text", "text", "text", "int", "text"],
          rows: V.rows.map((v) => [
            brDate(v.vaccination_date),
            v.vaccine_name,
            appliedTo(v),
            v.animals_vaccinated,
            who(v),
          ]),
          foot: vacc.length ? [["Total", pl(vacc.length, "vacinação", "vacinações"), "", cur.vaccinated, ""]] : undefined,
          note: V.note,
          empty: "Nenhuma vacinação lançada no período.",
          widths: [13, 27, 25, 12, 23],
        },
      },
      {
        kind: "table",
        table: {
          title: "Tratamentos e medicamentos aplicados",
          header: ["Início", "Produto", "Aplicado em", "Animais", "Via", "Carência (dias)", "Antimicrobiano", "Responsável"],
          format: ["text", "text", "text", "int", "text", "int", "text", "text"],
          rows: M.rows.map((m) => [
            brDate(m.administration_start),
            m.product_name,
            appliedTo(m),
            m.animals_treated,
            m.route?.trim() || "—",
            m.withdrawal_days,
            m.is_antimicrobial ? "Sim" : "Não",
            who(m),
          ]),
          foot: meds.length ? [["Total", pl(meds.length, "tratamento", "tratamentos"), "", cur.treated, "", null, `${fmtNumber(cur.antimicrobial)} sim`, ""]] : undefined,
          note:
            (M.note ? `${M.note} ` : "") +
            "Registro do que foi aplicado. Este relatório não indica tratamento: siga sempre a orientação do médico-veterinário.",
          empty: "Nenhum tratamento lançado no período.",
          widths: [11, 18, 18, 9, 9, 11, 12, 12],
        },
      },
      ...(presc.length
        ? [
            {
              kind: "table" as const,
              table: {
                title: "Prescrições veterinárias registradas",
                header: ["Início", "Medicamento", "Animais / grupo", "Animais", "Veterinário", "Situação", "Carência até"],
                format: ["text", "text", "text", "int", "text", "text", "text"] as ColFormat[],
                rows: presc.map((x) => [
                  brDate(x.start_date),
                  (x.medication_id && medName.get(x.medication_id)) || "Não vinculado",
                  x.animal_group?.trim() || "—",
                  x.animals_treated ?? null,
                  x.veterinarian_name?.trim() || "—",
                  PRESCRIPTION_STATUS[x.status] ?? x.status,
                  brDate(x.withdrawal_meat_until),
                ]),
                note: "Transcrição do que o médico-veterinário prescreveu.",
                empty: "",
                widths: [11, 19, 20, 9, 16, 13, 12],
              },
            },
          ]
        : []),
      {
        kind: "table",
        table: {
          title: `Carência em andamento hoje (${brDate(o.today)})`,
          header: ["Produto", "Aplicado em", "Fim do tratamento", "Carência até", "Dias que faltam"],
          format: ["text", "text", "text", "text", "int"],
          rows: withdrawal.map((w) => [
            w.product,
            w.target,
            brDate(w.end),
            brDate(w.until),
            daysBetween(o.today, w.until),
          ]),
          note: "Datas calculadas pelo que foi lançado (fim do tratamento + dias de carência). Confirme na bula e com o médico-veterinário antes de vender ou abater.",
          empty: "Nenhum tratamento lançado com carência em andamento hoje.",
          widths: [24, 28, 16, 16, 16],
        },
      },
      {
        kind: "table",
        table: {
          title: "Ocorrências sanitárias",
          header: ["Data", "Setor / fase", "Sinais observados", "Afetados", "Mortes", "Gravidade", "Situação"],
          format: ["text", "text", "text", "int", "int", "text", "text"],
          rows: health.map((h) => [
            brDate(h.event_date),
            joinDistinct([h.sector, h.production_phase]),
            h.clinical_signs,
            h.affected_count,
            h.death_count,
            SEVERITY[h.severity] ?? h.severity,
            HEALTH_STATUS[h.status] ?? h.status,
          ]),
          empty: "Nenhuma ocorrência sanitária aberta no período.",
          widths: [11, 17, 30, 10, 9, 11, 12],
        },
      },
    ];
    if (mon.length)
      blocks.push({
        kind: "table",
        table: {
          title: "Monitoramentos sanitários",
          header: ["Data", "Tipo", "Indicador", "Fase", "Observados", "Afetados", "Mortes"],
          format: ["text", "text", "text", "text", "int", "int", "int"],
          rows: mon.map((m) => [
            brDate(m.monitoring_date),
            MONITORING_TYPE.get(m.monitoring_type) ?? m.monitoring_type,
            INDICATOR.get(m.indicator) ?? m.indicator,
            m.production_phase ?? "—",
            m.animals_observed,
            m.animals_affected,
            m.deaths,
          ]),
          note: "As mortes de leitões lançadas no geral ficam na seção de maternidade.",
          empty: "",
          widths: [12, 14, 22, 16, 12, 12, 12],
        },
      });
    if (visits.length)
      blocks.push({
        kind: "table",
        table: {
          title: "Visitas técnicas",
          header: ["Data", "Visitante", "Função", "Achados e recomendações"],
          format: ["text", "text", "text", "text"],
          rows: visits.map((v) => [
            brDate(v.visit_date),
            v.visitor_name,
            v.visitor_role?.trim() || "—",
            joinDistinct([v.findings, v.recommendations]),
          ]),
          empty: "",
          widths: [12, 20, 16, 52],
        },
      });
    sections.push({ id: "sanidade", title: "Sanidade", blocks });
  }

  // ------------------------------------------------ ração e estoque
  if (include.has("racao")) {
    const fIn = new Map<string, number>();
    const fUse = new Map<string, number>();
    for (const m of d.feedMovements)
      if (inR(m.movement_date)) {
        const map = m.movement_type === "entrada" ? fIn : m.movement_type === "consumo" ? fUse : null;
        if (map) map.set(m.product_id, (map.get(m.product_id) ?? 0) + Number(m.quantity_kg));
      }
    const feedRows = d.feeds
      .filter((f) => fIn.has(f.id) || fUse.has(f.id) || Number(f.stock_kg) > 0)
      .sort((a, b) => (fUse.get(b.id) ?? 0) - (fUse.get(a.id) ?? 0) || a.name.localeCompare(b.name))
      .map((f) => [
        f.name,
        f.phase ? cap1(f.phase) : "—",
        round(fIn.get(f.id) ?? 0),
        round(fUse.get(f.id) ?? 0),
        round(Number(f.stock_kg)),
        round(Number(f.minimum_stock_kg)),
      ]);
    const batchName = new Map(d.batches.map((b) => [b.id, b.name]));
    const bf = new Map<string, number>();
    for (const m of d.batchFeed)
      if (m.movement_type === "saida" && inR(m.movement_date)) {
        const k = m.batch_id ? (batchName.get(m.batch_id) ?? "Lote") : "Sem lote";
        bf.set(k, (bf.get(k) ?? 0) + Number(m.quantity));
      }
    const items = new Map(d.stockItems.map((i) => [i.id, i]));
    const moved = new Map<string, { in: number; out: number }>();
    for (const m of d.stockMovements)
      if (inR(m.movement_date) && ["entrada", "devolucao", "saida"].includes(m.movement_type)) {
        const r = moved.get(m.item_id) ?? { in: 0, out: 0 };
        if (m.movement_type === "saida") r.out += Number(m.quantity);
        else r.in += Number(m.quantity);
        moved.set(m.item_id, r);
      }
    const low = belowMinimum(d);
    const blocks: ReportBlock[] = [
      {
        kind: "table",
        table: {
          title: "Ração por produto",
          header: ["Ração", "Fase", "Entradas (kg)", "Consumo (kg)", "Estoque hoje (kg)", "Mínimo (kg)"],
          format: ["text", "text", "int", "int", "int", "int"],
          rows: feedRows,
          foot: feedRows.length
            ? [["Total", "", round(cur.feedIn), round(cur.feedUse), round(sum(feedRows, (r) => Number(r[4] ?? 0))), null]]
            : undefined,
          note: "Entradas e consumo do período; estoque e mínimo são a posição de hoje.",
          empty: "Nenhuma ração cadastrada ou movimentada.",
          widths: [28, 14, 15, 15, 16, 12],
        },
      },
    ];
    if (bf.size)
      blocks.push({
        kind: "table",
        table: {
          title: "Ração enviada aos lotes",
          header: ["Lote", "Saídas (kg)"],
          format: ["text", "int"],
          rows: [...bf.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, round(v)]),
          foot: [["Total", round(cur.batchFeedUse)]],
          empty: "",
          widths: [70, 30],
        },
      });
    blocks.push(
      {
        kind: "table",
        table: {
          title: "Materiais e insumos movimentados",
          header: ["Item", "Unidade", "Entradas", "Saídas", "Saldo hoje"],
          format: ["text", "text", "dec2", "dec2", "dec2"],
          rows: [...moved.entries()]
            .map(([id, r]) => {
              const it = items.get(id);
              return [it?.name ?? "Item", it?.unit ?? "—", round(r.in, 2), round(r.out, 2), it ? round(Number(it.current_stock), 2) : null] as Cell[];
            })
            .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
          note: "Ajustes e transferências internas não entram nesta tabela.",
          empty: "Nenhuma entrada ou saída de materiais lançada no período.",
          widths: [40, 14, 15, 15, 16],
        },
      },
      {
        kind: "table",
        table: {
          title: "Abaixo do estoque mínimo (hoje)",
          header: ["Item", "Tipo", "Saldo", "Mínimo", "Unidade"],
          format: ["text", "text", "dec2", "dec2", "text"],
          rows: low,
          empty: "Nenhum item abaixo do estoque mínimo hoje.",
          widths: [40, 15, 15, 15, 15],
        },
      },
    );
    sections.push({ id: "racao", title: "Ração e estoque", blocks });
  }

  // ------------------------------------------------ lotes
  if (include.has("lotes")) {
    const ev = new Map<string, { entrada: number; saida: number; morte: number }>();
    for (const e of d.batchEvents)
      if (inR(e.event_date)) {
        const r = ev.get(e.batch_id) ?? { entrada: 0, saida: 0, morte: 0 };
        if (e.event_type === "entrada" || e.event_type === "saida" || e.event_type === "morte")
          r[e.event_type] += Number(e.quantity);
        ev.set(e.batch_id, r);
      }
    const list = d.batches
      .filter((b) => b.status === "ativo" || ev.has(b.id))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
    if (list.length) {
      const rows = list.map((b) => {
        const r = ev.get(b.id) ?? { entrada: 0, saida: 0, morte: 0 };
        return [b.name, b.phase || "—", r.entrada, r.saida, r.morte, b.current_headcount] as Cell[];
      });
      sections.push({
        id: "lotes",
        title: "Lotes (creche e terminação)",
        blocks: [
          {
            kind: "table",
            table: {
              title: "Movimentação dos lotes no período",
              header: ["Lote", "Fase", "Entradas", "Saídas", "Mortes", "Animais hoje"],
              format: ["text", "text", "int", "int", "int", "int"],
              rows,
              foot: [["Total", "", sum(rows, (r) => Number(r[2])), sum(rows, (r) => Number(r[3])), sum(rows, (r) => Number(r[4])), sum(rows, (r) => Number(r[5]))]],
              empty: "",
              widths: [26, 18, 14, 14, 14, 14],
            },
          },
        ],
      });
    }
  }

  // ------------------------------------------------ plantel
  if (include.has("plantel")) {
    const herd = herdNow(d);
    const moves: { date: string; row: Cell[] }[] = [
      ...d.sows
        .filter((s) => !s.archived_at && inR(s.entry_date))
        .map((s) => ({
          date: s.entry_date ?? "",
          row: [brDate(s.entry_date), s.ear_tag, "Entrada no plantel", s.origin?.trim() || "—"] as Cell[],
        })),
      ...d.sowEvents
        .filter((e) => SOW_MOVE[e.event_type] && inR(e.event_date))
        .map((e) => ({
          date: e.event_date,
          row: [
            brDate(e.event_date),
            tag(e.sow_id),
            SOW_MOVE[e.event_type] ?? e.event_type,
            joinDistinct([e.destination, e.notes]),
          ] as Cell[],
        })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    sections.push({
      id: "plantel",
      title: "Plantel e matrizes",
      blocks: [
        {
          kind: "table",
          table: {
            title: `Plantel hoje (${brDate(o.today)})`,
            header: ["Situação", "Matrizes", "% do plantel"],
            format: ["text", "int", "pct"],
            rows: herd.rows.map(([k, n]) => [k, n, round(herd.total ? (n / herd.total) * 100 : null)]),
            foot: [["Total ativo", herd.total, herd.total ? 100 : null]],
            note: "Posição de hoje, pela situação gravada na ficha de cada matriz (sem arquivadas, mortas, descartadas ou transferidas).",
            empty: "Nenhuma matriz ativa.",
            widths: [50, 25, 25],
          },
        },
        {
          kind: "table",
          table: {
            title: "Entradas e saídas de matrizes no período",
            header: ["Data", "Matriz", "Movimento", "Destino / observação"],
            format: ["text", "text", "text", "text"],
            rows: moves.map((m) => m.row),
            empty: "Nenhuma entrada, descarte, morte ou transferência de matriz no período.",
            widths: [13, 12, 25, 50],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ financeiro
  if (include.has("financeiro")) {
    const fin = d.finance.filter((e) => inR(cashDate(e as never)));
    const paid = fin.filter((e) => e.status === "pago");
    const byCat = new Map<string, { type: string; cat: string; n: number; v: number }>();
    for (const e of paid) {
      const k = `${e.entry_type}|${e.category}`;
      const r = byCat.get(k) ?? { type: e.entry_type, cat: e.category, n: 0, v: 0 };
      r.n += 1;
      r.v += Number(e.amount);
      byCat.set(k, r);
    }
    const cats = [...byCat.values()].sort(
      (a, b) => (a.type === b.type ? b.v - a.v : a.type === "receita" ? -1 : 1),
    );
    const pending = fin
      .filter((e) => e.status === "pendente")
      .sort((a, b) => cashDate(a as never).localeCompare(cashDate(b as never)));
    sections.push({
      id: "financeiro",
      title: "Financeiro",
      blocks: [
        {
          kind: "table",
          table: {
            title: "Pagos no período, por categoria",
            header: ["Tipo", "Categoria", "Lançamentos", "Valor"],
            format: ["text", "text", "int", "money"],
            rows: cats.map((r) => [r.type === "receita" ? "Receita" : "Despesa", r.cat, r.n, round(r.v, 2)]),
            foot: cats.length
              ? [
                  ["Receitas", "", count(paid, (e) => e.entry_type === "receita"), round(cur.income, 2)],
                  ["Despesas", "", count(paid, (e) => e.entry_type === "despesa"), round(cur.expense, 2)],
                  ["Resultado", "", null, round(cur.result, 2)],
                ]
              : undefined,
            note: "Pagos contam pela data do pagamento. Pendentes não entram no resultado.",
            empty: "Nenhum lançamento pago no período.",
            widths: [18, 42, 16, 24],
          },
        },
        {
          kind: "table",
          table: {
            title: "Pendentes com vencimento no período",
            header: ["Vencimento", "Tipo", "Categoria", "Descrição", "Valor"],
            format: ["text", "text", "text", "text", "money"],
            rows: pending.map((e) => [
              brDate(cashDate(e as never)),
              e.entry_type === "receita" ? "A receber" : "A pagar",
              e.category,
              joinDistinct([e.description, e.counterpart]),
              round(Number(e.amount), 2),
            ]),
            foot: pending.length
              ? [
                  ["A pagar", "", "", "", round(cur.pendingOut, 2)],
                  ["A receber", "", "", "", round(cur.pendingIn, 2)],
                ]
              : undefined,
            empty: "Nenhuma conta pendente com vencimento no período.",
            widths: [14, 13, 20, 33, 20],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ programação
  if (include.has("programacao")) {
    const end = addDays(o.today, 6);
    const due = d.breedings
      .filter((b) => b.cycle_status === "ativo")
      .map((b) => ({ b, date: addDays(b.breeding_date, o.gestationDays) }))
      .filter((x) => x.date >= o.today && x.date <= end)
      .sort((a, b) => a.date.localeCompare(b.date) || byTag(tag(a.b.sow_id), tag(b.b.sow_id)));
    const thursday = nextWeekday(o.today);
    const toWean = weaningList(
      c.litters.filter((l) => l.status === "maternidade"),
      thursday,
      o.weaningAgeDays ?? DEFAULT_WEANING_AGE,
    );
    const shots = d.vaccinations
      .filter((v) => v.next_due_date && v.next_due_date >= o.today && v.next_due_date <= end)
      .sort((a, b) => (a.next_due_date ?? "").localeCompare(b.next_due_date ?? ""));
    sections.push({
      id: "programacao",
      title: `Programação de ${brShort(o.today)} a ${brShort(end)}`,
      blocks: [
        {
          kind: "table",
          table: {
            title: "Partos previstos",
            header: ["Previsão", "Matriz", "Cobertura", "Dias de gestação hoje", "Diagnóstico"],
            format: ["text", "text", "text", "int", "text"],
            rows: due.map(({ b, date }) => [
              brDate(date),
              tag(b.sow_id),
              brDate(b.breeding_date),
              daysBetween(b.breeding_date, o.today),
              DX_RESULT[b.pregnancy_check] ?? b.pregnancy_check,
            ]),
            note: `Previsão = cobertura + ${o.gestationDays} dias (parâmetro da granja). É uma data de referência, não garantia.`,
            empty: "Nenhum parto previsto para estes dias.",
            widths: [16, 14, 16, 22, 32],
          },
        },
        {
          kind: "table",
          table: {
            title: `Desmame de quinta-feira, ${brDate(thursday)}`,
            header: ["Matriz", "Parto", "Idade na quinta (dias)", "Leitões pela conta da porca"],
            format: ["text", "text", "int", "int"],
            rows: toWean.map(({ litter: l, age }) => [
              tag(l.sow_id),
              brDate(l.farrowing_date),
              age,
              Math.max(0, litterBase(l) - l.deaths),
            ]),
            note: `Leitegadas que têm ${o.weaningAgeDays ?? DEFAULT_WEANING_AGE} dias ou mais na quinta. Conte os leitões no desmame: a conta da porca não inclui as mortes lançadas no geral.`,
            empty: "Nenhuma leitegada com idade de desmame nesta quinta.",
            widths: [20, 20, 28, 32],
          },
        },
        {
          kind: "table",
          table: {
            title: "Vacinas e reforços com data marcada",
            header: ["Data", "Vacina", "Para"],
            format: ["text", "text", "text"],
            rows: shots.map((v) => [brDate(v.next_due_date), v.vaccine_name, appliedTo(v)]),
            note: "Datas lançadas como “próxima dose” nas vacinações. Confirme com o protocolo do veterinário.",
            empty: "Nenhuma vacina com próxima dose marcada para estes dias.",
            widths: [18, 42, 40],
          },
        },
      ],
    });
  }

  // ------------------------------------------------ observações e método
  {
    const farrowedNow = c.litters.filter((l) => inR(l.farrowing_date));
    const weighedBirth = new Set(
      d.piglets.filter((p) => p.birth_weight_kg).map((p) => p.litter_id),
    );
    if (farrowedNow.length && include.has("partos"))
      dataNotes.push(
        `Peso ao nascer lançado em ${fmtNumber(count(farrowedNow, (l) => weighedBirth.has(l.id)))} de ${pl(farrowedNow.length, "parto", "partos")}.`,
      );
    const weanedNow = c.litters.filter((l) => inR(l.weaning_date));
    if (weanedNow.length && include.has("desmame")) {
      const withWeight = new Set([
        ...d.piglets.filter((p) => p.weaning_weight_kg).map((p) => p.litter_id),
        ...c.weaningEvents.filter((e) => e.weight_kg).map((e) => e.litter_id),
      ]);
      dataNotes.push(
        `Peso ao desmame lançado em ${fmtNumber(count(weanedNow, (l) => withWeight.has(l.id)))} de ${pl(weanedNow.length, "desmame", "desmames")}.`,
      );
    }
    const noCause = sum(
      deathRows.filter((r) => r.cause === "Não informado"),
      (r) => r.quantity,
    );
    if (noCause && include.has("maternidade"))
      dataNotes.push(
        `Motivo não informado em ${fmtNumber(noCause)} de ${pl(cur.deaths.total, "leitão morto", "leitões mortos")}.`,
      );
    const overdue = count(
      d.breedings,
      (b) => b.cycle_status === "ativo" && daysBetween(b.breeding_date, o.today) > o.gestationDays,
    );
    if (overdue)
      dataNotes.push(
        `${overdue === 1 ? "1 matriz passou" : `${fmtNumber(overdue)} matrizes passaram`} da data de referência do parto sem parto lançado (confira se pariu ou perdeu a gestação).`,
      );
    const lateAge = (o.weaningAgeDays ?? DEFAULT_WEANING_AGE) + 14;
    const late = count(
      c.litters,
      (l) => l.status === "maternidade" && daysBetween(l.farrowing_date, o.today) > lateAge,
    );
    if (late)
      dataNotes.push(
        `${late === 1 ? "1 leitegada com" : `${fmtNumber(late)} leitegadas com`} mais de ${lateAge} dias ainda aparece${late === 1 ? "" : "m"} na maternidade (confira se o desmame foi lançado).`,
      );
    if (o.to > o.today)
      dataNotes.push("O período termina depois de hoje: os dias que ainda não chegaram ficam sem lançamentos.");
    const method = [
      "Somente dados lançados no sistema. “—” indica que não há registro para mostrar ou calcular.",
      "Mortes de leitões = lançadas na leitegada da porca + lançadas no geral. A diferença que o próprio desmame lança (“Faltaram no desmame”) não é somada de novo.",
      "Mortalidade até o desmame = perdas ÷ leitões da porca (nascidos vivos + adotados − cedidos), nas leitegadas desmamadas no período.",
      "Natimortos e mumificados em % = quantidade ÷ nascidos totais dos partos do período.",
      "Taxa de concepção = diagnósticos positivos ÷ (positivos + negativos) feitos no período.",
    ];
    sections.push({
      id: "observacoes",
      title: "Observações sobre os dados",
      blocks: [
        ...(dataNotes.length ? [{ kind: "list" as const, items: dataNotes }] : []),
        { kind: "p", text: "Como os números são calculados:" },
        { kind: "list", items: method },
      ],
    });
  }

  // ------------------------------------------------ destaques
  const before = (value: string) => (compared ? `anterior: ${value}` : "sem comparação");
  const vsPrev = (a: number, b: number) =>
    compared && a === b ? "igual ao anterior" : before(fmtNumber(b));
  const highlights: Highlight[] = [];
  if (include.has("partos"))
    highlights.push(
      { label: "Partos", value: fmtNumber(cur.farrowings), detail: vsPrev(cur.farrowings, prev.farrowings) },
      {
        label: "Nascidos vivos",
        value: fmtNumber(cur.bornAlive),
        detail: cur.alivePerLitter === null ? "sem partos" : `${fmtNumber(cur.alivePerLitter, 1)} por parto`,
      },
    );
  if (include.has("maternidade"))
    highlights.push({
      label: "Mortes de leitões",
      value: fmtNumber(cur.deaths.total),
      detail: vsPrev(cur.deaths.total, prev.deaths.total),
    });
  if (include.has("desmame"))
    highlights.push(
      {
        label: "Leitões desmamados",
        value: fmtNumber(cur.weanedPiglets),
        detail: pl(cur.weanedLitters, "leitegada", "leitegadas"),
      },
      {
        label: "Mortalidade até o desmame",
        value: pctText(cur.preWeaning.value),
        detail: cur.preWeaning.n ? pl(cur.preWeaning.n, "leitegada", "leitegadas") : "sem desmames",
      },
    );
  if (include.has("reproducao"))
    highlights.push({ label: "Coberturas", value: fmtNumber(cur.breedings), detail: vsPrev(cur.breedings, prev.breedings) });
  if (include.has("racao"))
    highlights.push({
      label: "Ração consumida",
      value: `${fmtNumber(cur.feedUse + cur.batchFeedUse)} kg`,
      detail: before(`${fmtNumber(prev.feedUse + prev.batchFeedUse)} kg`),
    });
  if (include.has("financeiro"))
    highlights.push({
      label: "Resultado (pagos)",
      value: fmtMoney(cur.result),
      detail: before(fmtMoney(prev.result)),
    });
  if (include.has("reproducao"))
    highlights.push({
      label: "Concepção",
      value: pctText(cur.conception),
      detail: cur.diagnoses ? pl(cur.diagnoses, "diagnóstico", "diagnósticos") : "sem diagnósticos",
    });

  const hasData = recordCount(cur) + cur.sowEntries > 0;
  if (!hasData)
    sections[0]!.blocks.splice(1, 0, {
      kind: "p",
      text: `Atenção: não foi encontrado nenhum lançamento de ${periodText}. Confira as datas escolhidas.`,
    });

  // Numera as seções na ordem em que aparecem.
  for (const [i, s] of sections.entries()) s.title = `${i + 1}. ${s.title}`;
  return {
    title: "Relatório geral da granja",
    farmName: o.farmName,
    from: o.from,
    to: o.to,
    days,
    previous,
    compared,
    today: o.today,
    generatedAt: o.generatedAt,
    author: o.author,
    highlights: highlights.slice(0, 8),
    sections,
    hasData,
  };
}

/** Matrizes ativas hoje por situação gravada (sem arquivadas e sem as que saíram). */
export function herdNow(d: Pick<ReportInput, "sows">) {
  const active = d.sows.filter((s) => !s.archived_at && !OUT_OF_HERD.has(s.status));
  const rows: [string, number][] = Object.entries(SOW_STATUS).map(([k, label]) => [
    label,
    count(active, (s) => s.status === k),
  ]);
  const other = active.length - sum(rows, (r) => r[1]);
  if (other > 0) rows.push(["Outra situação", other]);
  return { total: active.length, rows };
}

/** Itens de ração e de almoxarifado abaixo do mínimo hoje. */
export function belowMinimum(d: Pick<ReportInput, "feeds" | "stockItems">): Cell[][] {
  return [
    ...d.feeds
      .filter((f) => Number(f.minimum_stock_kg) > 0 && Number(f.stock_kg) < Number(f.minimum_stock_kg))
      .map((f) => [f.name, "Ração", round(Number(f.stock_kg), 2), round(Number(f.minimum_stock_kg), 2), "kg"] as Cell[]),
    ...d.stockItems
      .filter(
        (i) => i.active && Number(i.minimum_stock) > 0 && Number(i.current_stock) < Number(i.minimum_stock),
      )
      .map((i) => [i.name, "Material", round(Number(i.current_stock), 2), round(Number(i.minimum_stock), 2), i.unit] as Cell[]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}

/** Período válido para o relatório, ou a mensagem do problema. */
export function reportRangeError(from: string, to: string): string | null {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(from) || !iso.test(to)) return "Escolha as duas datas.";
  if (from > to) return "A data inicial precisa ser antes da final.";
  if (daysBetween(from, to) + 1 > MAX_REPORT_DAYS)
    return `Escolha no máximo ${MAX_REPORT_DAYS} dias.`;
  return null;
}

/** Atalhos de período. A semana vai de segunda a domingo. */
export function rangePresets(today: string) {
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  const monday = addDays(today, -dow);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(firstOfMonth, -1);
  const year = Number(today.slice(0, 4));
  return [
    { id: "7d", label: "Últimos 7 dias", from: addDays(today, -6), to: today },
    { id: "semana", label: "Esta semana", from: monday, to: today },
    { id: "semana-passada", label: "Semana passada", from: addDays(monday, -7), to: addDays(monday, -1) },
    { id: "mes", label: "Este mês", from: firstOfMonth, to: today },
    { id: "mes-passado", label: "Mês passado", from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd },
    { id: "ano", label: "Este ano", from: `${year}-01-01`, to: today },
    { id: "ano-passado", label: "Ano passado", from: `${year - 1}-01-01`, to: `${year - 1}-12-31` },
  ];
}

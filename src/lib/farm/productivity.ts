/**
 * Produtividade da granja no jeito da árvore de diagnóstico (método P+1, o mesmo do Agriness S4).
 * No topo, o DFA (leitões desmamados por fêmea por ano), aberto nos números que o explicam:
 *
 *   DFA ≈ partos por fêmea por ano × desmamados por leitegada
 *
 * Junto vêm o mapa de produção por semana (coberturas, partos e desmames lançados e previstos),
 * o plantel por ordem de parto e o que as matrizes que saíram produziram na vida (LPV).
 *
 * Funções puras sobre os registros já carregados, só com o que foi lançado:
 * - Fêmeas médias: cada matriz conta da entrada (ou do primeiro registro dela, se for antes)
 *   até a saída (descarte, morte ou transferência). Cadastro arquivado (duplicado) não conta.
 * - Números por ano (DFA, partos por fêmea por ano, dias não produtivos) só saem com pelo menos
 *   91 dias de partos (ou de desmames) lançados dentro do período. Com menos, a conta anual
 *   distorce; então o número fica "—", com o motivo.
 * - Valor impossível (gestação fora de 100 a 130 dias) fica de fora da média.
 * - As metas são as que o próprio usuário anota. Não há comparação com números de fora da granja.
 */
import { addDays, daysBetween } from "./gestation";
import { maternityIndicators } from "./maternity";
import { isWeaningGap, litterBase } from "./mortality";
import { isActiveSowStatus } from "./reproduction";
import { DEFAULT_WEANING_AGE, weaningDateFor } from "./weaning-day";
import { comparisonPeriods, reproductiveIndicators } from "./zootech";

// ---------------------------------------------------------------- registros de entrada

export type PSow = {
  id: string;
  ear_tag: string;
  status: string;
  archived_at: string | null;
  entry_date: string | null;
  created_at?: string | null;
};
export type PSowEvent = { sow_id: string; event_type: string; event_date: string };
export type PBreeding = { id: string; sow_id: string; breeding_date: string; cycle_status: string };
export type PLitter = {
  id: string;
  sow_id: string;
  breeding_id: string | null;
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
export type PLitterEvent = {
  litter_id: string;
  event_type: string;
  event_date: string;
  quantity: number;
  note: string | null;
};
export type PGeneralDeath = { death_date: string; quantity: number };

export type ProductivityInput = {
  sows: PSow[];
  sowEvents: PSowEvent[];
  breedings: PBreeding[];
  litters: PLitter[];
  /** Mortes lançadas nas leitegadas (para o mapa de semanas). */
  litterEvents: PLitterEvent[];
  /** Mortes de leitões lançadas no geral, sem porca (para o mapa de semanas). */
  generalDeaths: PGeneralDeath[];
};

export type ProductivitySettings = { gestationDays: number; weaningAgeDays: number | null };

/** Dias mínimos de partos (ou desmames) lançados no período para mostrar números por ano. */
export const MIN_ANNUAL_DAYS = 91;
/** Coberturas entram na taxa de parto quando já passaram gestação + 7 dias (resultado conhecido). */
const OUTCOME_MARGIN = 7;
const GEST_MIN = 100;
const GEST_MAX = 130;
const EXIT_EVENTS = new Set(["descarte", "morte", "transferencia"]);
const OUT_STATUS = new Set(["descartada", "morta", "transferida"]);
const CLOSED = ["parido", "retorno", "negativo", "perda"];

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const count = <T>(xs: T[], f: (x: T) => boolean) => xs.reduce((a, x) => a + (f(x) ? 1 : 0), 0);
const mean = (xs: number[]) => (xs.length ? sum(xs, (x) => x) / xs.length : null);
const pct = (num: number, den: number) => (den > 0 ? (num / den) * 100 : null);
const counted = (ls: PLitter[]) => ls.filter((l) => l.status !== "cancelada");

/** dd/mm/aaaa */
export const brDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
const dec = (v: number, digits = 1) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

// ---------------------------------------------------------------- formatação

export type Fmt = "dec1" | "dec2" | "int" | "pct" | "days" | "days1";
/** Para que lado o número é melhor: "up" maior é melhor; "down" menor é melhor. */
export type Better = "up" | "down" | "none";

export function fmtValue(v: number | null, fmt: Fmt): string {
  if (v === null || !Number.isFinite(v)) return "—";
  switch (fmt) {
    case "dec1":
      return dec(v, 1);
    case "dec2":
      return dec(v, 2);
    case "int":
      return Math.round(v).toLocaleString("pt-BR");
    case "pct":
      return `${dec(v, 1)}%`;
    case "days":
      return `${Math.round(v).toLocaleString("pt-BR")} dias`;
    case "days1":
      return `${dec(v, 1)} dias`;
  }
}

// ---------------------------------------------------------------- fêmeas no plantel

export type Stay = { from: string; to: string | null };

/**
 * Quando cada matriz esteve no plantel (início e fim, fim null = ainda está).
 * Começa na entrada ou no primeiro registro dela, o que vier antes; sai no descarte, morte ou
 * transferência e volta no "retorno ao plantel". Situação de fora do plantel sem o lançamento
 * da saída conta até o último registro dela.
 */
export function herdStays(
  d: Pick<ProductivityInput, "sows" | "sowEvents" | "breedings" | "litters">,
) {
  const first = new Map<string, string>();
  const last = new Map<string, string>();
  const see = (sow: string, date: string | null) => {
    if (!date) return;
    const x = date.slice(0, 10);
    const f = first.get(sow);
    if (!f || x < f) first.set(sow, x);
    const l = last.get(sow);
    if (!l || x > l) last.set(sow, x);
  };
  for (const b of d.breedings) see(b.sow_id, b.breeding_date);
  for (const l of counted(d.litters)) {
    see(l.sow_id, l.farrowing_date);
    see(l.sow_id, l.weaning_date);
  }
  const moves = new Map<string, PSowEvent[]>();
  for (const e of d.sowEvents) {
    see(e.sow_id, e.event_date);
    if (EXIT_EVENTS.has(e.event_type) || e.event_type === "reativacao")
      moves.set(e.sow_id, [...(moves.get(e.sow_id) ?? []), e]);
  }

  const out = new Map<string, Stay[]>();
  for (const s of d.sows) {
    if (s.archived_at) continue;
    const known = [s.entry_date?.slice(0, 10), first.get(s.id)]
      .filter((x): x is string => !!x)
      .sort();
    const start = known[0] ?? s.created_at?.slice(0, 10) ?? null;
    if (!start) continue;
    const stays: Stay[] = [];
    let open: string | null = start;
    const list = [...(moves.get(s.id) ?? [])].sort((a, b) =>
      a.event_date.localeCompare(b.event_date),
    );
    for (const e of list) {
      if (EXIT_EVENTS.has(e.event_type)) {
        if (open !== null) {
          stays.push({ from: open, to: e.event_date < open ? open : e.event_date });
          open = null;
        }
      } else if (open === null) open = e.event_date;
    }
    if (open !== null) {
      const end = OUT_STATUS.has(s.status) ? (last.get(s.id) ?? open) : null;
      stays.push({ from: open, to: end !== null && end < open ? open : end });
    }
    out.set(s.id, stays);
  }
  return out;
}

/** Média de fêmeas no plantel entre duas datas (inclusive): soma de dias de cada uma ÷ dias. */
export function averageFemales(stays: Map<string, Stay[]>, from: string, to: string) {
  const days = daysBetween(from, to) + 1;
  if (days <= 0) return 0;
  let sowDays = 0;
  for (const list of stays.values())
    for (const s of list) {
      const a = s.from > from ? s.from : from;
      const b = s.to === null || s.to > to ? to : s.to;
      if (a <= b) sowDays += daysBetween(a, b) + 1;
    }
  return sowDays / days;
}

// ---------------------------------------------------------------- números de um período

type Ctx = {
  d: ProductivityInput;
  litters: PLitter[];
  stays: Map<string, Stay[]>;
  breedingById: Map<string, PBreeding>;
  firstFarrowing: string | null;
  firstWeaning: string | null;
  gestationDays: number;
  today: string;
};

function makeCtx(d: ProductivityInput, s: ProductivitySettings, today: string): Ctx {
  const litters = counted(d.litters);
  const dates = (xs: (string | null)[]) => xs.filter((x): x is string => !!x).sort()[0] ?? null;
  return {
    d,
    litters,
    stays: herdStays(d),
    breedingById: new Map(d.breedings.map((b) => [b.id, b])),
    firstFarrowing: dates(litters.map((l) => l.farrowing_date)),
    firstWeaning: dates(litters.map((l) => l.weaning_date)),
    gestationDays: s.gestationDays,
    today,
  };
}

type Annual = {
  value: number | null;
  /** Partos ou leitões desmamados contados. */
  n: number;
  /** Começo da conta (o período, ou o primeiro lançamento, se veio depois). */
  since: string | null;
  days: number;
  females: number | null;
  /** Por que o número não saiu. */
  reason: string | null;
  /** Quando o número passa a aparecer (período que termina hoje). */
  readyOn: string | null;
};

/** Número por fêmea por ano, a partir do primeiro lançamento do tipo, com o mínimo de dias. */
function annual(
  c: Ctx,
  from: string,
  to: string,
  firstRecord: string | null,
  total: (a: string, b: string) => number,
  what: { one: string; many: string },
): Annual {
  const none = { value: null, n: 0, since: null, days: 0, females: null, readyOn: null };
  if (!firstRecord || firstRecord > to)
    return { ...none, reason: `Nenhum ${what.one} lançado até ${brDate(to)}.` };
  const since = firstRecord > from ? firstRecord : from;
  const days = daysBetween(since, to) + 1;
  const n = total(since, to);
  if (days < MIN_ANNUAL_DAYS) {
    const readyOn = to === c.today ? addDays(since, MIN_ANNUAL_DAYS - 1) : null;
    return {
      ...none,
      n,
      since,
      days,
      readyOn,
      reason:
        `Só ${plural(days, "dia", "dias")} com ${what.many} lançados (desde ${brDate(since)}); ` +
        `a conta por ano precisa de pelo menos ${MIN_ANNUAL_DAYS}.` +
        (readyOn ? ` Aparece a partir de ${brDate(readyOn)}.` : ""),
    };
  }
  const females = averageFemales(c.stays, since, to);
  if (females <= 0)
    return { ...none, n, since, days, reason: "Nenhuma matriz no plantel nesse período." };
  return {
    value: (n / females) * (365 / days),
    n,
    since,
    days,
    females,
    reason: null,
    readyOn: null,
  };
}

function periodNumbers(c: Ctx, from: string, to: string) {
  const inR = (x: string | null) => !!x && x >= from && x <= to;
  const mi = maternityIndicators(c.litters, [], [], from, to);
  const rep = reproductiveIndicators(
    { breedings: c.d.breedings, diagnoses: [], litters: c.litters, sowEvents: [] },
    from,
    to,
  );
  const pfa = annual(
    c,
    from,
    to,
    c.firstFarrowing,
    (a, b) => count(c.litters, (l) => l.farrowing_date >= a && l.farrowing_date <= b),
    { one: "parto", many: "partos" },
  );
  const dfa = annual(
    c,
    from,
    to,
    c.firstWeaning,
    (a, b) =>
      sum(
        c.litters.filter((l) => !!l.weaning_date && l.weaning_date >= a && l.weaning_date <= b),
        (l) => l.weaned ?? 0,
      ),
    { one: "desmame", many: "desmames" },
  );

  // Duração da gestação: partos ligados à cobertura, só valores possíveis.
  const gest: number[] = [];
  for (const l of c.litters) {
    if (!inR(l.farrowing_date) || !l.breeding_id) continue;
    const b = c.breedingById.get(l.breeding_id);
    if (!b) continue;
    const days = daysBetween(b.breeding_date, l.farrowing_date);
    if (days >= GEST_MIN && days <= GEST_MAX) gest.push(days);
  }

  // Resultado das coberturas: as feitas um ciclo antes (já deu tempo de parir).
  const lag = c.gestationDays + OUTCOME_MARGIN;
  const cohortFrom = addDays(from, -lag);
  const cohortTo = addDays(to, -lag);
  const cohort = c.d.breedings.filter(
    (b) => b.breeding_date >= cohortFrom && b.breeding_date <= cohortTo,
  );
  const known = cohort.filter((b) => CLOSED.includes(b.cycle_status));
  const outcome = (s: string) =>
    pct(
      count(known, (b) => b.cycle_status === s),
      known.length,
    );

  const gestation = mean(gest);
  const lactation = mi.weaningAgeDays.value;
  const dnpRaw =
    pfa.value !== null && lactation !== null
      ? 365 - pfa.value * ((gestation ?? c.gestationDays) + lactation)
      : null;

  const farrowed = c.litters.filter((l) => inR(l.farrowing_date));
  const weaned = c.litters.filter((l) => inR(l.weaning_date));
  return {
    from,
    to,
    females: averageFemales(c.stays, from, to),
    breedings: count(c.d.breedings, (b) => inR(b.breeding_date)),
    farrowings: farrowed.length,
    bornAlive: sum(farrowed, (l) => l.born_alive),
    weanedLitters: weaned.length,
    weanedPiglets: sum(weaned, (l) => l.weaned ?? 0),
    dfa,
    pfa,
    dnp: dnpRaw !== null && dnpRaw >= 0 ? dnpRaw : null,
    dnpNegative: dnpRaw !== null && dnpRaw < 0,
    gestation: { value: gestation, n: gest.length },
    /** Gestação usada nos dias não produtivos: a medida, ou a configurada sem partos ligados. */
    gestationUsed: gestation ?? c.gestationDays,
    lactation: mi.weaningAgeDays,
    iep: rep.farrowingInterval,
    idc: rep.weaningToEstrus,
    cohort: {
      from: cohortFrom,
      to: cohortTo,
      known: known.length,
      pending: count(cohort, (b) => b.cycle_status === "ativo"),
      farrowingRate: outcome("parido"),
      returns: outcome("retorno"),
      empty: outcome("negativo"),
      losses: outcome("perda"),
    },
    dpp: mi.weanedPerLitter,
    nv: mi.bornAlivePerLitter,
    nt: mi.bornTotalPerLitter,
    stillborn: mi.stillbornRate,
    mummified: mi.mummifiedRate,
    mortality: mi.preWeaningMortality,
  };
}
type Numbers = ReturnType<typeof periodNumbers>;

// ---------------------------------------------------------------- metas

export const GOALS = [
  { id: "dfa", label: "Desmamados por fêmea por ano (DFA)", better: "up", max: 50, step: 0.1 },
  { id: "pfa", label: "Partos por fêmea por ano", better: "up", max: 3, step: 0.01 },
  { id: "iep", label: "Intervalo entre partos (dias)", better: "down", max: 400, step: 1 },
  { id: "dnp", label: "Dias não produtivos por fêmea", better: "down", max: 365, step: 1 },
  { id: "idc", label: "Desmame até a cobertura (dias)", better: "down", max: 120, step: 0.1 },
  { id: "parto", label: "Coberturas que viraram parto (%)", better: "up", max: 100, step: 0.1 },
  { id: "retorno", label: "Voltaram ao cio (%)", better: "down", max: 100, step: 0.1 },
  { id: "vazia", label: "Vazias no diagnóstico (%)", better: "down", max: 100, step: 0.1 },
  { id: "perda", label: "Perderam a gestação (%)", better: "down", max: 100, step: 0.1 },
  { id: "dpp", label: "Desmamados por leitegada", better: "up", max: 25, step: 0.1 },
  { id: "nv", label: "Nascidos vivos por parto", better: "up", max: 25, step: 0.1 },
  { id: "nt", label: "Nascidos totais por parto", better: "up", max: 30, step: 0.1 },
  { id: "natimortos", label: "Natimortos (%)", better: "down", max: 100, step: 0.1 },
  { id: "mumificados", label: "Mumificados (%)", better: "down", max: 100, step: 0.1 },
  {
    id: "mortalidade",
    label: "Mortalidade até o desmame (%)",
    better: "down",
    max: 100,
    step: 0.1,
  },
  { id: "coberturas_semana", label: "Coberturas por semana", better: "up", max: 500, step: 1 },
  { id: "partos_semana", label: "Partos por semana", better: "up", max: 500, step: 1 },
] as const;
export type GoalId = (typeof GOALS)[number]["id"];
export type Goals = Partial<Record<GoalId, number>>;
const GOAL_BY_ID = new Map<string, (typeof GOALS)[number]>(GOALS.map((g) => [g.id, g]));

/** Metas gravadas (texto JSON) → só números válidos de metas conhecidas. */
export function parseGoals(raw: string | null | undefined): Goals {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: Goals = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    const g = GOAL_BY_ID.get(k);
    if (g && typeof v === "number" && Number.isFinite(v) && v > 0 && v <= g.max) out[g.id] = v;
  }
  return out;
}

/** Problema numa meta digitada, ou null. Vazio = sem meta. */
export function goalError(id: GoalId, text: string): string | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  const g = GOAL_BY_ID.get(id)!;
  if (!Number.isFinite(v) || v <= 0) return `${g.label}: informe um número maior que zero.`;
  if (v > g.max) return `${g.label}: no máximo ${g.max.toLocaleString("pt-BR")}.`;
  return null;
}

/** Na meta, fora da meta, ou null (sem meta ou sem número). */
export function goalStatus(value: number | null, goal: number | undefined, better: Better) {
  if (value === null || goal === undefined || better === "none") return null;
  return (better === "up" ? value >= goal : value <= goal) ? "ok" : "off";
}

/** Comparação com o período anterior: melhor, pior ou igual (null sem os dois números). */
export function trend(value: number | null, previous: number | null, better: Better) {
  if (value === null || previous === null) return null;
  const diff = value - previous;
  if (better === "none" || Math.abs(diff) < 1e-9) return { diff, tone: "same" as const };
  return { diff, tone: (better === "up") === diff > 0 ? ("better" as const) : ("worse" as const) };
}

// ---------------------------------------------------------------- árvore

export type TreeNode = {
  id: string;
  /** Sigla conhecida no setor (DFA, IDC…), quando houver. */
  short: string | null;
  label: string;
  value: number | null;
  previous: number | null;
  fmt: Fmt;
  better: Better;
  /** Em que o número se baseia ("11 partos · 35,2 fêmeas"), ou por que ficou vazio. */
  basis: string;
  /** Como é calculado, numa frase. */
  how: string;
  goal: GoalId | null;
  children: TreeNode[];
};

const node = (
  n: Omit<TreeNode, "children" | "short" | "goal"> & {
    short?: string;
    goal?: GoalId;
    children?: TreeNode[];
  },
): TreeNode => ({
  short: n.short ?? null,
  goal: n.goal ?? null,
  children: n.children ?? [],
  id: n.id,
  label: n.label,
  value: n.value,
  previous: n.previous,
  fmt: n.fmt,
  better: n.better,
  basis: n.basis,
  how: n.how,
});

const withN = (n: number, one: string, many: string, none: string) =>
  n > 0 ? plural(n, one, many) : none;

function tree(cur: Numbers, prev: Numbers): TreeNode {
  const annualBasis = (a: Annual, what: { one: string; many: string }) =>
    a.value === null
      ? (a.reason ?? "Sem lançamentos.")
      : `${plural(a.n, what.one, what.many)} em ${plural(a.days, "dia", "dias")} · ${dec(a.females ?? 0)} fêmeas em média`;
  const cohort = cur.cohort;
  const cohortBasis =
    cohort.known > 0
      ? `${plural(cohort.known, "cobertura", "coberturas")} de ${brDate(cohort.from)} a ${brDate(cohort.to)}` +
        (cohort.pending > 0 ? ` · ${cohort.pending} sem resultado lançado` : "")
      : cohort.pending > 0
        ? `${plural(cohort.pending, "cobertura", "coberturas")} de ${brDate(cohort.from)} a ${brDate(cohort.to)} sem resultado lançado (parto, retorno ou diagnóstico).`
        : `Nenhuma cobertura com resultado de ${brDate(cohort.from)} a ${brDate(cohort.to)} (as do período ainda não tiveram tempo de parir).`;
  const cohortHow = (what: string) =>
    `Das coberturas feitas um ciclo antes do período (resultado já conhecido), quantas ${what}. Saídas do plantel não entram.`;

  return node({
    id: "dfa",
    short: "DFA",
    goal: "dfa",
    label: "Desmamados por fêmea por ano",
    value: cur.dfa.value,
    previous: prev.dfa.value,
    fmt: "dec1",
    better: "up",
    basis: annualBasis(cur.dfa, { one: "leitão desmamado", many: "leitões desmamados" }),
    how: "Leitões desmamados no período ÷ média de fêmeas no plantel, levado para 1 ano. Anda junto com partos por fêmea por ano × desmamados por leitegada.",
    children: [
      node({
        id: "pfa",
        short: "PFA",
        goal: "pfa",
        label: "Partos por fêmea por ano",
        value: cur.pfa.value,
        previous: prev.pfa.value,
        fmt: "dec2",
        better: "up",
        basis: annualBasis(cur.pfa, { one: "parto", many: "partos" }),
        how: "Partos no período ÷ média de fêmeas no plantel, levado para 1 ano.",
        children: [
          node({
            id: "iep",
            short: "IEP",
            goal: "iep",
            label: "Intervalo entre partos",
            value: cur.iep.value,
            previous: prev.iep.value,
            fmt: "days",
            better: "down",
            basis: withN(
              cur.iep.n,
              "parto com o parto anterior lançado",
              "partos com o parto anterior lançado",
              "Precisa de 2 partos lançados da mesma matriz.",
            ),
            how: "Dias entre cada parto do período e o parto anterior da mesma matriz.",
          }),
          node({
            id: "dnp",
            short: "DNP",
            goal: "dnp",
            label: "Dias não produtivos por fêmea",
            value: cur.dnp,
            previous: prev.dnp,
            fmt: "days",
            better: "down",
            basis:
              cur.dnp !== null
                ? `Gestação de ${dec(cur.gestationUsed)} dias${cur.gestation.value === null ? " (a configurada)" : ""} e lactação de ${dec(cur.lactation.value ?? 0)} dias`
                : cur.dnpNegative
                  ? "A conta não fecha neste período (partos concentrados em poucas semanas). Veja com um período maior."
                  : cur.pfa.value === null
                    ? "Precisa dos partos por fêmea por ano."
                    : "Precisa de leitegadas desmamadas no período (idade ao desmame).",
            how: "Dias do ano em que a fêmea não está prenhe nem amamentando: 365 − partos por fêmea por ano × (dias de gestação + dias de lactação).",
            children: [
              node({
                id: "idc",
                short: "IDC",
                goal: "idc",
                label: "Desmame até a cobertura",
                value: cur.idc.value,
                previous: prev.idc.value,
                fmt: "days1",
                better: "down",
                basis: withN(
                  cur.idc.n,
                  "matriz desmamada e coberta de novo",
                  "matrizes desmamadas e cobertas de novo",
                  "Nenhuma matriz desmamada no período foi coberta de novo ainda.",
                ),
                how: "Dias do desmame até a cobertura seguinte da mesma matriz (desmames do período).",
              }),
              node({
                id: "parto",
                goal: "parto",
                label: "Coberturas que viraram parto",
                value: cohort.farrowingRate,
                previous: prev.cohort.farrowingRate,
                fmt: "pct",
                better: "up",
                basis: cohortBasis,
                how: cohortHow("pariram (taxa de parto)"),
              }),
              node({
                id: "retorno",
                goal: "retorno",
                label: "Voltaram ao cio",
                value: cohort.returns,
                previous: prev.cohort.returns,
                fmt: "pct",
                better: "down",
                basis: cohortBasis,
                how: cohortHow("voltaram ao cio (retorno)"),
              }),
              node({
                id: "vazia",
                goal: "vazia",
                label: "Vazias no diagnóstico",
                value: cohort.empty,
                previous: prev.cohort.empty,
                fmt: "pct",
                better: "down",
                basis: cohortBasis,
                how: cohortHow("deram vazias no diagnóstico de gestação"),
              }),
              node({
                id: "perda",
                goal: "perda",
                label: "Perderam a gestação",
                value: cohort.losses,
                previous: prev.cohort.losses,
                fmt: "pct",
                better: "down",
                basis: cohortBasis,
                how: cohortHow("perderam a gestação (aborto ou perda)"),
              }),
            ],
          }),
          node({
            id: "gestacao",
            label: "Duração da gestação",
            value: cur.gestation.value,
            previous: prev.gestation.value,
            fmt: "days1",
            better: "none",
            basis: withN(
              cur.gestation.n,
              "parto ligado à cobertura",
              "partos ligados à cobertura",
              "Nenhum parto do período ligado à cobertura.",
            ),
            how: `Dias da cobertura ao parto. Valores fora de ${GEST_MIN} a ${GEST_MAX} dias (erro de lançamento) ficam de fora.`,
          }),
          node({
            id: "lactacao",
            label: "Idade ao desmame",
            value: cur.lactation.value,
            previous: prev.lactation.value,
            fmt: "days1",
            better: "none",
            basis: withN(
              cur.lactation.n,
              "leitegada desmamada",
              "leitegadas desmamadas",
              "Nenhuma leitegada desmamada no período.",
            ),
            how: "Dias do parto ao desmame das leitegadas desmamadas no período (dias de lactação).",
          }),
        ],
      }),
      node({
        id: "dpp",
        short: "DPP",
        goal: "dpp",
        label: "Desmamados por leitegada",
        value: cur.dpp.value,
        previous: prev.dpp.value,
        fmt: "dec1",
        better: "up",
        basis: withN(
          cur.dpp.n,
          "leitegada desmamada",
          "leitegadas desmamadas",
          "Nenhuma leitegada desmamada no período.",
        ),
        how: "Leitões desmamados ÷ leitegadas desmamadas no período.",
        children: [
          node({
            id: "nv",
            short: "NV",
            goal: "nv",
            label: "Nascidos vivos por parto",
            value: cur.nv.value,
            previous: prev.nv.value,
            fmt: "dec1",
            better: "up",
            basis: withN(cur.nv.n, "parto", "partos", "Nenhum parto no período."),
            how: "Nascidos vivos ÷ partos do período.",
            children: [
              node({
                id: "nt",
                short: "NT",
                goal: "nt",
                label: "Nascidos totais por parto",
                value: cur.nt.value,
                previous: prev.nt.value,
                fmt: "dec1",
                better: "up",
                basis: withN(cur.nt.n, "parto", "partos", "Nenhum parto no período."),
                how: "Todos os leitões nascidos (vivos, natimortos e mumificados) ÷ partos.",
              }),
              node({
                id: "natimortos",
                goal: "natimortos",
                label: "Natimortos",
                value: cur.stillborn.value,
                previous: prev.stillborn.value,
                fmt: "pct",
                better: "down",
                basis: withN(cur.stillborn.n, "parto", "partos", "Nenhum parto no período."),
                how: "Natimortos ÷ nascidos totais.",
              }),
              node({
                id: "mumificados",
                goal: "mumificados",
                label: "Mumificados",
                value: cur.mummified.value,
                previous: prev.mummified.value,
                fmt: "pct",
                better: "down",
                basis: withN(cur.mummified.n, "parto", "partos", "Nenhum parto no período."),
                how: "Mumificados ÷ nascidos totais.",
              }),
            ],
          }),
          node({
            id: "mortalidade",
            goal: "mortalidade",
            label: "Mortalidade até o desmame",
            value: cur.mortality.value,
            previous: prev.mortality.value,
            fmt: "pct",
            better: "down",
            basis: withN(
              cur.mortality.n,
              "leitegada desmamada",
              "leitegadas desmamadas",
              "Nenhuma leitegada desmamada no período.",
            ),
            how: "Leitões perdidos ÷ leitões da leitegada (vivos + recebidos − doados), nas leitegadas desmamadas no período. Inclui as mortes lançadas no geral.",
          }),
        ],
      }),
    ],
  });
}

/** Todos os nós da árvore, de cima para baixo. */
export function flatten(n: TreeNode): TreeNode[] {
  return [n, ...n.children.flatMap(flatten)];
}

// ---------------------------------------------------------------- períodos

export type PeriodId = "12m" | "6m" | "3m" | "ano" | "ano-passado";

export function productivityPeriods(today: string) {
  const year = Number(today.slice(0, 4));
  return [
    { id: "12m", label: "Últimos 12 meses", from: addDays(today, -364), to: today },
    { id: "6m", label: "Últimos 6 meses", from: addDays(today, -181), to: today },
    { id: "3m", label: "Últimos 3 meses", from: addDays(today, -90), to: today },
    { id: "ano", label: `Este ano (${year})`, from: `${year}-01-01`, to: today },
    {
      id: "ano-passado",
      label: String(year - 1),
      from: `${year - 1}-01-01`,
      to: `${year - 1}-12-31`,
    },
  ] satisfies { id: PeriodId; label: string; from: string; to: string }[];
}

// ---------------------------------------------------------------- resultado

export type Productivity = {
  from: string;
  to: string;
  previous: { from: string; to: string };
  femalesAvg: number;
  femalesNow: number;
  breedings: number;
  farrowings: number;
  bornAlive: number;
  weanedLitters: number;
  weanedPiglets: number;
  /** Aviso geral quando os números por ano ainda não saem. */
  notice: string | null;
  root: TreeNode;
};

export function buildProductivity(
  d: ProductivityInput,
  s: ProductivitySettings,
  p: { from: string; to: string; today: string },
): Productivity {
  const c = makeCtx(d, s, p.today);
  const { previous } = comparisonPeriods(p.from, p.to);
  const cur = periodNumbers(c, p.from, p.to);
  const prev = periodNumbers(c, previous.from, previous.to);
  const femalesNow = d.sows.filter((x) => !x.archived_at && isActiveSowStatus(x.status)).length;
  const waiting = [cur.dfa, cur.pfa].filter((a) => a.value === null && a.readyOn);
  const notice = waiting.length
    ? `Os números por ano (desmamados e partos por fêmea por ano, dias não produtivos) precisam de pelo menos ${MIN_ANNUAL_DAYS} dias de partos e desmames lançados no app. ` +
      waiting
        .map((a) =>
          a === cur.dfa
            ? `Desmamados por fêmea por ano: a partir de ${brDate(a.readyOn!)}.`
            : `Partos por fêmea por ano: a partir de ${brDate(a.readyOn!)}.`,
        )
        .join(" ") +
      " Os outros números já valem."
    : null;
  return {
    from: p.from,
    to: p.to,
    previous,
    femalesAvg: cur.females,
    femalesNow,
    breedings: cur.breedings,
    farrowings: cur.farrowings,
    bornAlive: cur.bornAlive,
    weanedLitters: cur.weanedLitters,
    weanedPiglets: cur.weanedPiglets,
    notice,
    root: tree(cur, prev),
  };
}

// ---------------------------------------------------------------- mapa de produção por semana

/** Semana ISO (segunda a domingo) de uma data. */
export function isoWeek(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3); // quinta da mesma semana
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4, 12));
  jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + 3); // quinta da semana 1
  return { year, week: 1 + Math.round((d.getTime() - jan4.getTime()) / (7 * 86_400_000)) };
}

/** Segunda-feira da semana da data. */
export function mondayOf(iso: string) {
  const dow = (new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(iso.slice(0, 10), -dow);
}

export type WeekRow = {
  start: string;
  end: string;
  year: number;
  week: number;
  kind: "past" | "current" | "future";
  breedings: number;
  farrowings: number;
  bornAlive: number;
  weanedLitters: number;
  weanedPiglets: number;
  deaths: number;
  /** Partos previstos pelos ciclos em andamento (cobertura + dias de gestação da granja). */
  expectedFarrowings: number;
  /** Leitegadas que saem no desmame da semana (na semana atual entram também as atrasadas). */
  expectedWeanings: number;
  /** Leitões na conta dessas porcas hoje. */
  expectedPiglets: number;
};

export function productionMap(
  d: ProductivityInput,
  s: ProductivitySettings,
  today: string,
  back = 12,
  ahead = 4,
) {
  const litters = counted(d.litters);
  const ok = new Set(litters.map((l) => l.id));
  const thisMonday = mondayOf(today);
  const age = s.weaningAgeDays ?? DEFAULT_WEANING_AGE;
  const active = d.breedings.filter((b) => b.cycle_status === "ativo");
  const nursing = litters.filter((l) => l.status === "maternidade");
  const deaths = d.litterEvents.filter(
    (e) => ok.has(e.litter_id) && e.event_type === "morte" && !isWeaningGap(e),
  );
  const rows: WeekRow[] = [];
  for (let i = -back; i <= ahead; i++) {
    const start = addDays(thisMonday, 7 * i);
    const end = addDays(start, 6);
    const inW = (x: string | null) => !!x && x >= start && x <= end;
    const kind = i < 0 ? "past" : i === 0 ? "current" : "future";
    const farrowed = litters.filter((l) => inW(l.farrowing_date));
    const weaned = litters.filter((l) => inW(l.weaning_date));
    const due =
      kind === "past" ? [] : active.filter((b) => inW(addDays(b.breeding_date, s.gestationDays)));
    const out =
      kind === "past"
        ? []
        : nursing.filter((l) => {
            const day = weaningDateFor(l.farrowing_date, age);
            return kind === "current" ? day <= end : inW(day);
          });
    rows.push({
      start,
      end,
      ...isoWeek(start),
      kind,
      breedings: count(d.breedings, (b) => inW(b.breeding_date)),
      farrowings: farrowed.length,
      bornAlive: sum(farrowed, (l) => l.born_alive),
      weanedLitters: weaned.length,
      weanedPiglets: sum(weaned, (l) => l.weaned ?? 0),
      deaths:
        sum(
          deaths.filter((e) => inW(e.event_date)),
          (e) => e.quantity,
        ) +
        sum(
          d.generalDeaths.filter((g) => inW(g.death_date)),
          (g) => g.quantity,
        ),
      expectedFarrowings: due.length,
      expectedWeanings: out.length,
      expectedPiglets: sum(out, (l) => Math.max(0, litterBase(l) - l.deaths)),
    });
  }
  const past = rows.filter((r) => r.kind === "past");
  const avgOf = (f: (r: WeekRow) => number) => (past.length ? sum(past, f) / past.length : null);
  return {
    rows,
    /** Média por semana nas semanas já fechadas. */
    average: {
      weeks: past.length,
      breedings: avgOf((r) => r.breedings),
      farrowings: avgOf((r) => r.farrowings),
      weanedPiglets: avgOf((r) => r.weanedPiglets),
      deaths: avgOf((r) => r.deaths),
    },
    /** Ciclos em andamento com o parto previsto antes desta semana: conferir na Gestação. */
    overdueFarrowings: count(active, (b) => addDays(b.breeding_date, s.gestationDays) < thisMonday),
  };
}

// ---------------------------------------------------------------- plantel por ordem de parto

export type ParityRow = {
  order: number;
  label: string;
  sows: number;
  pct: number | null;
  /** Nascidos vivos nos partos dessa ordem (todas as matrizes, inclusive as que já saíram). */
  bornAlive: number | null;
  litters: number;
};

/** Matrizes ativas por ordem de parto (partos lançados no app) e vivos por parto em cada ordem. */
export function parityProfile(d: Pick<ProductivityInput, "sows" | "litters">) {
  const bySow = new Map<string, PLitter[]>();
  for (const l of counted(d.litters)) bySow.set(l.sow_id, [...(bySow.get(l.sow_id) ?? []), l]);
  const active = d.sows.filter((s) => !s.archived_at && isActiveSowStatus(s.status));
  const TOP = 8;
  const sows = Array.from({ length: TOP + 1 }, () => 0);
  const nv: number[][] = Array.from({ length: TOP + 1 }, () => []);
  for (const s of active) sows[Math.min(bySow.get(s.id)?.length ?? 0, TOP)]! += 1;
  for (const list of bySow.values())
    [...list]
      .sort((a, b) => a.farrowing_date.localeCompare(b.farrowing_date))
      .forEach((l, i) => nv[Math.min(i + 1, TOP)]!.push(l.born_alive));
  const parities = active.map((s) => bySow.get(s.id)?.length ?? 0);
  const rows: ParityRow[] = sows.map((n, order) => ({
    order,
    label: order === 0 ? "Sem parto" : order === TOP ? `${TOP}º ou mais` : `${order}º parto`,
    sows: n,
    pct: pct(n, active.length),
    bornAlive: mean(nv[order]!),
    litters: nv[order]!.length,
  }));
  return { rows, active: active.length, averageParity: mean(parities) };
}

// ---------------------------------------------------------------- saídas do plantel (LPV)

/** Matrizes que saíram (descarte ou morte) no período e o que produziram na vida. */
export function herdExits(
  d: Pick<ProductivityInput, "sows" | "sowEvents" | "litters">,
  from: string,
  to: string,
) {
  const valid = new Set(d.sows.filter((s) => !s.archived_at).map((s) => s.id));
  const exits = new Map<string, PSowEvent>();
  for (const e of d.sowEvents)
    if (
      (e.event_type === "descarte" || e.event_type === "morte") &&
      e.event_date >= from &&
      e.event_date <= to &&
      valid.has(e.sow_id)
    ) {
      const cur = exits.get(e.sow_id);
      if (!cur || e.event_date > cur.event_date) exits.set(e.sow_id, e);
    }
  const litters = counted(d.litters);
  const lives = [...exits.values()].map((e) => {
    const ls = litters.filter((l) => l.sow_id === e.sow_id && l.farrowing_date <= e.event_date);
    return {
      parity: ls.length,
      bornAlive: sum(ls, (l) => l.born_alive),
      weaned: sum(ls, (l) => l.weaned ?? 0),
    };
  });
  return {
    total: exits.size,
    culled: count([...exits.values()], (e) => e.event_type === "descarte"),
    died: count([...exits.values()], (e) => e.event_type === "morte"),
    parity: mean(lives.map((x) => x.parity)),
    bornAlive: mean(lives.map((x) => x.bornAlive)),
    weaned: mean(lives.map((x) => x.weaned)),
  };
}

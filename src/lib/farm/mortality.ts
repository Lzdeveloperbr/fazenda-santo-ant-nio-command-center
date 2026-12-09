/**
 * Mortes de leitões, de duas origens, sem contar a mesma morte duas vezes:
 * - na porca: evento "morte" da leitegada (tira o leitão da conta daquela porca);
 * - no geral: registro de "Mortalidade" da Sanidade (monitoring_records: tipo sanitário,
 *   indicador mortalidade, fase Maternidade), sem porca. A tabela já existe no banco, então o
 *   lançamento funciona sem migração, e a morte aparece também no livro sanitário.
 *
 * A conta certa de cada porca aparece no desmame: quando saem menos leitões do que a conta,
 * o app lança antes a diferença como morte daquela leitegada, com a nota "Faltaram no
 * desmame". Essas mortes ficam na leitegada (mortalidade até o desmame), mas não entram no
 * total de mortes do período, porque já foram lançadas no geral. Os dois números nunca são
 * somados entre si.
 */

export type GeneralDeath = {
  id: string;
  death_date: string;
  quantity: number;
  cause: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

type GeneralLite = { death_date: string; quantity: number };
type EventLite = {
  event_type: string;
  event_date: string;
  quantity: number;
  note?: string | null;
};
export type LitterCounts = {
  born_alive: number;
  deaths: number;
  transfers_in: number;
  transfers_out: number;
  weaned: number | null;
  status: string;
};

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

// ---- Registro no geral (Saúde e prevenção › Monitoramento) ----
/** Como a morte no geral é gravada no monitoramento sanitário. */
export const GENERAL_DEATH_RECORD = {
  monitoring_type: "sanitario",
  indicator: "mortalidade",
  production_phase: "Maternidade",
} as const;
const CAUSE_PREFIX = "Motivo: ";

type MonitoringLite = {
  id: string;
  monitoring_date: string;
  deaths: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

/** Linha do monitoramento → morte no geral (o motivo fica na 1ª linha da observação). */
export function fromMonitoring(r: MonitoringLite): GeneralDeath {
  const text = r.notes ?? "";
  const [first = "", ...rest] = text.split("\n");
  const hasCause = first.startsWith(CAUSE_PREFIX);
  return {
    id: r.id,
    death_date: r.monitoring_date,
    quantity: r.deaths,
    cause: hasCause ? first.slice(CAUSE_PREFIX.length).trim() || null : null,
    notes: (hasCause ? rest.join("\n") : text).trim() || null,
    created_by: r.created_by,
    created_at: r.created_at,
  };
}

/** Morte no geral → linha nova do monitoramento sanitário. */
export function toMonitoring(d: {
  quantity: number;
  death_date: string;
  cause?: string | null;
  notes?: string | null;
}) {
  const cause = (d.cause ?? "").trim();
  const notes = (d.notes ?? "").trim();
  return {
    ...GENERAL_DEATH_RECORD,
    monitoring_date: d.death_date,
    deaths: d.quantity,
    notes: [cause && CAUSE_PREFIX + cause, notes].filter(Boolean).join("\n") || null,
  };
}

// ---- Diferença do desmame ----
/** Início da nota da morte que o desmame lança quando saem menos leitões do que a conta. */
export const WEANING_GAP_NOTE = "Faltaram no desmame";

export function weaningGapNote(registered: number, weaned: number) {
  return `${WEANING_GAP_NOTE}: a conta da porca tinha ${registered} e saíram ${weaned}. Essas mortes já contam no geral.`;
}

/** Morte lançada pelo desmame para fechar a conta (não é uma morte nova do dia). */
export function isWeaningGap(e: { event_type: string; note?: string | null }) {
  return e.event_type === "morte" && (e.note ?? "").startsWith(WEANING_GAP_NOTE);
}

/** Mortes lançadas na porca no dia a dia (sem as diferenças do desmame). */
const dailySowDeath = (e: EventLite) => e.event_type === "morte" && !isWeaningGap(e);

/** Leitões que faltaram no desmame, por leitegada. */
export function weaningGapByLitter(
  events: { litter_id: string; event_type: string; quantity: number; note?: string | null }[],
) {
  const out = new Map<string, number>();
  for (const e of events)
    if (isWeaningGap(e)) out.set(e.litter_id, (out.get(e.litter_id) ?? 0) + e.quantity);
  return out;
}

/** Mortes lançadas entre duas datas (inclusive): na porca, no geral e o total. */
export function deathsBetween(
  events: EventLite[],
  general: GeneralLite[],
  from: string,
  to: string,
) {
  const inRange = (d: string) => d >= from && d <= to;
  const perSow = sum(
    events.filter((e) => dailySowDeath(e) && inRange(e.event_date)),
    (e) => e.quantity,
  );
  const geral = sum(
    general.filter((g) => inRange(g.death_date)),
    (g) => g.quantity,
  );
  return { perSow, general: geral, total: perSow + geral };
}

/** Mortes no geral lançadas a partir de uma data (inclusive). */
export function generalSince(general: GeneralLite[], from: string) {
  return sum(
    general.filter((g) => g.death_date >= from),
    (g) => g.quantity,
  );
}

/** Leitões que a leitegada criou: nascidos vivos + recebidos − doados. */
export function litterBase(l: LitterCounts) {
  return Math.max(0, l.born_alive + l.transfers_in - l.transfers_out);
}

const weanedWithCount = (l: LitterCounts) => l.status === "desmamada" && l.weaned != null;

/**
 * Leitões que a leitegada perdeu. Desmamada: tudo o que não saiu no desmame (mortes lançadas na
 * porca e as que faltaram na contagem). Ainda na maternidade: só as mortes lançadas na porca.
 */
export function litterLosses(l: LitterCounts) {
  return weanedWithCount(l) ? Math.max(l.deaths, litterBase(l) - l.weaned!) : l.deaths;
}

/**
 * Faltaram na contagem do desmame: o registro da porca tinha mais leitões do que saíram.
 * `gap` são as mortes que o próprio desmame lançou para fechar a conta (já estão em deaths).
 */
export function missingAtWeaning(l: LitterCounts, gap = 0) {
  return weanedWithCount(l) ? Math.max(0, litterBase(l) - l.deaths - l.weaned!) + gap : 0;
}

/** Mortalidade de uma leitegada (%): pelo desmame quando já desmamou; null sem leitões. */
export function litterMortalityPct(l: LitterCounts): number | null {
  const base = litterBase(l);
  return base > 0 ? (litterLosses(l) / base) * 100 : null;
}

/** Mortalidade até o desmame (%) das leitegadas desmamadas, pelo resultado de cada uma. */
export function preWeaningMortality(litters: LitterCounts[]): { value: number | null; n: number } {
  const done = litters.filter(weanedWithCount);
  const base = sum(done, litterBase);
  return { value: base > 0 ? (sum(done, litterLosses) / base) * 100 : null, n: done.length };
}

/** Mortes por mês (AAAA-MM), somando as lançadas na porca e no geral. */
export function deathsByMonth(events: EventLite[], general: GeneralLite[] = []) {
  const out: Record<string, number> = {};
  const add = (iso: string, q: number) => (out[iso.slice(0, 7)] = (out[iso.slice(0, 7)] ?? 0) + q);
  for (const e of events) if (dailySowDeath(e)) add(e.event_date, e.quantity);
  for (const g of general) add(g.death_date, g.quantity);
  return out;
}

/** Problema no lançamento no geral (antes de mandar ao servidor), ou null. */
export function generalDeathError(
  f: { quantity: number; date: string; cause?: string | null; notes?: string | null },
  today: string,
): string | null {
  if (!Number.isInteger(f.quantity) || f.quantity < 1) return "Informe quantos leitões morreram.";
  if (f.quantity > 200) return "No máximo 200 leitões por lançamento.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || f.date < "2000-01-01") return "Data inválida.";
  if (f.date > today) return "A data da morte não pode ser no futuro.";
  if ((f.cause ?? "").trim().length > 80) return "Motivo muito longo (até 80 letras).";
  if ((f.notes ?? "").trim().length > 500) return "Observação muito longa (até 500 letras).";
  return null;
}

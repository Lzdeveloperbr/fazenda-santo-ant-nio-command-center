/**
 * Mortes de leitões, de duas origens, sem contar a mesma morte duas vezes:
 * - na porca: evento "morte" da leitegada (tira o leitão da conta daquela porca);
 * - no geral: tabela piglet_deaths, sem porca (não mexe na conta de nenhuma leitegada).
 *
 * A conta certa de cada porca aparece no desmame: o que estava no registro dela e não saiu
 * foi perda daquela leitegada. Por isso a mortalidade até o desmame é calculada pelo
 * resultado (nascidos vivos ± adoções − desmamados), e o total de mortes do período é a soma
 * das mortes lançadas (na porca + no geral). Os dois números nunca são somados entre si.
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
type EventLite = { event_type: string; event_date: string; quantity: number };
export type LitterCounts = {
  born_alive: number;
  deaths: number;
  transfers_in: number;
  transfers_out: number;
  weaned: number | null;
  status: string;
};

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

/** Mortes lançadas entre duas datas (inclusive): na porca, no geral e o total. */
export function deathsBetween(
  events: EventLite[],
  general: GeneralLite[],
  from: string,
  to: string,
) {
  const inRange = (d: string) => d >= from && d <= to;
  const perSow = sum(
    events.filter((e) => e.event_type === "morte" && inRange(e.event_date)),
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

/** Faltaram na contagem do desmame: o registro da porca tinha mais leitões do que saíram. */
export function missingAtWeaning(l: LitterCounts) {
  return weanedWithCount(l) ? Math.max(0, litterBase(l) - l.deaths - l.weaned!) : 0;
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
  for (const e of events) if (e.event_type === "morte") add(e.event_date, e.quantity);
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

/**
 * Tabela de ração depois do desmame, por leitegada.
 * A data vem do plano salvo ou do desmame anotado na maternidade. Leitegada que ainda está na
 * maternidade sem plano mostra só o desmame PREVISTO (quinta-feira) e nenhuma tabela: nada de
 * data inventada.
 */
import { buildAutomaticRationTimeline } from "./australian-marking";
import { daysBetween } from "./gestation";
import { DEFAULT_WEANING_AGE, nextWeekday, weaningDateFor } from "./weaning-day";

export type RationStep = { name: string; date: string | null; startOffset: number | null };

export type RationNow = {
  /** Dias desde o desmame (negativo: o desmame ainda não chegou). */
  elapsed: number;
  /** Ração em uso hoje (null antes do desmame). */
  current: RationStep | null;
  /** Próxima etapa (pode não ter data fixa, como a ração final). */
  next: RationStep | null;
  /** Dias até a próxima troca; null quando a próxima etapa não tem data. */
  daysToNext: number | null;
  /** Hoje é dia de troca (a ração atual começou hoje). */
  changeToday: boolean;
};

export function rationNow(timeline: RationStep[], start: string, today: string): RationNow {
  const elapsed = daysBetween(start, today);
  const current =
    [...timeline].reverse().find((s) => s.startOffset !== null && elapsed >= s.startOffset) ?? null;
  const next = timeline[current ? timeline.indexOf(current) + 1 : 0] ?? null;
  const daysToNext = next && next.startOffset !== null ? next.startOffset - elapsed : null;
  return {
    elapsed,
    current,
    next,
    daysToNext,
    changeToday: current !== null && current.startOffset === elapsed,
  };
}

type Lit = {
  id: string;
  farrowing_date: string;
  status: string;
  weaning_date: string | null;
};
type Plan = { litter_id: string; weaning_date: string };

export type RationCard<L> = {
  litter: L;
  /**
   * marcado: data real (plano salvo ou desmame anotado);
   * previsto: ainda na maternidade, sem data — mostra a quinta prevista;
   * sem_data: desmamada sem data anotada.
   */
  kind: "marcado" | "previsto" | "sem_data";
  /** Data do desmame (real em "marcado", prevista em "previsto"). */
  date: string | null;
  /** Previsto: a quinta em que já tinha idade passou sem desmame (essa é a data dela). */
  lateSince?: string;
  timeline: RationStep[] | null;
  now: RationNow | null;
};

export type RationBoardData<L> = {
  /** Já desmamadas, trocando de ração: a troca mais próxima primeiro. */
  running: RationCard<L>[];
  /** Ainda na maternidade ou desmame marcado para frente: a data mais próxima primeiro. */
  upcoming: RationCard<L>[];
  /** Na última etapa com data (Ração 6) ou na final: sem troca marcada. */
  last: RationCard<L>[];
};

export function rationBoard<L extends Lit>(
  litters: L[],
  plans: Plan[],
  today: string,
  minAge = DEFAULT_WEANING_AGE,
): RationBoardData<L> {
  const planBy = new Map(plans.map((p) => [p.litter_id, p]));
  const board: RationBoardData<L> = { running: [], upcoming: [], last: [] };
  for (const l of litters) {
    if (l.status !== "maternidade" && l.status !== "desmamada") continue;
    const date = planBy.get(l.id)?.weaning_date ?? l.weaning_date ?? null;
    if (!date) {
      if (l.status !== "maternidade") {
        board.upcoming.push({ litter: l, kind: "sem_data", date: null, timeline: null, now: null });
        continue;
      }
      // Passou da quinta em que já tinha idade: fica para a próxima quinta (hoje, se for quinta).
      const first = weaningDateFor(l.farrowing_date, minAge);
      board.upcoming.push({
        litter: l,
        kind: "previsto",
        date: first < today ? nextWeekday(today) : first,
        ...(first < today ? { lateSince: first } : {}),
        timeline: null,
        now: null,
      });
      continue;
    }
    const timeline = buildAutomaticRationTimeline(date);
    const now = rationNow(timeline, date, today);
    const card: RationCard<L> = { litter: l, kind: "marcado", date, timeline, now };
    if (now.elapsed < 0) board.upcoming.push(card);
    else if (now.daysToNext === null) board.last.push(card);
    else board.running.push(card);
  }
  board.running.sort((a, b) => a.now!.daysToNext! - b.now!.daysToNext!);
  // Sem data primeiro (precisa de atenção), depois pela data; no mesmo dia, as atrasadas antes.
  board.upcoming.sort(
    (a, b) =>
      (a.date ?? "").localeCompare(b.date ?? "") || Number(!!b.lateSince) - Number(!!a.lateSince),
  );
  board.last.sort((a, b) => b.date!.localeCompare(a.date!));
  return board;
}

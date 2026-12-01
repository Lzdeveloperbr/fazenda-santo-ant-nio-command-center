/**
 * Dia fixo de desmame da granja (quinta-feira). Cada leitegada sai na primeira quinta em
 * que tiver a idade mínima de desmame (configuração da granja; padrão 21 dias).
 */
import { addDays, daysBetween } from "./gestation";

export const WEANING_WEEKDAY = 4; // 0 = domingo … 4 = quinta-feira
export const DEFAULT_WEANING_AGE = 21;

const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** Próximo dia da semana a partir de hoje (hoje conta). */
export function nextWeekday(today: string, day = WEANING_WEEKDAY): string {
  return addDays(today, (day - weekday(today) + 7) % 7);
}

/** Primeira quinta em que a leitegada tem a idade mínima. */
export function weaningDateFor(
  farrowing: string,
  minAge = DEFAULT_WEANING_AGE,
  day = WEANING_WEEKDAY,
) {
  return nextWeekday(addDays(farrowing, minAge), day);
}

type Lit = { id: string; sow_id: string; farrowing_date: string; status: string };

/** Leitegadas a desmamar num dia (as que já passaram da data também entram: atrasadas). */
export function weaningList<T extends Lit>(
  litters: T[],
  day: string,
  minAge = DEFAULT_WEANING_AGE,
) {
  return litters
    .filter((l) => l.status === "maternidade" && weaningDateFor(l.farrowing_date, minAge) <= day)
    .map((l) => ({ litter: l, age: daysBetween(l.farrowing_date, day) }))
    .sort((a, b) => b.age - a.age);
}

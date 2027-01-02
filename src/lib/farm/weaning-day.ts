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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Lista do desmame para mandar à equipe pelo WhatsApp (só o que está lançado). */
export function weaningMessage({
  title,
  farmName,
  sows,
  holiday,
  next,
}: {
  /** "Desmame de quinta, 07/01". */
  title: string;
  farmName: string;
  sows: { tag: string; piglets: number; age: number }[];
  /** Nome do feriado que cai no dia, se houver. */
  holiday?: string | null | undefined;
  /** Porcas que ficam para a quinta seguinte. */
  next?: { label: string; tags: string[] } | null;
}): string {
  const piglets = sows.reduce((a, s) => a + s.piglets, 0);
  const lines = [`*${title}* — ${farmName}`, ""];
  for (const s of sows)
    lines.push(
      `• Porca ${s.tag}: ${plural(s.piglets, "leitão", "leitões")} (${plural(s.age, "dia", "dias")})`,
    );
  lines.push(
    "",
    `Total: ${plural(sows.length, "porca", "porcas")} e ${plural(piglets, "leitão", "leitões")}.`,
  );
  if (holiday) lines.push(`Atenção: é feriado (${holiday}). Confirmem o dia.`);
  if (next?.tags.length) lines.push(`${next.label}: ${next.tags.join(", ")}.`);
  return lines.join("\n");
}

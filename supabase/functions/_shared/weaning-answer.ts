/**
 * Resposta do bot para "quais porcas vou desmamar (quinta / amanhã)?".
 * A granja desmama às quintas: cada leitegada sai na primeira quinta em que tiver a idade
 * mínima de desmame (Configurações; padrão 21 dias). Mesma regra de src/lib/farm/weaning-day.ts.
 * Só lê registros: não inventa nada.
 */
export const WEANING_WEEKDAY = 4; // quinta-feira
export const DEFAULT_WEANING_AGE = 21;

const DAY = 86_400_000;
const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const addDaysISO = (iso: string, n: number) =>
  new Date(toDate(iso).getTime() + n * DAY).toISOString().slice(0, 10);
const diff = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / DAY);
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Próxima quinta a partir de `from` (o próprio dia conta). */
export function nextThursday(from: string): string {
  return addDaysISO(from, (WEANING_WEEKDAY - toDate(from).getUTCDay() + 7) % 7);
}

/** Primeira quinta em que a leitegada tem a idade mínima. */
export function weaningThursday(farrowing: string, minAge = DEFAULT_WEANING_AGE): string {
  return nextThursday(addDaysISO(farrowing, minAge));
}

/** Qual quinta a pessoa perguntou: "amanhã", "semana que vem" ou a próxima quinta (hoje conta). */
export function askedThursday(normalizedText: string, today: string): string {
  let from = today;
  if (/\bamanha\b/.test(normalizedText)) from = addDaysISO(today, 1);
  let day = nextThursday(from);
  if (/\b(proxima semana|semana que vem)\b/.test(normalizedText))
    day = nextThursday(addDaysISO(nextThursday(today), 1));
  return day;
}

export type NursingLitter = { tag: string; farrowing_date: string; alive: number };

export function weaningAnswer(
  litters: NursingLitter[],
  day: string,
  today: string,
  minAge: number | null,
): string {
  const age = minAge ?? DEFAULT_WEANING_AGE;
  const due = litters
    .filter((l) => weaningThursday(l.farrowing_date, age) <= day)
    .map((l) => ({ ...l, age: diff(l.farrowing_date, day) }))
    .sort((a, b) => b.age - a.age || a.tag.localeCompare(b.tag, "pt-BR", { numeric: true }));
  const when = day === today ? "hoje" : day === addDaysISO(today, 1) ? "amanhã" : "";
  const head = `🐖 *Desmame de quinta, ${br(day)}*${when ? ` (${when})` : ""}`;
  const rule = `Regra: primeira quinta com ${age} dias de vida${minAge === null ? " (padrão; ajuste em Configurações)" : ""}.`;
  if (!due.length) {
    const next = litters
      .map((l) => weaningThursday(l.farrowing_date, age))
      .filter((d) => d > day)
      .sort()[0];
    return `${head}\nNenhuma leitegada na idade de desmame.${next ? `\nPróximo desmame: quinta ${br(next)}.` : ""}\n${rule}`;
  }
  const total = due.reduce((s, l) => s + Math.max(0, l.alive), 0);
  // Não desmamada na quinta dela: entra na quinta seguinte, com a data em que era para sair.
  const lines = due.map((l) => {
    const was = weaningThursday(l.farrowing_date, age);
    return `• ${l.tag} — ${Math.max(0, l.alive)} leitões, ${l.age} dias${was < day ? ` (era para ${br(was)})` : ""}`;
  });
  return `${head}: ${due.length} porca(s), ${total} leitões\n${lines.join("\n")}\n${rule}\nPara registrar: "desmamei a ${due[0]!.tag}".`;
}

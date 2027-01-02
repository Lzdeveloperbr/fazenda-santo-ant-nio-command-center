/** Resumo de um dia (ou de uma semana) a partir dos registros gravados (nada estimado). */
import { deathsBetween } from "./mortality";

type B = { sow_id: string; breeding_date: string };
type L = {
  sow_id: string;
  farrowing_date: string;
  born_alive: number;
  stillborn: number;
  mummified: number;
  weaning_date: string | null;
  weaned: number | null;
};
type LE = { event_type: string; event_date: string; quantity: number };
type SE = { sow_id: string; event_type: string; event_date: string };
type D = { diagnosis_date: string; result: string };
type T = { title: string; status: string; due_date: string | null; completed_at: string | null };

export type DaySummary = {
  breedings: string[];
  farrowings: { sow: string; alive: number; dead: number }[];
  weanings: { sow: string; weaned: number }[];
  pigletDeaths: number;
  sowEvents: { sow: string; type: string }[];
  diagnoses: { positive: number; negative: number };
  tasksDone: string[];
  tasksOpen: string[];
};

export function summarizeDay(day: string, d: SummaryData, tag: (sowId: string) => string) {
  return summarizeRange(day, day, d, tag);
}

/** O mesmo resumo de um período (datas "AAAA-MM-DD", inclusive). */
export function summarizeRange(
  from: string,
  to: string,
  d: SummaryData,
  tag: (sowId: string) => string,
): DaySummary {
  const localDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("sv-SE") : null);
  const within = (date: string | null) => date !== null && date >= from && date <= to;
  return {
    breedings: d.breedings.filter((b) => within(b.breeding_date)).map((b) => tag(b.sow_id)),
    farrowings: d.litters
      .filter((l) => within(l.farrowing_date))
      .map((l) => ({ sow: tag(l.sow_id), alive: l.born_alive, dead: l.stillborn + l.mummified })),
    weanings: d.litters
      .filter((l) => within(l.weaning_date))
      .map((l) => ({ sow: tag(l.sow_id), weaned: l.weaned ?? 0 })),
    pigletDeaths: deathsBetween(d.litterEvents, d.general ?? [], from, to).total,
    sowEvents: d.sowEvents
      .filter((e) => within(e.event_date))
      .map((e) => ({ sow: tag(e.sow_id), type: e.event_type })),
    diagnoses: {
      positive: d.diagnoses.filter((x) => within(x.diagnosis_date) && x.result === "positivo")
        .length,
      negative: d.diagnoses.filter((x) => within(x.diagnosis_date) && x.result !== "positivo")
        .length,
    },
    tasksDone: d.tasks
      .filter((t) => t.status === "concluida" && within(localDay(t.completed_at)))
      .map((t) => t.title),
    tasksOpen: d.tasks
      .filter(
        (t) =>
          t.status !== "concluida" &&
          t.status !== "cancelada" &&
          t.due_date !== null &&
          t.due_date <= to,
      )
      .map((t) => t.title),
  };
}

type SummaryData = {
  breedings: B[];
  litters: L[];
  litterEvents: LE[];
  /** Mortes de leitões lançadas no geral (sem porca). */
  general?: { death_date: string; quantity: number }[];
  sowEvents: SE[];
  diagnoses: D[];
  tasks: T[];
};

export function isEmptyDay(s: DaySummary) {
  return (
    !s.breedings.length &&
    !s.farrowings.length &&
    !s.weanings.length &&
    !s.pigletDeaths &&
    !s.sowEvents.length &&
    !s.diagnoses.positive &&
    !s.diagnoses.negative &&
    !s.tasksDone.length
  );
}

/** "1 morto", "2 mortos". */
export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export type SummaryPeriod = "dia" | "semana";

/** O resumo em texto, para mandar no WhatsApp: só o que foi registrado. */
export function summaryMessage({
  period,
  when,
  summary: s,
  farmName,
  eventLabel,
  corn,
}: {
  period: SummaryPeriod;
  /** "02/01/2027" ou "28/12 a 03/01/2027". */
  when: string;
  summary: DaySummary;
  farmName: string;
  eventLabel: (type: string) => string;
  /** Milho usado na fábrica, já escrito ("1.330 kg (22,2 sacas)"). */
  corn?: string | null | undefined;
}): string {
  const week = period === "semana";
  const lines = [`*${week ? "Resumo da semana" : "Resumo do dia"}* — ${farmName}`, when, ""];
  if (s.farrowings.length)
    lines.push(
      `• Partos: ${s.farrowings.length} (${s.farrowings
        .map(
          (f) =>
            `${f.sow}: ${count(f.alive, "vivo", "vivos")}${f.dead ? ` e ${count(f.dead, "morto", "mortos")} ao nascer` : ""}`,
        )
        .join("; ")})`,
    );
  if (s.breedings.length)
    lines.push(`• Coberturas: ${s.breedings.length} (matrizes ${s.breedings.join(", ")})`);
  if (s.weanings.length)
    lines.push(
      `• Desmames: ${s.weanings.length} (${s.weanings
        .map((w) => `${w.sow}: ${count(w.weaned, "leitão", "leitões")}`)
        .join("; ")})`,
    );
  if (s.pigletDeaths) lines.push(`• Mortes de leitões: ${s.pigletDeaths}`);
  if (s.diagnoses.positive + s.diagnoses.negative)
    lines.push(
      `• Diagnósticos de gestação: ${s.diagnoses.positive} positivo(s), ${s.diagnoses.negative} negativo(s)`,
    );
  if (s.sowEvents.length)
    lines.push(
      `• Ocorrências: ${s.sowEvents.map((e) => `${e.sow}: ${eventLabel(e.type)}`).join("; ")}`,
    );
  if (s.tasksDone.length) lines.push(`• Tarefas feitas: ${s.tasksDone.join("; ")}`);
  if (corn) lines.push(`• Milho usado na fábrica: ${corn}`);
  if (isEmptyDay(s) && !corn)
    lines.push(`Nenhum manejo registrado ${week ? "nesta semana" : "neste dia"}.`);
  if (s.tasksOpen.length)
    lines.push(
      `Tarefas em aberto até ${week ? "o fim da semana" : "o dia"}: ${s.tasksOpen.length}`,
    );
  return lines.join("\n");
}

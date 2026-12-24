/**
 * "O que fazer hoje": junta, sem repetir, o que vence hoje e o que ficou de dias anteriores.
 * - manejos e tarefas da agenda (cio, diagnóstico, parto, desmame, vacina com próxima dose anotada…);
 * - ferro, vacinas e manejos dos leitões pelos protocolos de leitegada;
 * - vacinas das porcas pelos protocolos de matriz.
 * Nada é inventado: tudo vem de registros e de protocolos cadastrados.
 */
export type TodayGroup = "leitoes" | "vacinas" | "maternidade" | "reproducao" | "tarefas";
export type TodayItem = {
  id: string;
  group: TodayGroup;
  title: string;
  detail: string | null;
  daysLate: number;
  /** Dia em que era para ter sido feito, quando ficou de antes. */
  since?: string | undefined;
  href: string;
};

type Agenda = {
  id: string;
  date: string;
  kind: string;
  title: string;
  detail?: string | undefined;
  done: boolean;
  href: string;
  sowId?: string | undefined;
  carriedFrom?: string | undefined;
};
type LitterCellIn = {
  litterId: string;
  sowTag: string;
  colName: string;
  kind: string;
  offset: number;
  state: string;
  due: string;
  done: number;
  total: number;
};
type SowCellIn = {
  sowId: string;
  sowTag: string;
  colName: string;
  state: string;
  due: string | null;
};

const AGENDA_GROUP: Record<string, TodayGroup> = {
  cio: "reproducao",
  cobertura: "reproducao",
  diagnostico: "reproducao",
  transferencia: "maternidade",
  parto: "maternidade",
  desmame: "maternidade",
  vacina: "vacinas",
  tratamento: "vacinas",
  revisao: "vacinas",
  tarefa: "tarefas",
};
export const TODAY_GROUP_LABEL: Record<TodayGroup, string> = {
  leitoes: "Leitões",
  vacinas: "Vacinas e saúde",
  maternidade: "Maternidade e desmame",
  reproducao: "Reprodução",
  tarefas: "Tarefas",
};
const ORDER: TodayGroup[] = ["leitoes", "vacinas", "maternidade", "reproducao", "tarefas"];
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const late = (due: string, today: string) =>
  Math.max(0, Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000));

export function buildTodayList(input: {
  today: string;
  agenda: Agenda[];
  litterCells: LitterCellIn[];
  sowCells: SowCellIn[];
}): TodayItem[] {
  const { today } = input;
  const out: TodayItem[] = [];
  const agendaVaccines: { sowId: string; title: string }[] = [];

  for (const a of input.agenda) {
    const group = AGENDA_GROUP[a.kind];
    if (!group || a.done || a.date > today || /^desmame realizado/i.test(a.title)) continue;
    if (a.kind === "vacina" && a.sowId)
      agendaVaccines.push({ sowId: a.sowId, title: norm(a.title) });
    out.push({
      id: `ag-${a.id}`,
      group,
      title: a.title,
      detail: a.detail ?? null,
      daysLate: late(a.carriedFrom ?? a.date, today),
      since: a.carriedFrom ?? (a.date < today ? a.date : undefined),
      href: a.href,
    });
  }

  for (const c of input.litterCells) {
    if (c.due > today || !["atrasada", "hoje", "parcial"].includes(c.state)) continue;
    const title =
      c.kind === "ferro"
        ? `Aplicar ${c.colName} nos leitões da ${c.sowTag}`
        : c.kind === "vacina"
          ? `Vacinar os leitões da ${c.sowTag} com ${c.colName}`
          : `${c.colName} nos leitões da ${c.sowTag}`;
    const detail = `${c.offset}º dia após o parto${c.state === "parcial" ? ` · feito em ${c.done} de ${c.total} leitões identificados` : ""}`;
    out.push({
      id: `lt-${c.litterId}-${c.colName}`,
      group: "leitoes",
      title,
      detail,
      daysLate: late(c.due, today),
      since: c.due < today ? c.due : undefined,
      href: "/vacinas",
    });
  }

  for (const c of input.sowCells) {
    if (!c.due || c.due > today || !["atrasada", "vence"].includes(c.state)) continue;
    const name = norm(c.colName);
    if (agendaVaccines.some((a) => a.sowId === c.sowId && a.title.includes(name))) continue; // já está na agenda
    out.push({
      id: `sv-${c.sowId}-${c.colName}`,
      group: "vacinas",
      title: `Vacinar a ${c.sowTag} com ${c.colName}`,
      detail: "pelo protocolo do veterinário",
      daysLate: late(c.due, today),
      since: c.due < today ? c.due : undefined,
      href: "/vacinas",
    });
  }

  return out.sort(
    (a, b) =>
      b.daysLate - a.daysLate ||
      ORDER.indexOf(a.group) - ORDER.indexOf(b.group) ||
      a.title.localeCompare(b.title, "pt-BR", { numeric: true }),
  );
}

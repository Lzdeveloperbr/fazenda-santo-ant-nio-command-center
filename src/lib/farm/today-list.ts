/**
 * "O que fazer hoje": junta, sem repetir, o que vence hoje ou está atrasado.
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
      daysLate: late(a.date, today),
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

/** "Próximos dias": o que vem depois de hoje, agrupado, pelas datas registradas e protocolos. */
export type UpcomingGroup = "partos" | "leitoes" | "vacinas" | "desmames" | "reproducao";
export type UpcomingItem = {
  id: string;
  group: UpcomingGroup;
  date: string;
  inDays: number;
  title: string;
  detail: string | null;
  estimated: boolean;
  href: string;
};
export const UPCOMING_LABEL: Record<UpcomingGroup, string> = {
  partos: "Próximos partos",
  leitoes: "Leitões: ferro, vacinas e manejos",
  vacinas: "Vacinas das porcas",
  desmames: "Desmames",
  reproducao: "Cio, diagnóstico e maternidade",
};
export const UPCOMING_ORDER: UpcomingGroup[] = [
  "partos",
  "leitoes",
  "vacinas",
  "desmames",
  "reproducao",
];
const UP_KIND: Record<string, UpcomingGroup> = {
  parto: "partos",
  desmame: "desmames",
  cio: "reproducao",
  diagnostico: "reproducao",
  transferencia: "reproducao",
};
const inDays = (date: string, today: string) =>
  Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);

export function buildUpcoming(input: {
  today: string;
  days: number;
  agenda: (Agenda & { estimated?: boolean })[];
  litterCells: LitterCellIn[];
  sowCells: SowCellIn[];
}): UpcomingItem[] {
  const { today, days } = input;
  const inside = (d: string | null): d is string => !!d && d > today && inDays(d, today) <= days;
  const out: UpcomingItem[] = [];
  const seen = new Set<string>();
  for (const a of input.agenda) {
    const group = UP_KIND[a.kind];
    if (!group || a.done || !inside(a.date) || /^desmame realizado/i.test(a.title)) continue;
    const key = `${group}|${a.title}|${a.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `ag-${a.id}`,
      group,
      date: a.date,
      inDays: inDays(a.date, today),
      title: a.title,
      detail: a.detail ?? null,
      estimated: !!a.estimated,
      href: a.href,
    });
  }
  for (const c of input.litterCells) {
    if (c.state !== "programada" || !inside(c.due)) continue;
    out.push({
      id: `lt-${c.litterId}-${c.colName}`,
      group: "leitoes",
      date: c.due,
      inDays: inDays(c.due, today),
      title:
        c.kind === "ferro"
          ? `${c.colName} nos leitões da ${c.sowTag}`
          : c.kind === "vacina"
            ? `Vacinar leitões da ${c.sowTag}: ${c.colName}`
            : `${c.colName}: leitões da ${c.sowTag}`,
      detail: `${c.offset}º dia de vida`,
      estimated: false,
      href: "/vacinas",
    });
  }
  for (const c of input.sowCells) {
    if (!["vence", "programada"].includes(c.state) || !inside(c.due)) continue;
    out.push({
      id: `sv-${c.sowId}-${c.colName}`,
      group: "vacinas",
      date: c.due,
      inDays: inDays(c.due, today),
      title: `Vacinar a ${c.sowTag}: ${c.colName}`,
      detail: null,
      estimated: false,
      href: "/vacinas",
    });
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "pt-BR", { numeric: true }),
  );
}

/**
 * Programação da semana: o que fazer em cada dia, para imprimir ou mandar no WhatsApp.
 * Junta o calendário automático (o mesmo da tela inicial), os desmames (data marcada ou a
 * quinta) e, da agenda, as tarefas, tratamentos, revisões, validades, os protocolos que o
 * calendário não tem e, se pedido, as contas. Função pura: nada é inventado nem gravado.
 */
import type { AgendaItem } from "./agenda";
import { carriedDate, coveredByCalendar, type AutoItem } from "./auto-schedule";
import { addDays, daysBetween } from "./gestation";
import { holidayOn, type Holiday } from "./holidays";
import { weaningDateFor } from "./weaning-day";

export type PlanGroup =
  "parto" | "desmame" | "maternidade" | "leitoes" | "vacinas" | "reproducao" | "tarefas" | "outros";

/** Ordem em que as coisas aparecem em cada dia (e nos números do topo). */
export const PLAN_GROUPS: { id: PlanGroup; label: string }[] = [
  { id: "parto", label: "Partos previstos" },
  { id: "desmame", label: "Desmames" },
  { id: "maternidade", label: "Levar à maternidade" },
  { id: "leitoes", label: "Leitões" },
  { id: "vacinas", label: "Vacinas e saúde" },
  { id: "reproducao", label: "Reprodução" },
  { id: "tarefas", label: "Tarefas" },
  { id: "outros", label: "Outros" },
];
const ORDER = PLAN_GROUPS.map((g) => g.id);

export type PlanWho = { label: string; note?: string | undefined; since?: string | undefined };
export type PlanTask = {
  key: string;
  group: PlanGroup;
  title: string;
  detail: string | null;
  who: PlanWho[];
  /** Tarefa sem animal: dia em que era para ter sido feita. */
  since?: string | undefined;
  href: string;
};
export type PlanDay = { date: string; holiday: Holiday | null; tasks: PlanTask[] };

export type PlanInput = {
  today: string;
  from: string;
  to: string;
  /** `useFarmSchedule().calendar(ahead)`: o mesmo da tela inicial. */
  calendar: AutoItem[];
  /** Agenda do mesmo intervalo (`useAgenda`). */
  agenda: AgendaItem[];
  protocols: { id: string; target: string; kind: string; anchor: string }[];
  litters: { id: string; sow_id: string; farrowing_date: string; status: string }[];
  weaningPlans: { litter_id: string; weaning_date: string }[];
  weaningAge: number;
  sowTag: (sowId: string) => string;
  withBills: boolean;
};

export type WeekMode = "7dias" | "proxima";

/** Próximos 7 dias (com hoje) ou a semana que vem, de segunda a domingo. */
export function weekRange(today: string, mode: WeekMode): [string, string] {
  if (mode === "7dias") return [today, addDays(today, 6)];
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = addDays(today, (8 - weekday) % 7 || 7);
  return [monday, addDays(monday, 6)];
}

const WEEKDAYS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
export const weekdayName = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!;
export const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

function calendarGroup(i: AutoItem): PlanGroup {
  if (i.shortcut?.fluxo === "parto") return "parto";
  if (i.move) return "maternidade";
  const a = i.action;
  if (a?.type === "litter") return "leitoes";
  if (a?.type === "sow_vaccine" || a?.type === "sow_med") return "vacinas";
  if (i.diagnose || i.heat || i.shortcut?.fluxo === "cobertura") return "reproducao";
  if (i.href === "/maternidade") return "leitoes";
  if (i.href === "/vacinas" || i.href === "/sanidade") return "vacinas";
  return "reproducao";
}

const byLabel = (a: PlanWho, b: PlanWho) =>
  a.label.localeCompare(b.label, "pt-BR", { numeric: true });

export function buildWeekPlan(i: PlanInput): PlanDay[] {
  const days = new Map<string, Map<string, PlanTask & { details: Set<string> }>>();
  const inRange = (d: string) => d >= i.from && d <= i.to;
  const task = (
    date: string,
    group: PlanGroup,
    title: string,
    href: string,
    detail: string | null,
    key = `${group}|${title}`,
  ) => {
    let day = days.get(date);
    if (!day) days.set(date, (day = new Map()));
    let t = day.get(key);
    if (!t)
      day.set(
        key,
        (t = {
          key: `${date}|${key}`,
          group,
          title,
          detail: null,
          who: [],
          href,
          details: new Set(),
        }),
      );
    t.details.add(detail ?? "");
    return t;
  };
  const addWho = (t: PlanTask, who: PlanWho) => {
    if (!t.who.some((w) => w.label === who.label && w.note === who.note)) t.who.push(who);
  };

  // Calendário automático. O desmame vem das leitegadas (logo abaixo), que têm a data marcada.
  for (const item of i.calendar) {
    if (!inRange(item.date) || item.shortcut?.fluxo === "desmame") continue;
    const t = task(item.date, calendarGroup(item), item.title, item.href, item.detail);
    addWho(t, { label: item.who, since: item.carriedFrom });
  }

  const plans = new Map(i.weaningPlans.map((w) => [w.litter_id, w.weaning_date]));
  for (const l of i.litters) {
    if (l.status !== "maternidade") continue;
    const plan = plans.get(l.id);
    const due = plan ?? weaningDateFor(l.farrowing_date, i.weaningAge);
    const date = carriedDate(due, i.today, true);
    if (!inRange(date)) continue;
    const t = task(date, "desmame", "Desmamar leitegadas", "/desmame", null);
    addWho(t, {
      label: `Matriz ${i.sowTag(l.sow_id)}`,
      note: `${daysBetween(l.farrowing_date, date)} dias${plan ? ", data marcada" : ""}`,
      since: due < i.today ? due : undefined,
    });
  }

  // Da agenda, só o que o calendário não tem.
  const covered = i.protocols.filter(coveredByCalendar).map((p) => `pc-${p.id}-`);
  for (const a of i.agenda) {
    if (a.done || !inRange(a.date)) continue;
    let group: PlanGroup;
    if (a.kind === "tarefa") {
      // "Desmame previsto" (criada no parto) já está no desmame acima.
      if (/^desmame previsto/i.test(a.title)) continue;
      group = "tarefas";
    } else if (a.kind === "tratamento" || a.kind === "revisao") group = "vacinas";
    else if (a.kind === "validade") group = "outros";
    else if (a.kind === "conta") {
      if (!i.withBills) continue;
      group = "outros";
    } else if (a.kind === "protocolo") {
      if (covered.some((prefix) => a.id.startsWith(prefix))) continue;
      group = "outros";
    } else continue;
    const t = task(a.date, group, a.title, a.href, a.detail ?? null, a.id);
    if (a.carriedFrom) t.since = a.carriedFrom;
  }

  const out: PlanDay[] = [];
  for (let date = i.from; date <= i.to; date = addDays(date, 1)) {
    const tasks = [...(days.get(date)?.values() ?? [])]
      .map(({ details, ...t }): PlanTask => ({
        ...t,
        // Explicação igual para todos aparece uma vez; diferentes, nenhuma (ficaria confuso).
        detail: details.size === 1 ? [...details][0]! || null : null,
        who: [...t.who].sort(byLabel),
      }))
      .sort(
        (a, b) =>
          ORDER.indexOf(a.group) - ORDER.indexOf(b.group) ||
          a.title.localeCompare(b.title, "pt-BR", { numeric: true }),
      );
    out.push({ date, holiday: holidayOn(date), tasks });
  }
  return out;
}

/** Quantos animais ou tarefas de cada tipo a semana tem (para o topo da tela e do PDF). */
export function planCounts(days: PlanDay[]) {
  return PLAN_GROUPS.map((g) => ({
    ...g,
    count: days.reduce(
      (n, d) =>
        n +
        d.tasks.filter((t) => t.group === g.id).reduce((m, t) => m + Math.max(1, t.who.length), 0),
      0,
    ),
  })).filter((g) => g.count > 0);
}

/** "matrizes 12, 45 (era 22/12)" em vez de repetir "Matriz" para cada uma. */
export function compactWho(who: PlanWho[]): string {
  const groups = new Map<string, string[]>();
  for (const w of who) {
    const m = /^(Matriz|Leitoa|Leitegada da) (.+)$/.exec(w.label);
    const prefix = m?.[1] ?? "";
    const extra = [w.note, w.since ? `era ${shortDate(w.since)}` : ""].filter(Boolean).join(", ");
    const name = `${m?.[2] ?? w.label}${extra ? ` (${extra})` : ""}`;
    groups.set(prefix, [...(groups.get(prefix) ?? []), name]);
  }
  const PLURAL: Record<string, [string, string]> = {
    Matriz: ["matriz", "matrizes"],
    Leitoa: ["leitoa", "leitoas"],
    "Leitegada da": ["leitegada da", "leitegadas das"],
  };
  return [...groups]
    .map(([prefix, names]) => {
      const word = PLURAL[prefix]?.[names.length > 1 ? 1 : 0];
      return word ? `${word} ${names.join(", ")}` : names.join(", ");
    })
    .join("; ");
}

/** Texto para mandar no WhatsApp (negrito com *asteriscos*). */
export function planMessage(o: { farmName: string; days: PlanDay[] }): string {
  const { days } = o;
  const lines = [
    `*Programação da semana* — ${o.farmName}`,
    days.length ? `${shortDate(days[0]!.date)} a ${shortDate(days.at(-1)!.date)}` : "",
  ];
  for (const d of days) {
    const day = weekdayName(d.date);
    lines.push(
      "",
      `*${day[0]!.toUpperCase()}${day.slice(1)}, ${shortDate(d.date)}*${d.holiday ? ` (${d.holiday.name})` : ""}`,
    );
    if (!d.tasks.length) lines.push("Nada programado");
    for (const t of d.tasks) {
      const who = compactWho(t.who);
      const since = t.since ? ` (era ${shortDate(t.since)})` : "";
      lines.push(`• ${t.title}${who ? `: ${who}` : ""}${since}`);
    }
  }
  return lines.join("\n");
}

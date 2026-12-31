/**
 * "Para comprar": quantas doses de vacina, ferro e remédio os lançamentos pedem nos próximos
 * dias. Conta a próxima dose de cada animal (a seguinte entra quando essa for registrada);
 * leitegada conta os leitões vivos. Nada é estimado para quem ainda vai nascer: os partos
 * previstos vão à parte.
 */
import type { AutoItem } from "./auto-schedule";
import { addDays } from "./gestation";
import { livePiglets, type LitterLiveCounts } from "./litter-status";
import { normName, type DueDose } from "./vaccine-doses";

export type CareNeed = {
  name: string;
  /** Doses para matrizes. */
  sows: number;
  /** Doses para leitões (os vivos de cada leitegada). */
  piglets: number;
  /** Leitegadas incluídas. */
  litters: number;
  /** Lotes ou grupos: não há como saber quantas doses. */
  groups: number;
  /** Primeiro dia em que precisa (atrasada: a data em que era para ter sido). */
  first: string;
};

type NeedLitter = LitterLiveCounts & { id: string; status: string; weaned?: number | null };

export type CareNeedsInput = {
  today: string;
  ahead: number;
  /** Até quantos dias de atraso ainda contam. */
  back: number;
  /** Doses de vacina pendentes (a mesma lista da tela de vacinas). */
  doses: DueDose[];
  /** Calendário automático: de onde saem ferro e remédios. */
  calendar: AutoItem[];
  litters: NeedLitter[];
};

export function careNeeds(input: CareNeedsInput): CareNeed[] {
  const from = addDays(input.today, -input.back);
  const to = addDays(input.today, input.ahead);
  const litter = new Map(input.litters.map((l) => [l.id, l]));
  const needs = new Map<string, CareNeed & { seen: Set<string> }>();
  const add = (
    name: string,
    date: string,
    what: { sow?: boolean; litterId?: string; piglet?: boolean; group?: boolean },
  ) => {
    const key = normName(name);
    let n = needs.get(key);
    if (!n) {
      n = { name, sows: 0, piglets: 0, litters: 0, groups: 0, first: date, seen: new Set() };
      needs.set(key, n);
    }
    if (what.sow) n.sows += 1;
    if (what.piglet) n.piglets += 1;
    if (what.group) n.groups += 1;
    if (what.litterId) {
      const l = litter.get(what.litterId);
      const count = !l
        ? 0
        : l.status === "desmamada"
          ? (l.weaned ?? livePiglets(l))
          : livePiglets(l);
      if (!count || n.seen.has(what.litterId)) return;
      n.seen.add(what.litterId);
      n.piglets += count;
      n.litters += 1;
    }
    if (date < n.first) n.first = date;
  };

  for (const d of input.doses) {
    if (d.date < from || d.date > to) continue;
    if (d.target === "matriz") add(d.vaccine, d.date, { sow: true });
    else if (d.target === "grupo") add(d.vaccine, d.date, { group: true });
    // Leitegada inteira tem o atalho de registro; sem ele, é um leitão só.
    else if (d.action?.type === "litter" && d.litterId)
      add(d.vaccine, d.date, { litterId: d.litterId });
    else add(d.vaccine, d.date, { piglet: true });
  }

  for (const i of input.calendar) {
    if (i.date < from || i.date > to) continue;
    const a = i.action;
    if (a?.type === "sow_med") add(a.name, i.date, { sow: true });
    else if (a?.type === "litter" && (a.kind === "ferro" || a.kind === "medicacao"))
      add(a.name, i.date, { litterId: a.litterId });
  }

  return [...needs.values()]
    .filter((n) => n.sows + n.piglets + n.groups > 0)
    .map(({ seen: _seen, ...n }) => n)
    .sort((a, b) => a.first.localeCompare(b.first) || a.name.localeCompare(b.name, "pt-BR"));
}

/** Partos ainda por vir na janela (os leitões deles não entram na conta) e a média de vivos. */
export function comingFarrowings(
  cycles: {
    sow_id: string;
    cycle_status: string;
    pregnancy_check: string;
    expected_farrowing: string | null;
  }[],
  litters: { farrowing_date: string; born_alive: number; status: string }[],
  today: string,
  ahead: number,
) {
  // Até 10 dias depois da data ainda pode parir.
  const from = addDays(today, -10);
  const to = addDays(today, ahead);
  const count = new Set(
    cycles
      .filter(
        (c) =>
          c.cycle_status === "ativo" &&
          c.pregnancy_check !== "negativo" &&
          !!c.expected_farrowing &&
          c.expected_farrowing >= from &&
          c.expected_farrowing <= to,
      )
      .map((c) => c.sow_id),
  ).size;
  const year = litters.filter(
    (l) => l.status !== "cancelada" && l.farrowing_date >= addDays(today, -365),
  );
  const average = year.length ? year.reduce((s, l) => s + l.born_alive, 0) / year.length : null;
  return { count, average };
}

const doses = (n: number) => `${n} ${n === 1 ? "dose" : "doses"}`;

/** Quantas doses e para quem, em uma frase curta. */
export function needText(n: CareNeed): string {
  const parts = [];
  if (n.sows) parts.push(`${doses(n.sows)} para matrizes`);
  if (n.piglets)
    parts.push(
      `${doses(n.piglets)} para leitões${n.litters > 1 ? ` (${n.litters} leitegadas)` : ""}`,
    );
  if (n.groups) parts.push(`${n.groups} ${n.groups === 1 ? "lote" : "lotes"}`);
  return parts.join(" + ");
}

export function needsMessage(
  needs: CareNeed[],
  coming: { count: number },
  ahead: number,
  farmName: string,
) {
  const lines = [`*Para comprar · próximos ${ahead} dias* (${farmName})`];
  for (const n of needs) lines.push(`• ${n.name}: ${needText(n)}`);
  if (coming.count)
    lines.push(
      `+ ${coming.count} ${coming.count === 1 ? "parto previsto" : "partos previstos"}: os leitões ainda não entram na conta.`,
    );
  return lines.join("\n");
}

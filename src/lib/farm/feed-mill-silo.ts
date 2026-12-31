/**
 * Silo de milho: quanto deve ter agora (última contagem + o que chegou − o que foi usado) e
 * para quantos dias dá, pelo uso médio das últimas 4 semanas. Só usa o que foi anotado; sem
 * contagem ou sem uso recente suficiente, não arrisca um número.
 */
import { activeEntries, cornCost, SACA_KG, type MillDay, type MillEntry } from "./feed-mill";
import { addDays, daysBetween } from "./gestation";

/** Para quantos dias (ou menos) o app avisa que o milho está acabando. */
export const LOW_DAYS = 7;
/** Para quantos dias a conta de compra cobre. */
export const COVER_DAYS = 30;
/** Janela do uso médio e mínimo de dias anotados para calcular. */
const WINDOW = 28;
const MIN_DAYS = 7;

export type SiloMove = {
  id: string;
  date: string;
  at: string;
  kg: number;
  type: "chegada" | "contagem";
  /** Preço pago por saca (chegada). */
  price?: number | undefined;
  /** Chegada que já estava na contagem daquele dia. */
  counted?: boolean | undefined;
  /** Contagem feita antes de fazer a ração do dia. */
  before?: boolean | undefined;
};

export type Silo = {
  count: SiloMove | null;
  arrivedSince: number;
  usedSince: number;
  /** Quanto deve ter agora (kg); null enquanto não houver contagem. */
  balance: number | null;
  avgPerDay: number | null;
  daysLeft: number | null;
  /** Chegadas e contagens, da mais nova para a mais antiga. */
  moves: SiloMove[];
};

const round = (n: number) => Math.round(n * 100) / 100;

export function siloMoves(entries: MillEntry[]): SiloMove[] {
  const moves: SiloMove[] = [];
  for (const e of activeEntries(entries)) {
    const base = { id: e.id, date: e.date, at: e.at };
    if (e.arrival)
      moves.push({
        ...base,
        type: "chegada",
        kg: e.arrival.kg,
        price: e.arrival.price,
        counted: e.arrival.counted,
      });
    if (e.silo) moves.push({ ...base, type: "contagem", kg: e.silo.kg, before: e.silo.before });
  }
  return moves.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}

/** Acabou (pelas anotações) ou dá para poucos dias. */
export const isLow = (s: Silo) =>
  s.balance !== null && (s.balance <= 0 || (s.daysLeft !== null && s.daysLeft <= LOW_DAYS));

/** Uso médio por dia (kg) nas últimas 4 semanas; null com poucos dias anotados ou parado. */
export function averageUse(days: Map<string, MillDay>, today: string): number | null {
  const used = [...days.values()].filter((d) => d.total > 0 && d.date <= today);
  if (!used.length) return null;
  const dates = used.map((d) => d.date).sort();
  // Há mais de uma semana sem anotar: a média já não diz nada.
  if (daysBetween(dates.at(-1)!, today) > MIN_DAYS) return null;
  const end = days.get(today)?.total ? today : addDays(today, -1);
  const first = dates[0]!;
  const start = first > addDays(end, -(WINDOW - 1)) ? first : addDays(end, -(WINDOW - 1));
  const n = daysBetween(start, end) + 1;
  if (n < MIN_DAYS) return null;
  const total = used
    .filter((d) => d.date >= start && d.date <= end)
    .reduce((s, d) => s + d.total, 0);
  return total > 0 ? round(total / n) : null;
}

export function siloStatus(entries: MillEntry[], days: Map<string, MillDay>, today: string): Silo {
  const moves = siloMoves(entries);
  const count = moves.find((m) => m.type === "contagem" && m.date <= today) ?? null;
  let arrivedSince = 0;
  let usedSince = 0;
  if (count) {
    for (const m of moves) {
      if (m.type !== "chegada" || m.date > today) continue;
      // No dia da contagem, só entra o que chegou (e foi anotado) depois de contar.
      if (m.date > count.date || (m.date === count.date && !m.counted && m.at > count.at))
        arrivedSince += m.kg;
    }
    for (const d of days.values())
      if (d.date <= today && (d.date > count.date || (d.date === count.date && count.before)))
        usedSince += d.total;
  }
  const balance = count ? round(count.kg + arrivedSince - usedSince) : null;
  const avgPerDay = averageUse(days, today);
  const daysLeft =
    balance !== null && avgPerDay ? Math.floor(Math.max(0, balance) / avgPerDay) : null;
  return {
    count,
    arrivedSince: round(arrivedSince),
    usedSince: round(usedSince),
    balance,
    avgPerDay,
    daysLeft,
    moves,
  };
}

/**
 * Sacas que faltam para o milho durar `days` dias no uso médio (0 se o que tem já cobre);
 * null sem contagem ou sem uso recente para calcular.
 */
export function sacasToBuy(s: Silo, days = COVER_DAYS): number | null {
  if (s.balance === null || !s.avgPerDay) return null;
  const missing = round(s.avgPerDay * days - Math.max(0, s.balance));
  return missing > 0 ? Math.ceil(missing / SACA_KG) : 0;
}

/** Compras (chegadas) num período: quilos, gasto do que tem preço e preço médio da saca. */
export function purchases(moves: SiloMove[], from: string, to: string) {
  const list = moves.filter((m) => m.type === "chegada" && m.date >= from && m.date <= to);
  const priced = list.filter((m) => m.price);
  const kg = round(list.reduce((s, m) => s + m.kg, 0));
  const pricedKg = priced.reduce((s, m) => s + m.kg, 0);
  const value = round(priced.reduce((s, m) => s + cornCost(m.kg, m.price!), 0));
  return {
    list,
    kg,
    value,
    avgSaca: pricedKg ? round(value / (pricedKg / SACA_KG)) : null,
    unpricedKg: round(kg - pricedKg),
  };
}

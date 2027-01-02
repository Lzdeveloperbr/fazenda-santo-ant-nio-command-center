/**
 * Fábrica de ração: quilos de milho usados em cada ração, por dia (a folha "Fabricação de
 * ração" da granja).
 *
 * Não há tabela própria no banco: cada vez que alguém salva, entra um registro no
 * monitoramento (tipo sanitário, indicador próprio) só com o que mudou, e vale o último valor
 * digitado de cada dia e ração. Nada é alterado nem apagado, então dá para corrigir à vontade e
 * um envio atrasado (sem internet) não passa por cima do que outra pessoa lançou nas outras
 * rações.
 */
import { addDays } from "./gestation";

export const FEEDS = [
  { key: "gestacao", label: "Gestação", short: "Gest." },
  { key: "lactacao", label: "Lactação", short: "Lact." },
  { key: "pre400", label: "Pré 400", short: "Pré 400" },
  { key: "pre200", label: "Pré 200", short: "Pré 200" },
  { key: "inicial2", label: "Inicial II", short: "Inic. II" },
  { key: "crescimento", label: "Crescimento", short: "Cresc." },
  { key: "terminacao", label: "Terminação", short: "Term." },
  { key: "gado", label: "Gado", short: "Gado" },
  { key: "outros", label: "Outros", short: "Outros" },
] as const;
export type FeedKey = (typeof FEEDS)[number]["key"];
export type MillKg = Partial<Record<FeedKey, number>>;

export const MILL_RECORD = {
  monitoring_type: "sanitario",
  indicator: "fabrica_racao_milho",
  production_phase: "Fábrica de ração",
} as const;

/** O milho é cotado por saca de 60 kg. */
export const SACA_KG = 60;
/** Mais que isso numa ração em um dia é número com zero a mais. */
export const MAX_KG = 20_000;
/** Limite de uma chegada ou contagem do silo (kg). */
export const MAX_SILO_KG = 300_000;

export type MillRow = {
  id: string;
  monitoring_date: string;
  notes: string | null;
  created_at?: string | null;
};

export type MillEntry = {
  id: string;
  date: string;
  /** Hora em que foi digitado: decide qual valor vale. */
  at: string;
  kg: MillKg;
  obs?: string;
  /** Preço que a granja paga, por saca; null = voltar ao preço automático. */
  price?: number | null;
  /** Milho que chegou (compra). `counted`: já estava na contagem do silo daquele dia. */
  arrival?: { kg: number; price?: number; counted?: boolean };
  /** Contagem do silo: quanto tem. `before`: contado antes de fazer a ração do dia. */
  silo?: { kg: number; before?: boolean };
  /** Apaga (sem excluir) uma chegada ou contagem lançada errada. */
  cancels?: string;
};

export function millRecord(e: {
  date: string;
  at: string;
  kg?: MillKg;
  obs?: string;
  price?: number | null;
  arrival?: MillEntry["arrival"];
  silo?: MillEntry["silo"];
  cancels?: string;
}) {
  const { arrival, silo } = e;
  const notes = {
    v: 1,
    em: e.at,
    ...(e.kg && Object.keys(e.kg).length ? { milho: e.kg } : {}),
    ...(e.obs !== undefined ? { obs: e.obs } : {}),
    ...(e.price !== undefined ? { preco_saca: e.price } : {}),
    ...(arrival
      ? {
          chegada: {
            kg: arrival.kg,
            ...(arrival.price ? { preco_saca: arrival.price } : {}),
            ...(arrival.counted ? { ja_contado: true } : {}),
          },
        }
      : {}),
    ...(silo ? { silo: { kg: silo.kg, ...(silo.before ? { antes: true } : {}) } } : {}),
    ...(e.cancels ? { anula: e.cancels } : {}),
  };
  return { ...MILL_RECORD, monitoring_date: e.date, notes: JSON.stringify(notes) };
}

const isKg = (n: unknown, max = MAX_KG): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
const object = (v: unknown) =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;

export function millEntry(row: MillRow): MillEntry | null {
  let n: Record<string, unknown>;
  try {
    n = JSON.parse(row.notes ?? "") as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!n || n["v"] !== 1) return null;
  const milho = (n["milho"] ?? {}) as Record<string, unknown>;
  const kg: MillKg = {};
  for (const { key } of FEEDS) {
    const v = milho[key];
    if (isKg(v)) kg[key] = v;
  }
  const price = n["preco_saca"];
  const arrived = object(n["chegada"]);
  const counted = object(n["silo"]);
  const paid = arrived?.["preco_saca"];
  return {
    id: row.id,
    date: row.monitoring_date,
    at: typeof n["em"] === "string" ? n["em"] : (row.created_at ?? ""),
    kg,
    ...(typeof n["obs"] === "string" ? { obs: n["obs"] } : {}),
    ...(price === null || (typeof price === "number" && price > 0) ? { price } : {}),
    ...(arrived && isKg(arrived["kg"], MAX_SILO_KG) && arrived["kg"] > 0
      ? {
          arrival: {
            kg: arrived["kg"],
            ...(typeof paid === "number" && paid > 0 ? { price: paid } : {}),
            ...(arrived["ja_contado"] === true ? { counted: true } : {}),
          },
        }
      : {}),
    ...(counted && isKg(counted["kg"], MAX_SILO_KG)
      ? { silo: { kg: counted["kg"], ...(counted["antes"] === true ? { before: true } : {}) } }
      : {}),
    ...(typeof n["anula"] === "string" ? { cancels: n["anula"] } : {}),
  };
}

/** Tira o que foi apagado (chegada ou contagem lançada errada). */
export function activeEntries(entries: MillEntry[]): MillEntry[] {
  const canceled = new Set(entries.flatMap((e) => (e.cancels ? [e.cancels] : [])));
  return canceled.size ? entries.filter((e) => !canceled.has(e.id)) : entries;
}

const round = (n: number) => Math.round(n * 100) / 100;
const byTyping = (a: MillEntry, b: MillEntry) =>
  a.at.localeCompare(b.at) || a.id.localeCompare(b.id);

export type MillDay = { date: string; kg: MillKg; obs: string; total: number };

/** A folha: para cada dia, o último valor digitado de cada ração (e a última observação). */
export function millDays(entries: MillEntry[]): Map<string, MillDay> {
  const sheet = new Map<string, { kg: MillKg; obs: string }>();
  for (const e of [...entries].sort(byTyping)) {
    const d = sheet.get(e.date) ?? { kg: {}, obs: "" };
    Object.assign(d.kg, e.kg);
    if (e.obs !== undefined) d.obs = e.obs;
    sheet.set(e.date, d);
  }
  const days = new Map<string, MillDay>();
  for (const [date, d] of sheet) {
    const kg: MillKg = {};
    for (const { key } of FEEDS) if ((d.kg[key] ?? 0) > 0) kg[key] = d.kg[key]!;
    const total = round(Object.values(kg).reduce((s, v) => s + v, 0));
    if (total > 0 || d.obs) days.set(date, { date, kg, obs: d.obs, total });
  }
  return days;
}

/** Soma de cada ração (e de tudo) entre duas datas, inclusive. */
export function millTotals(days: Map<string, MillDay>, from: string, to: string) {
  const kg: MillKg = {};
  let total = 0;
  for (const d of days.values()) {
    if (d.date < from || d.date > to) continue;
    for (const { key } of FEEDS) if (d.kg[key]) kg[key] = round((kg[key] ?? 0) + d.kg[key]);
    total = round(total + d.total);
  }
  return { kg, total };
}

/** Último dia com milho anotado antes de `date` (para repetir os quilos no lançamento). */
export function lastDayWithCorn(days: Map<string, MillDay>, date: string): MillDay | null {
  let last: MillDay | null = null;
  for (const d of days.values())
    if (d.total > 0 && d.date < date && (!last || d.date > last.date)) last = d;
  return last;
}

/** Semana de segunda a domingo que contém o dia. */
export function weekRange(iso: string) {
  const weekday = new Date(`${iso}T12:00:00Z`).getUTCDay();
  const from = addDays(iso, -((weekday + 6) % 7));
  return { from, to: addDays(from, 6) };
}

/** Primeiro e último dia de um mês "2026-12". */
export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Semanas (segunda a domingo) entre duas datas, cortadas nas bordas: a soma delas é o total. */
export function weeksBetween(from: string, to: string) {
  const weeks: { from: string; to: string }[] = [];
  for (let day = from; day <= to;) {
    const end = weekRange(day).to;
    weeks.push({ from: day, to: end < to ? end : to });
    day = addDays(end, 1);
  }
  return weeks;
}

export function monthWeeks(month: string) {
  const { from, to } = monthRange(month);
  return weeksBetween(from, to);
}

export const cornCost = (kg: number, pricePerSaca: number) => (kg / SACA_KG) * pricePerSaca;

/** Só as rações que mudaram em relação ao que já estava no dia (apagar um valor = 0). */
export function millChanges(before: MillDay | undefined, next: MillKg): MillKg {
  const out: MillKg = {};
  for (const { key } of FEEDS) {
    const value = next[key] ?? 0;
    if (value !== (before?.kg[key] ?? 0)) out[key] = value;
  }
  return out;
}

/** Preço que a granja disse que paga (o último); null = usar o preço automático. */
export function farmPrice(entries: MillEntry[]): { price: number; date: string } | null {
  const last = entries
    .filter((e) => e.price !== undefined)
    .sort(byTyping)
    .at(-1);
  return last?.price ? { price: last.price, date: last.date } : null;
}

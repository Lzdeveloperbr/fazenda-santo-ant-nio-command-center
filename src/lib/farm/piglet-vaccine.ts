/**
 * Vacina dos leitões numa faixa de idade (padrão: 7 a 10 dias de vida).
 * Calculado só das leitegadas e das vacinas registradas; nada é gravado aqui.
 */
import { CARRY_DAYS } from "./auto-schedule";
import { addDays, daysBetween } from "./gestation";

export type PigletVaccineConfig = { name: string; from: number; to: number };
export const DEFAULT_PIGLET_VACCINE: PigletVaccineConfig = {
  name: "Vacina dos leitões (7 a 10 dias)",
  from: 7,
  to: 10,
};
const KEY = "fsa:vacina-leitoes";

export function getPigletVaccineConfig(): PigletVaccineConfig {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const c = raw ? (JSON.parse(raw) as Partial<PigletVaccineConfig>) : {};
    const from = Number.isInteger(c.from) && c.from! >= 0 ? c.from! : DEFAULT_PIGLET_VACCINE.from;
    const to =
      Number.isInteger(c.to) && c.to! >= from ? c.to! : Math.max(from, DEFAULT_PIGLET_VACCINE.to);
    return { name: (c.name ?? "").trim() || DEFAULT_PIGLET_VACCINE.name, from, to };
  } catch {
    return DEFAULT_PIGLET_VACCINE;
  }
}
export function setPigletVaccineConfig(c: PigletVaccineConfig) {
  localStorage.setItem(KEY, JSON.stringify(c));
}

type Lit = { id: string; sow_id: string; farrowing_date: string; status: string };
type Vac = { litter_id: string | null; vaccine_name: string; vaccination_date: string };

export type PigletVaccineRow<L> = {
  litter: L;
  age: number;
  status: "hoje" | "atrasada" | "proxima";
  day: string;
};

const norm = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Leitegadas na maternidade, com leitões vivos, que ainda não têm esta vacina:
 * - "hoje": dentro da faixa;
 * - "atrasada": passou da faixa e segue para o dia seguinte até ser vacinada (até 30 dias);
 * - "proxima": entra na faixa nos próximos 3 dias.
 */
export function pigletVaccineList<L extends Lit>(
  litters: L[],
  vaccines: Vac[],
  live: (l: L) => number,
  today: string,
  cfg: PigletVaccineConfig,
): PigletVaccineRow<L>[] {
  const name = norm(cfg.name);
  const done = new Set(
    vaccines.filter((v) => v.litter_id && norm(v.vaccine_name) === name).map((v) => v.litter_id!),
  );
  const out: PigletVaccineRow<L>[] = [];
  for (const l of litters) {
    if (l.status !== "maternidade" || live(l) <= 0 || done.has(l.id)) continue;
    const age = daysBetween(l.farrowing_date, today);
    const day = addDays(l.farrowing_date, cfg.from);
    if (age >= cfg.from && age <= cfg.to) out.push({ litter: l, age, status: "hoje", day });
    else if (age > cfg.to && age <= cfg.to + CARRY_DAYS)
      out.push({ litter: l, age, status: "atrasada", day });
    else if (age < cfg.from && age >= cfg.from - 3)
      out.push({ litter: l, age, status: "proxima", day });
  }
  const rank = { atrasada: 0, hoje: 1, proxima: 2 } as const;
  return out.sort((a, b) => rank[a.status] - rank[b.status] || b.age - a.age);
}

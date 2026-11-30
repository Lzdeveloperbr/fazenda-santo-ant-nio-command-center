/** Dados do cartão da porca (ficha da gaiola), só com o que está registrado. */
import { ageLabel } from "./vaccine-map";

type S = {
  id: string;
  ear_tag: string;
  name: string | null;
  breed: string | null;
  birth_date: string | null;
  status: string;
};
type B = {
  sow_id: string;
  breeding_date: string;
  boar: string | null;
  expected_farrowing: string | null;
  cycle_status?: string | null;
};
type L = {
  sow_id: string;
  farrowing_date: string;
  born_alive: number;
  stillborn: number;
  mummified?: number | null;
  weaned: number | null;
  status: string;
};
type V = { sow_id: string | null; vaccine_name: string; vaccination_date: string };

export type SowCard = {
  id: string;
  tag: string;
  name: string | null;
  breed: string | null;
  age: string | null;
  status: string;
  parity: number;
  breeding: { date: string; boar: string | null; expected: string | null } | null;
  litters: {
    date: string;
    alive: number;
    still: number;
    mummified: number;
    weaned: number | null;
  }[];
  vaccines: { name: string; last: string }[];
};

export function buildSowCard(
  sow: S,
  d: { breedings: B[]; litters: L[]; vaccinations: V[] },
  today: string,
): SowCard {
  const lit = d.litters
    .filter((l) => l.sow_id === sow.id && l.status !== "cancelada")
    .sort((a, b) => b.farrowing_date.localeCompare(a.farrowing_date));
  const lastLitter = lit[0]?.farrowing_date ?? "";
  // Cobertura do ciclo atual: em aberto, ou mais recente que o último parto.
  const br = d.breedings
    .filter(
      (b) =>
        b.sow_id === sow.id &&
        (b.cycle_status ? b.cycle_status === "ativo" : b.breeding_date > lastLitter),
    )
    .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0];
  const seen = new Map<string, { name: string; last: string }>();
  for (const v of d.vaccinations
    .filter((x) => x.sow_id === sow.id)
    .sort((a, b) => b.vaccination_date.localeCompare(a.vaccination_date))) {
    const k = v.vaccine_name.trim().toLowerCase();
    if (!seen.has(k)) seen.set(k, { name: v.vaccine_name.trim(), last: v.vaccination_date });
  }
  return {
    id: sow.id,
    tag: sow.ear_tag,
    name: sow.name,
    breed: sow.breed,
    age: ageLabel(sow.birth_date, today),
    status: sow.status,
    parity: lit.length,
    breeding: br
      ? { date: br.breeding_date, boar: br.boar, expected: br.expected_farrowing }
      : null,
    litters: lit.slice(0, 4).map((l) => ({
      date: l.farrowing_date,
      alive: l.born_alive,
      still: l.stillborn,
      mummified: l.mummified ?? 0,
      weaned: l.weaned,
    })),
    vaccines: [...seen.values()].slice(0, 5),
  };
}

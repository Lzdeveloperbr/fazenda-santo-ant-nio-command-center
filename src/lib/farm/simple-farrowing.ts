/**
 * Parto simples: matriz, dia, nascidos vivos, natimortos, mumificados e mortos depois.
 * Usa só colunas que existem desde a primeira versão do banco; mumificados só vão se > 0.
 */
export type SimpleFarrowing = {
  tag: string;
  date: string;
  alive: string;
  still: string;
  mummified: string;
  deadAfter: string;
};

const int = (v: string) => (v.trim() === "" ? 0 : Number(v));

export function simpleFarrowingErrors(f: SimpleFarrowing, today: string): string | null {
  if (!f.tag.trim()) return "Informe o número da matriz.";
  if (!f.date || f.date > today) return "Dia do parto inválido (não pode ser no futuro).";
  const n = [f.alive, f.still, f.mummified, f.deadAfter].map(int);
  if (n.some((x) => !Number.isInteger(x) || x < 0 || x > 40))
    return "Use números inteiros de 0 a 40.";
  const [alive, still, mum, dead] = n as [number, number, number, number];
  if (alive + still + mum === 0) return "Informe quantos leitões nasceram.";
  if (dead > alive) return "Os mortos depois do parto não podem passar dos nascidos vivos.";
  return null;
}

export function litterPayload(f: SimpleFarrowing, sowId: string, breedingId: string | null) {
  const alive = int(f.alive),
    still = int(f.still),
    mum = int(f.mummified);
  return {
    sow_id: sowId,
    farrowing_date: f.date,
    born_alive: alive,
    stillborn: still,
    born_total: alive + still + mum,
    ...(mum > 0 ? { mummified: mum } : {}),
    ...(breedingId ? { breeding_id: breedingId } : {}),
  };
}

export const deadAfter = (f: SimpleFarrowing) => int(f.deadAfter);

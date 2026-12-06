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

type SowLite = { id: string; ear_tag: string; archived_at: string | null };
type BreedingLite = { sow_id: string; breeding_date: string; cycle_status: string };
type LitterLite = { sow_id: string; farrowing_date: string; status: string };

/** Uma porca não pare duas vezes em menos que isso (gestação + lactação). */
const MIN_GAP_DAYS = 100;
/** Fora desta faixa de dias de gestação, o número digitado provavelmente está trocado. */
const USUAL_DAYS = { from: 100, to: 125 };

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

export type SowFarrowingCheck =
  | { kind: "vazio" }
  | { kind: "nova"; tag: string }
  | { kind: "pariu"; tag: string; last: string; days: number }
  | { kind: "gestante"; tag: string; day: number; breedingDate: string; unusual: boolean }
  | { kind: "sem_cobertura"; tag: string };

/**
 * Confere a matriz digitada no parto, enquanto a pessoa digita: avisa parto em dobro
 * (mesma porca com parto recente), número trocado (dia de gestação estranho) e porca nova.
 */
export function sowFarrowingCheck(
  tag: string,
  date: string,
  sows: SowLite[],
  breedings: BreedingLite[],
  litters: LitterLite[],
): SowFarrowingCheck {
  const wanted = tag.trim().toLowerCase();
  if (!wanted) return { kind: "vazio" };
  const sow = sows.find((s) => !s.archived_at && s.ear_tag.trim().toLowerCase() === wanted);
  if (!sow) return { kind: "nova", tag: tag.trim() };
  const label = sow.ear_tag;
  const recent = litters
    .filter(
      (l) =>
        l.sow_id === sow.id &&
        l.status !== "cancelada" &&
        Math.abs(dayDiff(l.farrowing_date, date)) < MIN_GAP_DAYS,
    )
    .sort((a, b) => b.farrowing_date.localeCompare(a.farrowing_date))[0];
  if (recent)
    return {
      kind: "pariu",
      tag: label,
      last: recent.farrowing_date,
      days: dayDiff(recent.farrowing_date, date),
    };
  const cycle = breedings
    .filter((b) => b.sow_id === sow.id && b.cycle_status === "ativo")
    .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0];
  if (!cycle) return { kind: "sem_cobertura", tag: label };
  const day = dayDiff(cycle.breeding_date, date);
  return {
    kind: "gestante",
    tag: label,
    day,
    breedingDate: cycle.breeding_date,
    unusual: day < USUAL_DAYS.from || day > USUAL_DAYS.to,
  };
}

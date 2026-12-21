/**
 * O que ainda está só no aparelho (registrado sem internet), no formato das listas do servidor.
 * Assim o que já foi feito sai das listas "a fazer" e não é lançado duas vezes. Itens recusados
 * ficam de fora: o servidor não aceitou.
 */
import type { MedicationScheduleRecord, VaccineScheduleRecord } from "@/lib/farm";
import type { QueuedOp } from "./queue";

/** Inclusões aguardando envio. */
export function pendingRows(ops: QueuedOp[]): Record<string, unknown>[] {
  return ops.filter((o) => o.kind === "insert" && o.status !== "erro").map((o) => o.payload);
}

/** Linhas do servidor mais as do aparelho, sem repetir o mesmo id (resposta que demorou). */
export function addPending<T extends { id: string }>(rows: T[], pending: T[]): T[] {
  if (!pending.length) return rows;
  const known = new Set(rows.map((r) => r.id));
  const extra = pending.filter((p) => !known.has(p.id));
  return extra.length ? [...rows, ...extra] : rows;
}

type Filter = Pick<QueuedOp, "id" | "match" | "onlyIf">;

/** A linha entraria no filtro da alteração (mesma regra do servidor; null = coluna vazia). */
function matches(row: Record<string, unknown>, op: Filter) {
  return (
    row[op.match?.column ?? "id"] === (op.match?.value ?? op.id) &&
    Object.entries(op.onlyIf ?? {}).every(([k, v]) => (v === null ? row[k] == null : row[k] === v))
  );
}

/** Alterações aguardando envio aplicadas às linhas, na ordem em que foram feitas. */
export function applyPendingUpdates<T extends Record<string, unknown>>(
  rows: T[],
  ops: QueuedOp[],
): T[] {
  const updates = ops.filter((o) => o.kind === "update" && o.status !== "erro");
  if (!updates.length) return rows;
  return rows.map((r) =>
    updates.reduce<T>((row, o) => (matches(row, o) ? { ...row, ...o.payload } : row), r),
  );
}

/** Marcação nos leitões identificados ativos que ainda não têm a data (ferro, castração). */
export function pigletMark(
  litterId: string,
  field: "iron_date" | "castration_date",
  date: string,
  label: string,
  sex?: "macho",
) {
  return {
    table: "piglet_identifications" as const,
    payload: { [field]: date },
    label,
    match: { column: "litter_id", value: litterId },
    onlyIf: { status: "ativo", [field]: null, ...(sex ? { sex } : {}) },
  };
}

/** Há algum leitão para marcar? (sem a lista no aparelho, não dá para saber: marca.) */
export function hasUnmarked(
  piglets: Record<string, unknown>[] | undefined,
  mark: ReturnType<typeof pigletMark>,
) {
  return !piglets || piglets.some((p) => matches(p, { id: "", ...mark }));
}

/** Vacina guardada no aparelho com todas as colunas que a lista do servidor traz. */
export function asVaccine(p: Record<string, unknown>): VaccineScheduleRecord {
  return {
    next_due_date: null,
    sow_id: null,
    litter_id: null,
    piglet_identifier: null,
    target_group: null,
    pen_id: null,
    notes: null,
    ...p,
  } as unknown as VaccineScheduleRecord;
}

export function asMedication(p: Record<string, unknown>): MedicationScheduleRecord {
  return {
    administration_end: null,
    sow_id: null,
    litter_id: null,
    ...p,
  } as unknown as MedicationScheduleRecord;
}

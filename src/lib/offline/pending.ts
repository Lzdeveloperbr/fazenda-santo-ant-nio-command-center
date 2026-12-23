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
    Object.entries(op.onlyIf ?? {}).every(([k, v]) =>
      v === null ? row[k] == null : Array.isArray(v) ? v.includes(String(row[k])) : row[k] === v,
    )
  );
}

/**
 * Ainda não está nos dados do servidor: não enviado, ou enviado depois da última leitura
 * (`readAt`). Sem isso, um envio antigo cobriria o que veio depois (ex.: o desmame).
 */
function stillLocal(o: QueuedOp, readAt: number) {
  return o.status !== "erro" && !(o.status === "enviado" && (o.sentAt ?? 0) <= readAt);
}

/** Alterações aguardando envio aplicadas às linhas, na ordem em que foram feitas. */
export function applyPendingUpdates<T extends Record<string, unknown>>(
  rows: T[],
  ops: QueuedOp[],
  readAt = 0,
): T[] {
  const updates = ops.filter((o) => o.kind === "update" && stillLocal(o, readAt));
  if (!updates.length) return rows;
  return rows.map((r) =>
    updates.reduce<T>((row, o) => (matches(row, o) ? { ...row, ...o.payload } : row), r),
  );
}

export type CycleRow = {
  id: string;
  sow_id: string;
  breeding_date: string;
  cycle_status: string;
  pregnancy_check: string;
  heat_check: string;
  heat_check_date?: string | null;
  closed_at?: string | null;
};

/**
 * O que o banco fará com os ciclos ao receber o que está só no aparelho (mesmas regras dos
 * gatilhos de diagnóstico e de eventos da matriz), para o manejo feito sem internet sair da lista.
 */
export function applyPendingCycles<T extends CycleRow>(
  cycles: T[],
  ops: QueuedOp[],
  readAt = 0,
): T[] {
  let out = cycles;
  const change = (match: (c: T) => boolean, patch: Partial<CycleRow>) => {
    out = out.map((c) => (match(c) ? { ...c, ...patch } : c));
  };
  for (const op of ops) {
    if (!stillLocal(op, readAt)) continue;
    const p = op.payload;
    if (op.table === "breedings") {
      out = applyPendingUpdates(out, [op]);
    } else if (op.table === "pregnancy_diagnoses" && op.kind === "insert") {
      const open = (c: T) => c.id === p["breeding_id"] && c.cycle_status === "ativo";
      const result = String(p["result"]);
      if (result === "negativo")
        change(open, {
          pregnancy_check: result,
          cycle_status: result,
          closed_at: String(p["diagnosis_date"]),
        });
      else if (result === "positivo" || result === "inconclusivo")
        change(open, { pregnancy_check: result });
    } else if (op.table === "sow_events" && p["event_type"] === "retorno_cio") {
      // Como no banco, só a cobertura mais recente; uma feita depois do cio não é afetada.
      const date = String(p["event_date"]);
      const latest = out
        .filter((c) => c.sow_id === p["sow_id"])
        .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0];
      if (latest && latest.breeding_date < date)
        change((c) => c.id === latest.id && c.cycle_status === "ativo", {
          pregnancy_check: "negativo",
          cycle_status: "retorno",
          heat_check: "apresentou",
          heat_check_date: date,
          closed_at: date,
        });
    }
  }
  return out;
}

/** Lançamentos desta porca que ainda não chegaram ao servidor e mexem no ciclo dela. */
export function pendingCycleOps(ops: QueuedOp[], sowId: string) {
  return ops.filter(
    (o) =>
      o.status === "pendente" &&
      (o.table === "pregnancy_diagnoses" || o.table === "sow_events") &&
      o.payload["sow_id"] === sowId,
  );
}

type LitterRow = {
  id: string;
  deaths: number;
  transfers_in: number;
  transfers_out: number;
  avg_weight: number | null;
};

/**
 * Contas das leitegadas com o que o servidor ainda não contou (mesmas regras do banco): o que está
 * pendente e o que foi enviado depois da última leitura (`readAt`), para a conta não voltar atrás.
 */
export function applyPendingLitterEvents<T extends LitterRow>(
  litters: T[],
  ops: QueuedOp[],
  readAt: number,
): T[] {
  const events = ops.filter(
    (o) =>
      o.kind === "insert" &&
      (o.status === "pendente" || (o.status === "enviado" && (o.sentAt ?? 0) > readAt)),
  );
  if (!events.length) return litters;
  return litters.map((l) =>
    events.reduce<T>((row, o) => {
      if (o.payload["litter_id"] !== row.id) return row;
      const q = Number(o.payload["quantity"] ?? 0);
      switch (o.payload["event_type"]) {
        case "morte":
          return { ...row, deaths: row.deaths + q };
        case "transferencia_entrada":
          return { ...row, transfers_in: row.transfers_in + q };
        case "transferencia_saida":
          return { ...row, transfers_out: row.transfers_out + q };
        case "pesagem":
          return { ...row, avg_weight: Number(o.payload["value"]) };
        default:
          return row;
      }
    }, l),
  );
}

/** Leitão identificado cuja morte ainda está no aparelho já conta como morto. */
export function applyPendingPigletDeaths<T extends { id: string; status: string }>(
  piglets: T[],
  ops: QueuedOp[],
): T[] {
  const dead = new Set(
    ops
      .filter((o) => o.status !== "erro" && o.payload["event_type"] === "morte")
      .map((o) => o.payload["piglet_id"])
      .filter(Boolean),
  );
  return dead.size ? piglets.map((p) => (dead.has(p.id) ? { ...p, status: "morto" } : p)) : piglets;
}

/**
 * No parto a porca vira lactante. Um envio atrasado não desfaz o que veio depois (desmame, venda,
 * morte): só muda se ela estiver como o aparelho viu, ou ainda coberta/gestante.
 */
export function farrowingOnlyIf(before: string | undefined) {
  return { status: [...new Set([before ?? "vazia", "coberta", "gestante"])] };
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

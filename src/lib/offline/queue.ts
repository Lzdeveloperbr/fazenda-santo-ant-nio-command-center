/**
 * Fila de registros feitos sem conexão.
 *
 * - Cada registro recebe um id (uuid) no aparelho. Ao reenviar, se o servidor
 *   responder "id duplicado", o registro já estava salvo: sai da fila sem
 *   duplicar (idempotência).
 * - A fila é por usuário: só sincroniza com o mesmo usuário logado.
 * - Nada aqui afirma que o dado está no servidor antes da resposta dele.
 * - Se o servidor RECUSAR (regra de negócio), o item fica marcado com o erro
 *   para a pessoa revisar; nunca é descartado sozinho.
 */
import { toMonitoring } from "@/lib/farm/mortality";

export const OFFLINE_TABLES = [
  "litter_events",
  "pen_records",
  "sow_events",
  "tasks",
  "sows",
  "litters",
  "sow_weighings",
  "vaccination_records",
  "monitoring_records",
] as const;
export type OfflineTable = (typeof OFFLINE_TABLES)[number];

export type QueuedOp = {
  id: string; // id do registro (insert) ou do alvo (update)
  kind: "insert" | "update" | "upsert";
  table: OfflineTable;
  /** Colunas do "on conflict" quando kind = upsert (ex.: "sow_id,weighed_on"). */
  onConflict?: string;
  /** Registros de uma mesma ação (ex.: matriz nova → parto → mortes): se um for recusado, os seguintes esperam. */
  group?: string;
  payload: Record<string, unknown>;
  label: string;
  userId: string;
  createdAt: string;
  attempts: number;
  status: "pendente" | "erro";
  error?: string;
};

export type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };
export type Remote = (
  op: QueuedOp,
) => Promise<{ error: { code?: string; message: string } | null }>;

const key = (userId: string) => `fsa-offline-queue:${userId}`;
export const QUEUE_EVENT = "fsa-queue-change";

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(QUEUE_EVENT));
}

/**
 * Mortes no geral guardadas no aparelho quando iam para a tabela piglet_deaths (que não chegou
 * ao banco): passam para o monitoramento sanitário, com o mesmo id, e voltam a ser enviadas.
 */
export function upgradeOp(o: QueuedOp): QueuedOp {
  if (!o || (o.table as string) !== "piglet_deaths") return o;
  const p = o.payload as {
    id?: string;
    quantity: number;
    death_date: string;
    cause?: string | null;
    notes?: string | null;
  };
  const next: QueuedOp = {
    ...o,
    table: "monitoring_records",
    payload: { ...(p.id ? { id: p.id } : {}), ...toMonitoring(p) },
    status: "pendente",
  };
  delete next.error;
  return next;
}

export function readQueue(storage: Storage, userId: string): QueuedOp[] {
  try {
    const raw = storage.getItem(key(userId));
    const list = raw ? (JSON.parse(raw) as QueuedOp[]) : [];
    return Array.isArray(list)
      ? list
          .map(upgradeOp)
          .filter(
            (o) =>
              o && o.userId === userId && (OFFLINE_TABLES as readonly string[]).includes(o.table),
          )
      : [];
  } catch {
    return [];
  }
}

function writeQueue(storage: Storage, userId: string, list: QueuedOp[]) {
  storage.setItem(key(userId), JSON.stringify(list));
  notify();
}

export function enqueue(
  storage: Storage,
  op: Omit<QueuedOp, "attempts" | "status" | "createdAt"> & { createdAt?: string },
) {
  const list = readQueue(storage, op.userId);
  if (list.some((o) => o.id === op.id && o.kind === op.kind)) return; // já na fila
  list.push({
    ...op,
    createdAt: op.createdAt ?? new Date().toISOString(),
    attempts: 0,
    status: "pendente",
  });
  writeQueue(storage, op.userId, list);
}

export function discard(storage: Storage, userId: string, id: string) {
  writeQueue(
    storage,
    userId,
    readQueue(storage, userId).filter((o) => o.id !== id),
  );
}

/** Erros de rede (sem resposta do servidor), diferentes de recusas do banco. */
export function isNetworkError(err: { message?: string } | null | undefined, online = true) {
  if (!online) return true;
  const m = (err?.message ?? "").toLowerCase();
  return (
    m.includes("failed to fetch") ||
    m.includes("networkerror") ||
    m.includes("load failed") ||
    m.includes("network request failed") ||
    m.includes("fetch failed")
  );
}

export type SyncResult = {
  sent: number;
  failed: number;
  remaining: number;
  stoppedOffline: boolean;
};

let syncing = false;
/** Envia a fila em ordem. Para no primeiro erro de rede; registra recusas do servidor. */
export async function syncQueue(
  storage: Storage,
  userId: string,
  remote: Remote,
  online = true,
): Promise<SyncResult> {
  if (syncing)
    return {
      sent: 0,
      failed: 0,
      remaining: readQueue(storage, userId).length,
      stoppedOffline: false,
    };
  syncing = true;
  let sent = 0,
    failed = 0,
    stoppedOffline = false;
  try {
    const failedGroups = new Set(
      readQueue(storage, userId)
        .filter((o) => o.status === "erro" && o.group)
        .map((o) => o.group!),
    );
    for (const op of readQueue(storage, userId)) {
      if (op.status === "erro") continue;
      if (op.group && failedGroups.has(op.group)) {
        const list = readQueue(storage, userId);
        const i = list.findIndex((o) => o.id === op.id && o.kind === op.kind);
        if (i >= 0) {
          list[i] = {
            ...list[i]!,
            status: "erro",
            error: "Aguardando: uma parte anterior deste lançamento foi recusada.",
          };
          writeQueue(storage, userId, list);
          failed++;
        }
        continue;
      }
      if (!online) {
        stoppedOffline = true;
        break;
      }
      let error: { code?: string; message: string } | null;
      try {
        ({ error } = await remote(op));
      } catch (e) {
        error = { message: e instanceof Error ? e.message : String(e) };
      }
      const list = readQueue(storage, userId);
      const idx = list.findIndex((o) => o.id === op.id && o.kind === op.kind);
      if (idx < 0) continue;
      if (!error || (op.kind === "insert" && error.code === "23505")) {
        list.splice(idx, 1);
        sent++;
      } else if (isNetworkError(error)) {
        list[idx] = { ...list[idx]!, attempts: list[idx]!.attempts + 1 };
        writeQueue(storage, userId, list);
        stoppedOffline = true;
        break;
      } else {
        list[idx] = {
          ...list[idx]!,
          attempts: list[idx]!.attempts + 1,
          status: "erro",
          error: error.message,
        };
        if (op.group) failedGroups.add(op.group);
        failed++;
      }
      writeQueue(storage, userId, list);
    }
  } finally {
    syncing = false;
  }
  return { sent, failed, remaining: readQueue(storage, userId).length, stoppedOffline };
}

export function retry(storage: Storage, userId: string, id: string) {
  writeQueue(
    storage,
    userId,
    (() => {
      const list = readQueue(storage, userId);
      const group = list.find((o) => o.id === id)?.group;
      return list.map((o) =>
        o.id === id || (group && o.group === group)
          ? { ...o, status: "pendente" as const, error: undefined }
          : o,
      ) as QueuedOp[];
    })(),
  );
}

export type SaveOutcome =
  { state: "salvo" } | { state: "na_fila" } | { state: "erro"; message: string };

/**
 * Tenta gravar no servidor; sem conexão, guarda no aparelho.
 * `state: "salvo"` só quando o servidor confirmou.
 */
export async function saveOrQueue(
  storage: Storage,
  op: Omit<QueuedOp, "attempts" | "status" | "createdAt">,
  remote: Remote,
  online: boolean,
): Promise<SaveOutcome> {
  if (!online) {
    enqueue(storage, op);
    return { state: "na_fila" };
  }
  let error: { code?: string; message: string } | null;
  try {
    ({ error } = await remote({
      ...op,
      createdAt: new Date().toISOString(),
      attempts: 0,
      status: "pendente",
    }));
  } catch (e) {
    error = { message: e instanceof Error ? e.message : String(e) };
  }
  if (!error) return { state: "salvo" };
  if (isNetworkError(error)) {
    enqueue(storage, op);
    return { state: "na_fila" };
  }
  return { state: "erro", message: error.message };
}

/** Guarda vários registros de uma ação, na ordem, ligados pelo mesmo grupo. */
export function enqueueMany(
  storage: Storage,
  ops: Omit<QueuedOp, "attempts" | "status" | "createdAt">[],
) {
  for (const op of ops) enqueue(storage, op);
}

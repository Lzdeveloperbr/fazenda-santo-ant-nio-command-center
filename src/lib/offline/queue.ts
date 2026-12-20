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
import { friendlyError } from "@/lib/errors";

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
  /**
   * Só para alterações: aplica apenas se a linha ainda tiver esses valores (ex.: status
   * "lactante"), para um envio atrasado não desfazer o que foi registrado depois.
   */
  onlyIf?: Record<string, string>;
  payload: Record<string, unknown>;
  label: string;
  userId: string;
  createdAt: string;
  attempts: number;
  status: "pendente" | "erro";
  error?: string;
};

export type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };
export type RemoteError = { code?: string; message: string; details?: string | null };
export type Remote = (op: QueuedOp) => Promise<{ error: RemoteError | null }>;

/**
 * "Já existe" por causa do próprio id: o registro já tinha chegado ao servidor (reenvio), então
 * está salvo. Outro "registro igual" (mesmo brinco, mesmo ciclo…) é recusa de verdade e nunca
 * pode virar "salvo".
 */
export function isAlreadySaved(error: RemoteError | null | undefined): boolean {
  if (!error || error.code !== "23505") return false;
  return /\bKey \(id\)=/.test(error.details ?? "") || /_pkey"/.test(error.message);
}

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

/** Mesmo registro com o mesmo conteúdo (duas alterações diferentes do mesmo alvo são dois itens). */
function sameContent(a: Pick<QueuedOp, "id" | "kind" | "payload" | "onlyIf">, b: typeof a) {
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    JSON.stringify(a.payload) === JSON.stringify(b.payload) &&
    JSON.stringify(a.onlyIf ?? null) === JSON.stringify(b.onlyIf ?? null)
  );
}

/** O item exato da fila (alterações do mesmo alvo podem aparecer mais de uma vez). */
function sameOp(a: QueuedOp, b: QueuedOp) {
  return sameContent(a, b) && a.createdAt === b.createdAt;
}

export function enqueue(
  storage: Storage,
  op: Omit<QueuedOp, "attempts" | "status" | "createdAt"> & { createdAt?: string },
) {
  const list = readQueue(storage, op.userId);
  // Inclusão: o id já basta. Alteração: só se for igual (a seguinte, diferente, entra depois).
  if (
    list.some((o) =>
      op.kind === "update" ? sameContent(o, op) : o.id === op.id && o.kind === op.kind,
    )
  )
    return; // já na fila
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
        const i = list.findIndex((o) => sameOp(o, op));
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
      let error: RemoteError | null;
      try {
        ({ error } = await remote(op));
      } catch (e) {
        error = { message: e instanceof Error ? e.message : String(e) };
      }
      const list = readQueue(storage, userId);
      const idx = list.findIndex((o) => sameOp(o, op));
      if (idx < 0) continue;
      if (!error || (op.kind === "insert" && isAlreadySaved(error))) {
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
          error: friendlyError(error),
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
  | { state: "salvo" }
  /** `slow`: o servidor não respondeu a tempo (sinal fraco); pode até já ter gravado. */
  | { state: "na_fila"; slow?: true }
  | { state: "erro"; message: string; code?: string };

/** Com sinal fraco, quanto tempo esperar a resposta de uma inclusão antes de guardar no aparelho. */
export const SLOW_SAVE_MS = 15_000;
export const SLOW = "lento" as const;

/**
 * Envia um registro. Se for inclusão e o servidor não responder em `ms`, para de esperar e
 * devolve SLOW: o pedido segue sozinho e, quando a fila reenviar, o mesmo id não duplica
 * (o banco responde "já existe" e o item sai da fila). Alterações sempre esperam a resposta,
 * porque repetir uma alteração nem sempre é inofensivo.
 */
export async function sendWithin(
  remote: Remote,
  op: QueuedOp,
  ms: number,
): Promise<Awaited<ReturnType<Remote>> | typeof SLOW> {
  const call = remote(op);
  if (op.kind !== "insert" || !(ms > 0)) return call;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      call,
      new Promise<typeof SLOW>((resolve) => {
        timer = setTimeout(() => resolve(SLOW), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tenta gravar no servidor; sem conexão (ou sem resposta a tempo), guarda no aparelho.
 * `state: "salvo"` só quando o servidor confirmou.
 */
export async function saveOrQueue(
  storage: Storage,
  op: Omit<QueuedOp, "attempts" | "status" | "createdAt">,
  remote: Remote,
  online: boolean,
  slowMs = SLOW_SAVE_MS,
): Promise<SaveOutcome> {
  if (!online) {
    enqueue(storage, op);
    return { state: "na_fila" };
  }
  let error: RemoteError | null;
  try {
    const res = await sendWithin(
      remote,
      { ...op, createdAt: new Date().toISOString(), attempts: 0, status: "pendente" },
      slowMs,
    );
    if (res === SLOW) {
      enqueue(storage, op);
      return { state: "na_fila", slow: true };
    }
    ({ error } = res);
  } catch (e) {
    error = { message: e instanceof Error ? e.message : String(e) };
  }
  if (!error) return { state: "salvo" };
  if (isNetworkError(error)) {
    enqueue(storage, op);
    return { state: "na_fila" };
  }
  // O código (ex.: 23505, 42501) vai junto para a tela trocar o texto técnico por um claro.
  return error.code
    ? { state: "erro", message: error.message, code: error.code }
    : { state: "erro", message: error.message };
}

/** Guarda vários registros de uma ação, na ordem, ligados pelo mesmo grupo. */
export function enqueueMany(
  storage: Storage,
  ops: Omit<QueuedOp, "attempts" | "status" | "createdAt">[],
) {
  for (const op of ops) enqueue(storage, op);
}

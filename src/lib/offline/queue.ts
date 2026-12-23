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
  "medication_records",
  "piglet_identifications",
  "batch_events",
  "inventory_checks",
  "breedings",
  "pregnancy_diagnoses",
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
   * "lactante"; uma lista = um deles; null = coluna ainda vazia), para um envio atrasado não
   * desfazer o que foi registrado depois.
   */
  onlyIf?: Record<string, string | null | string[]>;
  /** Só para alterações de várias linhas (ex.: todos os leitões de uma leitegada), sem o id. */
  match?: { column: string; value: string };
  payload: Record<string, unknown>;
  label: string;
  userId: string;
  createdAt: string;
  attempts: number;
  /** "enviado": já está no servidor, fica um tempo aqui até as telas atualizarem. */
  status: "pendente" | "erro" | "enviado";
  sentAt?: number;
  error?: string;
  /** Não mudou nada porque a ficha já tinha sido alterada antes: aparece para a pessoa conferir. */
  stale?: boolean;
};

/** Quanto tempo um item enviado continua contando nas listas (até os dados novos chegarem). */
export const SENT_KEEP_MS = 10 * 60_000;

export type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };
export type RemoteError = { code?: string; message: string; details?: string | null };
/** `stale`: alteração com condição que não mudou nenhuma linha e a linha não tem os novos valores. */
export type Remote = (op: QueuedOp) => Promise<{ error: RemoteError | null; stale?: boolean }>;

/** Texto quando uma alteração com condição não muda nada (na hora e no envio atrasado). */
export const STALE_SAVE =
  "Não mudou: a ficha já tinha sido alterada antes (ou seu perfil não permite). Atualize a tela e confira.";
export const STALE_SYNC = "A ficha já tinha sido alterada antes deste envio. Confira na tela.";

/** Alteração que não pegou nenhuma linha: se a linha já tem esses valores, está salva. */
export function alreadyApplied(
  payload: Record<string, unknown>,
  row: Record<string, unknown> | null | undefined,
) {
  return !!row && Object.entries(payload).every(([k, v]) => (row[k] ?? null) === (v ?? null));
}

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
function sameContent(
  a: Pick<QueuedOp, "id" | "kind" | "payload" | "onlyIf" | "match">,
  b: typeof a,
) {
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    JSON.stringify(a.payload) === JSON.stringify(b.payload) &&
    JSON.stringify(a.onlyIf ?? null) === JSON.stringify(b.onlyIf ?? null) &&
    JSON.stringify(a.match ?? null) === JSON.stringify(b.match ?? null)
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
    list.some(
      (o) =>
        o.status !== "enviado" &&
        (op.kind === "update" ? sameContent(o, op) : o.id === op.id && o.kind === op.kind),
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

/** Tira só este item (outras alterações da mesma porca ou ciclo continuam na fila). */
export function discard(storage: Storage, userId: string, op: QueuedOp) {
  writeQueue(
    storage,
    userId,
    readQueue(storage, userId).filter((o) => !sameOp(o, op)),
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
/**
 * Envia a fila em ordem. Para no primeiro erro de rede; registra recusas do servidor.
 * `keepSent`: o enviado fica marcado (não sai na hora) para as listas não o perderem antes de
 * atualizar; é apagado numa rodada seguinte, depois de SENT_KEEP_MS.
 */
export async function syncQueue(
  storage: Storage,
  userId: string,
  remote: Remote,
  online = true,
  keepSent = false,
): Promise<SyncResult> {
  const waiting = () => readQueue(storage, userId).filter((o) => o.status !== "enviado").length;
  if (syncing) return { sent: 0, failed: 0, remaining: waiting(), stoppedOffline: false };
  syncing = true;
  let sent = 0,
    failed = 0,
    stoppedOffline = false;
  try {
    if (keepSent) {
      const list = readQueue(storage, userId);
      const old = Date.now() - SENT_KEEP_MS;
      const rest = list.filter((o) => o.status !== "enviado" || (o.sentAt ?? 0) > old);
      if (rest.length !== list.length) writeQueue(storage, userId, rest);
    }
    const failedGroups = new Set(
      readQueue(storage, userId)
        .filter((o) => o.status === "erro" && !o.stale && o.group)
        .map((o) => o.group!),
    );
    for (const op of readQueue(storage, userId)) {
      if (op.status !== "pendente") continue;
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
      let stale: boolean | undefined;
      try {
        ({ error, stale } = await remote(op));
      } catch (e) {
        error = { message: e instanceof Error ? e.message : String(e) };
      }
      const list = readQueue(storage, userId);
      const idx = list.findIndex((o) => sameOp(o, op));
      if (idx < 0) continue;
      if (!error && stale) {
        // Não mudou nada: fica para a pessoa conferir, sem segurar o resto do lançamento.
        list[idx] = { ...list[idx]!, status: "erro", stale: true, error: STALE_SYNC };
        failed++;
      } else if (!error || (op.kind === "insert" && isAlreadySaved(error))) {
        if (keepSent) list[idx] = { ...list[idx]!, status: "enviado", sentAt: Date.now() };
        else list.splice(idx, 1);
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
  return { sent, failed, remaining: waiting(), stoppedOffline };
}

/** Volta a enviar este item (e o que ficou esperando no mesmo grupo); o já enviado não repete. */
export function retry(storage: Storage, userId: string, op: QueuedOp) {
  writeQueue(
    storage,
    userId,
    readQueue(storage, userId).map((o) => {
      if (o.status !== "erro" || !(sameOp(o, op) || (op.group && o.group === op.group))) return o;
      const next: QueuedOp = { ...o, status: "pendente" };
      delete next.error;
      delete next.stale;
      return next;
    }),
  );
}

export type SaveOutcome =
  | { state: "salvo" }
  /** `slow`: o servidor não respondeu a tempo (sinal fraco); pode até já ter gravado. */
  | { state: "na_fila"; slow?: true }
  | { state: "erro"; message: string; code?: string; stale?: true };

/** Com sinal fraco, quanto tempo esperar a resposta de uma inclusão antes de guardar no aparelho. */
export const SLOW_SAVE_MS = 15_000;
export const SLOW = "lento" as const;

/** Espera a resposta por até `ms`; depois disso devolve SLOW (o pedido segue sozinho). */
async function within<T>(call: Promise<T>, ms: number): Promise<T | typeof SLOW> {
  if (!(ms > 0)) return call;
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
  return op.kind === "insert" ? within(call, ms) : call;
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
  let stale: boolean | undefined;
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
    ({ error, stale } = res);
  } catch (e) {
    error = { message: e instanceof Error ? e.message : String(e) };
  }
  if (!error)
    return stale ? { state: "erro", message: STALE_SAVE, stale: true } : { state: "salvo" };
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

/** Filtros de uma alteração: o registro pelo id (ou as linhas de `match`) e as condições de
 * `onlyIf` (null = coluna ainda vazia). O mesmo filtro vale no envio direto e na fila. */
export function filterUpdate<Q extends UpdateFilter<Q>>(
  query: Q,
  op: Pick<QueuedOp, "id" | "match" | "onlyIf">,
): Q {
  let q = query.eq(op.match?.column ?? "id", op.match?.value ?? op.id);
  for (const [k, v] of Object.entries(op.onlyIf ?? {}))
    q = v === null ? q.is(k, null) : Array.isArray(v) ? q.in(k, v) : q.eq(k, v);
  return q;
}
export type UpdateFilter<Q> = {
  eq: (column: string, value: string) => Q;
  is: (column: string, value: null) => Q;
  in: (column: string, values: string[]) => Q;
};

export type NewOp = Omit<QueuedOp, "attempts" | "status" | "createdAt">;
export type Senders = {
  /** Inclusões de uma tabela numa só ida ao servidor (tudo ou nada). */
  many: (
    table: OfflineTable,
    rows: Record<string, unknown>[],
  ) => Promise<{ error: RemoteError | null }>;
  one: Remote;
};

/**
 * Uma ação com registros novos (ex.: vacina em várias porcas) e marcações que vêm junto (ex.: a
 * data do ferro nos leitões). Cada tabela vai numa só gravação. Sem conexão, sem resposta a
 * tempo ou com a rede caindo, o que faltar fica no aparelho com o mesmo id (reenvio não
 * duplica); a marcação leva o grupo do registro, para uma recusa segurar só o que é dela.
 */
export async function saveAllOrQueue(
  storage: Storage,
  records: NewOp[],
  marks: NewOp[],
  send: Senders,
  online: boolean,
  slowMs = SLOW_SAVE_MS,
): Promise<SaveOutcome & { markError?: RemoteError }> {
  const toError = (e: unknown): RemoteError => ({
    message: e instanceof Error ? e.message : String(e),
  });
  const keep = (rest: NewOp[], slow?: boolean): SaveOutcome => {
    enqueueMany(storage, [...rest, ...marks]);
    return slow ? { state: "na_fila", slow: true } : { state: "na_fila" };
  };
  if (!online) return keep(records);
  let left = records;
  for (const table of new Set(records.map((r) => r.table))) {
    let error: RemoteError | null;
    try {
      const rows = left.filter((r) => r.table === table).map((r) => r.payload);
      const res = await within(send.many(table, rows), slowMs);
      if (res === SLOW) return keep(left, true);
      ({ error } = res);
    } catch (e) {
      error = toError(e);
    }
    if (error) {
      if (isNetworkError(error)) return keep(left);
      return { state: "erro", message: error.message, ...(error.code && { code: error.code }) };
    }
    left = left.filter((r) => r.table !== table);
  }
  // Registros salvos. As marcações só preenchem o que está vazio, então repetir é inofensivo.
  let markError: RemoteError | undefined;
  for (let i = 0; i < marks.length; i++) {
    let error: RemoteError | null;
    try {
      const res = await within(
        send.one({ ...marks[i]!, createdAt: "", attempts: 0, status: "pendente" }),
        slowMs,
      );
      if (res === SLOW) {
        enqueueMany(storage, marks.slice(i));
        break;
      }
      ({ error } = res);
    } catch (e) {
      error = toError(e);
    }
    if (!error) continue;
    if (isNetworkError(error)) {
      enqueueMany(storage, marks.slice(i));
      break;
    }
    markError ??= error;
  }
  return markError ? { state: "salvo", markError } : { state: "salvo" };
}

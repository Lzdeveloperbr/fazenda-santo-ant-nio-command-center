/**
 * Cópia dos dados no aparelho para usar sem internet.
 * - Guarda o cache das consultas (React Query) no IndexedDB, por usuário.
 * - Não guarda dados sensíveis de gestão (auditoria, equipe, WhatsApp).
 * - Apagada ao sair da conta. Expira em 30 dias sem uso.
 */
import { dehydrate, hydrate, type QueryClient, type DehydratedState } from "@tanstack/react-query";

export const CACHE_VERSION = 1;
const DB = "fsa-offline";
const STORE = "cache";
const MAX_AGE = 30 * 86_400_000;
/** Consultas que NÃO vão para o aparelho. */
export const NOT_PERSISTED = [
  "audit-logs",
  "audit-day",
  "farm-users",
  "whatsapp_contacts",
  "whatsapp_messages",
  "schema-status",
  "ai_questions",
];

export type Snapshot = { v: number; userId: string; savedAt: number; state: DehydratedState };

/**
 * Guarda a consulta que tem dados, inclusive quando a última atualização falhou (sinal fraco):
 * sem isso, cada tentativa sem rede tirava a tela da cópia e ela sumia no próximo uso offline.
 */
export function shouldPersist(
  queryKey: readonly unknown[],
  status: string,
  hasData = status === "success",
) {
  if (NOT_PERSISTED.includes(String(queryKey[0]))) return false;
  return status === "success" || (status === "error" && hasData);
}

type SavedQuery = { state: { status: string; data?: unknown } };

/** Consulta com dados cuja atualização falhou vai para a cópia com os últimos dados, sem o erro. */
export function keepLastData<Q extends SavedQuery>(q: Q): Q {
  if (q.state.status !== "error" || q.state.data === undefined) return q;
  return {
    ...q,
    state: {
      ...q.state,
      status: "success",
      error: null,
      fetchFailureCount: 0,
      fetchFailureReason: null,
    },
  };
}

/** Confere se a cópia serve para este usuário e ainda vale. */
export function usableSnapshot(s: unknown, userId: string, now = Date.now()): Snapshot | null {
  if (!s || typeof s !== "object") return null;
  const x = s as Partial<Snapshot>;
  if (x.v !== CACHE_VERSION || x.userId !== userId || typeof x.savedAt !== "number" || !x.state)
    return null;
  if (now - x.savedAt > MAX_AGE) return null;
  return x as Snapshot;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }).finally(() => db.close());
}

export async function restoreCache(qc: QueryClient, userId: string): Promise<boolean> {
  if (typeof indexedDB === "undefined") return false;
  try {
    const snap = usableSnapshot(await tx("readonly", (s) => s.get(userId)), userId);
    if (!snap) return false;
    hydrate(qc, snap.state);
    return true;
  } catch {
    return false;
  }
}

export async function saveCache(qc: QueryClient, userId: string) {
  if (typeof indexedDB === "undefined") return;
  const state = dehydrate(qc, {
    shouldDehydrateQuery: (q) =>
      shouldPersist(q.queryKey, q.state.status, q.state.data !== undefined),
  });
  state.queries = state.queries.map(keepLastData);
  const snap: Snapshot = { v: CACHE_VERSION, userId, savedAt: Date.now(), state };
  try {
    await tx("readwrite", (s) => s.put(snap, userId));
  } catch {
    /* aparelho sem espaço: segue sem cópia */
  }
}

export async function clearCache(userId?: string) {
  if (typeof indexedDB === "undefined") return;
  try {
    await tx("readwrite", (s) => (userId ? s.delete(userId) : s.clear()));
  } catch {
    /* nada a apagar */
  }
}

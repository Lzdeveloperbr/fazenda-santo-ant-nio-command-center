import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouteContext } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CloudOff, CloudUpload, RefreshCw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/errors";
import {
  alreadyApplied,
  discard,
  enqueueMany,
  filterUpdate,
  isAlreadySaved,
  isNetworkError,
  QUEUE_EVENT,
  readQueue,
  retry,
  saveAllOrQueue,
  saveOrQueue,
  sendWithin,
  SLOW,
  SLOW_SAVE_MS,
  STALE_SAVE,
  syncQueue,
  type NewOp,
  type OfflineTable,
  type QueuedOp,
  type Remote,
  type RemoteError,
  type SaveOutcome,
  type Senders,
  type UpdateFilter,
} from "@/lib/offline/queue";

type R = Promise<{ error: RemoteError | null }>;
type Rows = Promise<{ data: unknown[] | null; error: RemoteError | null }>;
interface Filtered extends R, UpdateFilter<Filtered> {
  select: (columns: string) => Rows;
}
type Lookup = {
  eq: (
    column: string,
    value: string,
  ) => {
    maybeSingle: () => Promise<{
      data: Record<string, unknown> | null;
      error: RemoteError | null;
    }>;
  };
};
const from = (name: OfflineTable) =>
  supabase.from(name as never) as unknown as {
    insert: (v: unknown, o?: { defaultToNull?: boolean }) => R;
    upsert: (v: unknown, o: { onConflict?: string }) => R;
    update: (v: unknown) => Filtered;
    select: (columns: string) => Lookup;
  };
const remote: Remote = async (op) => {
  // Só envia com a conta de quem guardou. Sem a conta (chave vencida) o banco responderia "nada
  // mudou" e o registro pareceria tratado: fica na fila até a conta voltar.
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== op.userId) return { error: { message: "Failed to fetch" } };
  const table = from(op.table);
  if (op.kind === "upsert")
    return table.upsert(op.payload, op.onConflict ? { onConflict: op.onConflict } : {});
  if (op.kind === "insert") {
    const res = await table.insert(op.payload);
    if (!res.error || isNetworkError(res.error) || isAlreadySaved(res.error)) return res;
    // Reenvio do que já tinha chegado pode ser barrado por uma regra antes do "já existe" (ex.: a
    // conta de leitões já baixada). Se o registro está lá, está salvo.
    const found = await table.select("id").eq("id", op.id).maybeSingle();
    if (found.error) return isNetworkError(found.error) ? { error: found.error } : res;
    return found.data ? { error: null } : res;
  }
  // Marcações em várias linhas (só preenchem o que está vazio): zero linhas é normal.
  if (!op.onlyIf || op.match) return filterUpdate(table.update(op.payload), op);
  // Alteração com condição: "nenhuma linha mudou" não pode contar como salvo sem conferir.
  const res = await filterUpdate(table.update(op.payload), op).select("id");
  if (res.error || res.data?.length) return { error: res.error };
  const now = await table.select(Object.keys(op.payload).join(",")).eq("id", op.id).maybeSingle();
  if (now.error) return { error: now.error };
  return { error: null, stale: !alreadyApplied(op.payload, now.data) };
};
/** Envia agora o que está guardado (ex.: antes de uma gravação que depende disso). */
export const syncPending = (userId: string) =>
  syncQueue(localStorage, userId, remote, navigator.onLine, true);

// Várias linhas numa gravação: o que uma linha não traz fica com o padrão da coluna.
const insertMany: Senders["many"] = async (name, rows) =>
  await from(name).insert(rows, { defaultToNull: false });

export type BatchOp = Pick<QueuedOp, "kind" | "table" | "payload" | "label" | "onlyIf"> & {
  id?: string;
  onConflict?: string;
};

/**
 * Grava uma ação (um ou vários registros, em ordem) com suporte a falta de conexão.
 * Com internet: envia na hora. Sem internet, se cair no meio ou se uma inclusão ficar sem
 * resposta por muito tempo (sinal fraco): o que faltou vai para a fila, ligado pelo mesmo
 * grupo, e é enviado sozinho depois. Recusa do banco volta como erro.
 */
export function useOfflineBatch() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const qc = useQueryClient();
  return useCallback(
    async (ops: BatchOp[]): Promise<SaveOutcome> => {
      const group = crypto.randomUUID();
      const full = ops.map((o) => {
        const id = o.id ?? String(o.payload["id"] ?? crypto.randomUUID());
        return {
          ...o,
          id,
          payload: o.kind === "insert" ? { ...o.payload, id } : o.payload,
          userId: user.id,
          group: ops.length > 1 ? group : undefined,
        };
      }) as Omit<QueuedOp, "attempts" | "status" | "createdAt">[];
      if (!navigator.onLine) {
        enqueueMany(localStorage, full);
        return { state: "na_fila" };
      }
      for (let i = 0; i < full.length; i++) {
        const op = full[i]!;
        let error: RemoteError | null;
        let stale: boolean | undefined;
        try {
          const res = await sendWithin(
            remote,
            { ...op, createdAt: new Date().toISOString(), attempts: 0, status: "pendente" },
            SLOW_SAVE_MS,
          );
          if (res === SLOW) {
            enqueueMany(localStorage, full.slice(i));
            if (i > 0) void qc.invalidateQueries();
            return { state: "na_fila", slow: true };
          }
          ({ error, stale } = res);
        } catch (e) {
          error = { message: e instanceof Error ? e.message : String(e) };
        }
        if (!error && stale) toast.warning(`${op.label}: ${STALE_SAVE}`);
        // "Já existe" só conta como salvo quando é o próprio registro (mesmo id); brinco ou
        // ciclo repetido é recusa e precisa aparecer para a pessoa.
        if (!error || (op.kind === "insert" && isAlreadySaved(error))) continue;
        if (isNetworkError(error)) {
          enqueueMany(localStorage, full.slice(i));
          if (i > 0) void qc.invalidateQueries();
          return { state: "na_fila" };
        }
        if (i > 0) await qc.invalidateQueries();
        return { state: "erro", message: friendlyError(error) };
      }
      await qc.invalidateQueries();
      return { state: "salvo" };
    },
    [user.id, qc],
  );
}

export function useOnline() {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

function useQueue(userId: string) {
  const [list, setList] = useState<QueuedOp[]>(() =>
    typeof window === "undefined" ? [] : readQueue(localStorage, userId),
  );
  useEffect(() => {
    const update = () => setList(readQueue(localStorage, userId));
    update();
    window.addEventListener(QUEUE_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(QUEUE_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, [userId]);
  return list;
}

/** Tudo que ainda está só no aparelho para uma tabela (inclusões e alterações). */
export function useQueuedOps(table: OfflineTable) {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const list = useQueue(user.id);
  return useMemo(() => list.filter((o) => o.table === table), [list, table]);
}

/** Registros de uma tabela que ainda estão só no aparelho (para mostrar como "aguardando envio"). */
export function usePendingQueue(table: OfflineTable) {
  const ops = useQueuedOps(table);
  return useMemo(() => ops.filter((o) => o.kind !== "update"), [ops]);
}

/** Salvar um registro diário com suporte a falta de conexão. */
export function useOfflineSave() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const qc = useQueryClient();
  return useCallback(
    async (
      table: OfflineTable,
      payload: Record<string, unknown>,
      label: string,
      kind: "insert" | "update" = "insert",
      targetId?: string,
      /** refresh: false não recarrega as telas (para passos de uma ação maior, que recarrega no fim). */
      opts: { refresh?: boolean; onlyIf?: QueuedOp["onlyIf"] } = {},
    ): Promise<SaveOutcome> => {
      const id = kind === "update" ? targetId! : String(payload["id"] ?? crypto.randomUUID());
      const outcome = await saveOrQueue(
        localStorage,
        {
          id,
          kind,
          table,
          payload: kind === "insert" ? { ...payload, id } : payload,
          label,
          userId: user.id,
          ...(opts.onlyIf ? { onlyIf: opts.onlyIf } : {}),
        },
        remote,
        navigator.onLine,
      );
      if (outcome.state === "salvo" && opts.refresh !== false) await qc.invalidateQueries();
      // A tela mostrava um valor antigo: busca o atual.
      if (outcome.state === "erro" && outcome.stale) void qc.invalidateQueries();
      // Recusa do banco em texto claro (as regras da granja já vêm em português e passam direto).
      if (outcome.state === "erro") return { ...outcome, message: friendlyError(outcome) };
      return outcome;
    },
    [user.id, qc],
  );
}

export type ActionItem = {
  record: { table: OfflineTable; payload: Record<string, unknown>; label: string };
  /** Alterações que vêm com o registro (ex.: a data do ferro nos leitões identificados). */
  marks?: Pick<QueuedOp, "table" | "payload" | "label" | "match" | "onlyIf">[];
};

/**
 * Registros novos (vacina, remédio) e as marcações que vêm junto, com a mesma proteção sem
 * internet dos outros lançamentos. Quem chama decide o que recarregar.
 */
export function useOfflineAction() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  return useCallback(
    async (items: ActionItem[]) => {
      const records: NewOp[] = [];
      const marks: NewOp[] = [];
      for (const { record, marks: extra = [] } of items) {
        // Cada registro com as suas marcações: uma recusa não segura os outros.
        const group = extra.length ? { group: crypto.randomUUID() } : {};
        const id = crypto.randomUUID();
        records.push({
          ...record,
          id,
          kind: "insert",
          payload: { ...record.payload, id },
          userId: user.id,
          ...group,
        });
        for (const m of extra)
          marks.push({ ...m, id: crypto.randomUUID(), kind: "update", userId: user.id, ...group });
      }
      const outcome = await saveAllOrQueue(
        localStorage,
        records,
        marks,
        { many: insertMany, one: remote },
        navigator.onLine,
      );
      if (outcome.state === "erro") return { ...outcome, message: friendlyError(outcome) };
      return outcome;
    },
    [user.id],
  );
}

export const OUTCOME_MESSAGE = {
  salvo: "Salvo no servidor.",
  na_fila:
    "Sem conexão boa: guardado neste aparelho. Será enviado sozinho quando a internet melhorar, sem repetir o registro.",
} as const;

/** Indicador no topo: conexão, itens aguardando envio, erros e envio manual. */
export function SyncStatus() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const online = useOnline();
  const list = useQueue(user.id);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const pending = list.filter((o) => o.status === "pendente");
  // O que já foi enviado fica guardado um tempo para as listas, mas não aparece aqui.
  const shown = list.filter((o) => o.status !== "enviado");
  const errors = list.filter((o) => o.status === "erro");

  const sync = useCallback(
    async (manual = false) => {
      if (!navigator.onLine || readQueue(localStorage, user.id).every((o) => o.status === "erro"))
        return;
      setBusy(true);
      const r = await syncQueue(localStorage, user.id, remote, navigator.onLine, true);
      setBusy(false);
      if (r.sent) {
        toast.success(`${r.sent} registro(s) feito(s) sem conexão foram salvos no servidor.`);
        await qc.invalidateQueries();
      }
      if (r.failed)
        toast.error(
          `${r.failed} registro(s) não foram aplicados pelo servidor. Revise no indicador de sincronização.`,
        );
      if (manual && !r.sent && !r.failed && r.stoppedOffline)
        toast.message("Ainda sem conexão com o servidor.");
    },
    [user.id, qc],
  );

  useEffect(() => {
    if (online) void sync();
  }, [online, sync]);
  useEffect(() => {
    if (!pending.length) return;
    const t = setInterval(() => void sync(), 30_000);
    return () => clearInterval(t);
  }, [pending.length, sync]);

  if (online && shown.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${errors.length ? "border-destructive/40 bg-destructive/10 text-destructive" : !online ? "border-warn/50 bg-warn/10 text-warn" : "border-border bg-card text-muted-foreground"}`}
          aria-label="Sincronização"
        >
          {online ? <CloudUpload className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
          <span className="hidden sm:inline">
            {!online ? "Sem conexão" : busy ? "Enviando…" : "Aguardando envio"}
          </span>
          {shown.length > 0 && <span className="font-mono">{shown.length}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">
            {online ? "Conectado" : "Sem conexão com a internet"}
          </p>
          <p className="text-xs text-muted-foreground">
            Registros abaixo estão <b>só neste aparelho</b> até o servidor confirmar.
          </p>
        </div>
        <ul className="max-h-72 space-y-1 overflow-y-auto p-2 text-xs">
          {shown.length === 0 && (
            <li className="p-2 text-muted-foreground">Nada aguardando envio.</li>
          )}
          {shown.map((o, i) => (
            <li
              key={`${o.kind}-${o.id}-${o.createdAt}-${i}`}
              className={`rounded-lg p-2 ${o.status === "erro" ? "bg-destructive/5" : "bg-muted/50"}`}
            >
              <p className="font-semibold">{o.label}</p>
              <p className="text-muted-foreground">
                Registrado em{" "}
                {new Date(o.createdAt).toLocaleString("pt-BR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
                {o.attempts ? ` · ${o.attempts} tentativa(s)` : ""}
              </p>
              {o.status === "erro" && (
                <>
                  <p className="mt-1 text-destructive">
                    {o.stale ? "Não foi aplicado" : "Recusado pelo servidor"}: {o.error}
                  </p>
                  <div className="mt-1 flex gap-1">
                    {!o.stale && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => retry(localStorage, user.id, o)}
                      >
                        <RefreshCw className="mr-1 h-3 w-3" />
                        Tentar de novo
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        if (
                          o.stale ||
                          confirm(
                            "Descartar este registro feito sem conexão? Ele não foi salvo no servidor.",
                          )
                        )
                          discard(localStorage, user.id, o);
                      }}
                    >
                      <Trash2 className="mr-1 h-3 w-3" />
                      {o.stale ? "Entendi" : "Descartar"}
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        {pending.length > 0 && (
          <div className="border-t border-border p-2">
            <Button
              className="w-full"
              size="sm"
              disabled={!online || busy}
              onClick={() => void sync(true)}
            >
              {busy ? "Enviando…" : "Enviar agora"}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

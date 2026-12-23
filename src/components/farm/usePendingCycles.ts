/**
 * Diagnóstico, retorno ao cio e troca de baia registrados sem internet entram nos ciclos e nas
 * porcas, para saírem de "a fazer" e não serem lançados duas vezes. Usar como `select`.
 */
import { useCallback, useMemo } from "react";
import { useRouteContext } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { syncPending, useQueuedOps } from "@/components/farm/OfflineSync";
import { breedingsQuery, sowsQuery, type Breeding, type Sow } from "@/lib/farm";
import { applyPendingCycles, applyPendingUpdates, pendingCycleOps } from "@/lib/offline/pending";
import { readQueue } from "@/lib/offline/queue";

/** Para o `breedingsQuery`. */
export function useCycleSelect() {
  const updates = useQueuedOps("breedings");
  const diagnoses = useQueuedOps("pregnancy_diagnoses");
  const events = useQueuedOps("sow_events");
  const ops = useMemo(
    () =>
      [...updates, ...diagnoses, ...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [updates, diagnoses, events],
  );
  const readAt = useQueryClient().getQueryState(breedingsQuery.queryKey)?.dataUpdatedAt ?? 0;
  return useCallback((rows: Breeding[]) => applyPendingCycles(rows, ops, readAt), [ops, readAt]);
}

/** Para o `sowsQuery` (baia nova ainda não enviada). */
export function useSowSelect() {
  const ops = useQueuedOps("sows");
  const readAt = useQueryClient().getQueryState(sowsQuery.queryKey)?.dataUpdatedAt ?? 0;
  return useCallback((rows: Sow[]) => applyPendingUpdates(rows, ops, readAt), [ops, readAt]);
}

export const WAITING_SOW =
  "Há um lançamento desta porca aguardando internet. Espere enviar (indicador no topo) antes de registrar a cobertura.";

/**
 * Antes de registrar uma cobertura: envia o que falta desta porca (um retorno ao cio guardado,
 * se chegasse depois, fecharia o ciclo novo). Devolve false se algo continua só no aparelho.
 */
export function useSendBeforeBreeding() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const qc = useQueryClient();
  return useCallback(
    async (sowId: string) => {
      const waiting = () => pendingCycleOps(readQueue(localStorage, user.id), sowId).length > 0;
      if (!waiting()) return true;
      // Sem sinal, avisa na hora (a cobertura não pode ficar esperando a internet).
      if (!navigator.onLine) return false;
      const sent = await syncPending(user.id);
      if (sent.sent) void qc.invalidateQueries();
      return !waiting();
    },
    [user.id, qc],
  );
}

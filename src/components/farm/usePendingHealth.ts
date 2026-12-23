/**
 * Vacinas, remédios, mortes e marcações dos leitões registrados sem internet entram nas listas e
 * contas: o que já foi feito não é lançado duas vezes. Usar como `select` da consulta.
 */
import { useCallback } from "react";
import { useRouteContext } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { syncPending, useQueuedOps } from "@/components/farm/OfflineSync";
import {
  litterMedicationsOf,
  littersQuery,
  litterVaccinesOf,
  type Litter,
  type MedicationScheduleRecord,
  type Piglet,
  type VaccineScheduleRecord,
} from "@/lib/farm";
import {
  addPending,
  applyPendingLitterEvents,
  applyPendingPigletDeaths,
  applyPendingUpdates,
  asMedication,
  asVaccine,
  pendingRows,
} from "@/lib/offline/pending";
import { readQueue } from "@/lib/offline/queue";

/** `pick` é a escolha que a tela já fazia; precisa ser estável (função fora do componente). */
export function useVaccineSelect<T>(pick: (rows: VaccineScheduleRecord[]) => T) {
  const ops = useQueuedOps("vaccination_records");
  return useCallback(
    (rows: VaccineScheduleRecord[]) => pick(addPending(rows, pendingRows(ops).map(asVaccine))),
    [ops, pick],
  );
}

export function useMedicationSelect<T>(pick: (rows: MedicationScheduleRecord[]) => T) {
  const ops = useQueuedOps("medication_records");
  return useCallback(
    (rows: MedicationScheduleRecord[]) =>
      pick(addPending(rows, pendingRows(ops).map(asMedication))),
    [ops, pick],
  );
}

type LitterHealth = {
  vacs: ReturnType<typeof litterVaccinesOf>;
  meds: ReturnType<typeof litterMedicationsOf>;
};

/** Para o `litterHealthQuery` (aplicações em leitegadas, mais recente primeiro). */
export function useLitterHealthSelect() {
  const vacOps = useQueuedOps("vaccination_records");
  const medOps = useQueuedOps("medication_records");
  return useCallback(
    (d: LitterHealth): LitterHealth => ({
      vacs: [...d.vacs, ...litterVaccinesOf(pendingRows(vacOps).map(asVaccine))].sort((a, b) =>
        b.vaccination_date.localeCompare(a.vaccination_date),
      ),
      meds: [...d.meds, ...litterMedicationsOf(pendingRows(medOps).map(asMedication))].sort(
        (a, b) => b.administration_start.localeCompare(a.administration_start),
      ),
    }),
    [vacOps, medOps],
  );
}

/** Leitões identificados com ferro, castração e mortes que estão aguardando envio. */
export function usePigletSelect() {
  const ops = useQueuedOps("piglet_identifications");
  const events = useQueuedOps("litter_events");
  return useCallback(
    (rows: Piglet[]) => applyPendingPigletDeaths(applyPendingUpdates(rows, ops), events),
    [ops, events],
  );
}

/** Para o `littersQuery`: mortes, transferências e pesagens ainda não lidas do servidor já contam. */
export function useLitterSelect() {
  const events = useQueuedOps("litter_events");
  const readAt = useQueryClient().getQueryState(littersQuery.queryKey)?.dataUpdatedAt ?? 0;
  return useCallback(
    (rows: Litter[]) => applyPendingLitterEvents(rows, events, readAt),
    [events, readAt],
  );
}

export const WAITING_LITTER =
  "Há um lançamento desta leitegada aguardando internet. Espere enviar (indicador no topo) antes do desmame.";

/**
 * Antes do desmame: envia o que está guardado das leitegadas (e a situação das porcas, ex.:
 * "lactante" do parto), para a conta do servidor bater com a da tela. Devolve false se algo
 * continua só no aparelho.
 */
export function useSendBeforeWeaning() {
  const { user } = useRouteContext({ from: "/_authenticated" });
  const qc = useQueryClient();
  return useCallback(
    async (litterIds: string[], sowIds: string[] = []) => {
      const waiting = () =>
        readQueue(localStorage, user.id).some(
          (o) =>
            o.status === "pendente" &&
            ((o.table === "litter_events" && litterIds.includes(String(o.payload["litter_id"]))) ||
              (o.table === "sows" && sowIds.includes(o.id))),
        );
      if (!waiting()) return true;
      const sent = await syncPending(user.id);
      if (sent.sent) void qc.invalidateQueries();
      return !waiting();
    },
    [user.id, qc],
  );
}

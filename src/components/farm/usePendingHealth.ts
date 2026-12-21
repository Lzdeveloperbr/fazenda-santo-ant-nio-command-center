/**
 * Vacinas, remédios e marcações dos leitões registrados sem internet entram nas listas: o que
 * já foi feito sai de "a fazer" e não é lançado duas vezes. Usar como `select` da consulta.
 */
import { useCallback } from "react";
import { useQueuedOps } from "@/components/farm/OfflineSync";
import {
  litterMedicationsOf,
  litterVaccinesOf,
  type MedicationScheduleRecord,
  type Piglet,
  type VaccineScheduleRecord,
} from "@/lib/farm";
import {
  addPending,
  applyPendingUpdates,
  asMedication,
  asVaccine,
  pendingRows,
} from "@/lib/offline/pending";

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

/** Leitões identificados com as datas de ferro e castração que estão aguardando envio. */
export function usePigletSelect() {
  const ops = useQueuedOps("piglet_identifications");
  return useCallback((rows: Piglet[]) => applyPendingUpdates(rows, ops), [ops]);
}

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  allSowsQuery,
  batchSummaryQuery,
  breedingsQuery,
  financeQuery,
  healthFollowUpsQuery,
  healthProtocolsQuery,
  littersQuery,
  medicationLotsQuery,
  medicationScheduleQuery,
  medicationsQuery,
  tasksQuery,
  vaccineScheduleQuery,
  weaningSchedulesQuery,
  type MedicationScheduleRecord,
  type VaccineScheduleRecord,
} from "@/lib/farm";
import { useMedicationSelect, useVaccineSelect } from "@/components/farm/usePendingHealth";
import { useCycleSelect } from "@/components/farm/usePendingCycles";
import { farmSettingsQuery, DEFAULT_FARM_SETTINGS } from "@/lib/farm/farm-settings";
import { buildAgenda } from "@/lib/farm/agenda";
import { loadFailed } from "@/lib/load-state";

const allVaccines = (rows: VaccineScheduleRecord[]) => rows;
const allMedications = (rows: MedicationScheduleRecord[]) => rows;

/** Carrega todas as fontes da agenda e monta os itens do intervalo. */
export function useAgenda(from: string, to: string, today: string, enabled = true) {
  const o = { enabled };
  const sows = useQuery({ ...allSowsQuery, ...o }),
    breedings = useQuery({ ...breedingsQuery, select: useCycleSelect(), ...o }),
    litters = useQuery({ ...littersQuery, ...o });
  const tasks = useQuery({ ...tasksQuery, ...o }),
    finance = useQuery({ ...financeQuery, ...o }),
    lots = useQuery({ ...medicationLotsQuery, ...o }),
    meds = useQuery({ ...medicationsQuery, ...o });
  const protocols = useQuery({ ...healthProtocolsQuery, ...o, retry: false }),
    settings = useQuery({ ...farmSettingsQuery, ...o });
  const plans = useQuery({ ...weaningSchedulesQuery, ...o });
  // Mesmas leituras da conta das doses e do calendário automático (uma vez só por tela).
  // Com o que foi registrado sem internet (para não aparecer como ainda por fazer).
  const vacc = useQuery({ ...vaccineScheduleQuery, select: useVaccineSelect(allVaccines), ...o });
  const medr = useQuery({
    ...medicationScheduleQuery,
    select: useMedicationSelect(allMedications),
    ...o,
  });
  const hev = useQuery({ ...healthFollowUpsQuery, ...o });
  const batches = useQuery({ ...batchSummaryQuery, ...o });
  const all = [
    sows,
    breedings,
    litters,
    tasks,
    finance,
    lots,
    meds,
    settings,
    plans,
    vacc,
    medr,
    hev,
    batches,
  ];
  const items = useMemo(() => {
    const tag = new Map((sows.data ?? []).map((s) => [s.id, s.ear_tag]));
    const medName = new Map((meds.data ?? []).map((m) => [m.id, m.name]));
    return buildAgenda(
      {
        breedings: breedings.data ?? [],
        litters: litters.data ?? [],
        weaningPlans: plans.data ?? [],
        vaccinations: vacc.data ?? [],
        medications: medr.data ?? [],
        healthEvents: hev.data ?? [],
        tasks: tasks.data ?? [],
        finance: finance.data ?? [],
        medLots: (lots.data ?? []).map((l) => ({ ...l, quantity: Number(l.quantity) })),
        protocols: protocols.data ?? [],
        batches: batches.data ?? [],
        sowTag: (id) => tag.get(id) ?? "?",
        medName: (id) => medName.get(id) ?? "Medicamento",
      },
      settings.data ?? DEFAULT_FARM_SETTINGS,
      from,
      to,
      today,
    );
  }, [
    sows.data,
    breedings.data,
    litters.data,
    plans.data,
    vacc.data,
    medr.data,
    hev.data,
    tasks.data,
    finance.data,
    lots.data,
    meds.data,
    protocols.data,
    batches.data,
    settings.data,
    from,
    to,
    today,
  ]);
  return {
    items,
    loading: all.some((x) => x.isLoading),
    // Só sem dados nenhum: com a cópia do aparelho, a agenda continua aparecendo.
    failed: loadFailed(...all),
    queries: all,
  };
}

import { useQuery } from "@tanstack/react-query";
import {
  breedingsQuery,
  healthProtocolsQuery,
  litterHealthQuery,
  littersQuery,
  pensQuery,
  activePigletsQuery,
  sowMedicationsOf,
  sowMedicationsQuery,
  sowsQuery,
  sowVaccinationsOf,
  sowVaccinationsQuery,
  todayISO,
} from "@/lib/farm";
import {
  useLitterHealthSelect,
  useLitterSelect,
  useMedicationSelect,
  usePigletSelect,
  useVaccineSelect,
} from "@/components/farm/usePendingHealth";
import { useCycleSelect, useSowSelect } from "@/components/farm/usePendingCycles";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { autoSchedule, CARRY_DAYS, carryOver, isMaternityPen } from "@/lib/farm/auto-schedule";
import { suisengSchedule } from "@/lib/farm/suiseng";
import { dueDoses, withDueDoses } from "@/lib/farm/vaccine-doses";
import { doseRecordsQuery, recentDoseRecords } from "@/lib/farm/vaccine-doses-data";
import { loadFailed } from "@/lib/load-state";

/**
 * Dados do calendário automático e das doses de vacina, carregados uma vez e usados pelo
 * "O que fazer hoje", pelos manejos de cada setor e pela lista de próximas doses.
 */
export function useFarmSchedule() {
  const today = todayISO();
  // Diagnóstico, cio e troca de baia registrados sem internet já contam.
  const sows = useQuery({ ...sowsQuery, select: useSowSelect() });
  const cycles = useQuery({ ...breedingsQuery, select: useCycleSelect() });
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  // Com o que ainda está só no aparelho: o que foi feito sem internet sai de "a fazer".
  const sowVacs = useQuery({
    ...sowVaccinationsQuery,
    select: useVaccineSelect(sowVaccinationsOf),
    retry: false,
  });
  const sowMeds = useQuery({
    ...sowMedicationsQuery,
    select: useMedicationSelect(sowMedicationsOf),
    retry: false,
  });
  const health = useQuery({ ...litterHealthQuery, select: useLitterHealthSelect(), retry: false });
  const piglets = useQuery({ ...activePigletsQuery, select: usePigletSelect(), retry: false });
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const pens = useQuery({ ...pensQuery, retry: false });
  const doseRecs = useQuery({
    ...doseRecordsQuery,
    select: useVaccineSelect(recentDoseRecords),
    retry: 1,
  });
  const queries = [
    sows,
    cycles,
    litters,
    protos,
    sowVacs,
    sowMeds,
    health,
    piglets,
    settings,
    pens,
    doseRecs,
  ];
  const gest = settings.data?.gestation.gestationDays ?? 114;
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";

  /** Lembretes do calendário (janela em dias) e todas as doses pendentes, sem repetir. */
  const build = (ahead: number, back: number) => {
    const base = autoSchedule(cycles.data ?? [], litters.data ?? [], tag, today, ahead, back, {
      sows: sows.data ?? [],
      maternityPens: (pens.data ?? []).filter(isMaternityPen).map((p) => p.id),
      gestationDays: gest,
      weaningAgeDays: settings.data?.weaningAgeDays ?? 21,
      protocols: protos.data ?? [],
      sowVaccines: sowVacs.data ?? [],
      sowMeds: sowMeds.data ?? [],
      litterVaccines: health.data?.vacs ?? [],
      litterMeds: health.data?.meds ?? [],
      piglets: piglets.data ?? [],
    });
    const doses = doseRecs.data
      ? dueDoses({
          today,
          sows: sows.data ?? [],
          cycles: cycles.data ?? [],
          litters: litters.data ?? [],
          records: doseRecs.data,
          protocols: protos.data ?? [],
          gestationDays: gest,
          auto: base,
          suiseng: suisengSchedule(
            sows.data ?? [],
            cycles.data ?? [],
            sowVacs.data ?? [],
            litters.data ?? [],
            today,
          ),
        })
      : null;
    return { base, doses };
  };

  /**
   * Calendário como a tela inicial mostra: doses pendentes juntas e o que ficou sem fazer
   * passado para hoje (desmame: para a próxima quinta), até `ahead` dias à frente.
   */
  const calendar = (ahead: number) => {
    const { base, doses } = build(ahead, CARRY_DAYS);
    return carryOver(doses ? withDueDoses(base, doses, today, ahead, CARRY_DAYS) : base, today);
  };

  return {
    today,
    gest,
    sows,
    cycles,
    litters,
    protos,
    piglets,
    doseRecs,
    build,
    calendar,
    /** Todas as leituras do calendário, para o aviso com "Tentar de novo". */
    queries,
    /** Alguma leitura falhou e não há cópia no aparelho: lembretes ficariam incompletos. */
    failed: loadFailed(...queries),
    loading: queries.some((q) => q.isLoading),
  };
}

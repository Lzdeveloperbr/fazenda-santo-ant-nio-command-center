/**
 * Vacinas registradas (todas as categorias) para a conta das doses e a lista do dia.
 * Usa a mesma leitura da agenda (de 1000 em 1000 linhas, nada fica de fora) e olha só os
 * últimos dias: assim as vacinas não são baixadas duas vezes em cada tela.
 */
import { queryOptions } from "@tanstack/react-query";
import { todayISO, vaccineScheduleQuery, type VaccineScheduleRecord } from "@/lib/farm";
import { addDays } from "./gestation";

/** Dias para trás: cobre o ciclo atual, a série anterior (SUISENG) e reforços de 6 meses. */
export const DOSE_HISTORY_DAYS = 400;

/** Só as aplicações dos últimos DOSE_HISTORY_DAYS dias (a data de hoje fica fora da chave). */
export function recentDoseRecords(rows: VaccineScheduleRecord[], today = todayISO()) {
  const since = addDays(today, -DOSE_HISTORY_DAYS);
  return rows.filter((r) => r.vaccination_date >= since);
}

// Mesma chave-raiz das outras consultas de vacina: registrar uma vacina atualiza tudo.
// Sem a data do dia na chave: a cópia guardada no aparelho continua servindo no dia seguinte,
// sem internet (com a data na chave, cada dia novo começava sem nenhuma dose).
export const doseRecordsQuery = queryOptions({
  ...vaccineScheduleQuery,
  select: (rows: VaccineScheduleRecord[]) => recentDoseRecords(rows),
});

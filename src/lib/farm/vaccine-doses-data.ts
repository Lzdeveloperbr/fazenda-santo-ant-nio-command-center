/**
 * Vacinas registradas (todas as categorias) para a conta das doses e a lista do dia.
 * Lê de 1000 em 1000 linhas (limite do servidor por consulta), então nada fica de fora.
 */
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { todayISO } from "@/lib/farm";
import { addDays } from "./gestation";
import type { DoseRecord } from "./vaccine-doses";

const COLUMNS =
  "id, sow_id, litter_id, animal_scope, piglet_identifier, target_group, pen_id, vaccine_name, vaccination_date, next_due_date, notes";
const PAGE = 1000;
/** Dias para trás: cobre o ciclo atual, a série anterior (SUISENG) e reforços de 6 meses. */
export const DOSE_HISTORY_DAYS = 400;

async function readDoseRecords(since: string): Promise<(DoseRecord & { id: string })[]> {
  const out: (DoseRecord & { id: string })[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("vaccination_records")
      .select(COLUMNS)
      .gte("vaccination_date", since)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/** Mesma chave-raiz das outras consultas de vacina: registrar uma vacina atualiza tudo. */
// Sem a data do dia na chave: a cópia guardada no aparelho continua servindo no dia seguinte,
// sem internet (com a data na chave, cada dia novo começava sem nenhuma dose).
export const doseRecordsQuery = queryOptions({
  queryKey: ["vaccination_records", "doses"],
  queryFn: () => readDoseRecords(addDays(todayISO(), -DOSE_HISTORY_DAYS)),
  staleTime: 30_000,
});

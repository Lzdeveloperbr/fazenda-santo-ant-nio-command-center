/**
 * Carrega do banco o que a tela de Produtividade usa (entrada de `buildProductivity`,
 * `productionMap`, `parityProfile` e `herdExits`).
 *
 * Matrizes, saídas, coberturas e leitegadas vêm inteiras (ordem de parto, intervalo entre partos
 * e fêmeas no plantel precisam do histórico). As mortes de leitões só das semanas do mapa.
 * Lê de 1000 em 1000 linhas; qualquer falha vira erro com o nome do que não pôde ser lido.
 */
import { queryOptions } from "@tanstack/react-query";
import { addDays } from "./gestation";
import { dateWindow, readRows, splitMonitoring } from "./general-report-data";
import type { RMonitoring } from "./general-report";
import {
  mondayOf,
  type PBreeding,
  type PLitter,
  type PLitterEvent,
  type ProductivityInput,
  type PSow,
  type PSowEvent,
} from "./productivity";

/** Semanas para trás no mapa de produção. */
export const MAP_WEEKS_BACK = 12;
/** Semanas para frente no mapa de produção. */
export const MAP_WEEKS_AHEAD = 4;

export async function loadProductivityInput(today: string): Promise<ProductivityInput> {
  const mapFrom = addDays(mondayOf(today), -7 * MAP_WEEKS_BACK);
  const [sows, sowEvents, breedings, litters, litterEvents, monitoring] = await Promise.all([
    readRows<PSow>(
      "as matrizes",
      "sows",
      "id, ear_tag, status, archived_at, entry_date, created_at",
    ),
    readRows<PSowEvent>(
      "os lançamentos das matrizes",
      "sow_events",
      "id, sow_id, event_type, event_date",
    ),
    readRows<PBreeding>("as coberturas", "breedings", "id, sow_id, breeding_date, cycle_status"),
    readRows<PLitter>(
      "as leitegadas",
      "litters",
      "id, sow_id, breeding_id, farrowing_date, status, born_total, born_alive, stillborn, mummified, deaths, transfers_in, transfers_out, weaned, weaning_date",
    ),
    readRows<PLitterEvent>(
      "as mortes das leitegadas",
      "litter_events",
      "id, litter_id, event_type, event_date, quantity, note",
      (q) => dateWindow("event_date", mapFrom, today)(q).in("event_type", ["morte"]),
    ),
    readRows<RMonitoring & { notes: string | null; created_by: string | null; created_at: string }>(
      "as mortes no geral",
      "monitoring_records",
      "id, monitoring_date, monitoring_type, indicator, production_phase, animals_observed, animals_affected, deaths, notes, created_by, created_at",
      (q) => dateWindow("monitoring_date", mapFrom, today)(q).in("indicator", ["mortalidade"]),
    ),
  ]);
  return {
    sows,
    sowEvents,
    breedings,
    litters,
    litterEvents,
    generalDeaths: splitMonitoring(monitoring).generalDeaths,
  };
}

export const productivityDataQuery = (today: string) =>
  queryOptions({
    // Sem a data na chave: a cópia do aparelho continua valendo no dia seguinte, sem internet.
    queryKey: ["produtividade", "dados"],
    queryFn: () => loadProductivityInput(today),
    staleTime: 60_000,
  });

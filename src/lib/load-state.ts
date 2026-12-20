/**
 * Estado das leituras do banco para as telas.
 *
 * Com internet fraca, a primeira leitura de uma tela pode falhar (ou ficar parada sem sinal)
 * sem que exista cópia no aparelho. Nesse caso a tela não tem dados: não pode dizer
 * "nenhum registro" nem mostrar zeros, porque isso parece que a granja está vazia
 * (e leva a cadastrar tudo de novo).
 */
import { isMissingSchema } from "./errors";

export type LoadState = { isError: boolean; data: unknown; error?: unknown; fetchStatus?: string };

/**
 * Sem dados para mostrar: a leitura falhou ou está parada sem internet, e não há cópia no
 * aparelho. Tabela que ainda não existe no banco não conta: isso não passa tentando de novo,
 * e cada tela já avisa da atualização do banco do seu jeito.
 */
export function blockedLoad(q: LoadState): boolean {
  if (q.data !== undefined) return false;
  if (q.fetchStatus === "paused") return true;
  return q.isError && !isMissingSchema(q.error as Parameters<typeof isMissingSchema>[0]);
}

/** Alguma leitura essencial da tela ficou sem dados (ver `blockedLoad`). */
export function loadFailed(...queries: LoadState[]): boolean {
  return queries.some(blockedLoad);
}

/** Valor de um número da tela: "…" enquanto a primeira leitura não chega, nunca um 0 inventado. */
export function shownNumber<T>(loading: boolean, value: T): T | "…" {
  return loading ? "…" : value;
}

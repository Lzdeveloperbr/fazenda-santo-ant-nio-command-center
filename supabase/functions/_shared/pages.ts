// Leitura em páginas, usada pelo app e pelas funções do servidor (resumo do WhatsApp, agenda).
// O servidor do banco devolve no máximo 1000 linhas por pedido, mesmo quando a consulta pede
// mais (.limit(5000) volta com 1000). Sem paginar, uma granja com muitos registros perderia
// linhas em silêncio: listas incompletas e números errados.

/** Linhas por pedido (o teto do servidor). */
export const PAGE_SIZE = 1000;

export type PageError = { message: string; code?: string };
type Page = PromiseLike<{ data: unknown; error: PageError | null }>;

/** Tabela ausente no banco: o módulo ainda não foi instalado, então não há o que ler. */
export const isMissingTable = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205";

/** Erro com o código do banco preservado (as telas usam o código para decidir o aviso). */
function dbError(e: PageError) {
  return Object.assign(new Error(e.message), { code: e.code });
}

/**
 * Todas as linhas de uma consulta, de 1000 em 1000.
 * `page(from, to)` monta a consulta de novo a cada chamada, já ordenada por colunas que
 * terminam numa única (como o id, para a ordem não mudar entre páginas), e devolve
 * `.range(from, to)`. `max` limita o total quando a tela só precisa das mais recentes.
 */
export async function readAll<T>(
  page: (from: number, to: number) => Page,
  max = Number.POSITIVE_INFINITY,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += PAGE_SIZE) {
    const to = Math.min(from + PAGE_SIZE, max) - 1;
    const { data, error } = await page(from, to);
    if (error) throw dbError(error);
    const rows = Array.isArray(data) ? (data as T[]) : [];
    out.push(...rows);
    if (rows.length < to - from + 1) break;
  }
  return out;
}

/** Igual a `readAll`, mas tabela que ainda não existe no banco vira lista vazia. */
export async function readAllOrEmpty<T>(
  page: (from: number, to: number) => Page,
  max?: number,
): Promise<T[]> {
  try {
    return await readAll<T>(page, max);
  } catch (e) {
    if (isMissingTable(e as { code?: string })) return [];
    throw e;
  }
}

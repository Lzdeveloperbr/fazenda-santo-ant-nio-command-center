export type ChartKit = typeof import("./recharts-kit");

let loaded: ChartKit | null = null;
let loading: Promise<ChartKit> | null = null;

/** A biblioteca de gráficos, se já foi baixada nesta abertura do app. */
export function loadedChartKit(): ChartKit | null {
  return loaded;
}

/**
 * Baixa a biblioteca de gráficos uma vez só. A cópia sem internet chama isto em segundo plano
 * para o gráfico abrir depois mesmo sem sinal; se falhar, a próxima chamada tenta de novo.
 */
export function loadChartKit(): Promise<ChartKit> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import("./recharts-kit").then(
    (kit) => (loaded = kit),
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

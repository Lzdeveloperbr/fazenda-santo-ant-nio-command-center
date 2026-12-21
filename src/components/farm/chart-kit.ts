import { toast } from "sonner";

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

/** Evento que pede a todos os gráficos da tela para desenhar já (antes de imprimir). */
export const SHOW_ALL_CHARTS = "fsa:mostrar-graficos";

let preparing = false;

/**
 * Imprime a tela com os gráficos desenhados: baixa a biblioteca se faltar, pede a todos os
 * gráficos visíveis para desenhar e espera por eles (no máximo 3 s) e pela animação das barras.
 * Sem internet, imprime assim mesmo, só sem os gráficos que não baixaram.
 */
export async function printWithCharts(): Promise<void> {
  if (preparing) return;
  preparing = true;
  try {
    const pending = () =>
      [...document.querySelectorAll<HTMLElement>("[data-lazy-chart]")].filter(
        (el) =>
          el.getClientRects().length > 0 &&
          el.dataset["lazyChart"] !== "falhou" &&
          !el.querySelector(".recharts-surface"),
      );
    const drawNow = pending().length > 0;
    const notice = drawNow ? toast.loading("Preparando os gráficos para imprimir…") : null;
    try {
      await loadChartKit();
    } catch {
      /* sem internet: segue para a impressão */
    }
    window.dispatchEvent(new Event(SHOW_ALL_CHARTS));
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && pending().length) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Gráfico que acabou de aparecer ainda está "crescendo" as barras: espera terminar.
    if (drawNow) await new Promise((resolve) => setTimeout(resolve, 1600));
    if (notice !== null) toast.dismiss(notice);
    window.print();
  } finally {
    preparing = false;
  }
}

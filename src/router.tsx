import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { isNetworkError } from "./lib/errors";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Dados ficam guardados (e no aparelho) para funcionar sem internet.
        gcTime: 7 * 24 * 60 * 60 * 1000,
        staleTime: 30_000,
        // Leitura que caiu por falta de rede já é repetida 3 vezes pelo cliente do banco
        // (1 s, 2 s e 4 s). Repetir de novo por cima deixava a tela em "Carregando" por quase
        // meio minuto com sinal fraco, antes de mostrar o aviso com "Tentar de novo".
        retry: (count, error) =>
          (typeof navigator === "undefined" || navigator.onLine) &&
          count < 2 &&
          !isNetworkError(error),
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};

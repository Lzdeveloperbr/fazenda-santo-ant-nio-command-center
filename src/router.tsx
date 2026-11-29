import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Dados ficam guardados (e no aparelho) para funcionar sem internet.
        gcTime: 7 * 24 * 60 * 60 * 1000,
        staleTime: 30_000,
        retry: (count) => (typeof navigator === "undefined" || navigator.onLine) && count < 2,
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

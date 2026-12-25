import { useEffect, useRef } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useRouter, type AnyRoute } from "@tanstack/react-router";
import {
  allSowsQuery,
  boarsQuery,
  breedingsQuery,
  diagnosesQuery,
  farmQuery,
  favoritesQuery,
  financeQuery,
  healthProtocolsQuery,
  litterEventsQuery,
  littersQuery,
  pensQuery,
  pigletsQuery,
  activePigletsQuery,
  deadPigletsQuery,
  profilesQuery,
  sowEventsQuery,
  sowsQuery,
  sowVaccinationsQuery,
  sowWeighingsQuery,
  tasksQuery,
  feedProductsQuery,
  stockItemsQuery,
  medicationsQuery,
  semenBatchesQuery,
  heatDetectionsQuery,
  gestationEventsQuery,
  sowConditionQuery,
  batchEventsQuery,
  batchSummaryQuery,
  penDiaryQuery,
  pigletDeathsQuery,
  recentFeedMovementsQuery,
  weaningSchedulesQuery,
  healthFollowUpsQuery,
  litterHealthQuery,
  medicationLotsQuery,
  medicationScheduleQuery,
  vaccineScheduleQuery,
  inventoryQuery,
  issueReportsQuery,
  productionBatchesQuery,
  shiftHandoversQuery,
  feedPlansQuery,
  feedMillQuery,
} from "@/lib/farm";
import { cornPriceQuery } from "@/lib/farm/corn-price-query";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { restoreCache, saveCache } from "@/lib/offline/persist";
import { isNetworkError } from "@/lib/errors";
import { loadChartKit } from "@/components/farm/chart-kit";

const WARM_KEY = "fsa-offline-warm";
const WARM_EVERY = 30 * 60_000;
// A lista completa de leitões cresce a cada parto (vários MB depois de anos): para a cópia sem
// internet, uma vez por dia basta. As telas de manejo usam a lista só dos vivos.
const ALL_PIGLETS_EVERY = 24 * 60 * 60_000;

/**
 * Baixa os dados principais para estarem no aparelho mesmo nas telas ainda não abertas.
 * Devolve false se parou por falta de rede.
 */
async function warmData(qc: QueryClient): Promise<boolean> {
  const list = [
    sowsQuery,
    allSowsQuery,
    breedingsQuery,
    littersQuery,
    litterEventsQuery,
    sowEventsQuery,
    tasksQuery,
    profilesQuery,
    pensQuery,
    boarsQuery,
    diagnosesQuery,
    activePigletsQuery,
    deadPigletsQuery,
    pigletsQuery,
    healthProtocolsQuery,
    sowVaccinationsQuery,
    sowWeighingsQuery,
    farmQuery,
    favoritesQuery,
    financeQuery,
    feedProductsQuery,
    stockItemsQuery,
    medicationsQuery,
    semenBatchesQuery,
    heatDetectionsQuery,
    gestationEventsQuery,
    sowConditionQuery,
    farmSettingsQuery,
    // Telas do galpão: desmame, mortalidade e baias (que salvam registros sem internet).
    weaningSchedulesQuery,
    pigletDeathsQuery,
    batchSummaryQuery,
    batchEventsQuery,
    penDiaryQuery,
    recentFeedMovementsQuery,
    feedPlansQuery,
    feedMillQuery,
    cornPriceQuery,
    // "O que fazer hoje" e a agenda, mesmo sem ter aberto antes.
    vaccineScheduleQuery,
    medicationScheduleQuery,
    litterHealthQuery,
    medicationLotsQuery,
    healthFollowUpsQuery,
    // Lotes, mutirão e passagem de turno.
    productionBatchesQuery,
    inventoryQuery,
    shiftHandoversQuery,
    issueReportsQuery,
  ];
  // Uma por vez, para não pesar no celular; tabela que ainda não existe no banco é só pulada.
  // Na primeira falha de rede para: com sinal fraco, insistir em todas as leituras só gasta
  // dados e faz as telas abertas voltarem para "Carregando" a cada nova tentativa.
  const allPigletsAt = qc.getQueryState(pigletsQuery.queryKey)?.dataUpdatedAt ?? 0;
  for (const q of list) {
    if (!navigator.onLine) return false;
    if (q === pigletsQuery && Date.now() - allPigletsAt < ALL_PIGLETS_EVERY) continue;
    try {
      await qc.prefetchQuery(q as never);
    } catch {
      /* segue */
    }
    const state = qc.getQueryState((q as { queryKey: QueryKey }).queryKey);
    if (state?.status === "error" && isNetworkError(state.error)) return false;
  }
  return true;
}

/**
 * Funcionamento sem internet:
 * - ao abrir, recoloca na tela a última cópia dos dados deste usuário;
 * - a cada mudança, guarda a cópia de novo (sem dados de gestão sensíveis), também quando o
 *   app vai para o fundo ou é fechado;
 * - com internet, de tempos em tempos, baixa os dados e as telas principais para o aparelho.
 */
export function OfflineData({
  userId,
  paths,
  onRestored,
}: {
  userId: string;
  paths: string[];
  /** Avisa que a cópia do aparelho já foi procurada (e recolocada, se havia). */
  onRestored?: (checked: boolean) => void;
}) {
  const qc = useQueryClient();
  const router = useRouter();
  const restored = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let firstChange = 0;
    const save = () => {
      clearTimeout(timer);
      timer = undefined;
      firstChange = 0;
      void saveCache(qc, userId);
    };
    void restoreCache(qc, userId).finally(() => {
      if (cancelled) return;
      restored.current = true;
      onRestored?.(true);
      const unsub = qc.getQueryCache().subscribe(() => {
        // Grava quando as leituras param (2,5 s), mas nunca espera mais de 10 s: com dados
        // chegando sem parar, a cópia ficava sem ser gravada.
        const now = Date.now();
        if (!firstChange) firstChange = now;
        clearTimeout(timer);
        timer = setTimeout(save, Math.max(0, Math.min(2500, firstChange + 10_000 - now)));
      });
      // Celular trocou de app ou fechou logo depois de abrir a tela: grava antes de sair.
      const flush = () => {
        if (timer && document.visibilityState === "hidden") save();
      };
      const leave = () => {
        if (timer) save();
      };
      document.addEventListener("visibilitychange", flush);
      window.addEventListener("pagehide", leave);
      cleanup = () => {
        unsub();
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", flush);
        window.removeEventListener("pagehide", leave);
      };
    });
    let cleanup = () => {};
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [qc, userId, onRestored]);

  useEffect(() => {
    const warm = async () => {
      if (!navigator.onLine || !restored.current) return;
      const key = `${WARM_KEY}:${userId}`;
      const last = Number(localStorage.getItem(key) || 0);
      if (Date.now() - last < WARM_EVERY) return;
      localStorage.setItem(key, String(Date.now()));
      // Telas: baixa o código de cada página e pede ao service worker para guardar as páginas.
      for (const to of paths) {
        try {
          await router.preloadRoute({ to } as never);
        } catch {
          /* segue */
        }
      }
      // Código das telas que não estão no menu, como a ficha da matriz aberta pelo QR do
      // cartão: sem isso, ela não abria sem internet ("Esta tela não carregou").
      for (const route of Object.values(router.routesById) as AnyRoute[]) {
        try {
          await router.loadRouteChunk(route);
        } catch {
          /* segue */
        }
      }
      // Biblioteca de gráficos (só baixa quando o gráfico aparece): guarda para abrir sem sinal.
      await loadChartKit().catch(() => undefined);
      // Inclui os arquivos já carregados antes do service worker assumir (primeira visita).
      const assets = performance
        .getEntriesByType("resource")
        .map((e) => e.name)
        .filter((u) => u.startsWith(`${location.origin}/assets/`));
      const sw =
        navigator.serviceWorker?.controller ?? (await navigator.serviceWorker?.ready)?.active;
      sw?.postMessage({ type: "WARM", urls: paths, assets });
      // Parou por falta de rede: tenta de novo quando o sinal voltar ou na próxima abertura.
      if (!(await warmData(qc))) localStorage.removeItem(key);
      await saveCache(qc, userId);
    };
    const idle = (cb: () => void) =>
      "requestIdleCallback" in window
        ? (
            window as unknown as { requestIdleCallback: (f: () => void) => number }
          ).requestIdleCallback(cb)
        : setTimeout(cb, 3000);
    const start = setTimeout(() => idle(() => void warm()), 4000);
    const onOnline = () => idle(() => void warm());
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(start);
      window.removeEventListener("online", onOnline);
    };
  }, [qc, router, userId, paths]);

  return null;
}

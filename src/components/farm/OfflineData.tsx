import { useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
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
} from "@/lib/farm";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { restoreCache, saveCache } from "@/lib/offline/persist";

const WARM_KEY = "fsa-offline-warm";
const WARM_EVERY = 30 * 60_000;

/** Baixa os dados principais para estarem no aparelho mesmo nas telas ainda não abertas. */
async function warmData(qc: QueryClient) {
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
    farmSettingsQuery,
  ];
  // Uma por vez, para não pesar no celular; tabela que ainda não existe no banco é só pulada.
  for (const q of list) {
    if (!navigator.onLine) return;
    try {
      await qc.prefetchQuery(q as never);
    } catch {
      /* segue */
    }
  }
}

/**
 * Funcionamento sem internet:
 * - ao abrir, recoloca na tela a última cópia dos dados deste usuário;
 * - a cada mudança, guarda a cópia de novo (sem dados de gestão sensíveis);
 * - com internet, de tempos em tempos, baixa os dados e as telas principais para o aparelho.
 */
export function OfflineData({ userId, paths }: { userId: string; paths: string[] }) {
  const qc = useQueryClient();
  const router = useRouter();
  const restored = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void restoreCache(qc, userId).finally(() => {
      if (cancelled) return;
      restored.current = true;
      const unsub = qc.getQueryCache().subscribe(() => {
        clearTimeout(timer);
        timer = setTimeout(() => void saveCache(qc, userId), 2500);
      });
      cleanup = () => {
        unsub();
        clearTimeout(timer);
      };
    });
    let cleanup = () => {};
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [qc, userId]);

  useEffect(() => {
    const warm = async () => {
      if (!navigator.onLine || !restored.current) return;
      const last = Number(localStorage.getItem(`${WARM_KEY}:${userId}`) || 0);
      if (Date.now() - last < WARM_EVERY) return;
      localStorage.setItem(`${WARM_KEY}:${userId}`, String(Date.now()));
      // Telas: baixa o código de cada página e pede ao service worker para guardar as páginas.
      for (const to of paths) {
        try {
          await router.preloadRoute({ to } as never);
        } catch {
          /* segue */
        }
      }
      // Inclui os arquivos já carregados antes do service worker assumir (primeira visita).
      const assets = performance
        .getEntriesByType("resource")
        .map((e) => e.name)
        .filter((u) => u.startsWith(`${location.origin}/assets/`));
      const sw =
        navigator.serviceWorker?.controller ?? (await navigator.serviceWorker?.ready)?.active;
      sw?.postMessage({ type: "WARM", urls: paths, assets });
      await warmData(qc);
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

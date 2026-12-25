import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePendingQueue } from "@/components/farm/OfflineSync";
import { feedMillQuery } from "@/lib/farm";
import { cornPriceQuery } from "@/lib/farm/corn-price-query";
import {
  farmPrice,
  MILL_RECORD,
  millDays,
  millEntry,
  type MillEntry,
  type MillRow,
} from "@/lib/farm/feed-mill";
import type { MillPrice } from "@/lib/farm/feed-mill-report";
import { addPending, pendingRows } from "@/lib/offline/pending";

/** Folha do milho (com o que ainda está só no aparelho) e o preço usado nas contas. */
export function useMillSheet() {
  const records = useQuery(feedMillQuery);
  const price = useQuery(cornPriceQuery);
  const queue = usePendingQueue("monitoring_records");
  const sheet = useMemo(() => {
    const queued = queue.filter((o) => o.payload["indicator"] === MILL_RECORD.indicator);
    // Lançamentos que ainda estão só neste aparelho já entram na folha.
    const rows = addPending(
      (records.data ?? []) as MillRow[],
      pendingRows(queued) as unknown as MillRow[],
    );
    const entries = rows.map(millEntry).filter((e): e is MillEntry => e !== null);
    return {
      days: millDays(entries),
      paid: farmPrice(entries),
      waiting: queued.filter((o) => o.status !== "enviado"),
    };
  }, [records.data, queue]);
  // O preço da granja, se informado; senão o do dia.
  const { paid } = sheet;
  const auto = price.data;
  const used = useMemo<MillPrice | null>(
    () =>
      paid
        ? { value: paid.price, date: paid.date, source: "granja" }
        : auto
          ? { value: auto.price, date: auto.date, source: "cepea" }
          : null,
    [paid, auto],
  );
  return { records, price, used, ...sheet };
}

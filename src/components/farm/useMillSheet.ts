import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { OUTCOME_MESSAGE, useOfflineSave, usePendingQueue } from "@/components/farm/OfflineSync";
import { friendlyError } from "@/lib/errors";
import { feedMillQuery } from "@/lib/farm";
import { cornPriceQuery } from "@/lib/farm/corn-price-query";
import {
  activeEntries,
  farmPrice,
  MILL_RECORD,
  millDays,
  millEntry,
  type MillEntry,
  type MillRow,
  type millRecord,
} from "@/lib/farm/feed-mill";
import type { MillPrice } from "@/lib/farm/feed-mill-report";
import { addPending, pendingRows } from "@/lib/offline/pending";

/** Lançamentos do milho (com o que ainda está só no aparelho), sem os apagados. */
export function useMillEntries() {
  const records = useQuery(feedMillQuery);
  const queue = usePendingQueue("monitoring_records");
  const sheet = useMemo(() => {
    const queued = queue.filter((o) => o.payload["indicator"] === MILL_RECORD.indicator);
    // Lançamentos que ainda estão só neste aparelho já entram na folha.
    const rows = addPending(
      (records.data ?? []) as MillRow[],
      pendingRows(queued) as unknown as MillRow[],
    );
    const entries = activeEntries(rows.map(millEntry).filter((e): e is MillEntry => e !== null));
    return {
      entries,
      days: millDays(entries),
      paid: farmPrice(entries),
      waiting: queued.filter((o) => o.status !== "enviado"),
    };
  }, [records.data, queue]);
  return { records, ...sheet };
}

/** Folha do milho e o preço usado nas contas. */
export function useMillSheet() {
  const sheet = useMillEntries();
  const price = useQuery(cornPriceQuery);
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
  return { price, used, ...sheet };
}

/** Salva um lançamento do milho (ou guarda no aparelho sem internet). */
export function useSaveMill() {
  const save = useOfflineSave();
  const qc = useQueryClient();
  return async (record: ReturnType<typeof millRecord>, label: string, done: string) => {
    const out = await save("monitoring_records", record, label, "insert", undefined, {
      refresh: false,
    });
    if (out.state === "erro") {
      toast.error(friendlyError(out));
      return false;
    }
    if (out.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
    else {
      toast.success(done);
      await qc.invalidateQueries({ queryKey: ["monitoring_records"] });
    }
    return true;
  };
}

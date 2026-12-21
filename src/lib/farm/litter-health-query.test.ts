import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => ({
  vaccination_records: [] as Record<string, unknown>[],
  medication_records: [] as Record<string, unknown>[],
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: keyof typeof rows) => {
    const q = {
      select: () => q,
      order: () => q,
      range: async () => ({ data: [...rows[table]], error: null }),
    };
    return q;
  };
  return { supabase: { from: query } };
});

import { litterHealthQuery, medicationScheduleQuery } from "@/lib/farm";

describe("aplicações em leitegadas depois de registrar um remédio", () => {
  it("traz o remédio novo mesmo invalidando as vacinas antes dos remédios", async () => {
    const client = new QueryClient();
    const stop = [
      new QueryObserver(client, litterHealthQuery),
      // Outra tela (sino de lembretes) com os remédios abertos, como no app.
      new QueryObserver(client, medicationScheduleQuery),
    ].map((o) => o.subscribe(() => {}));
    await vi.waitFor(() =>
      expect(client.getQueryData(litterHealthQuery.queryKey)).toEqual({ vacs: [], meds: [] }),
    );
    rows.medication_records.push({
      id: "m1",
      litter_id: "l1",
      product_name: "Ferron",
      administration_start: "2026-01-05",
      animal_scope: "leitegada",
    });
    // Mesma ordem das telas: vacinas e depois remédios.
    await Promise.all([
      client.invalidateQueries({ queryKey: ["vaccination_records"] }),
      client.invalidateQueries({ queryKey: ["medication_records"] }),
    ]);
    expect(client.getQueryData(litterHealthQuery.queryKey)?.meds).toEqual([
      { litter_id: "l1", product_name: "Ferron", administration_start: "2026-01-05" },
    ]);
    stop.forEach((s) => s());
  });
});

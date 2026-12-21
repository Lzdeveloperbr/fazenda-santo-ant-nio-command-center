import { describe, expect, it, vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const { changedLitters } = await import("@/lib/farm");

const litter = (id: string, deaths: number) => ({
  id,
  status: "maternidade",
  born_alive: 12,
  deaths,
  transfers_in: 0,
  transfers_out: 0,
});
const client = (fresh: unknown[]) => ({ fetchQuery: async () => fresh }) as unknown as QueryClient;

describe("contagem antes do desmame", () => {
  it("só acusa a leitegada cuja conta no servidor é diferente da tela", async () => {
    const qc = client([litter("a", 1), litter("b", 0)]);
    expect(
      await changedLitters(qc, [
        { id: "a", live: 11 },
        { id: "b", live: 12 },
      ]),
    ).toEqual([]);
    expect(await changedLitters(qc, [{ id: "a", live: 10 }])).toHaveLength(1);
    expect(await changedLitters(qc, [{ id: "c", live: 12 }])).toHaveLength(1);
  });
});

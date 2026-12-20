import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { chunk, fetchPages, reportWindow, splitMonitoring } from "./general-report-data";

describe("carregamento do relatório geral", () => {
  it("lê todas as páginas de 1000 em 1000", async () => {
    const all = Array.from({ length: 2500 }, (_, i) => ({ id: i }));
    const calls: [number, number][] = [];
    const rows = await fetchPages<{ id: number }>("teste", async (a, b) => {
      calls.push([a, b]);
      return { data: all.slice(a, b + 1), error: null };
    });
    expect(rows).toHaveLength(2500);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("página cheia no fim pede mais uma e para na vazia", async () => {
    const rows = await fetchPages<number>(
      "teste",
      async (a) => ({ data: a === 0 ? [1, 2] : [], error: null }),
      2,
    );
    expect(rows).toEqual([1, 2]);
  });

  it("erro do banco não vira relatório pela metade: diz o que faltou", async () => {
    await expect(
      fetchPages("as leitegadas", async () => ({ data: null, error: { message: "sem permissão", code: "42501" } })),
    ).rejects.toThrow("Não foi possível ler as leitegadas: sem permissão");
  });

  it("sem internet, diz isso em vez do erro técnico do navegador", async () => {
    await expect(
      fetchPages("as matrizes", async () => ({ data: null, error: { message: "TypeError: Failed to fetch", code: "" } })),
    ).rejects.toThrow("Não foi possível ler as matrizes: sem conexão com a internet");
  });

  it("tabela que não existe no banco (módulo não instalado) conta como vazia", async () => {
    const rows = await fetchPages("os lotes", async () => ({
      data: null,
      error: { message: "relation does not exist", code: "PGRST205" },
    }));
    expect(rows).toEqual([]);
  });

  it("datas: período anterior, programação e carência", () => {
    expect(reportWindow("2026-12-07", "2026-12-13", "2026-12-13")).toEqual({
      since: "2026-11-30",
      until: "2026-12-13",
      today: "2026-12-13",
      weekEnd: "2026-12-19",
      breedingsSince: "2026-06-23",
      withdrawalSince: "2025-11-08",
    });
  });

  it("separa as mortes lançadas no geral dos outros monitoramentos", () => {
    const base = {
      animals_observed: 0,
      animals_affected: 0,
      created_by: "u1",
      created_at: "2026-12-10T10:00:00Z",
    };
    const { generalDeaths, monitoring } = splitMonitoring([
      { ...base, id: "a", monitoring_date: "2026-12-10", monitoring_type: "sanitario", indicator: "mortalidade", production_phase: "Maternidade", deaths: 2, notes: "Motivo: Esmagamento\nbaia 3" },
      // Mesmo tipo, mas sem morte: é monitoramento comum.
      { ...base, id: "b", monitoring_date: "2026-12-10", monitoring_type: "sanitario", indicator: "mortalidade", production_phase: "Maternidade", deaths: 0, notes: null },
      { ...base, id: "c", monitoring_date: "2026-12-11", monitoring_type: "clinico", indicator: "diarreia", production_phase: "Creche", deaths: 1, notes: null },
    ]);
    expect(generalDeaths).toEqual([
      { id: "a", death_date: "2026-12-10", quantity: 2, cause: "Esmagamento", notes: "baia 3", created_by: "u1", created_at: "2026-12-10T10:00:00Z" },
    ]);
    expect(monitoring.map((m) => m.id)).toEqual(["b", "c"]);
  });

  it("divide listas grandes em pedaços", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 3)).toEqual([]);
  });
});

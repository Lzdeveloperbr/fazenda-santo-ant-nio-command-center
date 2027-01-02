import { describe, expect, it } from "vitest";
import {
  cornCost,
  farmPrice,
  lastDayWithCorn,
  millChanges,
  millDays,
  millEntry,
  millRecord,
  millTotals,
  monthRange,
  monthWeeks,
  shiftMonth,
  weekRange,
  type MillEntry,
} from "./feed-mill";

const entry = (e: Partial<MillEntry> & { date: string; at: string }): MillEntry => ({
  id: e.at,
  kg: {},
  ...e,
});

describe("folha da fábrica de ração", () => {
  it("grava e lê um lançamento, com o tipo que a Sanidade não mostra", () => {
    const record = millRecord({
      date: "2026-12-02",
      at: "2026-12-02T10:00:00.000Z",
      kg: { gestacao: 600, lactacao: 450.5 },
      obs: "milho novo",
    });
    expect(record.indicator).toBe("fabrica_racao_milho");
    expect(record.monitoring_type).toBe("sanitario");
    expect(millEntry({ id: "a", ...record })).toEqual({
      id: "a",
      date: "2026-12-02",
      at: "2026-12-02T10:00:00.000Z",
      kg: { gestacao: 600, lactacao: 450.5 },
      obs: "milho novo",
    });
  });

  it("ignora linha que não é da folha ou com valor impossível", () => {
    const row = { id: "x", monitoring_date: "2026-12-02" };
    expect(millEntry({ ...row, notes: "Motivo: esmagamento" })).toBeNull();
    expect(millEntry({ ...row, notes: null })).toBeNull();
    expect(
      millEntry({ ...row, notes: '{"v":1,"em":"e","milho":{"gado":-5,"outros":1e9,"pre200":10}}' })
        ?.kg,
    ).toEqual({ pre200: 10 });
  });

  it("vale o último digitado de cada ração; corrigir uma não mexe nas outras", () => {
    const days = millDays([
      // Chegou depois (sem internet), mas foi digitado antes da correção.
      entry({ date: "2026-12-02", at: "2026-12-02T11:00", kg: { gestacao: 500 } }),
      entry({ date: "2026-12-02", at: "2026-12-02T10:00", kg: { gestacao: 900, lactacao: 300 } }),
      entry({ date: "2026-12-02", at: "2026-12-02T12:00", kg: { pre400: 200 }, obs: "ok" }),
    ]);
    expect(days.get("2026-12-02")).toEqual({
      date: "2026-12-02",
      kg: { gestacao: 500, lactacao: 300, pre400: 200 },
      obs: "ok",
      total: 1000,
    });
  });

  it("apagar os valores tira o dia da folha, sem apagar nada do banco", () => {
    const first = entry({ date: "2026-12-03", at: "1", kg: { terminacao: 400 } });
    const before = millDays([first]).get("2026-12-03");
    const changes = millChanges(before, {});
    expect(changes).toEqual({ terminacao: 0 });
    expect(millDays([first, entry({ date: "2026-12-03", at: "2", kg: changes })]).size).toBe(0);
    expect(millChanges(before, { terminacao: 400 })).toEqual({});
  });

  it("soma por ração no período", () => {
    const days = millDays([
      entry({ date: "2026-11-30", at: "1", kg: { gestacao: 100 } }),
      entry({ date: "2026-12-01", at: "2", kg: { gestacao: 0.1, crescimento: 0.2 } }),
      entry({ date: "2026-12-07", at: "3", kg: { gestacao: 0.2 } }),
    ]);
    expect(millTotals(days, "2026-12-01", "2026-12-07")).toEqual({
      kg: { gestacao: 0.3, crescimento: 0.2 },
      total: 0.5,
    });
  });

  it("semanas de segunda a domingo, cortadas no mês", () => {
    expect(weekRange("2026-12-25")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(weekRange("2026-12-27")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(monthWeeks("2026-12")).toEqual([
      { from: "2026-12-01", to: "2026-12-06" },
      { from: "2026-12-07", to: "2026-12-13" },
      { from: "2026-12-14", to: "2026-12-20" },
      { from: "2026-12-21", to: "2026-12-27" },
      { from: "2026-12-28", to: "2026-12-31" },
    ]);
    expect(monthRange("2028-02").to).toBe("2028-02-29");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
  });

  it("custo pela saca de 60 kg e o preço que a granja informar", () => {
    expect(cornCost(600, 66)).toBe(660);
    const paid = entry({ date: "2026-12-10", at: "1", price: 62 });
    expect(farmPrice([])).toBeNull();
    expect(farmPrice([paid])).toEqual({ price: 62, date: "2026-12-10" });
    expect(farmPrice([paid, entry({ date: "2026-12-11", at: "2", price: null })])).toBeNull();
    // Lançar o preço não cria dia na folha.
    expect(millDays([paid]).size).toBe(0);
  });
});

describe("repetir o último dia anotado", () => {
  const days = millDays([
    entry({ date: "2026-12-28", at: "a", kg: { gestacao: 300 } }),
    entry({ date: "2026-12-30", at: "b", kg: { lactacao: 400 } }),
    // Só observação, sem milho: não serve de modelo.
    entry({ date: "2026-12-31", at: "c", obs: "feriado" }),
  ]);
  it("pega o dia mais recente antes do escolhido, só com milho", () => {
    expect(lastDayWithCorn(days, "2027-01-02")?.date).toBe("2026-12-30");
    expect(lastDayWithCorn(days, "2026-12-30")?.date).toBe("2026-12-28");
    expect(lastDayWithCorn(days, "2026-12-28")).toBeNull();
  });
});

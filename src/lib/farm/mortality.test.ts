import { describe, expect, it } from "vitest";
import {
  deathsBetween,
  deathsByMonth,
  fromMonitoring,
  generalDeathError,
  generalSince,
  isWeaningGap,
  litterBase,
  litterLosses,
  litterMortalityPct,
  missingAtWeaning,
  preWeaningMortality,
  toMonitoring,
  weaningGapByLitter,
  weaningGapNote,
} from "./mortality";

const litter = (o: Partial<Parameters<typeof litterBase>[0]> = {}) => ({
  born_alive: 12,
  deaths: 0,
  transfers_in: 0,
  transfers_out: 0,
  weaned: null as number | null,
  status: "maternidade",
  ...o,
});

describe("mortes no período", () => {
  const events = [
    { event_type: "morte", event_date: "2026-12-01", quantity: 2 },
    { event_type: "pesagem", event_date: "2026-12-01", quantity: 0 },
    { event_type: "morte", event_date: "2026-11-30", quantity: 1 },
  ];
  const general = [
    { death_date: "2026-12-02", quantity: 3 },
    { death_date: "2026-11-15", quantity: 4 },
  ];
  it("soma as mortes lançadas na porca e no geral, cada uma uma vez", () => {
    expect(deathsBetween(events, general, "2026-12-01", "2026-12-31")).toEqual({
      perSow: 2,
      general: 3,
      total: 5,
    });
    expect(deathsBetween(events, general, "2026-11-01", "2026-11-30").total).toBe(5);
    expect(deathsBetween([], [], "2026-11-01", "2026-11-30").total).toBe(0);
  });
  it("agrupa por mês juntando as duas origens", () => {
    expect(deathsByMonth(events, general)).toEqual({ "2026-12": 5, "2026-11": 5 });
    expect(deathsByMonth(events)).toEqual({ "2026-12": 2, "2026-11": 1 });
  });
  it("conta as mortes no geral a partir de uma data", () => {
    expect(generalSince(general, "2026-11-16")).toBe(3);
    expect(generalSince(general, "2026-11-15")).toBe(7);
  });
});

describe("perdas de cada leitegada", () => {
  it("na maternidade conta só as mortes lançadas na porca", () => {
    const l = litter({ deaths: 2, transfers_in: 1, transfers_out: 3 });
    expect(litterBase(l)).toBe(10);
    expect(litterLosses(l)).toBe(2);
    expect(missingAtWeaning(l)).toBe(0);
    expect(litterMortalityPct(l)).toBeCloseTo(20);
  });
  it("desmamada com menos leitões: a diferença vira perda da leitegada", () => {
    // 12 nascidos, 1 morte na porca, 9 saíram: 2 faltaram (mortes lançadas no geral).
    const l = litter({ deaths: 1, weaned: 9, status: "desmamada" });
    expect(litterLosses(l)).toBe(3);
    expect(missingAtWeaning(l)).toBe(2);
    expect(litterMortalityPct(l)).toBeCloseTo(25);
  });
  it("desmame com todos os leitões do registro não cria perda extra", () => {
    const l = litter({ deaths: 2, weaned: 10, status: "desmamada" });
    expect(litterLosses(l)).toBe(2);
    expect(missingAtWeaning(l)).toBe(0);
  });
  it("sem leitões não há porcentagem", () => {
    expect(litterMortalityPct(litter({ born_alive: 0 }))).toBeNull();
  });
});

describe("mortalidade até o desmame", () => {
  it("usa só as leitegadas desmamadas e não conta adoção duas vezes", () => {
    // A deu 3 para B. A: 12 − 3 = 9, saíram 8. B: 8 + 3 = 11, saíram 10. 20 leitões, 2 perdidos.
    const a = litter({ born_alive: 12, transfers_out: 3, weaned: 8, status: "desmamada" });
    const b = litter({ born_alive: 8, transfers_in: 3, weaned: 10, status: "desmamada" });
    const ainda = litter({ deaths: 5 });
    expect(preWeaningMortality([a, b, ainda])).toEqual({ value: 10, n: 2 });
    expect(preWeaningMortality([ainda])).toEqual({ value: null, n: 0 });
  });
});

describe("lançamento no geral", () => {
  const today = "2026-12-07";
  it("aceita quantidade e data válidas", () => {
    expect(generalDeathError({ quantity: 2, date: today, cause: "Esmagamento" }, today)).toBeNull();
  });
  it("recusa quantidade, data e textos fora do permitido", () => {
    expect(generalDeathError({ quantity: 0, date: today }, today)).toMatch(/quantos/);
    expect(generalDeathError({ quantity: 1.5, date: today }, today)).toMatch(/quantos/);
    expect(generalDeathError({ quantity: 201, date: today }, today)).toMatch(/200/);
    expect(generalDeathError({ quantity: 1, date: "2026-12-08" }, today)).toMatch(/futuro/);
    expect(generalDeathError({ quantity: 1, date: "" }, today)).toMatch(/inválida/);
    expect(generalDeathError({ quantity: 1, date: today, cause: "x".repeat(81) }, today)).toMatch(
      /80/,
    );
    expect(generalDeathError({ quantity: 1, date: today, notes: "x".repeat(501) }, today)).toMatch(
      /500/,
    );
  });
});

describe("morte no geral no monitoramento sanitário", () => {
  const meta = { id: "m1", created_by: "u1", created_at: "2026-12-09T10:00:00Z" };
  it("grava como Mortalidade · Maternidade, com o motivo na 1ª linha da observação", () => {
    expect(
      toMonitoring({
        quantity: 2,
        death_date: "2026-12-09",
        cause: "Esmagamento",
        notes: "baia 3",
      }),
    ).toEqual({
      monitoring_type: "sanitario",
      indicator: "mortalidade",
      production_phase: "Maternidade",
      monitoring_date: "2026-12-09",
      deaths: 2,
      notes: "Motivo: Esmagamento\nbaia 3",
    });
    expect(toMonitoring({ quantity: 1, death_date: "2026-12-09" }).notes).toBeNull();
  });
  it("lê de volta o mesmo lançamento", () => {
    const row = toMonitoring({
      quantity: 2,
      death_date: "2026-12-09",
      cause: "Frio",
      notes: "a\nb",
    });
    expect(fromMonitoring({ ...meta, ...row })).toEqual({
      ...meta,
      death_date: "2026-12-09",
      quantity: 2,
      cause: "Frio",
      notes: "a\nb",
    });
  });
  it("registro feito na Sanidade sem motivo vira observação", () => {
    const g = fromMonitoring({
      ...meta,
      monitoring_date: "2026-12-08",
      deaths: 3,
      notes: "achados",
    });
    expect(g.cause).toBeNull();
    expect(g.notes).toBe("achados");
    expect(
      fromMonitoring({ ...meta, monitoring_date: "2026-12-08", deaths: 1, notes: null }).notes,
    ).toBeNull();
  });
});

describe("diferença lançada pelo desmame", () => {
  const gap = {
    litter_id: "L1",
    event_type: "morte",
    event_date: "2026-12-10",
    quantity: 2,
    note: weaningGapNote(12, 10),
  };
  const daily = {
    litter_id: "L1",
    event_type: "morte",
    event_date: "2026-12-05",
    quantity: 1,
    note: null,
  };
  const general = [{ death_date: "2026-12-06", quantity: 2 }];
  it("é reconhecida pela nota", () => {
    expect(gap.note).toMatch(/^Faltaram no desmame: a conta da porca tinha 12 e saíram 10/);
    expect(isWeaningGap(gap)).toBe(true);
    expect(isWeaningGap(daily)).toBe(false);
    expect(isWeaningGap({ ...gap, event_type: "desmame" })).toBe(false);
  });
  it("não entra de novo no total do período nem no mês (já está no geral)", () => {
    expect(deathsBetween([gap, daily], general, "2026-12-01", "2026-12-31")).toEqual({
      perSow: 1,
      general: 2,
      total: 3,
    });
    expect(deathsByMonth([gap, daily], general)).toEqual({ "2026-12": 3 });
  });
  it("fica na leitegada: perdas, faltas e mortalidade até o desmame", () => {
    // 12 nascidos, 1 morte na porca, 2 faltaram (lançadas pelo desmame), 9 saíram.
    const l = litter({ deaths: 3, weaned: 9, status: "desmamada" });
    const gaps = weaningGapByLitter([gap, daily, { ...gap, litter_id: "L2", quantity: 1 }]);
    expect(gaps.get("L1")).toBe(2);
    expect(gaps.get("L2")).toBe(1);
    expect(litterLosses(l)).toBe(3);
    expect(missingAtWeaning(l, gaps.get("L1"))).toBe(2);
    expect(missingAtWeaning(l)).toBe(0);
    expect(preWeaningMortality([l])).toEqual({ value: 25, n: 1 });
  });
});

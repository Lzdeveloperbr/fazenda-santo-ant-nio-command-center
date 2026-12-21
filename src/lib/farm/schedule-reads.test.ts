import { describe, expect, it } from "vitest";
import {
  litterMedicationsOf,
  litterVaccinesOf,
  sowMedicationsOf,
  sowVaccinationsOf,
  type VaccineScheduleRecord,
} from "@/lib/farm";
import { DOSE_HISTORY_DAYS, recentDoseRecords } from "./vaccine-doses-data";

// A agenda, o sino e a conta das doses usam uma leitura só; cada tela filtra no aparelho.
const vac = (id: string, date: string): VaccineScheduleRecord => ({
  id,
  vaccine_name: "SUISENG",
  next_due_date: null,
  sow_id: "s1",
  litter_id: null,
  animal_scope: "matriz",
  piglet_identifier: null,
  target_group: "matrizes",
  pen_id: null,
  vaccination_date: date,
  notes: null,
});

describe("leitura única das vacinas", () => {
  it("a conta das doses olha só os últimos dias, como antes", () => {
    expect(DOSE_HISTORY_DAYS).toBe(400);
    const rows = [vac("a", "2025-11-15"), vac("b", "2025-11-16"), vac("c", "2026-12-20")];
    expect(recentDoseRecords(rows, "2026-12-21").map((r) => r.id)).toEqual(["b", "c"]);
  });

  it("vacinas das matrizes e das leitegadas saem da mesma leitura, mais recente primeiro", () => {
    const rows = [
      vac("b", "2026-12-01"),
      { ...vac("l", "2026-12-05"), sow_id: null, litter_id: "L1", animal_scope: "leitegada" },
      vac("a", "2026-12-01"),
      vac("c", "2026-12-10"),
    ];
    expect(sowVaccinationsOf(rows).map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(litterVaccinesOf(rows)).toEqual([
      {
        litter_id: "L1",
        vaccine_name: "SUISENG",
        vaccination_date: "2026-12-05",
        next_due_date: null,
      },
    ]);
  });
});

describe("leitura única dos tratamentos", () => {
  it("tratamentos das matrizes: só matrizes, mais recente primeiro, nas colunas antigas", () => {
    const rows = [
      {
        id: "2",
        product_name: "Vermífugo",
        administration_start: "2026-12-01",
        administration_end: null,
        sow_id: "s1",
        litter_id: null,
        animal_scope: "matriz",
      },
      {
        id: "3",
        product_name: "Ferro",
        administration_start: "2026-12-10",
        administration_end: null,
        sow_id: null,
        litter_id: "l1",
        animal_scope: "leitegada",
      },
      {
        id: "1",
        product_name: "Vermífugo",
        administration_start: "2026-12-01",
        administration_end: null,
        sow_id: "s2",
        litter_id: null,
        animal_scope: "matriz",
      },
      {
        id: "4",
        product_name: "Antibiótico",
        administration_start: "2026-12-15",
        administration_end: "2026-12-18",
        sow_id: "s3",
        litter_id: null,
        animal_scope: "matriz",
      },
    ];
    expect(sowMedicationsOf(rows)).toEqual([
      { sow_id: "s3", product_name: "Antibiótico", administration_start: "2026-12-15" },
      { sow_id: "s2", product_name: "Vermífugo", administration_start: "2026-12-01" },
      { sow_id: "s1", product_name: "Vermífugo", administration_start: "2026-12-01" },
    ]);
    expect(litterMedicationsOf(rows)).toEqual([
      { litter_id: "l1", product_name: "Ferro", administration_start: "2026-12-10" },
    ]);
  });
});

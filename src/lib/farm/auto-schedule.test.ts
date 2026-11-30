import { describe, expect, it } from "vitest";
import { autoSchedule, cycleTimeline } from "./auto-schedule";

const tag = () => "10";
describe("calendário automático", () => {
  it("cobertura 01/08 → maternidade 18/11 e parto 23/11", () => {
    const t = cycleTimeline("2026-08-01");
    expect(t.find((s) => s.key === "mat")?.date).toBe("2026-11-18");
    expect(t.find((s) => s.key === "parto")?.date).toBe("2026-11-23");
  });
  it("ferro no 3º dia após o parto", () => {
    const items = autoSchedule([], [{ id: "l", sow_id: "s", farrowing_date: "2026-11-27", status: "maternidade" }], tag, "2026-11-30");
    expect(items.find((i) => i.id === "l-ferro")).toMatchObject({ date: "2026-11-30", status: "hoje" });
  });
  it("não pede diagnóstico já feito", () => {
    const c = { id: "c", sow_id: "s", breeding_date: "2026-11-01", cycle_status: "ativo", pregnancy_check: "positivo", heat_check: "nao_apresentou" };
    expect(autoSchedule([c], [], tag, "2026-11-30").some((i) => i.id === "c-diag")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { isSuiseng, suisengSchedule } from "./suiseng";

const sow = { id: "s", ear_tag: "12", status: "gestante" };
const cycle = { id: "c", sow_id: "s", breeding_date: "2026-10-03", expected_farrowing: "2027-01-25", cycle_status: "ativo", pregnancy_check: "positivo" };
const rec = (date: string, name = "SUISENG") => ({ sow_id: "s", animal_scope: "matriz", vaccine_name: name, vaccination_date: date });
const schedule = (records: ReturnType<typeof rec>[] = [], today = "2026-12-13") => suisengSchedule([sow], [cycle], records, [], today)[0]!;

describe("cronograma SUISENG", () => {
  it("calcula 42 e 21 dias antes do parto sem presumir histórico", () => {
    expect(schedule().steps.map((s) => s.date)).toEqual(["2026-12-14", "2027-01-04"]);
    expect(schedule().history).toBe("conferir");
    expect(schedule().status).toBe("proxima");
  });
  it("não trata uma dose antiga como série inicial completa", () => {
    expect(schedule([rec("2026-08-01")]).steps).toHaveLength(2);
  });
  it("série anterior registrada em dois dias separados por 21 dias permite referência de reforço", () => {
    expect(schedule([rec("2026-08-01"), rec("2026-08-22")]).steps).toEqual([{ label: "Reforço pré-parto", date: "2027-01-04", applied: null }]);
  });
  it("uma aplicação neste ciclo não elimina a segunda dose", () => {
    const row = schedule([rec("2026-12-14")], "2026-12-14");
    expect(row.steps[0]?.applied).toBe("2026-12-14");
    expect(row.next?.date).toBe("2027-01-04");
  });
  it("não conta registros duplicados no mesmo dia como duas doses", () => {
    expect(schedule([rec("2026-08-01"), rec("2026-08-01")]).history).toBe("conferir");
  });
  it("segunda dose respeita intervalo e sinaliza conflito com o parto para revisão", () => {
    const row = schedule([rec("2027-01-10")], "2027-01-10");
    expect(row.next?.date).toBe("2027-01-31");
    expect(row.review).toBe(true);
  });
  it("duas aplicações válidas deixam de aparecer como pendentes", () => {
    expect(schedule([rec("2026-12-14"), rec("2027-01-04")], "2027-01-05").status).toBe("registrada");
  });
  it("dose antecipada não quita automaticamente etapa pré-parto", () => {
    const row = schedule([rec("2026-11-01")]);
    expect(row.steps[0]?.applied).toBeNull();
    expect(row.review).toBe(true);
  });
  it("distingue hoje, atraso persistente e programação futura", () => {
    expect(schedule([], "2026-12-14").status).toBe("hoje");
    expect(schedule([], "2027-01-10").status).toBe("atrasada");
    expect(schedule([], "2026-11-01").status).toBe("programada");
  });
  it("exclui porcas inativas, negativos, ciclos fechados, sem previsão e partos já registrados", () => {
    expect(suisengSchedule([{ ...sow, status: "vendida" }], [cycle], [], [], "2026-12-13")).toEqual([]);
    for (const c of [{ ...cycle, pregnancy_check: "negativo" }, { ...cycle, cycle_status: "encerrado" }, { ...cycle, expected_farrowing: null }])
      expect(suisengSchedule([sow], [c], [], [], "2026-12-13")).toEqual([]);
    expect(suisengSchedule([sow], [cycle], [], [{ sow_id: "s", breeding_id: "c", farrowing_date: "2026-12-12" }], "2026-12-13")).toEqual([]);
    expect(schedule([], "2027-02-01")).toBeUndefined();
  });
  it("não reaproveita ciclo antigo quando o mais recente encerrou", () => {
    expect(suisengSchedule([sow], [cycle, { ...cycle, id: "novo", breeding_date: "2026-11-01", cycle_status: "encerrado" }], [], [], "2026-12-13")).toEqual([]);
  });
  it("não confunde SUISENG DIFF nem vacinação de outra porca", () => {
    expect(isSuiseng(" Suiseng® ")).toBe(true);
    expect(isSuiseng("SUISENG DIFF")).toBe(false);
    expect(schedule([rec("2026-08-01", "SUISENG DIFF"), { ...rec("2026-08-22"), sow_id: "outra" }]).history).toBe("conferir");
  });
});
import { describe, expect, it } from "vitest";
import { litterPayload, simpleFarrowingErrors, sowFarrowingCheck } from "./simple-farrowing";

const T = "2026-11-29";
const ok = { tag: "A0131", date: T, alive: "12", still: "1", mummified: "", deadAfter: "2" };

describe("parto simples", () => {
  it("valida o básico", () => {
    expect(simpleFarrowingErrors(ok, T)).toBeNull();
    expect(simpleFarrowingErrors({ ...ok, tag: " " }, T)).toMatch(/número/);
    expect(simpleFarrowingErrors({ ...ok, date: "2026-11-30" }, T)).toMatch(/futuro/);
    expect(simpleFarrowingErrors({ ...ok, alive: "0", still: "0" }, T)).toMatch(/nasceram/);
    expect(simpleFarrowingErrors({ ...ok, deadAfter: "13" }, T)).toMatch(/passar/);
    expect(simpleFarrowingErrors({ ...ok, alive: "2,5" }, T)).toMatch(/inteiros/);
  });
  it("só manda colunas antigas, mumificados e cobertura quando houver", () => {
    expect(litterPayload(ok, "s", null)).toEqual({
      sow_id: "s",
      farrowing_date: T,
      born_alive: 12,
      stillborn: 1,
      born_total: 13,
    });
    expect(litterPayload({ ...ok, mummified: "2" }, "s", "b")).toMatchObject({
      mummified: 2,
      born_total: 15,
      breeding_id: "b",
    });
  });

  it("confere a matriz digitada: parto em dobro, dia de gestação estranho e porca nova", () => {
    const sows = [
      { id: "s101", ear_tag: "101", archived_at: null },
      { id: "s112", ear_tag: "112", archived_at: null },
      { id: "s118", ear_tag: "118", archived_at: null },
      { id: "s131", ear_tag: "131", archived_at: null },
      { id: "velha", ear_tag: "140", archived_at: "2026-01-01" },
    ];
    const breedings = [
      { sow_id: "s112", breeding_date: "2026-08-11", cycle_status: "ativo" },
      { sow_id: "s118", breeding_date: "2026-11-02", cycle_status: "ativo" },
      { sow_id: "s131", breeding_date: "2026-03-01", cycle_status: "encerrado" },
    ];
    const litters = [
      { sow_id: "s101", farrowing_date: "2026-12-03", status: "maternidade" },
      { sow_id: "s131", farrowing_date: "2026-06-20", status: "desmamada" },
      { sow_id: "s112", farrowing_date: "2026-12-05", status: "cancelada" },
    ];
    const check = (tag: string) => sowFarrowingCheck(tag, "2026-12-06", sows, breedings, litters);
    expect(check("  ")).toEqual({ kind: "vazio" });
    expect(check("101")).toEqual({ kind: "pariu", tag: "101", last: "2026-12-03", days: 3 });
    // Parto cancelado não conta; dia 117 é normal.
    expect(check(" 112 ")).toEqual({
      kind: "gestante",
      tag: "112",
      day: 117,
      breedingDate: "2026-08-11",
      unusual: false,
    });
    expect(check("118")).toMatchObject({ kind: "gestante", day: 34, unusual: true });
    // Parto antigo (mais de 100 dias) e sem cobertura em aberto.
    expect(check("131")).toEqual({ kind: "sem_cobertura", tag: "131" });
    // Arquivada conta como não cadastrada.
    expect(check("140")).toEqual({ kind: "nova", tag: "140" });
    expect(check("999")).toEqual({ kind: "nova", tag: "999" });
  });
});

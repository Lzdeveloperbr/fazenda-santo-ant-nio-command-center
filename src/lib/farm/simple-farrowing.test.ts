import { describe, expect, it } from "vitest";
import { litterPayload, simpleFarrowingErrors } from "./simple-farrowing";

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
});

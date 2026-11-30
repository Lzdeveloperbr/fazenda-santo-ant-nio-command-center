import { describe, expect, it } from "vitest";
import { buildSowCard } from "./sow-card";

const T = "2026-11-30";
const sow = {
  id: "a",
  ear_tag: "A0131",
  name: null,
  breed: "Landrace",
  birth_date: "2024-05-30",
  status: "gestante",
};
const data = {
  breedings: [
    {
      sow_id: "a",
      breeding_date: "2026-01-10",
      boar: "R-7",
      expected_farrowing: "2026-05-04",
      cycle_status: "parido",
    },
    {
      sow_id: "a",
      breeding_date: "2026-09-01",
      boar: "R-9",
      expected_farrowing: "2026-12-24",
      cycle_status: "ativo",
    },
  ],
  litters: [
    {
      sow_id: "a",
      farrowing_date: "2026-05-04",
      born_alive: 12,
      stillborn: 1,
      mummified: 0,
      weaned: 11,
      status: "desmamada",
    },
    {
      sow_id: "a",
      farrowing_date: "2025-10-01",
      born_alive: 10,
      stillborn: 2,
      mummified: 1,
      weaned: 9,
      status: "desmamada",
    },
    {
      sow_id: "a",
      farrowing_date: "2025-01-01",
      born_alive: 3,
      stillborn: 0,
      mummified: 0,
      weaned: null,
      status: "cancelada",
    },
  ],
  vaccinations: [
    { sow_id: "a", vaccine_name: "Parvovirose", vaccination_date: "2026-08-01" },
    { sow_id: "a", vaccine_name: "parvovirose ", vaccination_date: "2026-02-01" },
    { sow_id: "b", vaccine_name: "Circovírus", vaccination_date: "2026-08-01" },
  ],
};

describe("cartão da porca", () => {
  it("monta só com o registrado", () => {
    const c = buildSowCard(sow, data, T);
    expect(c).toMatchObject({
      tag: "A0131",
      age: "2 anos e 6 meses",
      parity: 2,
      breeding: { date: "2026-09-01", boar: "R-9", expected: "2026-12-24" },
    });
    expect(c.litters.map((l) => l.date)).toEqual(["2026-05-04", "2025-10-01"]);
    expect(c.vaccines).toEqual([{ name: "Parvovirose", last: "2026-08-01" }]);
  });
  it("banco antigo sem ciclo: cobertura depois do último parto", () => {
    const old = { ...data, breedings: data.breedings.map(({ cycle_status: _c, ...b }) => b) };
    expect(buildSowCard(sow, old, T).breeding?.date).toBe("2026-09-01");
    expect(buildSowCard({ ...sow, id: "z" }, data, T)).toMatchObject({
      parity: 0,
      breeding: null,
      litters: [],
      vaccines: [],
    });
  });
});

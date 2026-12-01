import { describe, expect, it } from "vitest";
import { nextWeekday, weaningDateFor, weaningList } from "./weaning-day";
import { autoSchedule } from "./auto-schedule";

describe("desmame toda quinta-feira", () => {
  it("próxima quinta (hoje conta)", () => {
    expect(nextWeekday("2026-12-01")).toBe("2026-12-03"); // terça → quinta
    expect(nextWeekday("2026-12-03")).toBe("2026-12-03"); // quinta → hoje
    expect(nextWeekday("2026-12-04")).toBe("2026-12-10"); // sexta → próxima
  });
  it("primeira quinta com a idade mínima", () => {
    expect(weaningDateFor("2026-11-12", 21)).toBe("2026-12-03"); // 21 dias numa quinta
    expect(weaningDateFor("2026-11-13", 21)).toBe("2026-12-10"); // 20 dias na quinta → a outra
  });
  it("lista da quinta: inclui atrasadas, deixa as novas para depois", () => {
    const l = (id: string, d: string) => ({
      id,
      sow_id: id,
      farrowing_date: d,
      status: "maternidade",
    });
    const out = weaningList(
      [
        l("a", "2026-11-12"),
        l("b", "2026-11-13"),
        l("c", "2026-11-01"),
        { ...l("d", "2026-11-01"), status: "desmamada" },
      ],
      "2026-12-03",
      21,
    );
    expect(out.map((x) => [x.litter.id, x.age])).toEqual([
      ["c", 32],
      ["a", 21],
    ]);
  });
  it("calendário automático marca o desmame na quinta", () => {
    const items = autoSchedule(
      [],
      [{ id: "l", sow_id: "s", farrowing_date: "2026-11-12", status: "maternidade" }],
      () => "10",
      "2026-12-01",
      14,
      7,
      { weaningAgeDays: 21 },
    );
    expect(items.find((i) => i.id === "l-desmame")?.date).toBe("2026-12-03");
  });
});

import { describe, expect, it } from "vitest";
import { DEFAULT_PIGLET_VACCINE, pigletVaccineList } from "./piglet-vaccine";

const T = "2026-12-04";
const lit = (id: string, farrowing: string, status = "maternidade") => ({
  id,
  sow_id: "s" + id,
  farrowing_date: farrowing,
  status,
});
const live = (l: { id: string }) => (l.id === "morta" ? 0 : 10);

describe("vacina dos leitões 7 a 10 dias", () => {
  const litters = [
    lit("d7", "2026-11-27"),
    lit("d10", "2026-11-24"),
    lit("d11", "2026-11-23"),
    lit("d18", "2026-11-16"),
    lit("d41", "2026-10-24"),
    lit("d5", "2026-11-29"),
    lit("d2", "2026-12-02"),
    lit("feita", "2026-11-26"),
    lit("morta", "2026-11-26"),
    lit("desm", "2026-11-26", "desmamada"),
  ];
  const vacs = [
    { litter_id: "feita", vaccine_name: "vacina dos leitoes (7 a 10 dias)", vaccination_date: T },
    { litter_id: "d10", vaccine_name: "Outra vacina", vaccination_date: T },
  ];
  const r = pigletVaccineList(litters, vacs, live, T, DEFAULT_PIGLET_VACCINE);
  const by = (s: string) => r.filter((x) => x.status === s).map((x) => x.litter.id);
  it("separa hoje, a que ficou de antes (até 30 dias) e próxima", () => {
    expect(by("hoje")).toEqual(["d10", "d7"]);
    expect(by("atrasada")).toEqual(["d18", "d11"]);
    expect(by("proxima")).toEqual(["d5"]);
  });
  it("tira as já vacinadas, sem leitões, desmamadas e longe da faixa", () => {
    const ids = r.map((x) => x.litter.id);
    for (const x of ["feita", "morta", "desm", "d41", "d2"]) expect(ids).not.toContain(x);
  });
});

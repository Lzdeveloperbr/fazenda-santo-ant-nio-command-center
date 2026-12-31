import { describe, expect, it } from "vitest";
import type { AutoItem } from "./auto-schedule";
import { careNeeds, comingFarrowings, needsMessage, needText } from "./care-needs";
import type { DueDose } from "./vaccine-doses";

const TODAY = "2026-12-25";
const litters = [
  { id: "l1", born_alive: 12, deaths: 1, transfers_in: 0, transfers_out: 0, status: "maternidade" },
  { id: "l2", born_alive: 10, deaths: 0, transfers_in: 2, transfers_out: 0, status: "maternidade" },
  {
    id: "l3",
    born_alive: 9,
    deaths: 0,
    transfers_in: 0,
    transfers_out: 0,
    status: "desmamada",
    weaned: 8,
  },
];
const dose = (d: Partial<DueDose> & Pick<DueDose, "id" | "date" | "vaccine">): DueDose => ({
  status: "proxima",
  daysLate: 0,
  target: "matriz",
  sowId: "s1",
  litterId: null,
  who: "",
  label: "",
  title: d.vaccine,
  basis: "",
  source: "protocolo",
  href: "/vacinas",
  review: false,
  ...d,
});
const litterDose = (id: string, litterId: string, date = TODAY, vaccine = "Circovírus") =>
  dose({
    id,
    date,
    vaccine,
    target: "leitegada",
    litterId,
    action: { type: "litter", litterId, sowId: "s1", kind: "vacina", name: vaccine },
  });
const item = (id: string, date: string, action: AutoItem["action"], title = "x"): AutoItem => ({
  id,
  date,
  title,
  detail: "",
  who: "",
  href: "/maternidade",
  status: "proximo",
  ...(action ? { action } : {}),
});

const needs = (input: { doses?: DueDose[]; calendar?: AutoItem[] }) =>
  careNeeds({
    today: TODAY,
    ahead: 30,
    back: 90,
    doses: input.doses ?? [],
    calendar: input.calendar ?? [],
    litters,
  });

describe("o que comprar", () => {
  it("soma matrizes e leitões vivos por vacina, sem contar a leitegada duas vezes", () => {
    const list = needs({
      doses: [
        dose({ id: "a", date: "2027-01-05", vaccine: "Parvo" }),
        dose({ id: "b", date: "2027-01-06", vaccine: "parvo", sowId: "s2" }),
        litterDose("c", "l1"),
        litterDose("d", "l2", "2026-12-28", "circovirus"),
        litterDose("e", "l2", "2027-01-10"),
        litterDose("f", "l3", "2027-01-11"),
        // Leitão sozinho: uma dose.
        dose({ id: "g", date: TODAY, vaccine: "Circovírus", target: "leitegada", litterId: "l1" }),
        dose({ id: "h", date: TODAY, vaccine: "Lepto", target: "grupo", sowId: null }),
      ],
    });
    expect(list.map((n) => [n.name, n.sows, n.piglets, n.litters, n.groups])).toEqual([
      ["Circovírus", 0, 11 + 12 + 8 + 1, 3, 0],
      ["Lepto", 0, 0, 0, 1],
      ["Parvo", 2, 0, 0, 0],
    ]);
    expect(needText(list[0]!)).toBe("32 doses para leitões (3 leitegadas)");
    expect(needText(list[2]!)).toBe("2 doses para matrizes");
  });

  it("ferro e remédio vêm do calendário; vacina e castração não contam de novo", () => {
    const list = needs({
      calendar: [
        item("1", TODAY, {
          type: "litter",
          litterId: "l1",
          sowId: "s1",
          kind: "ferro",
          name: "Ferro",
        }),
        item("2", "2026-12-30", { type: "sow_med", sowId: "s2", name: "Vermífugo" }),
        item("3", TODAY, {
          type: "litter",
          litterId: "l2",
          sowId: "s1",
          kind: "castracao",
          name: "Castração",
        }),
        item("4", TODAY, {
          type: "litter",
          litterId: "l2",
          sowId: "s1",
          kind: "vacina",
          name: "Vacina",
        }),
      ],
    });
    expect(list.map((n) => [n.name, n.sows, n.piglets])).toEqual([
      ["Ferro", 0, 11],
      ["Vermífugo", 1, 0],
    ]);
  });

  it("só a janela: atraso até 90 dias e os próximos 30", () => {
    const list = needs({
      doses: [
        dose({ id: "a", date: "2026-09-01", vaccine: "Velha" }),
        dose({ id: "b", date: "2026-10-01", vaccine: "Atrasada" }),
        dose({ id: "c", date: "2027-01-24", vaccine: "Fim" }),
        dose({ id: "d", date: "2027-01-25", vaccine: "Longe" }),
      ],
    });
    expect(list.map((n) => n.name)).toEqual(["Atrasada", "Fim"]);
  });
});

describe("partos ainda por vir", () => {
  it("conta uma vez cada porca e a média de vivos do último ano", () => {
    const cycle = (sow_id: string, expected: string | null, over = {}) => ({
      sow_id,
      cycle_status: "ativo",
      pregnancy_check: "positivo",
      expected_farrowing: expected,
      ...over,
    });
    const coming = comingFarrowings(
      [
        cycle("a", "2026-12-28"),
        cycle("a", "2026-12-29"),
        cycle("b", "2026-12-20"),
        cycle("c", "2027-01-24"),
        cycle("d", "2027-01-25"),
        cycle("e", "2026-12-28", { pregnancy_check: "negativo" }),
        cycle("f", "2026-12-28", { cycle_status: "parido" }),
        cycle("g", null),
      ],
      [
        { farrowing_date: "2026-12-01", born_alive: 12, status: "maternidade" },
        { farrowing_date: "2026-11-01", born_alive: 10, status: "desmamada" },
        { farrowing_date: "2025-01-01", born_alive: 1, status: "desmamada" },
        { farrowing_date: "2026-12-02", born_alive: 30, status: "cancelada" },
      ],
      TODAY,
      30,
    );
    expect(coming).toEqual({ count: 3, average: 11 });
  });

  it("mensagem para o WhatsApp", () => {
    const list = needs({ doses: [dose({ id: "a", date: TODAY, vaccine: "Parvo" })] });
    expect(needsMessage(list, { count: 2 }, 30, "Fazenda X")).toBe(
      "*Para comprar · próximos 30 dias* (Fazenda X)\n• Parvo: 1 dose para matrizes\n+ 2 partos previstos: os leitões ainda não entram na conta.",
    );
  });
});

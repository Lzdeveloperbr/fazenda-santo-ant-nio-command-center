import { describe, expect, it } from "vitest";
import { buildTodayList } from "./today-list";

const T = "2026-11-30";
describe("o que fazer hoje", () => {
  it("junta leitões, vacinas e agenda; atrasado primeiro", () => {
    const list = buildTodayList({
      today: T,
      agenda: [
        {
          id: "1",
          date: "2026-11-30",
          kind: "desmame",
          title: "Desmame previsto · A0131",
          done: false,
          href: "/maternidade",
          sowId: "a",
        },
        {
          id: "2",
          date: "2026-11-28",
          kind: "tarefa",
          title: "Lavar baia 3",
          done: false,
          href: "/tarefas",
        },
        {
          id: "3",
          date: "2026-11-30",
          kind: "tarefa",
          title: "Feita",
          done: true,
          href: "/tarefas",
        },
        {
          id: "4",
          date: "2026-12-05",
          kind: "parto",
          title: "Parto previsto · B1",
          done: false,
          href: "/gestacao",
        },
        {
          id: "5",
          date: "2026-11-30",
          kind: "conta",
          title: "Pagar luz",
          done: false,
          href: "/financeiro",
        },
        {
          id: "6",
          date: "2026-11-30",
          kind: "desmame",
          title: "Desmame realizado · C2",
          done: false,
          href: "/maternidade",
        },
      ],
      litterCells: [
        {
          litterId: "L1",
          sowTag: "A0131",
          colName: "Ferro",
          kind: "ferro",
          offset: 3,
          state: "atrasada",
          due: "2026-11-27",
          done: 0,
          total: 10,
        },
        {
          litterId: "L2",
          sowTag: "B0200",
          colName: "Micoplasma",
          kind: "vacina",
          offset: 21,
          state: "programada",
          due: "2026-12-10",
          done: 0,
          total: 9,
        },
      ],
      sowCells: [
        {
          sowId: "a",
          sowTag: "A0131",
          colName: "Parvovirose",
          state: "atrasada",
          due: "2026-11-20",
        },
        { sowId: "b", sowTag: "B0200", colName: "Circovírus", state: "em_dia", due: "2027-01-01" },
      ],
    });
    expect(list.map((i) => i.title)).toEqual([
      "Vacinar a A0131 com Parvovirose",
      "Aplicar Ferro nos leitões da A0131",
      "Lavar baia 3",
      "Desmame previsto · A0131",
    ]);
    expect(list[1]).toMatchObject({ daysLate: 3, detail: "3º dia após o parto" });
  });
  it("não repete vacina que já está na agenda", () => {
    const list = buildTodayList({
      today: T,
      agenda: [
        {
          id: "v",
          date: T,
          kind: "vacina",
          title: "Reforço: Parvovirose · A0131",
          done: false,
          href: "/sanidade",
          sowId: "a",
        },
      ],
      litterCells: [],
      sowCells: [
        {
          sowId: "a",
          sowTag: "A0131",
          colName: "parvovirose",
          state: "atrasada",
          due: "2026-11-20",
        },
      ],
    });
    expect(list).toHaveLength(1);
  });
  it("nada para fazer: lista vazia", () => {
    expect(buildTodayList({ today: T, agenda: [], litterCells: [], sowCells: [] })).toEqual([]);
  });
});

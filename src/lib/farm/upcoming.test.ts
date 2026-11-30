import { describe, expect, it } from "vitest";
import { buildUpcoming } from "./today-list";
import { missingReference, REFERENCE_PROTOCOL } from "./reference-protocol";

const T = "2026-11-30";

describe("próximos dias", () => {
  it("junta partos, leitões e vacinas das porcas dentro da janela, em ordem de data", () => {
    const list = buildUpcoming({
      today: T,
      days: 14,
      agenda: [
        {
          id: "a1",
          date: "2026-12-04",
          kind: "parto",
          title: "Parto previsto: M-042",
          done: false,
          href: "/parto",
          estimated: true,
        },
        {
          id: "a2",
          date: "2026-11-30",
          kind: "parto",
          title: "Hoje não entra",
          done: false,
          href: "/parto",
        },
        {
          id: "a3",
          date: "2026-12-30",
          kind: "parto",
          title: "Longe demais",
          done: false,
          href: "/parto",
        },
        {
          id: "a4",
          date: "2026-12-02",
          kind: "tarefa",
          title: "Tarefa não entra",
          done: false,
          href: "/agenda",
        },
      ],
      litterCells: [
        {
          litterId: "l1",
          sowTag: "M-043",
          colName: "Ferro",
          kind: "ferro",
          offset: 3,
          state: "programada",
          due: "2026-12-01",
          done: 0,
          total: 0,
        },
        {
          litterId: "l2",
          sowTag: "M-044",
          colName: "Ferro",
          kind: "ferro",
          offset: 3,
          state: "feito",
          due: "2026-12-01",
          done: 0,
          total: 0,
        },
      ],
      sowCells: [
        { sowId: "s1", sowTag: "M-045", colName: "Pré-parto", state: "vence", due: "2026-12-10" },
        { sowId: "s2", sowTag: "M-046", colName: "Pré-parto", state: "em_dia", due: "2026-12-10" },
      ],
    });
    expect(list.map((i) => [i.group, i.date, i.inDays])).toEqual([
      ["leitoes", "2026-12-01", 1],
      ["partos", "2026-12-04", 4],
      ["vacinas", "2026-12-10", 10],
    ]);
    expect(list[1]!.estimated).toBe(true);
  });
});

describe("modelo de protocolo de referência", () => {
  it("só dias, sem produto nem dose, e cabe nas regras do banco", () => {
    const names = REFERENCE_PROTOCOL.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    for (const r of REFERENCE_PROTOCOL) {
      expect(r.offset_days).toBeGreaterThanOrEqual(-120);
      expect(r.offset_days).toBeLessThanOrEqual(400);
      expect(r.name.trim().length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(r)).not.toMatch(/\d\s*(mL|ml|mg)\b/);
      expect(r).not.toHaveProperty("product");
    }
  });
  it("não repete o que a granja já tem", () => {
    expect(
      missingReference([{ name: "ferro injetável nos leitoes" }]).map((r) => r.name),
    ).not.toContain("Ferro injetável nos leitões");
    expect(missingReference([])).toHaveLength(REFERENCE_PROTOCOL.length);
  });
});

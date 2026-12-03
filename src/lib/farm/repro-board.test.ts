import { describe, expect, it } from "vitest";
import { reproBoard } from "./repro-board";

const sow = (id: string, o: Record<string, unknown> = {}) => ({
  id,
  ear_tag: id.toUpperCase(),
  status: "vazia",
  ...o,
});
const cyc = (sow_id: string, breeding_date: string, o: Record<string, unknown> = {}) => ({
  id: `c-${sow_id}`,
  sow_id,
  breeding_date,
  cycle_status: "ativo",
  pregnancy_check: "pendente",
  heat_check: "pendente",
  ...o,
});
const T = "2026-12-03";
const stageOf = (cards: ReturnType<typeof reproBoard>, id: string) =>
  cards.find((c) => c.sowId === id)?.stage;

describe("quadro da reprodução", () => {
  it("põe cada porca na etapa certa", () => {
    const cards = reproBoard(
      [
        sow("a"),
        sow("b"),
        sow("c"),
        sow("d"),
        sow("e"),
        sow("f"),
        sow("g", { category: "leitoa", birth_date: "2026-05-01" }),
        sow("h", { status: "lactante" }),
      ],
      [
        cyc("b", "2026-11-28"), // dia 5
        cyc("c", "2026-11-13"), // dia 20
        cyc("d", "2026-11-01", { heat_check: "nao_apresentou" }), // dia 32
        cyc("e", "2026-09-01", { pregnancy_check: "positivo" }), // dia 93
        cyc("f", "2026-08-15", { pregnancy_check: "positivo" }), // dia 110
      ],
      [
        {
          id: "l1",
          sow_id: "a",
          farrowing_date: "2026-11-01",
          status: "desmamada",
          weaning_date: "2026-11-26",
        },
        { id: "l2", sow_id: "h", farrowing_date: "2026-11-20", status: "maternidade" },
      ],
      T,
    );
    expect(stageOf(cards, "a")).toBe("cobrir");
    expect(cards.find((c) => c.sowId === "a")).toMatchObject({ days: 7, late: false });
    expect(stageOf(cards, "b")).toBe("cobertas");
    expect(stageOf(cards, "c")).toBe("cio");
    expect(stageOf(cards, "d")).toBe("diagnostico");
    expect(stageOf(cards, "e")).toBe("gestantes");
    expect(stageOf(cards, "f")).toBe("maternidade");
    expect(stageOf(cards, "g")).toBe("cobrir");
    expect(stageOf(cards, "h")).toBeUndefined(); // está mamando: é da maternidade
  });

  it("volta para cobrir depois do retorno ao cio e some quem saiu do plantel", () => {
    const cards = reproBoard(
      [sow("a"), sow("x", { status: "descartada" })],
      [cyc("a", "2026-11-01", { cycle_status: "retorno", closed_at: "2026-11-22T10:00:00Z" })],
      [],
      T,
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ stage: "cobrir", days: 11 });
    expect(cards[0]!.line).toContain("Voltou ao cio");
  });

  it("perto do parto já na maternidade não é atraso", () => {
    const s = [sow("f", { pen_id: "m1" })];
    const c = [cyc("f", "2026-08-12", { pregnancy_check: "positivo" })];
    expect(reproBoard(s, c, [], T, { maternityPens: ["m1"] })[0]).toMatchObject({
      stage: "maternidade",
      late: false,
    });
    expect(reproBoard(s, c, [], T)[0]!.late).toBe(true);
  });
});

describe("leitegadas presas na maternidade", () => {
  it("acha a leitegada de porca que já voltou para a reprodução", async () => {
    const { strandedLitters } = await import("./repro-board");
    const L = (id: string, sow_id: string) => ({
      id,
      sow_id,
      farrowing_date: "2026-11-01",
      status: "maternidade",
    });
    const out = strandedLitters(
      [L("l1", "a"), L("l2", "b"), L("l3", "c"), L("l4", "d")],
      [
        sow("a", { status: "lactante" }),
        sow("b", { status: "vazia" }),
        sow("c", { status: "lactante" }),
        sow("d", { status: "descartada" }),
      ],
      [cyc("c", "2026-11-28")],
    );
    expect(out.map((l) => l.id)).toEqual(["l2", "l3"]);
  });
});

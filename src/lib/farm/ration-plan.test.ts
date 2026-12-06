import { describe, expect, it } from "vitest";
import { buildAutomaticRationTimeline } from "./australian-marking";
import { rationBoard, rationNow } from "./ration-plan";

const lit = (id: string, farrowing: string, status: string, weaning: string | null = null) => ({
  id,
  farrowing_date: farrowing,
  status,
  weaning_date: weaning,
});

describe("ração depois do desmame", () => {
  const t = buildAutomaticRationTimeline("2026-12-03");

  it("mostra a ração de hoje, a próxima troca e o dia de troca", () => {
    const n = rationNow(t, "2026-12-03", "2026-12-06");
    expect(n.elapsed).toBe(3);
    expect(n.current?.name).toBe("Ração 1");
    expect(n.next?.name).toBe("Ração 2");
    expect(n.daysToNext).toBe(12);
    expect(n.changeToday).toBe(false);

    const troca = rationNow(t, "2026-12-03", "2026-12-18");
    expect(troca.current?.name).toBe("Ração 2");
    expect(troca.changeToday).toBe(true);
    expect(troca.next?.name).toBe("Ração 3");
  });

  it("antes do desmame não há ração atual; a próxima é a Ração 1", () => {
    const n = rationNow(t, "2026-12-03", "2026-12-01");
    expect(n.current).toBeNull();
    expect(n.next?.name).toBe("Ração 1");
    expect(n.daysToNext).toBe(2);
  });

  it("na última etapa com data a próxima (final) não tem data fixa", () => {
    const n = rationNow(t, "2026-12-03", "2027-03-10");
    expect(n.current?.name).toBe("Ração 6");
    expect(n.next?.name).toBe("Ração 7 — FINAL");
    expect(n.daysToNext).toBeNull();
  });

  it("não inventa data: leitegada na maternidade sem plano fica com o desmame previsto da quinta", () => {
    const b = rationBoard([lit("nova", "2026-12-03", "maternidade")], [], "2026-12-06");
    expect(b.running).toHaveLength(0);
    expect(b.upcoming).toHaveLength(1);
    const c = b.upcoming[0]!;
    expect(c.kind).toBe("previsto");
    expect(c.date).toBe("2026-12-24"); // 21 dias caem numa quinta
    expect(c.timeline).toBeNull();
    // Com idade mínima de 24 dias, vai para a quinta seguinte.
    expect(
      rationBoard([lit("nova", "2026-12-03", "maternidade")], [], "2026-12-06", 24).upcoming[0]!
        .date,
    ).toBe("2026-12-31");
  });

  it("leitegada que passou da quinta fica para a próxima quinta, marcada como atrasada", () => {
    // Parto 11/11 com 21 dias: quinta 03/12 já passou; hoje é domingo 06/12.
    const c = rationBoard([lit("x", "2026-11-11", "maternidade")], [], "2026-12-06").upcoming[0]!;
    expect(c.date).toBe("2026-12-10");
    expect(c.lateSince).toBe("2026-12-03");
    // Numa quinta, a data é a própria quinta.
    const q = rationBoard([lit("x", "2026-11-11", "maternidade")], [], "2026-12-10").upcoming[0]!;
    expect(q.date).toBe("2026-12-10");
    // No prazo não há atraso.
    expect(
      rationBoard([lit("y", "2026-12-03", "maternidade")], [], "2026-12-06").upcoming[0]!.lateSince,
    ).toBeUndefined();
  });

  it("separa em andamento, para frente e última etapa, com a troca mais próxima primeiro", () => {
    const b = rationBoard(
      [
        lit("a", "2026-11-01", "desmamada", "2026-11-26"), // dia 10 → troca em 5 dias
        lit("b", "2026-10-20", "desmamada", "2026-11-12"), // dia 24 → troca em 22 dias
        lit("c", "2026-07-01", "desmamada", "2026-07-23"), // dia 136 → Ração 6
        lit("d", "2026-11-20", "maternidade"), // previsto
        lit("e", "2026-11-25", "maternidade"), // plano marcado para frente
        lit("f", "2026-10-01", "desmamada"), // desmamada sem data
        lit("g", "2026-10-01", "vendida", "2026-10-22"), // fora da tabela
      ],
      [{ litter_id: "e", weaning_date: "2026-12-17" }],
      "2026-12-06",
    );
    expect(b.running.map((c) => c.litter.id)).toEqual(["a", "b"]);
    expect(b.running[0]!.now!.daysToNext).toBe(5);
    expect(b.last.map((c) => c.litter.id)).toEqual(["c"]);
    expect(b.upcoming.map((c) => [c.litter.id, c.kind])).toEqual([
      ["f", "sem_data"],
      ["d", "previsto"],
      ["e", "marcado"],
    ]);
  });

  it("o plano salvo vale mais que o desmame anotado", () => {
    const b = rationBoard(
      [lit("a", "2026-11-01", "desmamada", "2026-11-26")],
      [{ litter_id: "a", weaning_date: "2026-11-27" }],
      "2026-12-06",
    );
    expect(b.running[0]!.date).toBe("2026-11-27");
  });
});

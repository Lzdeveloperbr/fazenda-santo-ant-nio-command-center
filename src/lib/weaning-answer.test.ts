import { describe, expect, it } from "vitest";
import {
  askedThursday,
  nextThursday,
  weaningAnswer,
  weaningThursday,
} from "../../supabase/functions/_shared/weaning-answer";
import { parseQuestion } from "../../supabase/functions/_shared/farm-intents";
import { weaningDateFor } from "@/lib/farm/weaning-day";

// 2026-12-02 é quarta; 2026-12-03 é quinta.
describe("desmame de quinta no WhatsApp", () => {
  it("acha a quinta pedida", () => {
    expect(nextThursday("2026-12-02")).toBe("2026-12-03");
    expect(nextThursday("2026-12-03")).toBe("2026-12-03");
    expect(askedThursday("quais porcas vou desmamar amanha", "2026-12-02")).toBe("2026-12-03");
    expect(askedThursday("quais desmamo quinta", "2026-12-04")).toBe("2026-12-10");
    expect(askedThursday("desmame da semana que vem", "2026-12-02")).toBe("2026-12-10");
  });

  it("usa a mesma regra da tela inicial", () => {
    for (const f of ["2026-11-01", "2026-11-12", "2026-11-13", "2026-11-19"])
      expect(weaningThursday(f, 21)).toBe(weaningDateFor(f, 21));
  });

  it("lista só quem tem idade, com total de leitões", () => {
    const txt = weaningAnswer(
      [
        { tag: "131", farrowing_date: "2026-11-12", alive: 11 },
        { tag: "140", farrowing_date: "2026-11-05", alive: 10 },
        { tag: "150", farrowing_date: "2026-11-20", alive: 12 },
      ],
      "2026-12-03",
      "2026-12-02",
      21,
    );
    expect(txt).toContain("03/12* (amanhã)");
    expect(txt).toContain("2 porca(s), 21 leitões");
    // A que não saiu na quinta dela entra na seguinte, com a data em que era para sair.
    expect(txt).toMatch(
      /140 — 10 leitões, 28 dias \(era para 26\/11\)\n• 131 — 11 leitões, 21 dias\n/,
    );
    expect(txt).not.toContain("150");
  });

  it("sem ninguém, diz a próxima quinta e não inventa", () => {
    const txt = weaningAnswer(
      [{ tag: "150", farrowing_date: "2026-11-20", alive: 12 }],
      "2026-12-03",
      "2026-12-03",
      null,
    );
    expect(txt).toContain("Nenhuma leitegada");
    expect(txt).toContain("quinta 17/12");
    expect(txt).toContain("padrão");
  });

  it("reconhece a pergunta, mas não o lançamento", () => {
    expect(parseQuestion("quais porcas vou desmamar amanhã?")).toBe("desmame_quinta");
    expect(parseQuestion("quem desmama quinta?")).toBe("desmame_quinta");
    expect(parseQuestion("quantas desmamei hoje?")).toBe("resumo_dia");
    expect(parseQuestion("desmamei a 131")).toBeNull();
  });
});

describe("o que fazer hoje", () => {
  it("vai para tarefas + calendário", () => {
    expect(parseQuestion("o que tem pra fazer hoje?")).toBe("tarefas");
    expect(parseQuestion("quais manejos de hoje?")).toBe("tarefas");
    expect(parseQuestion("o que tem de tarefa pra hoje?")).toBe("tarefas");
  });
});

describe("pergunta sem ponto de interrogação", () => {
  it("o que fazer hoje", () => {
    expect(parseQuestion("o que fazer hoje")).toBe("tarefas");
    expect(parseQuestion("oq tem pra fazer")).toBe("tarefas");
  });
});

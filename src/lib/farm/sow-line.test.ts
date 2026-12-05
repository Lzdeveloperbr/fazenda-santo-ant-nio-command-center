import { describe, expect, it } from "vitest";
import { sowLine } from "./sow-line";

const today = "2026-12-05";
const b = (breeding_date: string, extra: Record<string, unknown> = {}) => ({
  breeding_date,
  expected_farrowing: null as string | null,
  pregnancy_check: "pendente",
  cycle_status: "ativo",
  ...extra,
});

describe("sowLine", () => {
  it("lactante mostra dias desde o parto e leitões com a porca", () => {
    const l = { farrowing_date: "2026-12-03", status: "maternidade", weaning_date: null };
    expect(sowLine("lactante", undefined, l, 12, 3, today)).toBe("Pariu há 2 dias · 12 leitões");
    expect(sowLine("lactante", undefined, { ...l, farrowing_date: today }, 1, 1, today)).toBe(
      "Pariu hoje · 1 leitão",
    );
  });

  it("gestante mostra o dia da gestação e a data prevista do ciclo", () => {
    const cycle = b("2026-08-28", {
      expected_farrowing: "2026-12-20",
      pregnancy_check: "positivo",
    });
    expect(sowLine("gestante", cycle, undefined, null, 2, today)).toBe(
      "Dia 99 de gestação · parto 20/12",
    );
  });

  it("coberta avisa quando falta diagnóstico", () => {
    expect(sowLine("coberta", b("2026-12-04"), undefined, null, 0, today)).toBe(
      "Coberta há 1 dia · sem diagnóstico",
    );
  });

  it("vazia: desmame, retorno ao cio e diagnóstico negativo", () => {
    const weaned = {
      farrowing_date: "2026-11-05",
      status: "desmamada",
      weaning_date: "2026-12-01",
    };
    const old = b("2026-07-14", { cycle_status: "parido" });
    expect(sowLine("vazia", old, weaned, null, 4, today)).toBe("Desmamou há 4 dias · 4 partos");
    expect(
      sowLine("vazia", b("2026-11-12", { cycle_status: "retorno" }), weaned, null, 4, today),
    ).toBe("Voltou ao cio · 4 partos");
    expect(
      sowLine(
        "vazia",
        b("2026-11-01", { cycle_status: "negativo", pregnancy_check: "negativo" }),
        undefined,
        null,
        1,
        today,
      ),
    ).toBe("Diagnóstico negativo · 1 parto");
  });

  it("sem registros: só a contagem de partos", () => {
    expect(sowLine("vazia", undefined, undefined, null, 0, today)).toBe("Nunca pariu");
    expect(sowLine("descartada", undefined, undefined, null, 5, today)).toBe("5 partos");
  });
});

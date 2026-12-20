import { describe, expect, it } from "vitest";
import { fmtDec, fmtNum } from "@/lib/farm";
import { brMoney, parseMoneyBR } from "@/lib/numbers";

describe("números no jeito brasileiro", () => {
  it("usa vírgula decimal", () => {
    expect(fmtDec(24.5)).toBe("24,5");
    expect(fmtDec(12.345, 2)).toBe("12,35");
    expect(fmtDec(-1.25, 1)).toBe("-1,3");
    expect(fmtNum(6.2)).toBe("6,2");
    expect(fmtNum(1.455)).toBe("1,46");
    expect(fmtNum(7)).toBe("7");
  });
});

describe("valor em reais digitado", () => {
  it("entende o jeito brasileiro (ponto de milhar, vírgula decimal)", () => {
    expect(parseMoneyBR("1.500,00")).toBe(1500);
    expect(parseMoneyBR("1.500")).toBe(1500);
    expect(parseMoneyBR("2.000.000")).toBe(2000000);
    expect(parseMoneyBR("1500,5")).toBe(1500.5);
    expect(parseMoneyBR("35,90")).toBe(35.9);
    expect(parseMoneyBR("R$ 1.234,56")).toBe(1234.56);
    expect(parseMoneyBR(" 80 ")).toBe(80);
  });

  it("aceita ponto decimal quando não parece milhar", () => {
    expect(parseMoneyBR("1500.50")).toBe(1500.5);
    expect(parseMoneyBR("12.5")).toBe(12.5);
    expect(parseMoneyBR("0.250")).toBe(0.25);
  });

  it("vazio é nulo e texto estranho vira NaN (a tela avisa, não grava outro valor)", () => {
    expect(parseMoneyBR("")).toBeNull();
    expect(parseMoneyBR(null)).toBeNull();
    for (const bad of ["abc", "1,2,3", "1.50,00", "12,", "0x10", "1e3", "1.500.5", "--5"])
      expect(Number.isNaN(parseMoneyBR(bad) as number)).toBe(true);
  });

  it("negativo continua negativo para a tela recusar", () => {
    expect(parseMoneyBR("-5")).toBe(-5);
    expect(parseMoneyBR("-1.500,00")).toBe(-1500);
  });

  it("mostra o valor no formato brasileiro", () => {
    expect(brMoney(1500)).toBe("1.500,00");
    expect(brMoney(35.9)).toBe("35,90");
  });
});

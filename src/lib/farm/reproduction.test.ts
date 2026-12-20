import { describe, expect, it } from "vitest";
import { isActiveSowStatus, litterEventError } from "./reproduction";

describe("situação das matrizes", () => {
  it("mantém no plantel somente as situações reprodutivas ativas", () => {
    expect(["vazia", "coberta", "gestante", "lactante"].every(isActiveSowStatus)).toBe(true);
    expect(["descartada", "morta", "transferida"].some(isActiveSowStatus)).toBe(false);
  });
});

describe("limites dos eventos da leitegada", () => {
  it("bloqueia uma morte acima dos 3 leitões vivos", () => {
    expect(litterEventError({ eventType: "morte", quantity: 4, live: 3 })).toContain("3 leitões");
    expect(litterEventError({ eventType: "morte", quantity: 3, live: 3 })).toBeNull();
  });

  it("bloqueia uma transferência de saída acima dos 3 leitões vivos", () => {
    expect(litterEventError({ eventType: "transferencia_saida", quantity: 4, live: 3 })).toContain("3 leitões");
    expect(litterEventError({ eventType: "transferencia_saida", quantity: 2, live: 3 })).toBeNull();
  });

  it("aceita desmame com o número real (até os 5 da conta da porca) e bloqueia acima", () => {
    expect(litterEventError({ eventType: "desmame", quantity: 4, live: 5 })).toBeNull();
    expect(litterEventError({ eventType: "desmame", quantity: 5, live: 5 })).toBeNull();
    expect(litterEventError({ eventType: "desmame", quantity: 6, live: 5 })).toContain("5 leitões");
    expect(litterEventError({ eventType: "desmame", quantity: 0, live: 5 })).toContain("maior que zero");
  });

  it("exige quantidade inteira e positiva nas contagens", () => {
    expect(litterEventError({ eventType: "morte", quantity: 0, live: 3 })).toContain("maior que zero");
    expect(litterEventError({ eventType: "transferencia_entrada", quantity: 1.5, live: 3 })).toContain("inteira");
  });

  it("exige peso médio maior que zero", () => {
    expect(litterEventError({ eventType: "pesagem", quantity: 0, live: 3, value: 0 })).toContain("maior que zero");
    expect(litterEventError({ eventType: "pesagem", quantity: 0, live: 3, value: 1.25 })).toBeNull();
  });

  it("barra peso impossível de leitão (texto, zero, negativo ou peso da leitegada inteira)", () => {
    const base = { eventType: "morte", quantity: 1, live: 5 };
    expect(litterEventError({ ...base, weightKg: 1.2 })).toBeNull();
    expect(litterEventError({ ...base, weightKg: null })).toBeNull();
    expect(litterEventError({ ...base, weightKg: Number.NaN })).toContain("Peso do leitão");
    expect(litterEventError({ ...base, weightKg: -1 })).toContain("Peso do leitão");
    expect(litterEventError({ ...base, weightKg: 0 })).toContain("maior que zero");
    const wean = { eventType: "desmame", quantity: 5, live: 5 };
    expect(litterEventError({ ...wean, weightKg: 6.5 })).toBeNull();
    expect(litterEventError({ ...wean, weightKg: 75 })).toContain("Peso médio por leitão");
    expect(litterEventError({ eventType: "pesagem", quantity: 0, live: 5, value: 6.5 })).toBeNull();
    expect(litterEventError({ eventType: "pesagem", quantity: 0, live: 5, value: 80 })).toContain("não da leitegada inteira");
  });
});

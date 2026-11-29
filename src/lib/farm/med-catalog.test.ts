import { describe, expect, it } from "vitest";
import { groupOf, missingFromCatalog, PHOTO_CATALOG } from "./med-catalog";

describe("catálogo da farmácia (fotos)", () => {
  it("antibióticos e ocitocina exigem receita; nenhum produto traz dose", () => {
    for (const m of PHOTO_CATALOG.filter(
      (x) => x.therapeutic_class === "Antibiótico" || /ocitocina/i.test(x.active_ingredient ?? ""),
    ))
      expect(m.requires_veterinary_prescription).toBe(true);
    expect(JSON.stringify(PHOTO_CATALOG)).not.toMatch(/\d+\s*mL\s*(por|\/)\s*(kg|leit|animal)/i);
  });
  it("não repete o que já está cadastrado, sem diferenciar acento e maiúscula", () => {
    const left = missingFromCatalog(["PLACENCAL", "ferron b12", "Tintura de iodo 10 %"]);
    expect(left.find((m) => m.name === "Placencal")).toBeUndefined();
    expect(left.find((m) => m.name === "Ferron B-12")).toBeUndefined();
    expect(left.find((m) => m.name === "Tintura de Iodo 10%")).toBeUndefined();
    expect(left).toHaveLength(PHOTO_CATALOG.length - 3);
    expect(new Set(PHOTO_CATALOG.map((m) => m.name)).size).toBe(PHOTO_CATALOG.length);
  });
  it("grupo desconhecido vai para Outros", () => expect(groupOf("x")).toBe("Outros"));
});

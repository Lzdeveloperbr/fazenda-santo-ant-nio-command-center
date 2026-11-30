import { describe, expect, it } from "vitest";
import { CHAPTERS, MANUAL_GROUPS, searchManual } from "./content";
import { FIGURES } from "./figures";

const ROUTES = [
  "/painel",
  "/rotina",
  "/gestacao",
  "/manejo-guiado",
  "/parto",
  "/vacinas",
  "/sanidade",
  "/farmacia-tabela",
  "/relatorios",
  "/financeiro",
];

describe("manual da granja", () => {
  it("ids únicos, grupos válidos, figuras e links existentes", () => {
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
    for (const c of CHAPTERS) {
      expect(MANUAL_GROUPS).toContain(c.group);
      for (const s of c.sections)
        for (const b of s.blocks) {
          if (b.t === "fig") expect(typeof FIGURES[b.id]).toBe("function");
          if (b.t === "link") expect(ROUTES).toContain(b.to);
        }
    }
  });
  it("cobre os assuntos pedidos", () => {
    for (const id of [
      "coleta-semen",
      "preparo-semen",
      "inseminacao",
      "cio",
      "parto",
      "leitoes",
      "doencas",
      "remedios",
      "lucro",
      "rotina",
    ])
      expect(CHAPTERS.map((c) => c.id)).toContain(id);
  });
  it("busca sem acento", () => {
    expect(searchManual("diluicao semen").map((c) => c.id)).toContain("preparo-semen");
    expect(searchManual("teste do lombo").map((c) => c.id)).toContain("cio");
    expect(searchManual("zzzz")).toEqual([]);
  });
  it("não traz dose de remédio", () => {
    const all = JSON.stringify(CHAPTERS);
    expect(all).not.toMatch(/\d+\s*mL\s*(?:por|\/)\s*(?:kg|leit|animal)/i);
  });
  it("todas as figuras desenham", () => {
    for (const [k, f] of Object.entries(FIGURES))
      expect(f(k === "diseaseIcons" ? "febre" : undefined)).toContain("<svg");
  });
});

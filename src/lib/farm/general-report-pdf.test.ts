import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createPdf, filledColumns, numberColumnStyles, pdfText, tableFontSize, tablePdfDoc } from "@/lib/pdf";
import { generalReportPdfDoc } from "./general-report-pdf";
import { buildGeneralReport, ALL_SECTIONS } from "./general-report";
import { sampleInput, sampleOptions } from "./general-report.fixture";

/** Para olhar o PDF de exemplo: REPORT_PDF_OUT=/pasta npx vitest run general-report-pdf */
const out = process.env["REPORT_PDF_OUT"];
const save = (name: string, data: ArrayBuffer) => {
  if (out) writeFileSync(`${out}/${name}`, Buffer.from(data));
};
const text = (data: ArrayBuffer) => Buffer.from(data).toString("latin1");

describe("PDF", () => {
  it("troca símbolos que a fonte do PDF não tem", () => {
    expect(pdfText("a − b → c ≥ 1 kg 🐷")).toBe("a - b -> c >= 1 kg ");
    expect(pdfText("Média “ok” — ação · 5÷2")).toBe("Média “ok” — ação · 5÷2");
  });

  it("relatório geral: A4 em pé, várias folhas, numeradas", async () => {
    const r = buildGeneralReport(sampleInput, { ...sampleOptions, sections: ALL_SECTIONS });
    const doc = await generalReportPdfDoc(r);
    const data = doc.output("arraybuffer");
    save("relatorio-geral.pdf", data);
    expect(text(data).startsWith("%PDF-")).toBe(true);
    const pages = doc.getNumberOfPages();
    expect(pages).toBeGreaterThan(2);
    doc.setPage(1);
    expect(Math.round(doc.internal.pageSize.getWidth())).toBe(210);
  });

  it("tabela da Central: deitada quando tem muitas colunas", async () => {
    const header = ["Matriz", "Cobertura", "Tipo", "Reprodutor", "Sêmen", "Doses", "Responsável", "Diagnóstico", "Situação", "Encerrado em"];
    const rows = Array.from({ length: 45 }, (_, i) => [
      String(100 + i),
      "30/11/2026",
      "Inseminação",
      i % 3 ? "Amarelo" : null,
      null,
      1,
      "André",
      "Pendente",
      "Ativo",
      null,
    ]);
    const doc = await tablePdfDoc({
      farmName: "Granja Teste",
      title: "Histórico reprodutivo",
      lines: ["Período: 15/09/2026 a 13/12/2026"],
      header,
      rows,
      footer: "Gerado em 13/12/2026",
    });
    const data = doc.output("arraybuffer");
    save("central.pdf", data);
    expect(Math.round(doc.internal.pageSize.getWidth())).toBe(297);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });

  it("valor em R$ cabe numa linha só e as colunas de número não estouram a folha", async () => {
    const { doc } = await createPdf(false);
    const st = numberColumnStyles(doc, [false, true], [["Receitas", "+R$ 10.150,00"]], 11);
    expect(st[0]).toBeUndefined();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    expect(st[1]!.minCellWidth).toBeGreaterThan(doc.getTextWidth("+R$ 10.150,00") + 3.6);
    // Muitas colunas largas: encolhem juntas até 70% da largura útil (186 mm em pé).
    const many = numberColumnStyles(doc, Array(8).fill(true), [Array(8).fill("R$ 1.234.567,89")], 11);
    const total = Object.values(many).reduce((a, c) => a + c.minCellWidth, 0);
    expect(total).toBeLessThanOrEqual(186 * 0.7 + 0.01);
  });

  it("tira do PDF só as colunas sem nenhum registro e usa letra maior com menos colunas", () => {
    expect(filledColumns(["A", "B", "C"], [["x", null, 0], ["", undefined, null]])).toEqual([0, 2]);
    expect(filledColumns(["A", "B"], [])).toEqual([]);
    expect(tableFontSize(6)).toBe(12);
    expect(tableFontSize(10)).toBe(11);
    expect(tableFontSize(14)).toBe(9);
  });
});

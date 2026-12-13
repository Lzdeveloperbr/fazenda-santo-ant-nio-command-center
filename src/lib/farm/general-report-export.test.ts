import { describe, expect, it } from "vitest";
import { buildGeneralReport } from "./general-report";
import { plainTitle, reportFileName, reportHeaderLines, reportToSheets } from "./general-report-export";
import { sampleInput, sampleOptions } from "./general-report.fixture";

describe("relatório geral na planilha", () => {
  const r = buildGeneralReport(sampleInput, sampleOptions);
  const sheets = reportToSheets(r);

  it("uma aba por área, na ordem do relatório", () => {
    expect(sheets.map((s) => s.name)).toEqual([
      "Resumo",
      "Indicadores",
      "Reprodução",
      "Partos",
      "Maternidade",
      "Desmame",
      "Sanidade",
      "Ração e estoque",
      "Plantel",
      "Financeiro",
      "Programação",
      "Observações",
    ]);
  });

  it("resumo com cabeçalho, destaques e o texto", () => {
    const rows = sheets[0]!.rows.map((x) => x.cells);
    expect(rows[0]).toEqual(["Relatório geral da granja — Granja Teste"]);
    expect(rows[1]).toEqual(["Período: 07/12/2026 a 13/12/2026 (7 dias)"]);
    expect(rows).toContainEqual(["Partos", "2", "anterior: 1"]);
    expect(rows.some((c) => String(c[0]).startsWith("Morreram 4 leitões"))).toBe(true);
  });

  it("tabelas com unidade no cabeçalho e números crus para somar", () => {
    const desmame = sheets.find((s) => s.name === "Desmame")!.rows;
    const header = desmame.find((x) => x.cells[0] === "Data")!;
    expect(header.cells).toContain("Mortalidade (%)");
    const line = desmame.find((x) => x.cells[0] === "10/12/2026")!;
    expect(line.cells).toEqual(["10/12/2026", "101", 25, 14, 11, 3, 21.4, 6.2]);
    expect(line.formats?.[6]).toBe("pct");
    const fin = sheets.find((s) => s.name === "Financeiro")!.rows;
    expect(fin.find((x) => x.cells[0] === "Tipo")!.cells).toContain("Valor (R$)");
  });

  it("nome do arquivo e títulos", () => {
    expect(reportFileName(r, "pdf")).toBe("relatorio-geral-2026-12-07-a-2026-12-13.pdf");
    expect(plainTitle("3. Partos")).toBe("Partos");
    expect(reportHeaderLines(r)).toEqual([
      "Período: 07/12/2026 a 13/12/2026 (7 dias)",
      "Comparado com: 30/11/2026 a 06/12/2026",
      "Gerado em 13/12/2026 às 15:42 por Ana",
    ]);
  });
});

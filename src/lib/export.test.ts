import { describe, expect, it } from "vitest";
import { buildCsv, safeCell, slug, isExportReady } from "./export";

describe("exportação", () => {
  it("bloqueia fontes incompletas e libera relatório carregado", () => {
    expect(isExportReady(true, true, null)).toBe(false);
    expect(isExportReady(false, true, new Error("Fonte indisponível"))).toBe(false);
    expect(isExportReady(false, false, null)).toBe(false);
    expect(isExportReady(false, true, null)).toBe(true);
  });
  it("neutraliza fórmulas e formata números em pt-BR", () => {
    expect(safeCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(safeCell("-3")).toBe("'-3");
    expect(safeCell(-3.5)).toBe("-3,5");
    expect(safeCell(null)).toBe("");
  });
  it("monta CSV com cabeçalho da fazenda e aspas escapadas", () => {
    const csv = buildCsv(
      "Mortalidade",
      ["Matriz", "Obs"],
      [["M-1", 'disse "oi"']],
      new Date(2026, 10, 25, 10, 0),
    );
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe('"Fazenda Santo Antônio — Mortalidade"');
    expect(lines[3]).toBe('"Matriz";"Obs"');
    expect(lines[4]).toBe('"M-1";"disse ""oi"""');
  });
  it("gera nomes de arquivo sem acento", () => {
    expect(slug("Relatório de Ração")).toBe("relatorio-de-racao");
  });
});

describe("xlsx", () => {
  it("gera um pacote válido com texto protegido e números como números", async () => {
    const { buildXlsx } = await import("./export");
    const { unzipSync, strFromU8 } = await import("fflate");
    const bytes = await buildXlsx("Teste <&>", ["Nome", "Qtd"], [["=SUM(A1)", 3.5], [null, 2]]);
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).toContain("<v>3.5</v>");
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('<autoFilter ref="A4:B6"/>');
    expect(sheet).toContain('customWidth="1"');
    expect(strFromU8(files["xl/workbook.xml"]!)).toContain('name="Teste &lt;&amp;&gt;"');
  });
});

describe("planilha com várias abas", () => {
  it("nomes de aba válidos e sem repetir", async () => {
    const { sheetNames } = await import("./export");
    expect(sheetNames(["Ração e estoque", "a/b:c", "Ração e estoque", "x".repeat(40)])).toEqual([
      "Ração e estoque",
      "a b c",
      "Ração e estoque 2",
      "x".repeat(31),
    ]);
  });
  it("uma aba por área, números como números com formato e texto protegido", async () => {
    const { buildXlsxBook } = await import("./export");
    const { unzipSync, strFromU8 } = await import("fflate");
    const bytes = await buildXlsxBook([
      {
        name: "Resumo",
        rows: [{ cells: ["Relatório"], kind: "title" }, { cells: ["=1+1"] }],
        widths: [30],
      },
      {
        name: "Financeiro",
        rows: [
          { cells: ["Categoria", "Valor (R$)", "%"], kind: "bold" },
          { cells: ["Ração", 2500.5, 21.4], formats: ["text", "money", "pct"] },
          { cells: ["Total", 2500.5, null], kind: "bold", formats: ["text", "money", "pct"] },
        ],
      },
    ]);
    const files = unzipSync(bytes);
    const book = strFromU8(files["xl/workbook.xml"]!);
    expect(book).toContain('name="Resumo"');
    expect(book).toContain('name="Financeiro"');
    const s1 = strFromU8(files["xl/worksheets/sheet1.xml"]!);
    expect(s1).toContain('s="2"'); // título
    expect(s1).toContain("=1+1</t>"); // texto, nunca fórmula
    expect(s1).not.toContain("<f>");
    const s2 = strFromU8(files["xl/worksheets/sheet2.xml"]!);
    expect(s2).toContain('<c r="B2" s="10"><v>2500.5</v></c>'); // dinheiro
    expect(s2).toContain('<c r="C2" s="6"><v>21.4</v></c>'); // uma casa
    expect(s2).toContain('<c r="B3" s="11"><v>2500.5</v></c>'); // total em negrito
    expect(strFromU8(files["[Content_Types].xml"]!)).toContain("/xl/worksheets/sheet2.xml");
  });
});

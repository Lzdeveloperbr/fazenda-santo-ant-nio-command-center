/**
 * PDF do relatório geral: o mesmo documento da tela, em A4 em pé, com letra grande.
 * Gerado no aparelho (nada é enviado para fora).
 */
import type { RowInput } from "jspdf-autotable";
import {
  alignNumbers,
  contentWidth,
  createPdf,
  decoratePages,
  drawTitle,
  lastTableEnd,
  lineHeight,
  numberColumnStyles,
  pageHeight,
  pageWidth,
  PDF_BOTTOM,
  PDF_GREEN,
  PDF_INK,
  PDF_LINE,
  PDF_MARGIN,
  PDF_SOFT,
  PDF_TINT,
  PDF_TOP,
  pdfText,
  tableStyle,
  type PdfDoc,
} from "@/lib/pdf";
import type { Cell } from "@/lib/export";
import {
  fmtCell,
  type ColFormat,
  type GeneralReport,
  type ReportBlock,
  type ReportTable,
} from "./general-report";
import { reportHeaderLines, reportPeriod } from "./general-report-export";

const P_SIZE = 11.5; // texto corrido
const L_SIZE = 11; // listas e observações
const T_SIZE = 10; // tabelas (menos colunas: letra maior)

/** Célula de total: vazio fica em branco (não "—"). */
const footCell = (v: Cell, f: ColFormat) =>
  v === null || v === undefined || v === "" ? "" : fmtCell(v, f);

export async function generalReportPdf(r: GeneralReport): Promise<Blob> {
  return (await generalReportPdfDoc(r)).output("blob");
}

export async function generalReportPdfDoc(r: GeneralReport): Promise<PdfDoc> {
  const { doc, autoTable } = await createPdf(false);
  doc.setProperties({
    title: pdfText(`${r.title} — ${r.farmName}`),
    subject: pdfText(`Período: ${reportPeriod(r)}`),
    creator: pdfText(r.farmName),
  });
  const W = pageWidth(doc);
  const bottom = pageHeight(doc) - PDF_BOTTOM;
  const CW = contentWidth(doc);
  let y = drawTitle(doc, { farmName: r.farmName, title: r.title, lines: reportHeaderLines(r) });

  const newPage = () => {
    doc.addPage();
    y = PDF_TOP + 2;
  };
  const ensure = (h: number) => {
    if (y + h > bottom) newPage();
  };
  const setFont = (size: number, style: "normal" | "bold" | "italic", color = PDF_INK) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const paragraph = (
    text: string,
    size = P_SIZE,
    style: "normal" | "bold" | "italic" = "normal",
    color = PDF_INK,
    indent = 0,
  ) => {
    setFont(size, style, color);
    const lh = lineHeight(doc, size);
    for (const l of doc.splitTextToSize(pdfText(text), CW - indent) as string[]) {
      ensure(lh);
      doc.text(l, PDF_MARGIN + indent, y + lh * 0.75);
      y += lh;
    }
  };

  // ---------------------------------------------------- destaques
  if (r.highlights.length) {
    const cols = 4;
    const gap = 3;
    const bw = (CW - gap * (cols - 1)) / cols;
    const bh = 23;
    for (let i = 0; i < r.highlights.length; i += cols) {
      ensure(bh + gap);
      r.highlights.slice(i, i + cols).forEach((h, j) => {
        const x = PDF_MARGIN + j * (bw + gap);
        doc.setFillColor(...PDF_TINT);
        doc.roundedRect(x, y, bw, bh, 2, 2, "F");
        setFont(9, "normal", PDF_SOFT);
        doc.text((doc.splitTextToSize(pdfText(h.label), bw - 5) as string[])[0] ?? "", x + 2.5, y + 5.5);
        // Valor: diminui a letra até caber na caixa.
        let size = 18;
        setFont(size, "bold", PDF_GREEN);
        while (size > 10 && doc.getTextWidth(pdfText(h.value)) > bw - 5) setFont(--size, "bold", PDF_GREEN);
        doc.text(pdfText(h.value), x + 2.5, y + 13.5);
        setFont(8.5, "normal", PDF_SOFT);
        doc.text((doc.splitTextToSize(pdfText(h.detail), bw - 5) as string[])[0] ?? "", x + 2.5, y + 19.5);
      });
      y += bh + gap;
    }
    y += 4;
  }

  // ---------------------------------------------------- seções
  /** Altura aproximada de uma linha de tabela (letra + respiro), em mm. */
  const rowH = lineHeight(doc, T_SIZE) + 3.6;
  /**
   * Espaço que o começo de um bloco precisa para não ficar sozinho no pé da folha.
   * Tabela curta vai inteira junto com o título; tabela longa precisa de ao menos 3 linhas.
   */
  const startOf = (b: ReportBlock) => {
    if (b.kind !== "table") return lineHeight(doc, P_SIZE) * 2;
    const t = b.table;
    if (!t.rows.length) return 16;
    const whole = 8 + rowH * (1 + t.rows.length + (t.foot?.length ?? 0));
    return whole <= 95 ? whole : 8 + rowH * 4;
  };
  const table = (t: ReportTable) => {
    // Título junto com a tabela (nunca sozinho no pé da folha).
    ensure(startOf({ kind: "table", table: t }));
    setFont(12, "bold");
    for (const l of doc.splitTextToSize(pdfText(t.title), CW) as string[]) {
      doc.text(l, PDF_MARGIN, y + 4);
      y += 5.6;
    }
    y += 1;
    if (!t.rows.length) {
      paragraph(t.empty, L_SIZE, "italic", PDF_SOFT);
    } else {
      const n = t.header.length;
      const cells = t.rows.map((row) =>
        Array.isArray(row)
          ? t.header.map((_, i) => pdfText(fmtCell(row[i], t.format[i] ?? "text")))
          : pdfText(row.group),
      );
      const body: RowInput[] = cells.map((c) =>
        Array.isArray(c)
          ? c
          : [
              {
                content: c,
                colSpan: n,
                styles: { fillColor: [232, 241, 235], textColor: PDF_GREEN, fontStyle: "bold" },
              },
            ],
      );
      const foot = t.foot?.map((row) =>
        t.header.map((_, i) => pdfText(footCell(row[i], t.format[i] ?? "text"))),
      );
      const size = n <= 5 ? T_SIZE + 1 : n <= 7 ? T_SIZE : T_SIZE - 0.5;
      const numeric = t.header.map(
        (_, i) => (t.align?.[i] ?? (t.format[i] === "text" ? "left" : "right")) === "right",
      );
      const plain = [...cells.filter((c): c is string[] => Array.isArray(c)), ...(foot ?? [])];
      autoTable(doc, {
        ...tableStyle(size),
        startY: y,
        head: [t.header.map(pdfText)],
        body,
        ...(foot?.length ? { foot } : {}),
        columnStyles: numberColumnStyles(doc, numeric, plain, size),
        didParseCell: alignNumbers(numeric),
      });
      y = lastTableEnd(doc, y) + 2;
    }
    if (t.note) paragraph(t.note, 9, "italic", PDF_SOFT);
    y += 5;
  };

  for (const s of r.sections) {
    // Título da seção sempre junto com o começo do primeiro bloco.
    ensure(14 + (s.blocks[0] ? startOf(s.blocks[0]) : 0));
    setFont(15, "bold", PDF_GREEN);
    doc.text(pdfText(s.title), PDF_MARGIN, y + 5);
    y += 7.5;
    doc.setDrawColor(...PDF_LINE);
    doc.setLineWidth(0.4);
    doc.line(PDF_MARGIN, y, W - PDF_MARGIN, y);
    y += 4.5;
    for (const b of s.blocks) {
      if (b.kind === "p") {
        paragraph(b.text);
        y += 2.2;
      } else if (b.kind === "list") {
        for (const item of b.items) {
          setFont(L_SIZE, "normal");
          ensure(lineHeight(doc, L_SIZE));
          doc.text("•", PDF_MARGIN + 1, y + lineHeight(doc, L_SIZE) * 0.75);
          paragraph(item, L_SIZE, "normal", PDF_INK, 5);
          y += 1;
        }
        y += 2;
      } else table(b.table);
    }
    y += 3;
  }

  // ---------------------------------------------------- assinaturas
  signatures(doc, () => y, (v) => (y = v), ensure);

  decoratePages(doc, {
    farmName: r.farmName,
    header: `Relatório geral · ${reportPeriod(r)}`,
    footer: `Gerado em ${r.generatedAt}${r.author ? ` por ${r.author}` : ""} · Somente dados lançados no sistema`,
  });
  return doc;
}

function signatures(doc: PdfDoc, getY: () => number, setY: (y: number) => void, ensure: (h: number) => void) {
  ensure(22);
  const y = getY() + 12;
  const W = pageWidth(doc);
  const w = (W - 2 * PDF_MARGIN - 16) / 2;
  doc.setDrawColor(...PDF_SOFT);
  doc.setLineWidth(0.3);
  doc.line(PDF_MARGIN, y, PDF_MARGIN + w, y);
  doc.line(W - PDF_MARGIN - w, y, W - PDF_MARGIN, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...PDF_SOFT);
  doc.text("Responsável pela granja", PDF_MARGIN + w / 2, y + 5, { align: "center" });
  doc.text(pdfText("Médico-veterinário responsável"), W - PDF_MARGIN - w / 2, y + 5, { align: "center" });
  setY(y + 10);
}

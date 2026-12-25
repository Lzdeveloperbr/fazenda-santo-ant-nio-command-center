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
import { generatedLine, reportHeaderLines, reportPeriod } from "./general-report-export";

const P_SIZE = 11.5; // texto corrido
const L_SIZE = 11; // listas e observações
const T_SIZE = 10; // tabelas (menos colunas: letra maior)
const BAR_ROW = 7.5; // altura de cada barra, em mm
const SIGN_SPACE = 22; // linhas de assinatura, em mm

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
    if (b.kind === "bars") return 12 + b.items.length * BAR_ROW;
    if (b.kind !== "table") return lineHeight(doc, P_SIZE) * 2;
    const t = b.table;
    if (!t.rows.length) return 16;
    const whole = 8 + rowH * (1 + t.rows.length + (t.foot?.length ?? 0));
    return whole <= 95 ? whole : 8 + rowH * 4;
  };
  /** Barras horizontais: nome, barra proporcional ao maior valor e o número escrito. */
  const bars = (b: Extract<ReportBlock, { kind: "bars" }>) => {
    ensure(startOf(b));
    setFont(12, "bold");
    doc.text(pdfText(b.title), PDF_MARGIN, y + 4);
    y += 7.5;
    const labelW = 30;
    const textW = 42;
    const barMax = CW - labelW - textW;
    const max = Math.max(0, ...b.items.map((i) => i.value)) || 1;
    for (const item of b.items) {
      ensure(BAR_ROW);
      setFont(10, "normal");
      doc.text(pdfText(item.label), PDF_MARGIN, y + 4.6);
      // Sem valor não há barra: só o texto ("sem anotação").
      const w = item.value > 0 ? Math.max(2.5, (barMax * item.value) / max) : 0;
      if (w) {
        doc.setFillColor(...PDF_GREEN);
        doc.roundedRect(PDF_MARGIN + labelW, y + 1, w, BAR_ROW - 2.5, 1, 1, "F");
      }
      setFont(10, w ? "bold" : "italic", w ? PDF_INK : PDF_SOFT);
      doc.text(pdfText(item.text), PDF_MARGIN + labelW + w + (w ? 2.5 : 0), y + 4.8);
      y += BAR_ROW;
    }
    y += 5;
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

  /** Altura aproximada de um bloco inteiro, em mm. */
  const heightOf = (b: ReportBlock) => {
    const linesOf = (text: string, size: number, indent = 0) => {
      setFont(size, "normal");
      return (doc.splitTextToSize(pdfText(text), CW - indent) as string[]).length;
    };
    if (b.kind === "p") return linesOf(b.text, P_SIZE) * lineHeight(doc, P_SIZE) + 2.2;
    if (b.kind === "list")
      return b.items.reduce((h, i) => h + linesOf(i, L_SIZE, 5) * lineHeight(doc, L_SIZE) + 1, 2);
    if (b.kind === "bars") return startOf(b);
    const t = b.table;
    return t.rows.length ? 8 + rowH * (1 + t.rows.length + (t.foot?.length ?? 0)) + 12 : 20;
  };

  r.sections.forEach((s, index) => {
    // O último assunto vai para a folha nova junto com as assinaturas (elas nunca ficam
    // sozinhas numa folha em branco).
    if (index === r.sections.length - 1) {
      const whole = 12 + s.blocks.reduce((h, b) => h + heightOf(b), 0) + 3 + SIGN_SPACE;
      if (y + whole > bottom && whole < bottom - PDF_TOP - 2) newPage();
    }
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
      } else if (b.kind === "bars") bars(b);
      else table(b.table);
    }
    y += 3;
  });

  // ---------------------------------------------------- assinaturas
  signatures(doc, () => y, (v) => (y = v), ensure, r.signatures);

  decoratePages(doc, {
    farmName: r.farmName,
    header: `${r.headerLabel ?? "Relatório geral"} · ${reportPeriod(r)}`,
    footer: `${generatedLine(r)} · ${r.footerNote ?? "Somente dados lançados no sistema"}`,
  });
  return doc;
}

function signatures(
  doc: PdfDoc,
  getY: () => number,
  setY: (y: number) => void,
  ensure: (h: number) => void,
  [left, right]: [string, string] = ["Responsável pela granja", "Médico-veterinário responsável"],
) {
  ensure(SIGN_SPACE);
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
  doc.text(pdfText(left), PDF_MARGIN + w / 2, y + 5, { align: "center" });
  doc.text(pdfText(right), W - PDF_MARGIN - w / 2, y + 5, { align: "center" });
  setY(y + 10);
}

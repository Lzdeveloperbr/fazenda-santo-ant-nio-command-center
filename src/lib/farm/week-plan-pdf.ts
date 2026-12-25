/**
 * Programação da semana em PDF para imprimir e pendurar no galpão: um dia por bloco, com um
 * quadradinho para marcar cada porca, leitegada ou tarefa, e linhas para anotações no fim.
 */
import {
  contentWidth,
  createPdf,
  decoratePages,
  drawTitle,
  lineHeight,
  PDF_BOTTOM,
  PDF_GREEN,
  PDF_INK,
  PDF_LINE,
  PDF_MARGIN,
  PDF_SOFT,
  PDF_TINT,
  PDF_TOP,
  pageHeight,
  pageWidth,
  pdfText,
  type PdfDoc,
  type RGB,
} from "@/lib/pdf";
import { planCounts, shortDate, weekdayName, type PlanDay, type PlanTask } from "./week-plan";

export type WeekPlanDoc = {
  farmName: string;
  days: PlanDay[];
  generatedAt: string;
  author: string;
};

export const weekPlanFileName = (from: string, to: string) =>
  `programacao-da-semana-${from}-a-${to}.pdf`;

const BOX = 3.8; // quadradinho para marcar, em mm
const GAP = 6; // espaço entre nomes na mesma linha
const WHO_SIZE = 11;
const ROW = 6.4; // altura de uma linha de nomes
const NOTE_LINES = 4;

const br = (iso: string) => `${shortDate(iso)}/${iso.slice(0, 4)}`;

export async function weekPlanPdf(p: WeekPlanDoc): Promise<Blob> {
  return (await weekPlanPdfDoc(p)).output("blob");
}

export async function weekPlanPdfDoc(p: WeekPlanDoc): Promise<PdfDoc> {
  const { doc } = await createPdf(false);
  const from = p.days[0]?.date ?? "";
  const to = p.days.at(-1)?.date ?? "";
  const period = `${br(from)} a ${br(to)}`;
  doc.setProperties({
    title: pdfText(`Programação da semana — ${p.farmName}`),
    subject: pdfText(period),
    creator: pdfText(p.farmName),
  });
  const CW = contentWidth(doc);
  const bottom = pageHeight(doc) - PDF_BOTTOM;
  const generated = `Gerado em ${p.generatedAt}${p.author ? ` por ${p.author}` : ""}`;
  let y = drawTitle(doc, {
    farmName: p.farmName,
    title: "Programação da semana",
    lines: [
      `De ${weekdayName(from)}, ${br(from)}, a ${weekdayName(to)}, ${br(to)}`,
      "Marque o quadradinho quando fizer e registre no app.",
    ],
  });

  const font = (
    size: number,
    style: "normal" | "bold" | "italic" = "normal",
    color: RGB = PDF_INK,
  ) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const lines = (text: string, width: number) =>
    doc.splitTextToSize(pdfText(text), width) as string[];
  const newPage = () => {
    doc.addPage();
    y = PDF_TOP + 2;
  };
  const ensure = (h: number) => {
    if (y + h > bottom) newPage();
  };
  const box = (x: number, top: number) => {
    doc.setDrawColor(...PDF_INK);
    doc.setLineWidth(0.35);
    doc.rect(x, top, BOX, BOX);
  };

  const counts = planCounts(p.days);
  if (counts.length) {
    const text = `Na semana  -  ${counts.map((c) => `${c.label}: ${c.count}`).join("  ·  ")}`;
    font(10, "normal", PDF_INK);
    const rows = lines(text, CW - 8);
    const lh = lineHeight(doc, 10);
    const h = rows.length * lh + 5;
    doc.setFillColor(...PDF_TINT);
    doc.roundedRect(PDF_MARGIN, y, CW, h, 2, 2, "F");
    rows.forEach((l, i) => doc.text(l, PDF_MARGIN + 4, y + 2.5 + lh * (i + 0.75)));
    y += h + 6;
  }

  /** Posição de cada nome: várias colunas na mesma linha, quebrando quando não cabe. */
  const flow = (t: PlanTask) => {
    const rows: { x: number; label: string; note: string }[][] = [[]];
    let x = 0;
    for (const w of t.who) {
      const note = [w.note, w.since ? `era ${shortDate(w.since)}` : ""].filter(Boolean).join(", ");
      const label = pdfText(w.label);
      const small = note ? pdfText(` (${note})`) : "";
      font(WHO_SIZE);
      let width = BOX + 1.8 + doc.getTextWidth(label);
      font(9);
      width += doc.getTextWidth(small);
      if (x > 0 && x + width > CW - 6) {
        rows.push([]);
        x = 0;
      }
      rows.at(-1)!.push({ x, label, note: small });
      x += width + GAP;
    }
    return rows;
  };

  const heightOf = (t: PlanTask) => {
    font(11.5, "bold");
    const title = lines(t.title, CW - 6).length * lineHeight(doc, 11.5);
    font(9);
    const detail = t.detail ? lines(t.detail, CW - 6).length * lineHeight(doc, 9) : 0;
    return title + detail + (t.who.length ? flow(t).length * ROW : 0) + 3;
  };

  const drawTask = (t: PlanTask) => {
    const rows = t.who.length ? flow(t) : [];
    ensure(Math.min(heightOf(t), bottom - PDF_TOP - 4));
    const single = !t.who.length;
    const indent = single ? BOX + 3 : 6;
    font(11.5, "bold");
    const title = t.since ? `${t.title} (era ${shortDate(t.since)})` : t.title;
    const lh = lineHeight(doc, 11.5);
    if (single) box(PDF_MARGIN + 1, y + (lh - BOX) / 2 + 0.2);
    for (const l of lines(title, CW - indent)) {
      ensure(lh);
      doc.text(l, PDF_MARGIN + indent, y + lh * 0.75);
      y += lh;
    }
    if (t.detail) {
      font(9, "normal", PDF_SOFT);
      const dh = lineHeight(doc, 9);
      for (const l of lines(t.detail, CW - indent)) {
        ensure(dh);
        doc.text(l, PDF_MARGIN + indent, y + dh * 0.75);
        y += dh;
      }
    }
    for (const row of rows) {
      ensure(ROW);
      for (const w of row) {
        const x = PDF_MARGIN + 6 + w.x;
        box(x, y + 1.3);
        font(WHO_SIZE);
        doc.text(w.label, x + BOX + 1.8, y + 4.6);
        if (w.note) {
          const at = x + BOX + 1.8 + doc.getTextWidth(w.label);
          font(9, "normal", PDF_SOFT);
          doc.text(w.note, at, y + 4.6);
        }
      }
      y += ROW;
    }
    y += 2.5;
  };

  for (const d of p.days) {
    const HEAD = 8.5;
    const first = d.tasks[0];
    // O dia nunca fica sozinho no pé da folha.
    ensure(HEAD + (first ? Math.min(heightOf(first), 45) : 7) + 2);
    doc.setFillColor(...PDF_GREEN);
    doc.roundedRect(PDF_MARGIN, y, CW, HEAD, 1.5, 1.5, "F");
    font(12, "bold", [255, 255, 255]);
    const name = weekdayName(d.date);
    doc.text(
      pdfText(`${name[0]!.toUpperCase()}${name.slice(1)}, ${shortDate(d.date)}`),
      PDF_MARGIN + 3,
      y + 5.8,
    );
    if (d.holiday) {
      font(10, "normal", [255, 255, 255]);
      doc.text(pdfText(d.holiday.name), pageWidth(doc) - PDF_MARGIN - 3, y + 5.6, {
        align: "right",
      });
    }
    y += HEAD + 3;
    if (!d.tasks.length) {
      font(10, "italic", PDF_SOFT);
      doc.text(pdfText("Nada programado."), PDF_MARGIN + 6, y + 3);
      y += 7;
    }
    for (const t of d.tasks) drawTask(t);
    y += 3;
  }

  // Anotações à mão.
  ensure(10 + NOTE_LINES * 8);
  font(12, "bold", PDF_GREEN);
  doc.text("Anotações", PDF_MARGIN, y + 4);
  y += 6;
  doc.setDrawColor(...PDF_LINE);
  doc.setLineWidth(0.3);
  for (let i = 0; i < NOTE_LINES; i++) {
    y += 8;
    doc.line(PDF_MARGIN, y, pageWidth(doc) - PDF_MARGIN, y);
  }

  decoratePages(doc, {
    farmName: p.farmName,
    header: `Programação da semana · ${period}`,
    footer: `${generated} · Somente dados lançados no sistema`,
  });
  return doc;
}

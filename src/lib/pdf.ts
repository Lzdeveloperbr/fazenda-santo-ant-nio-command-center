/**
 * PDF de verdade (arquivo), gerado no próprio aparelho, sem enviar dados para fora.
 * Letra grande e escura, cabeçalho e rodapé com número da página em todas as folhas.
 * Usado pela Central de relatórios e pelo relatório geral.
 */
import type { jsPDF } from "jspdf";
import type { CellHook, RowInput, UserOptions } from "jspdf-autotable";
import { download, type Cell } from "@/lib/export";

export type RGB = [number, number, number];
/** Verde da marca (o mesmo tom do app). */
export const PDF_GREEN: RGB = [27, 77, 52];
/** Verde bem claro para destaques e totais. */
export const PDF_TINT: RGB = [223, 245, 231];
export const PDF_INK: RGB = [20, 24, 22];
export const PDF_SOFT: RGB = [75, 82, 78];
export const PDF_LINE: RGB = [196, 204, 199];
/** Margem lateral, em mm. */
export const PDF_MARGIN = 12;
/** Onde o conteúdo começa nas folhas seguintes (abaixo do cabeçalho), em mm. */
export const PDF_TOP = 17;
/** Espaço reservado para o rodapé, em mm. */
export const PDF_BOTTOM = 15;

export type PdfDoc = jsPDF;
type AutoTableFn = (doc: jsPDF, options: UserOptions) => void;

/**
 * As fontes padrão do PDF não têm alguns símbolos: troca pelo equivalente simples.
 * Acentos do português, “aspas”, travessão (—), · e ÷ continuam.
 */
export function pdfText(s: string): string {
  return s
    .replace(/[\u00a0\u2007\u202f]/g, " ")
    .replace(/−/g, "-")
    .replace(/[→➜]/g, "->")
    .replace(/≈/g, "~")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/[^\n\x20-\x7e¡-ÿ–—“”•€]/gu, "");
}

/** Número e texto como aparecem na tela (pt-BR); vazio vira "—". */
export function pdfCell(v: Cell): string {
  if (v === null || v === undefined || v === "") return "—";
  return pdfText(typeof v === "number" ? v.toLocaleString("pt-BR") : String(v));
}

// O PDF só é gerado no aparelho: no servidor a biblioteca nem entra no pacote.
const loadLibs = import.meta.env.SSR
  ? null
  : () => Promise.all([import("jspdf"), import("jspdf-autotable"), import("./brand-logo")]);

/** Logo da granja de cada documento (fica de fora se a imagem não carregar). */
const logos = new WeakMap<jsPDF, string>();

export async function createPdf(landscape = false) {
  if (!loadLibs) throw new Error("O PDF é gerado no aparelho.");
  const [{ jsPDF }, mod, brand] = await loadLibs();
  const autoTable = (mod.autoTable ?? mod.default) as AutoTableFn;
  const doc = new jsPDF({
    unit: "mm",
    format: "a4",
    orientation: landscape ? "landscape" : "portrait",
    compress: true,
  });
  doc.setLineHeightFactor(1.3);
  logos.set(doc, brand.BRAND_LOGO_PNG);
  return { doc, autoTable };
}

/** Desenha a logo; devolve false (e segue sem ela) se a imagem falhar. */
function drawLogo(doc: jsPDF, x: number, y: number, size: number) {
  const png = logos.get(doc);
  if (!png) return false;
  try {
    doc.addImage(png, "PNG", x, y, size, size, "marca-granja", "FAST");
    return true;
  } catch {
    logos.delete(doc);
    return false;
  }
}

export const pageWidth = (doc: jsPDF) => doc.internal.pageSize.getWidth();
export const pageHeight = (doc: jsPDF) => doc.internal.pageSize.getHeight();
/** Largura útil (entre as margens). */
export const contentWidth = (doc: jsPDF) => pageWidth(doc) - 2 * PDF_MARGIN;
/** Altura de uma linha de texto em mm, para o tamanho de letra dado (pt). */
export const lineHeight = (doc: jsPDF, size: number) =>
  (size * doc.getLineHeightFactor() * 25.4) / 72;

function font(
  doc: jsPDF,
  size: number,
  style: "normal" | "bold" | "italic" = "normal",
  color: RGB = PDF_INK,
) {
  doc.setFont("helvetica", style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

/** Bloco de título da primeira folha. Devolve a altura (y) onde o conteúdo continua. */
export function drawTitle(
  doc: jsPDF,
  o: { farmName: string; title: string; lines: string[] },
): number {
  const W = pageWidth(doc);
  // Logo à esquerda do título; o texto começa depois dela.
  const LOGO = 19;
  const x = drawLogo(doc, PDF_MARGIN, 8, LOGO) ? PDF_MARGIN + LOGO + 5 : PDF_MARGIN;
  const width = W - PDF_MARGIN - x;
  let y = 14;
  font(doc, 10.5, "bold", PDF_GREEN);
  doc.text(pdfText(o.farmName.toUpperCase()), x, y);
  y += 9;
  font(doc, 21, "bold");
  for (const l of doc.splitTextToSize(pdfText(o.title), width) as string[]) {
    doc.text(l, x, y);
    y += 8;
  }
  y -= 1.5;
  font(doc, 11.5, "normal", PDF_SOFT);
  for (const line of o.lines) {
    for (const l of doc.splitTextToSize(pdfText(line), width) as string[]) {
      doc.text(l, x, y);
      y += 5.4;
    }
  }
  y = Math.max(y + 0.5, x > PDF_MARGIN ? 8 + LOGO + 3 : 0);
  doc.setDrawColor(...PDF_GREEN);
  doc.setLineWidth(0.7);
  doc.line(PDF_MARGIN, y, W - PDF_MARGIN, y);
  return y + 7;
}

/** Faixa verde, cabeçalho (a partir da 2ª folha) e rodapé com "Página X de Y" em todas as folhas. */
export function decoratePages(doc: jsPDF, o: { farmName: string; header: string; footer: string }) {
  const W = pageWidth(doc);
  const H = pageHeight(doc);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFillColor(...PDF_GREEN);
    doc.rect(0, 0, W, 3, "F");
    doc.setDrawColor(...PDF_LINE);
    doc.setLineWidth(0.3);
    if (i > 1) {
      const x = drawLogo(doc, PDF_MARGIN, 5.4, 5.6) ? PDF_MARGIN + 7.4 : PDF_MARGIN;
      font(doc, 9, "bold", PDF_GREEN);
      doc.text(pdfText(o.farmName.toUpperCase()), x, 10);
      font(doc, 9, "normal", PDF_SOFT);
      doc.text(pdfText(o.header), W - PDF_MARGIN, 10, { align: "right" });
      doc.line(PDF_MARGIN, 12.5, W - PDF_MARGIN, 12.5);
    }
    doc.line(PDF_MARGIN, H - 11, W - PDF_MARGIN, H - 11);
    font(doc, 8.5, "normal", PDF_SOFT);
    const page = `Página ${i} de ${n}`;
    const room = W - 2 * PDF_MARGIN - doc.getTextWidth(page) - 6;
    const foot = (doc.splitTextToSize(pdfText(o.footer), room) as string[])[0] ?? "";
    doc.text(foot, PDF_MARGIN, H - 6.5);
    doc.text(page, W - PDF_MARGIN, H - 6.5, { align: "right" });
  }
}

/** Opções de tabela com letra grande e contraste alto (mesmo visual nos dois relatórios). */
export function tableStyle(fontSize: number): Partial<UserOptions> {
  return {
    theme: "grid",
    margin: { left: PDF_MARGIN, right: PDF_MARGIN, top: PDF_TOP, bottom: PDF_BOTTOM },
    showHead: "everyPage",
    showFoot: "lastPage",
    rowPageBreak: "avoid",
    styles: {
      font: "helvetica",
      fontSize,
      cellPadding: { top: 1.7, bottom: 1.7, left: 1.8, right: 1.8 },
      textColor: PDF_INK,
      lineColor: PDF_LINE,
      lineWidth: 0.2,
      overflow: "linebreak",
      valign: "middle",
    },
    headStyles: { fillColor: PDF_GREEN, textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: PDF_TINT, textColor: PDF_INK, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [246, 248, 247] },
  };
}

/** Alinha à direita as colunas de número (cabeçalho, corpo e total). */
export function alignNumbers(numeric: boolean[]): CellHook {
  return (data) => {
    if (numeric[data.column.index] && (data.cell.colSpan ?? 1) === 1)
      data.cell.styles.halign = "right";
  };
}

/**
 * Largura mínima das colunas de número, para o valor caber numa linha só
 * ("R$ 9.000,00" não quebra entre o "R$" e o número). Se as colunas de número
 * juntas passarem de 70% da largura útil, todas encolhem na mesma proporção.
 */
export function numberColumnStyles(
  doc: jsPDF,
  numeric: boolean[],
  rows: string[][],
  fontSize: number,
): Record<number, { minCellWidth: number }> {
  font(doc, fontSize, "bold");
  const widths = numeric.map((isNum, i) =>
    isNum ? Math.min(48, Math.max(0, ...rows.map((r) => doc.getTextWidth(r[i] ?? ""))) + 4.2) : 0,
  );
  const total = widths.reduce((a, b) => a + b, 0);
  const scale = Math.min(1, (contentWidth(doc) * 0.7) / (total || 1));
  const out: Record<number, { minCellWidth: number }> = {};
  widths.forEach((w, i) => {
    if (w > 4.2) out[i] = { minCellWidth: w * scale };
  });
  return out;
}

/** Y onde a última tabela terminou. */
export function lastTableEnd(doc: jsPDF, fallback: number) {
  return (
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? fallback
  );
}

export type TablePdfInput = {
  farmName: string;
  title: string;
  lines: string[];
  header: string[];
  rows: Cell[][];
  note?: string | undefined;
  footer: string;
};

/** Tabela única (Central de relatórios): deitada quando tem muitas colunas, letra grande. */
export async function tablePdf(p: TablePdfInput): Promise<Blob> {
  return (await tablePdfDoc(p)).output("blob");
}

/** Colunas que têm ao menos um valor (as totalmente vazias só ocupariam espaço com "—"). */
export function filledColumns(header: string[], rows: Cell[][]) {
  return header
    .map((_, i) => i)
    .filter((i) => rows.some((r) => r[i] !== null && r[i] !== undefined && r[i] !== ""));
}

/** Letra da tabela pelo número de colunas: quanto menos colunas, maior a letra. */
export function tableFontSize(columns: number) {
  return columns <= 8 ? 12 : columns <= 10 ? 11 : columns <= 12 ? 10 : 9;
}

export async function tablePdfDoc(p: TablePdfInput): Promise<PdfDoc> {
  // Sem linhas, mostra o cabeçalho inteiro; com linhas, só as colunas com algum registro.
  const keep = p.rows.length ? filledColumns(p.header, p.rows) : p.header.map((_, i) => i);
  const dropped = p.header.filter((_, i) => !keep.includes(i));
  const header = keep.map((i) => p.header[i] ?? "");
  const rows = p.rows.map((r) => keep.map((i) => r[i]));
  const landscape = header.length > 5;
  const { doc, autoTable } = await createPdf(landscape);
  doc.setProperties({ title: pdfText(`${p.title} — ${p.farmName}`), creator: pdfText(p.farmName) });
  let y = drawTitle(doc, { farmName: p.farmName, title: p.title, lines: p.lines });
  const notes = [
    p.note ?? "",
    dropped.length
      ? `Colunas deixadas de fora por não terem nenhum dado lançado: ${dropped.join(", ")}.`
      : "",
  ].filter(Boolean);
  for (const note of notes) {
    font(doc, 11, "italic", PDF_SOFT);
    for (const l of doc.splitTextToSize(pdfText(note), contentWidth(doc)) as string[]) {
      doc.text(l, PDF_MARGIN, y);
      y += lineHeight(doc, 11);
    }
    y += 1.5;
  }
  if (notes.length) y += 1;
  const numeric = header.map((_, i) => {
    const vals = rows.map((r) => r[i]).filter((v) => v !== null && v !== undefined && v !== "");
    return vals.length > 0 && vals.every((v) => typeof v === "number");
  });
  if (!rows.length) {
    font(doc, 13, "italic", PDF_SOFT);
    doc.text("Nenhum registro para estes filtros.", PDF_MARGIN, y + 3);
  } else {
    const body = rows.map((r) => r.map(pdfCell));
    const size = tableFontSize(header.length);
    autoTable(doc, {
      ...tableStyle(size),
      startY: y,
      head: [header.map(pdfText)],
      body: body as RowInput[],
      columnStyles: numberColumnStyles(doc, numeric, body, size),
      didParseCell: alignNumbers(numeric),
    });
    y = lastTableEnd(doc, y) + 6;
    font(doc, 11, "normal", PDF_SOFT);
    if (y > pageHeight(doc) - PDF_BOTTOM - 4) {
      doc.addPage();
      y = PDF_TOP + 3;
    }
    doc.text(
      pdfText(
        `${rows.length.toLocaleString("pt-BR")} ${rows.length === 1 ? "linha" : "linhas"}. Somente dados registrados no sistema; “—” indica ausência de registro.`,
      ),
      PDF_MARGIN,
      y,
    );
  }
  decoratePages(doc, { farmName: p.farmName, header: p.title, footer: p.footer });
  return doc;
}

/**
 * Compartilha o PDF (WhatsApp, e-mail, Drive…) quando o aparelho permite; senão baixa o arquivo.
 * "cancelled" = a pessoa fechou a janela de compartilhar.
 */
export async function shareOrDownload(
  blob: Blob,
  filename: string,
  title: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: blob.type || "application/pdf" });
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  if (nav?.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return "shared";
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return "cancelled";
      // Sem permissão para compartilhar direto (ex.: demorou para gerar): baixa o arquivo.
    }
  }
  download(filename, blob, blob.type || "application/pdf");
  return "downloaded";
}

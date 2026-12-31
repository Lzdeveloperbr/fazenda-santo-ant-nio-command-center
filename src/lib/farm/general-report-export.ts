/**
 * Relatório geral → planilha (uma aba por área) e textos de cabeçalho/arquivo.
 * Funções puras, testadas; o PDF e a tela usam os mesmos textos.
 */
import type { Cell, XlsxRow, XlsxSheet } from "@/lib/export";
import { brDate, type ColFormat, type GeneralReport, type ReportTable } from "./general-report";

/** "07/12/2026 a 13/12/2026" */
export const reportPeriod = (r: Pick<GeneralReport, "from" | "to">) =>
  `${brDate(r.from)} a ${brDate(r.to)}`;

export const generatedLine = (r: Pick<GeneralReport, "generatedAt" | "author">) =>
  `Gerado em ${r.generatedAt}${r.author ? ` por ${r.author}` : ""}`;

/** Linhas abaixo do título (tela, PDF e planilha). */
export function reportHeaderLines(r: GeneralReport): string[] {
  if (r.headerLines) return r.headerLines;
  return [
    `Período: ${reportPeriod(r)} (${r.days} ${r.days === 1 ? "dia" : "dias"})`,
    r.compared === false
      ? "Sem comparação: nada foi lançado no período anterior"
      : `Comparado com: ${reportPeriod(r.previous)}`,
    generatedLine(r),
  ];
}

/** relatorio-geral-2026-12-07-a-2026-12-13.pdf */
export const reportFileName = (r: Pick<GeneralReport, "from" | "to">, ext: "pdf" | "xlsx") =>
  `relatorio-geral-${r.from}-a-${r.to}.${ext}`;

/** "3. Partos" → "Partos" */
export const plainTitle = (t: string) => t.replace(/^\d+\.\s*/, "");

const SHEET: Record<string, string> = {
  resumo: "Resumo",
  indicadores: "Indicadores",
  reproducao: "Reprodução",
  partos: "Partos",
  maternidade: "Maternidade",
  desmame: "Desmame",
  sanidade: "Sanidade",
  racao: "Ração e estoque",
  lotes: "Lotes",
  plantel: "Plantel",
  financeiro: "Financeiro",
  programacao: "Programação",
  observacoes: "Observações",
};

/** Na planilha o número fica cru: a unidade vai para o cabeçalho. */
function headerFor(h: string, f: ColFormat | undefined) {
  if (f === "pct" && !h.includes("%")) return `${h} (%)`;
  if (f === "money" && !h.includes("R$")) return `${h} (R$)`;
  return h;
}

function tableRows(t: ReportTable): XlsxRow[] {
  const rows: XlsxRow[] = [
    { cells: [t.title], kind: "bold" },
    { cells: t.header.map((h, i) => headerFor(h, t.format[i])), kind: "bold" },
  ];
  if (!t.rows.length) rows.push({ cells: [t.empty], kind: "note" });
  for (const r of t.rows)
    rows.push(Array.isArray(r) ? { cells: r, formats: t.format } : { cells: [r.group], kind: "bold" });
  for (const f of t.foot ?? []) rows.push({ cells: f, kind: "bold", formats: t.format });
  if (t.note) rows.push({ cells: [t.note], kind: "note" });
  rows.push({ cells: [] });
  return rows;
}

/** Larguras das colunas pelo conteúdo das tabelas (textos corridos não alargam a coluna A). */
function widthsFor(tables: ReportTable[]) {
  const w: number[] = [];
  const see = (cells: Cell[]) =>
    cells.forEach((c, i) => {
      const len = c === null || c === undefined ? 0 : String(c).length;
      w[i] = Math.max(w[i] ?? 10, Math.min(48, len + 2));
    });
  for (const t of tables) {
    see(t.header.map((h, i) => headerFor(h, t.format[i])));
    for (const r of t.rows.slice(0, 300)) if (Array.isArray(r)) see(r);
    for (const f of t.foot ?? []) see(f);
  }
  return w;
}

export function reportToSheets(r: GeneralReport): XlsxSheet[] {
  const sheets: XlsxSheet[] = [];
  const head: XlsxRow[] = [
    { cells: [`${r.title} — ${r.farmName}`], kind: "title" },
    ...reportHeaderLines(r).map((l) => ({ cells: [l] })),
    { cells: ["Somente dados lançados no sistema. “—” = sem registro."], kind: "note" },
    { cells: [] },
  ];
  for (const s of r.sections) {
    const rows: XlsxRow[] =
      s.id === "resumo"
        ? [
            ...head,
            { cells: ["Destaques", "Valor", "Detalhe"], kind: "bold" },
            ...r.highlights.map((h) => ({ cells: [h.label, h.value, h.detail] })),
            { cells: [] },
          ]
        : [{ cells: [`${r.farmName} · ${reportPeriod(r)}`], kind: "note" }];
    rows.push({ cells: [s.title], kind: "title" }, { cells: [] });
    const tables: ReportTable[] = [];
    for (const b of s.blocks) {
      if (b.kind === "p") rows.push({ cells: [b.text] });
      else if (b.kind === "list") rows.push(...b.items.map((i) => ({ cells: [`• ${i}`] })));
      else if (b.kind === "bars")
        rows.push(
          { cells: [b.title], kind: "bold" },
          ...b.items.map((i) => ({ cells: [i.label, i.value] })),
          { cells: [] },
        );
      else {
        tables.push(b.table);
        rows.push(...tableRows(b.table));
      }
    }
    const widths = tables.length ? widthsFor(tables) : [];
    if (s.id === "resumo") {
      // Destaques: nome, valor e detalhe.
      widths[0] = Math.max(widths[0] ?? 0, 30);
      widths[1] = Math.max(widths[1] ?? 0, 18);
      widths[2] = Math.max(widths[2] ?? 0, 30);
    }
    sheets.push({ name: SHEET[s.id] ?? plainTitle(s.title), rows, widths });
  }
  return sheets;
}

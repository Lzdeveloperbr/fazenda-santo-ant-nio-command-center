/** Exportação de tabelas. Funções de montagem são puras e testadas. */
export type Cell = string | number | null | undefined;

/** Fontes incompletas ou falhas impedem exportação. */
export function isExportReady(loading: boolean, hasData: boolean, error: unknown): boolean {
  return !loading && hasData && !error;
}

/** Evita que planilhas executem conteúdo começando com =, +, -, @ (injeção de fórmula). */
export function safeCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? String(v).replace(".", ",") : String(v);
  return typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function buildCsv(
  title: string,
  header: string[],
  rows: Cell[][],
  generatedAt = new Date(),
) {
  const esc = (v: Cell) => `"${safeCell(v).replace(/"/g, '""')}"`;
  return [
    `"Fazenda Santo Antônio — ${title.replace(/"/g, '""')}"`,
    `"Gerado em ${generatedAt.toLocaleString("pt-BR")}"`,
    "",
    header.map(esc).join(";"),
    ...rows.map((r) => r.map(esc).join(";")),
  ].join("\r\n");
}

export function slug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function download(filename: string, content: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** Dia no relógio do aparelho (no Brasil, depois das 21h o UTC já é o dia seguinte). */
function localDay() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function downloadCsv(title: string, header: string[], rows: Cell[][]) {
  download(
    `${slug(title)}-${localDay()}.csv`,
    "\ufeff" + buildCsv(title, header, rows),
    "text/csv;charset=utf-8",
  );
}

const xmlEsc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function colName(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Planilha .xlsx mínima (uma aba), com título da fazenda e cabeçalho em negrito. */
export async function buildXlsx(title: string, header: string[], rows: Cell[][], generatedAt = new Date()): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import("fflate");
  const all: { cells: Cell[]; style: number }[] = [
    { cells: [`Fazenda Santo Antônio — ${title}`], style: 1 },
    { cells: [`Gerado em ${generatedAt.toLocaleString("pt-BR")}`], style: 0 },
    { cells: [], style: 0 },
    { cells: header, style: 1 },
    ...rows.map((r) => ({ cells: r, style: 0 })),
  ];
  const sheetRows = all.map((r, ri) => {
    const cells = r.cells.map((v, ci) => {
      const ref = `${colName(ci)}${ri + 1}`;
      const st = r.style ? ` s="${r.style}"` : "";
      if (v === null || v === undefined || v === "") return "";
      if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
      // Texto sempre como texto (nunca fórmula).
      return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xmlEsc(String(v))}</t></is></c>`;
    }).join("");
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join("");
  const columns = header.map((h, i) => {
    const width = Math.min(48, Math.max(14, h.length + 2, ...rows.slice(0, 200).map((r) => String(r[i] ?? "").length + 2)));
    return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`;
  }).join("");
  const filter = header.length ? `<autoFilter ref="A4:${colName(header.length - 1)}${Math.max(4, rows.length + 4)}"/>` : "";
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${sheetRows}</sheetData>${filter}</worksheet>`;
  const sheetName = xmlEsc(title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Relatório");
  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    "xl/worksheets/sheet1.xml": sheet,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

export async function downloadXlsx(title: string, header: string[], rows: Cell[][]) {
  const data = await buildXlsx(title, header, rows);
  download(`${slug(title)}-${localDay()}.xlsx`, data as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// ---- Planilha com várias abas (relatório geral) ----

/** Como mostrar um número na planilha (o valor continua número, para somar). */
export type XlsxFormat = "text" | "int" | "dec1" | "dec2" | "pct" | "money";
export type XlsxRow = {
  cells: Cell[];
  /** title = título grande; bold = cabeçalho/total; note = observação em itálico. */
  kind?: "title" | "bold" | "note";
  formats?: XlsxFormat[];
};
export type XlsxSheet = { name: string; rows: XlsxRow[]; widths?: number[] };

/** Nome de aba válido e único (até 31 caracteres, sem []:*?/\). */
export function sheetNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const base = raw.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Aba";
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
    used.add(name.toLowerCase());
    return name;
  });
}

// Estilos: 0 normal · 1 negrito · 2 título · 3 nota; depois número normal/negrito por formato.
const NUM_STYLE: Record<Exclude<XlsxFormat, "text">, [number, number]> = {
  int: [4, 5],
  dec1: [6, 7],
  pct: [6, 7],
  dec2: [8, 9],
  money: [10, 11],
};
const BOOK_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.0"/><numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00;-&quot;R$&quot; #,##0.00"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="12"><xf fontId="0" xfId="0"/><xf fontId="1" xfId="0" applyFont="1"/><xf fontId="2" xfId="0" applyFont="1"/><xf fontId="3" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" fontId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="4" fontId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="1" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function bookSheetXml(sheet: XlsxSheet) {
  const sheetRows = sheet.rows
    .map((r, ri) => {
      const textStyle = r.kind === "title" ? 2 : r.kind === "bold" ? 1 : r.kind === "note" ? 3 : 0;
      const cells = r.cells
        .map((v, ci) => {
          if (v === null || v === undefined || v === "") return "";
          const ref = `${colName(ci)}${ri + 1}`;
          if (typeof v === "number" && Number.isFinite(v)) {
            const f = r.formats?.[ci];
            const st = f && f !== "text" ? NUM_STYLE[f][r.kind === "bold" ? 1 : 0] : textStyle;
            return `<c r="${ref}"${st ? ` s="${st}"` : ""}><v>${v}</v></c>`;
          }
          // Texto sempre como texto (nunca fórmula).
          return `<c r="${ref}" t="inlineStr"${textStyle ? ` s="${textStyle}"` : ""}><is><t xml:space="preserve">${xmlEsc(String(v))}</t></is></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  const widths = sheet.widths ?? [];
  const cols = widths.length
    ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(8, Math.min(80, w))}" customWidth="1"/>`).join("")}</cols>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews>${cols}<sheetData>${sheetRows}</sheetData></worksheet>`;
}

/** Planilha .xlsx com várias abas, números como números (somáveis) e textos seguros. */
export async function buildXlsxBook(sheets: XlsxSheet[]): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import("fflate");
  const list = sheets.length ? sheets : [{ name: "Relatório", rows: [] }];
  const names = sheetNames(list.map((s) => s.name));
  const files: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": BOOK_STYLES,
  };
  list.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = bookSheetXml(s)));
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

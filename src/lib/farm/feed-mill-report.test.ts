import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { millDays, millEntry, millRecord, type MillKg } from "./feed-mill";
import { buildMillReport, millReportFileName, type MillReportInput } from "./feed-mill-report";
import { generalReportPdfDoc } from "./general-report-pdf";
import { reportToSheets } from "./general-report-export";
import type { ReportBlock, ReportTable } from "./general-report";

/** Para olhar o PDF de exemplo: REPORT_PDF_OUT=/pasta npx vitest run feed-mill-report */
const out = process.env["REPORT_PDF_OUT"];

let n = 0;
const entry = (date: string, kg: MillKg, obs?: string) => {
  const r = millRecord({ date, at: `${date}T12:00:00.000Z`, kg, ...(obs ? { obs } : {}) });
  return millEntry({ id: `id-${n++}`, monitoring_date: date, notes: r.notes })!;
};

const sheet = millDays([
  // Antes do período (serve para a comparação).
  entry("2026-11-20", { gestacao: 600 }),
  entry("2026-12-02", { gestacao: 1000, lactacao: 1000, pre400: 300, terminacao: 1000 }),
  entry("2026-12-03", { crescimento: 500, terminacao: 500 }, "Faltou núcleo"),
  entry("2026-12-09", { gestacao: 320, lactacao: 360.5 }),
  entry("2026-12-16", { inicial2: 1000 }),
]);

const input: MillReportInput = {
  days: sheet,
  from: "2026-12-01",
  to: "2026-12-25",
  today: "2026-12-25",
  price: { value: 60, date: "2026-12-23", source: "cepea" },
  farmName: "Granja Teste",
  author: "Gerente",
  generatedAt: "25/12/2026 às 08:00",
  waiting: 0,
};

const blocks = (r: ReturnType<typeof buildMillReport>, id: string): ReportBlock[] =>
  r.sections.find((s) => s.id === id)?.blocks ?? [];
const text = (r: ReturnType<typeof buildMillReport>) =>
  blocks(r, "resumo")
    .map((b) => (b.kind === "p" ? b.text : ""))
    .join(" ");
const table = (r: ReturnType<typeof buildMillReport>, id: string) =>
  (blocks(r, id).find((b) => b.kind === "table") as { table: ReportTable }).table;

describe("relatório do milho", () => {
  it("resume quilos, sacas e gasto estimado, com a comparação só do que foi anotado", () => {
    const r = buildMillReport(input);
    // 3.300 + 1.000 + 680,5 + 1.000 = 5.980,5 kg = 99,7 sacas; a R$ 60 = R$ 5.980,50.
    expect(r.highlights.map((h) => h.value)).toEqual([
      "5.980,5 kg",
      "R$ 5.980,50",
      "4",
      "1.495,1 kg",
    ]);
    expect(text(r)).toContain("5.980,5 kg de milho (99,7 sacas de 60 kg), anotados em 4 dias");
    expect(text(r)).toContain("indicador CEPEA/ESALQ de 23/12/2026");
    expect(text(r)).toContain("Onde foi mais milho: Terminação, com 1.500 kg (25% do total)");
    expect(text(r)).toContain("O dia de maior uso foi 02/12/2026, com 3.300 kg");
    expect(text(r)).toContain(
      "Nos 25 dias anteriores (06/11/2026 a 30/11/2026) foram anotados 600 kg em 1 dia.",
    );
    expect(r.headerLines?.[0]).toBe("Período: 01/12/2026 a 25/12/2026 (25 dias)");
  });

  it("tabela por ração, semanas e folha só com as rações usadas", () => {
    const r = buildMillReport(input);
    const feeds = table(r, "racao");
    expect(feeds.rows[0]).toEqual([
      "Terminação",
      "1.500",
      "25",
      expect.closeTo(25.08, 1),
      "R$ 1.500,00",
    ]);
    expect(feeds.rows).toHaveLength(6);
    expect(feeds.note).toBe("Sem milho anotado no período: Pré 200, Gado e Outros.");
    expect(feeds.foot?.[0]).toEqual(["Total", "5.980,5", "99,7", 100, "R$ 5.980,50"]);

    const weeks = table(r, "semanas");
    const rows = weeks.rows as unknown[][];
    expect(weeks.rows.map((w) => (w as unknown[])[0])).toEqual([
      "01/12 a 06/12",
      "07/12 a 13/12",
      "14/12 a 20/12",
      "21/12 a 25/12",
    ]);
    // Semana sem anotação não vira zero.
    expect(weeks.rows[3]).toEqual(["21/12 a 25/12", 0, null, null, null]);

    const days = table(r, "dias");
    expect(days.header).toEqual([
      "Dia",
      "Gest.",
      "Lact.",
      "Pré 400",
      "Inic. II",
      "Cresc.",
      "Term.",
      "Total",
    ]);
    expect(days.rows).toHaveLength(4);
    expect(days.rows[0]).toEqual([
      "02/12 qua",
      "1.000",
      "1.000",
      "300",
      null,
      null,
      "1.000",
      "3.300",
    ]);
    const obs = blocks(r, "observacoes")[0]!;
    expect(obs.kind === "list" && obs.items).toEqual(["03/12/2026: Faltou núcleo"]);
  });

  it("sem preço não inventa gasto; sem anotação não faz tabelas", () => {
    const semPreco = buildMillReport({ ...input, price: null });
    expect(semPreco.highlights[1]).toEqual({
      label: "Gasto estimado",
      value: "—",
      detail: "preço não carregou",
    });
    expect(table(semPreco, "racao").header).not.toContain("Gasto estimado");
    expect(semPreco.sections.map((s) => s.id)).not.toContain("preco");
    expect(text(semPreco)).toContain("O gasto não foi calculado");

    const vazio = buildMillReport({ ...input, from: "2026-10-01", to: "2026-10-31" });
    expect(vazio.hasData).toBe(false);
    expect(vazio.highlights).toEqual([]);
    expect(vazio.sections.map((s) => s.id)).toEqual(["resumo"]);
  });

  it("preço da granja e lançamentos ainda não enviados aparecem no texto", () => {
    const r = buildMillReport({
      ...input,
      price: { value: 55, date: "2026-12-10", source: "granja" },
      waiting: 2,
    });
    expect(text(r)).toContain("preço que a granja informou em 10/12/2026");
    expect(text(r)).toContain(
      "inclui 2 lançamentos feitos sem internet, que ainda não foram enviados",
    );
    expect(millReportFileName(input.from, input.to)).toBe(
      "milho-fabrica-de-racao-2026-12-01-a-2026-12-25.pdf",
    );
  });

  it("ano: mês a mês do primeiro ao último mês anotado", () => {
    const r = buildMillReport({ ...input, from: "2026-01-01" });
    expect(r.sections.map((x) => x.id)).toEqual(
      expect.arrayContaining(["racao", "meses", "semanas", "dias"]),
    );
    const months = table(r, "meses");
    expect((months.rows as unknown[][]).map((row) => row.slice(0, 3))).toEqual([
      ["nov/2026", 1, "600"],
      ["dez/2026", 4, "5.980,5"],
    ]);
    expect(months.foot?.[0]?.slice(0, 3)).toEqual(["Total", 5, "6.580,5"]);
    // O ano não vira uma lista de semanas vazias: do primeiro ao último lançamento.
    const weeks = table(r, "semanas");
    const rows = weeks.rows as unknown[][];
    expect(rows[0]?.[0]).toBe("16/11 a 22/11");
    expect(rows.at(-1)?.[0]).toBe("14/12 a 20/12");
    expect(weeks.note).toContain("não aparecem");
    // Um mês só (ou período curto) não precisa da tabela.
    expect(buildMillReport(input).sections.map((x) => x.id)).not.toContain("meses");
    expect(
      buildMillReport({ ...input, from: "2026-11-20", to: "2026-12-05" }).sections.map((x) => x.id),
    ).not.toContain("meses");
  });

  it("silo: o que falta para 30 dias aparece só se o período vai até hoje", () => {
    const silo = {
      count: { id: "c", date: "2026-12-24", at: "", kg: 500, type: "contagem" as const },
      arrivedSince: 0,
      usedSince: 0,
      balance: 500,
      avgPerDay: 100,
      daysLeft: 5,
      moves: [],
    };
    // 30 × 100 − 500 = 2.500 kg → 42 sacas × R$ 60 = R$ 2.520,00.
    expect(text(buildMillReport({ ...input, silo }))).toContain(
      "Para 30 dias, faltam cerca de 42 sacas (estimativa: R$ 2.520,00).",
    );
    expect(text(buildMillReport({ ...input, silo, to: "2026-12-20" }))).not.toContain("Silo:");
  });

  it("vira PDF A4 em pé (e linhas de planilha)", async () => {
    const r = buildMillReport(input);
    const doc = await generalReportPdfDoc(r);
    const data = doc.output("arraybuffer");
    if (out) writeFileSync(`${out}/milho.pdf`, Buffer.from(data));
    expect(Buffer.from(data).toString("latin1").startsWith("%PDF-")).toBe(true);
    expect(Math.round(doc.internal.pageSize.getWidth())).toBe(210);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    const sheets = reportToSheets(r);
    expect(sheets.length).toBeGreaterThan(0);
  });
});

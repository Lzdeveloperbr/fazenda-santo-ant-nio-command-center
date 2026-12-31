import { describe, expect, it } from "vitest";
import {
  ALL_SECTIONS,
  buildGeneralReport,
  DETAIL_LIMIT,
  fmtCell,
  herdNow,
  joinPt,
  rangePresets,
  reportRangeError,
  type GeneralReport,
  type ReportInput,
  type ReportOptions,
  type ReportTable,
} from "./general-report";

import { W, sampleInput as data, sampleOptions as opts } from "./general-report.fixture";
import { millRecord } from "./feed-mill";
import { reportHeaderLines } from "./general-report-export";

const section = (r: GeneralReport, id: string) => r.sections.find((s) => s.id === id)!;
const table = (r: GeneralReport, id: string, title: string): ReportTable => {
  for (const b of section(r, id).blocks) if (b.kind === "table" && b.table.title.startsWith(title)) return b.table;
  throw new Error(`tabela ${title} não encontrada`);
};
const text = (r: GeneralReport, id: string) =>
  section(r, id)
    .blocks.map((b) => (b.kind === "p" ? b.text : b.kind === "list" ? b.items.join("\n") : ""))
    .join("\n");
const rows = (t: ReportTable) => t.rows.filter((x): x is (string | number | null)[] => Array.isArray(x));

describe("relatório geral do período", () => {
  const r = buildGeneralReport(data, opts);

  it("identifica a granja, o período e o anterior de mesmo tamanho", () => {
    expect(r.farmName).toBe("Granja Teste");
    expect(r.days).toBe(7);
    expect(r.previous).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(r.hasData).toBe(true);
    expect(r.sections.map((s) => s.title)[0]).toBe("1. Resumo do período");
    expect(r.sections.at(-1)!.title).toMatch(/^\d+\. Observações sobre os dados$/);
  });

  it("escreve o resumo só com o que foi lançado, com concordância", () => {
    const t = text(r, "resumo");
    expect(t).toContain("de 07/12/2026 a 13/12/2026 (7 dias)");
    expect(t).toContain("Foram registradas 2 coberturas em 2 matrizes (1 por inseminação e 1 por monta natural).");
    expect(t).toContain("2 diagnósticos de gestação foram feitos: 1 positivo e 1 negativo, taxa de concepção de 50,0%.");
    expect(t).toContain("Também houve 1 retorno ao cio e 1 perda na gestação.");
    expect(t).toContain(
      "Houve 2 partos, com 26 leitões nascidos: 23 vivos (11,5 por parto), 2 natimortos (7,7% dos nascidos) e 1 mumificado (3,8%).",
    );
    // A diferença do desmame (e3) e a leitegada cancelada (e5) não entram.
    expect(t).toContain("Morreram 4 leitões na maternidade: 2 lançados na leitegada da porca e 2 lançados no geral.");
    expect(t).toContain("Motivos mais anotados: baixo peso / inanição (2) e esmagamento (1).");
    expect(t).toContain(
      "Foi desmamada 1 leitegada, com 11 leitões (11,0 por leitegada, aos 25 dias de idade e com 6,20 kg em média). A mortalidade até o desmame dessas leitegadas foi de 21,4%.",
    );
    expect(t).toContain(
      "Na sanidade houve 2 vacinações (13 animais), 1 tratamento (1 com antimicrobiano), 1 prescrição veterinária e 1 ocorrência sanitária. Hoje 2 tratamentos estão em período de carência.",
    );
    expect(t).toContain("Foram lançados 540 kg de ração consumida e 1.000 kg de entrada de ração. Hoje 2 itens estão abaixo do estoque mínimo.");
    expect(t).toContain("Hoje o plantel tem 5 matrizes ativas: 1 vazia, 2 gestantes e 2 lactantes. No período houve 1 entrada e 1 descarte.");
    expect(t).toContain("entraram R$ 10.000,00 e saíram R$ 2.500,00 em lançamentos pagos, resultado de R$ 7.500,00.");
    expect(t).toContain("Ficaram pendentes R$ 800,00 a pagar e R$ 0,00 a receber");
    expect(t).toContain("Em relação ao período anterior: partos 2 (antes 1), nascidos vivos 23 (antes 9), leitões desmamados 11 (antes 0), mortes de leitões 4 (antes 2) e coberturas 2 (antes 1).");
    expect(t).not.toContain("NaN");
    expect(t).not.toContain("undefined");
  });

  it("resumo do ano: sem nada lançado antes, não mostra comparação com zero", () => {
    // Em 2025 só há a data de entrada das matrizes, que é cadastro.
    const y = buildGeneralReport(data, {
      ...opts,
      from: "2026-01-01",
      to: "2026-12-31",
      today: "2026-12-31",
    });
    expect(y.compared).toBe(false);
    const t = text(y, "resumo");
    expect(t).toContain(
      "Nada foi lançado no período anterior (de 01/01/2025 a 31/12/2025), por isso não há comparação.",
    );
    expect(t).not.toContain("Em relação ao período anterior");
    expect(section(y, "indicadores").title).toBe("2. Indicadores");
    const ind = table(y, "indicadores", "Período");
    expect(ind.header).toEqual(["Indicador", "Período", "Como é contado"]);
    expect(rows(ind).every((x) => x.length === 3)).toBe(true);
    expect(y.highlights.map((h) => h.detail).join(" | ")).not.toContain("anterior");
    expect(reportHeaderLines(y)).toContain("Sem comparação: nada foi lançado no período anterior");
    // Com lançamentos antes, a comparação continua.
    expect(r.compared).toBe(true);
  });

  it("compara indicadores com o período anterior sem inventar valor", () => {
    const t = table(r, "indicadores", "Período");
    const line = (name: string) => rows(t).find((x) => x[0] === name)!;
    expect(line("Mortes de leitões")).toEqual(["Mortes de leitões", "4", "2", "+2", "na porca + no geral"]);
    expect(line("Taxa de concepção").slice(1, 4)).toEqual(["50,0%", "—", "—"]);
    expect(line("Mortalidade até o desmame").slice(1, 4)).toEqual(["21,4%", "—", "—"]);
    expect(line("Resultado").slice(1, 4)).toEqual(["R$ 7.500,00", "R$ 5.000,00", "+R$ 2.500,00"]);
    expect(line("Ração consumida (kg)").slice(1, 4)).toEqual(["540", "500", "+40"]);
    expect(line("Descartes de matrizes").slice(1, 4)).toEqual(["1", "0", "+1"]);
    expect(line("Mortes de matrizes").slice(1, 4)).toEqual(["0", "1", "-1"]);
    expect(t.rows.filter((x) => !Array.isArray(x)).map((x) => (x as { group: string }).group)).toEqual([
      "Reprodução",
      "Partos",
      "Maternidade",
      "Desmame",
      "Sanidade",
      "Ração",
      "Plantel",
      "Financeiro (pagos)",
    ]);
  });

  it("lista partos com ordem de parto, baia e totais", () => {
    const t = table(r, "partos", "Partos do período");
    expect(rows(t)).toEqual([
      ["08/12/2026", "102", 2, "M-01", 14, 12, 1, 1, "—"],
      ["10/12/2026", "106", 1, "—", 12, 11, 1, 0, "—"],
    ]);
    expect(t.foot![0]).toEqual(["Total", "2 partos", null, "", 26, 23, 2, 1, ""]);
    // Médias escritas com uma casa: 11,5 não vira 12 na coluna de inteiros.
    expect(t.foot![1]!.slice(4)).toEqual(["13,0", "11,5", "1,0", "0,5", ""]);
    expect(text(r, "partos")).toContain("1 de primípara");
  });

  it("separa mortes na porca e no geral, por motivo, por dia e linha a linha", () => {
    const cause = table(r, "maternidade", "Mortes por motivo");
    expect(rows(cause)).toEqual([
      ["Baixo peso / inanição", 2, 50],
      ["Esmagamento", 1, 25],
      ["Não informado", 1, 25],
    ]);
    const day = table(r, "maternidade", "Mortes por dia");
    expect(rows(day)).toHaveLength(7);
    expect(rows(day)[2]).toEqual(["09/12/2026", "Quarta", 1, 0, 1]);
    expect(rows(day)[5]).toEqual(["12/12/2026", "Sábado", 0, 2, 2]);
    expect(day.foot).toEqual([["Total", "", 2, 2, 4]]);
    const list = table(r, "maternidade", "Lançamentos de morte");
    expect(rows(list)).toEqual([
      ["09/12/2026", "102", 1, 1, "Esmagamento", "Ana"],
      ["11/12/2026", "102", 1, 3, "Não informado", "—"],
      ["12/12/2026", "No geral", 2, null, "Baixo peso / inanição", "Ana"],
    ]);
    expect(rows(table(r, "maternidade", "Idade"))).toEqual([
      ["1–3 dias", 2],
    ]);
  });

  it("mostra o desmame com perdas pela conta da porca", () => {
    const t = table(r, "desmame", "Leitegadas desmamadas");
    expect(rows(t)).toEqual([["10/12/2026", "101", 25, 14, 11, 3, 21.4, 6.2]]);
    expect(t.foot![0]).toEqual(["Total", "1 leitegada", null, 14, 11, 3, 21.4, null]);
    expect(t.foot![1]).toEqual(["Média", "", "25,0", "14,0", "11,0", "3,0", null, "6,20"]);
  });

  it("sanidade traz vacinas, tratamentos com aviso e ocorrências", () => {
    expect(rows(table(r, "sanidade", "Vacinações"))).toEqual([
      ["08/12/2026", "Circovírus", "Leitegada da matriz 102", 12, "João"],
      ["09/12/2026", "Parvovirose", "Matriz 101", 1, "—"],
    ]);
    const meds = table(r, "sanidade", "Tratamentos");
    expect(rows(meds)[0]).toEqual(["10/12/2026", "Amoxicilina", "Leitegada da matriz 102", 1, "IM", 21, "Sim", "—"]);
    expect(meds.note).toContain("não indica tratamento");
    // Setor e fase iguais aparecem uma vez só.
    expect(rows(table(r, "sanidade", "Ocorrências"))[0]?.slice(0, 3)).toEqual([
      "11/12/2026",
      "Maternidade",
      "Diarreia amarelada",
    ]);
    expect(rows(table(r, "sanidade", "Monitoramentos"))[0]).toEqual([
      "11/12/2026",
      "Clínico",
      "Diarreia",
      "Maternidade",
      30,
      4,
      0,
    ]);
    // Sem visitas no período: a tabela não aparece.
    expect(() => table(r, "sanidade", "Visitas")).toThrow();
  });

  it("o milho da fábrica de ração (mesma tabela) não entra nos monitoramentos", () => {
    const mill = { ...millRecord({ date: "2026-12-11", at: "x", kg: { gado: 10 } }), id: "mill" };
    const withMill = buildGeneralReport(
      { ...data, monitoring: [...data.monitoring, { ...mill, animals_observed: 0, animals_affected: 0, deaths: 0 }] },
      opts,
    );
    expect(rows(table(withMill, "sanidade", "Monitoramentos"))).toHaveLength(1);
  });

  it("prescrições do veterinário e carência em andamento hoje", () => {
    expect(rows(table(r, "sanidade", "Prescrições"))).toEqual([
      ["11/12/2026", "Enrofloxacina", "Leitões baia MAT-003", 10, "Dra. Paula", "Em andamento", "20/12/2026"],
    ]);
    const w = table(r, "sanidade", "Carência em andamento hoje");
    expect(w.title).toBe("Carência em andamento hoje (13/12/2026)");
    // Da carência que acaba primeiro para a última; a do ferro já acabou.
    expect(rows(w)).toEqual([
      ["Enrofloxacina", "Leitões baia MAT-003", "14/12/2026", "20/12/2026", 7],
      ["Amoxicilina", "Leitegada da matriz 102", "12/12/2026", "02/01/2027", 20],
    ]);
    expect(w.note).toContain("Confirme na bula e com o médico-veterinário");
    const ind = table(r, "indicadores", "Período");
    expect(rows(ind).find((x) => x[0] === "Prescrições veterinárias")!.slice(1, 4)).toEqual(["1", "0", "+1"]);
  });

  it("ração, materiais e itens abaixo do mínimo", () => {
    expect(rows(table(r, "racao", "Ração por produto"))).toEqual([
      ["Gestação", "Gestação", 0, 340, 1200, 400],
      ["Lactação", "Lactação", 1000, 200, 300, 500],
    ]);
    expect(rows(table(r, "racao", "Materiais"))).toEqual([["Desinfetante", "L", 20, 10, 10]]);
    expect(rows(table(r, "racao", "Abaixo"))).toEqual([
      ["Lactação", "Ração", 300, 500, "kg"],
      ["Seringa", "Material", 5, 20, "un"],
    ]);
  });

  it("plantel hoje e movimentação de matrizes", () => {
    expect(rows(table(r, "plantel", "Plantel hoje"))).toEqual([
      ["Vazia", 1, 20],
      ["Coberta", 0, 0],
      ["Gestante", 2, 40],
      ["Lactante", 2, 40],
    ]);
    expect(rows(table(r, "plantel", "Entradas e saídas"))).toEqual([
      ["08/12/2026", "106", "Entrada no plantel", "Granja Boa Vista"],
      ["09/12/2026", "104", "Descarte / retirada", "Frigorífico · Baixa produção"],
    ]);
  });

  it("financeiro separa pagos e pendentes", () => {
    const paid = table(r, "financeiro", "Pagos");
    expect(rows(paid)).toEqual([
      ["Receita", "Venda de leitões", 1, 10000],
      ["Despesa", "Ração", 1, 2500],
    ]);
    expect(paid.foot!.at(-1)).toEqual(["Resultado", "", null, 7500]);
    expect(rows(table(r, "financeiro", "Pendentes"))).toEqual([
      ["12/12/2026", "A pagar", "Energia", "Conta de luz · Companhia", 800],
    ]);
  });

  it("programação: partos previstos, desmame de quinta e vacinas", () => {
    expect(section(r, "programacao").title).toMatch(/Programação de 13\/12 a 19\/12$/);
    expect(rows(table(r, "programacao", "Partos previstos"))).toEqual([
      ["17/12/2026", "107", "25/08/2026", 110, "Positivo"],
    ]);
    expect(rows(table(r, "programacao", "Desmame de quinta-feira, 17/12/2026"))).toEqual([
      ["107", "20/11/2026", 27, 10],
    ]);
    expect(rows(table(r, "programacao", "Vacinas"))).toEqual([
      ["15/12/2026", "Circovírus", "Leitegada da matriz 102"],
    ]);
  });

  it("aponta lacunas de dados sem julgar resultado", () => {
    const t = text(r, "observacoes");
    expect(t).toContain("Peso ao nascer lançado em 0 de 2 partos.");
    expect(t).toContain("Peso ao desmame lançado em 1 de 1 desmame.");
    expect(t).toContain("Motivo não informado em 1 de 4 leitões mortos.");
    expect(t).toContain("1 matriz passou da data de referência do parto sem parto lançado");
  });

  it("destaques usam números do período", () => {
    expect(r.highlights.map((h) => [h.label, h.value])).toEqual([
      ["Partos", "2"],
      ["Nascidos vivos", "23"],
      ["Mortes de leitões", "4"],
      ["Leitões desmamados", "11"],
      ["Mortalidade até o desmame", "21,4%"],
      ["Coberturas", "2"],
      ["Ração consumida", "540 kg"],
      ["Resultado (pagos)", "R$ 7.500,00"],
    ]);
    expect(r.highlights[0]!.detail).toBe("anterior: 1");
  });
});

describe("escolha do que entra no relatório", () => {
  it("só as áreas marcadas, numeradas na ordem", () => {
    const r = buildGeneralReport(data, { ...opts, sections: ["partos"] });
    expect(r.sections.map((s) => s.title)).toEqual([
      "1. Resumo do período",
      "2. Partos",
      "3. Observações sobre os dados",
    ]);
    const t = r.sections[0]!.blocks.map((b) => (b.kind === "p" ? b.text : "")).join(" ");
    expect(t).toContain("Houve 2 partos");
    expect(t).not.toContain("financeiro");
    expect(t).not.toContain("Morreram");
    expect(t).toContain("Em relação ao período anterior: partos 2 (antes 1) e nascidos vivos 23 (antes 9).");
    expect(r.highlights.map((h) => h.label)).toEqual(["Partos", "Nascidos vivos"]);
  });

  it("avisa quando o período não tem nenhum lançamento", () => {
    const r = buildGeneralReport(data, { ...opts, from: "2024-06-03", to: "2024-06-09" });
    expect(r.hasData).toBe(false);
    expect(r.sections[0]!.blocks[1]).toEqual({
      kind: "p",
      text: "Atenção: não foi encontrado nenhum lançamento de 03/06/2024 a 09/06/2024. Confira as datas escolhidas.",
    });
  });

  it("períodos longos agrupam mortes por mês e limitam listas grandes", () => {
    const many = Array.from({ length: DETAIL_LIMIT + 5 }, (_, i) => ({
      id: `bx${i}`,
      sow_id: "s1",
      breeding_date: "2026-10-15",
      breeding_type: "inseminacao",
      boar: null,
      semen_code: null,
      services_count: 1,
      cycle_status: "encerrado",
      pregnancy_check: "pendente",
      responsible: null,
      created_by: null,
    }));
    const r = buildGeneralReport({ ...data, breedings: many }, { ...opts, from: "2026-10-01", to: "2026-12-13" });
    const cob = table(r, "reproducao", "Coberturas");
    expect(rows(cob)).toHaveLength(DETAIL_LIMIT);
    expect(cob.note).toContain(`Mostrando 400 de 405 coberturas`);
    expect(rows(table(r, "maternidade", "Mortes por mês")).map((x) => x[0])).toEqual([
      "10/2026",
      "11/2026",
      "12/2026",
    ]);
  });
});

describe("apoio", () => {
  it("valida o intervalo de datas", () => {
    expect(reportRangeError("2026-12-07", "2026-12-13")).toBeNull();
    expect(reportRangeError("2026-12-13", "2026-12-07")).toBe("A data inicial precisa ser antes da final.");
    expect(reportRangeError("", "2026-12-07")).toBe("Escolha as duas datas.");
    expect(reportRangeError("2025-01-01", "2026-12-07")).toBe("Escolha no máximo 366 dias.");
  });

  it("atalhos de semana vão de segunda a domingo", () => {
    const p = Object.fromEntries(rangePresets("2026-12-13").map((x) => [x.id, [x.from, x.to]]));
    expect(p["7d"]).toEqual(["2026-12-07", "2026-12-13"]);
    expect(p["semana"]).toEqual(["2026-12-07", "2026-12-13"]);
    expect(p["semana-passada"]).toEqual(["2026-11-30", "2026-12-06"]);
    expect(p["mes"]).toEqual(["2026-12-01", "2026-12-13"]);
    expect(p["mes-passado"]).toEqual(["2026-11-01", "2026-11-30"]);
    // Numa segunda-feira, "esta semana" é só o dia.
    expect(rangePresets("2026-12-14").find((x) => x.id === "semana")).toMatchObject({ from: "2026-12-14", to: "2026-12-14" });
  });

  it("atalhos de ano valem na virada e o ano bissexto cabe", () => {
    const dec = Object.fromEntries(rangePresets("2026-12-31").map((x) => [x.id, [x.from, x.to]]));
    expect(dec["ano"]).toEqual(["2026-01-01", "2026-12-31"]);
    const jan = Object.fromEntries(rangePresets("2027-01-01").map((x) => [x.id, [x.from, x.to]]));
    expect(jan["ano"]).toEqual(["2027-01-01", "2027-01-01"]);
    expect(jan["ano-passado"]).toEqual(["2026-01-01", "2026-12-31"]);
    expect(reportRangeError("2028-01-01", "2028-12-31")).toBeNull();
  });

  it("formata números em pt-BR", () => {
    expect(fmtCell(1234.5, "dec1")).toBe("1.234,5");
    expect(fmtCell(7.25, "dec2")).toBe("7,25");
    expect(fmtCell(21.43, "pct")).toBe("21,4%");
    expect(fmtCell(-1500, "money")).toBe("-R$ 1.500,00");
    expect(fmtCell(null, "int")).toBe("—");
    expect(fmtCell("texto", "int")).toBe("texto");
    expect(joinPt(["a", "b", "c"])).toBe("a, b e c");
  });

  it("plantel ignora arquivadas e quem saiu", () => {
    expect(herdNow(data).total).toBe(5);
  });
});

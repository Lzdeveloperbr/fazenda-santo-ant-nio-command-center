import { describe, expect, it } from "vitest";
import { addDays } from "./gestation";
import {
  averageFemales,
  buildProductivity,
  flatten,
  fmtValue,
  goalError,
  goalStatus,
  herdExits,
  herdStays,
  isoWeek,
  mondayOf,
  parityProfile,
  parseGoals,
  productionMap,
  productivityPeriods,
  trend,
  type PBreeding,
  type PLitter,
  type ProductivityInput,
  type PSow,
  type TreeNode,
} from "./productivity";

const sow = (id: string, over: Partial<PSow> = {}): PSow => ({
  id,
  ear_tag: id.toUpperCase(),
  status: "gestante",
  archived_at: null,
  entry_date: "2024-01-01",
  ...over,
});

const litter = (
  id: string,
  sowId: string,
  farrowing: string,
  o: Partial<PLitter> & { weanAge?: number } = {},
): PLitter => {
  const { weanAge = 21, ...over } = o;
  return {
    id,
    sow_id: sowId,
    breeding_id: null,
    farrowing_date: farrowing,
    status: "desmamada",
    born_total: 14,
    born_alive: 12,
    stillborn: 1,
    mummified: 1,
    deaths: 1,
    transfers_in: 0,
    transfers_out: 0,
    weaned: 11,
    weaning_date: addDays(farrowing, weanAge),
    ...over,
  };
};

const breeding = (id: string, sowId: string, date: string, cycle_status = "parido"): PBreeding => ({
  id,
  sow_id: sowId,
  breeding_date: date,
  cycle_status,
});

/**
 * Granja de exemplo: 3 matrizes o ano todo (A e B parindo, G só com falhas), 2025 e 2026.
 * Período analisado: 2026 inteiro, comparado com 2025.
 */
function farm(): ProductivityInput {
  return {
    sows: [sow("a"), sow("b"), sow("g", { status: "vazia" })],
    sowEvents: [],
    breedings: [
      breeding("a2", "a", addDays("2026-02-01", -114)),
      breeding("a3", "a", addDays("2026-07-10", -116)),
      breeding("b2", "b", addDays("2026-03-01", -115)),
      breeding("b3", "b", addDays("2026-08-15", -115)),
      breeding("g1", "g", "2026-02-01", "retorno"),
      breeding("g2", "g", "2026-03-01", "negativo"),
      breeding("g3", "g", "2026-05-01", "perda"),
      breeding("g4", "g", "2026-08-01", "ativo"),
      breeding("g5", "g", "2026-11-01", "ativo"),
    ],
    litters: [
      litter("a1", "a", "2025-09-01", { weaned: 10 }),
      litter("b1", "b", "2025-10-01", { weaned: 9 }),
      litter("a2", "a", "2026-02-01", {
        breeding_id: "a2",
        born_total: 14,
        born_alive: 12,
        stillborn: 1,
        mummified: 1,
        weaned: 11,
      }),
      litter("a3", "a", "2026-07-10", {
        breeding_id: "a3",
        born_total: 14,
        born_alive: 13,
        stillborn: 1,
        mummified: 0,
        weaned: 12,
      }),
      litter("b2", "b", "2026-03-01", {
        breeding_id: "b2",
        born_total: 12,
        born_alive: 10,
        stillborn: 2,
        mummified: 0,
        deaths: 0,
        weaned: 10,
      }),
      litter("b3", "b", "2026-08-15", {
        breeding_id: "b3",
        born_total: 13,
        born_alive: 12,
        stillborn: 1,
        mummified: 0,
        weaned: 11,
      }),
      litter("x", "b", "2026-05-05", { status: "cancelada", born_alive: 99, weaned: 99 }),
    ],
    litterEvents: [],
    generalDeaths: [],
  };
}

const S = { gestationDays: 114, weaningAgeDays: 21 };
const byId = (root: TreeNode) => new Map(flatten(root).map((n) => [n.id, n]));

describe("fêmeas no plantel", () => {
  it("conta da entrada à saída, volta no retorno ao plantel e ignora cadastro arquivado", () => {
    const stays = herdStays({
      sows: [
        sow("a", { entry_date: "2026-01-01" }),
        sow("b", { entry_date: "2026-01-01", status: "descartada" }),
        sow("c", { archived_at: "2026-02-01" }),
        sow("d", { entry_date: null }),
        sow("e", { entry_date: "2025-06-01", status: "morta" }),
        sow("f", { entry_date: "2025-01-01", status: "vazia" }),
        sow("h", { entry_date: null, created_at: "2026-01-20T10:00:00Z" }),
      ],
      sowEvents: [
        { sow_id: "b", event_type: "descarte", event_date: "2026-01-10" },
        { sow_id: "f", event_type: "transferencia", event_date: "2025-12-01" },
        { sow_id: "f", event_type: "reativacao", event_date: "2026-01-15" },
        { sow_id: "f", event_type: "observacao", event_date: "2026-01-16" },
      ],
      breedings: [
        breeding("d1", "d", "2026-01-05", "ativo"),
        breeding("e1", "e", "2026-01-03", "ativo"),
      ],
      litters: [],
    });
    expect(stays.get("a")).toEqual([{ from: "2026-01-01", to: null }]);
    expect(stays.get("b")).toEqual([{ from: "2026-01-01", to: "2026-01-10" }]);
    expect(stays.has("c")).toBe(false);
    // Sem data de entrada: desde o primeiro registro dela.
    expect(stays.get("d")).toEqual([{ from: "2026-01-05", to: null }]);
    // Morta sem o lançamento da saída: até o último registro dela.
    expect(stays.get("e")).toEqual([{ from: "2025-06-01", to: "2026-01-03" }]);
    expect(stays.get("f")).toEqual([
      { from: "2025-01-01", to: "2025-12-01" },
      { from: "2026-01-15", to: null },
    ]);
    // Sem nenhum registro: desde o cadastro.
    expect(stays.get("h")).toEqual([{ from: "2026-01-20", to: null }]);

    // 1 a 10 de janeiro (10 dias): a e b o tempo todo, d desde o dia 5 (6 dias), e o tempo todo.
    expect(averageFemales(stays, "2026-01-01", "2026-01-10")).toBeCloseTo((10 + 10 + 6 + 3) / 10);
  });
});

describe("árvore de produtividade", () => {
  const p = buildProductivity(farm(), S, {
    from: "2026-01-01",
    to: "2026-12-31",
    today: "2027-01-10",
  });
  const n = byId(p.root);
  const v = (id: string) => n.get(id)!.value;
  const prev = (id: string) => n.get(id)!.previous;

  it("abre o DFA em partos por fêmea e desmamados por leitegada", () => {
    expect(p.root.id).toBe("dfa");
    expect(p.root.children.map((c) => c.id)).toEqual(["pfa", "dpp"]);
    expect(n.get("pfa")!.children.map((c) => c.id)).toEqual(["iep", "dnp", "gestacao", "lactacao"]);
    expect(n.get("dnp")!.children.map((c) => c.id)).toEqual([
      "idc",
      "parto",
      "retorno",
      "vazia",
      "perda",
    ]);
    expect(n.get("dpp")!.children.map((c) => c.id)).toEqual(["nv", "mortalidade"]);
  });

  it("calcula os números do período pelo plantel médio e pelos lançamentos", () => {
    expect(p.femalesAvg).toBeCloseTo(3);
    expect(p.farrowings).toBe(4); // a leitegada cancelada não conta
    expect(p.weanedPiglets).toBe(44);
    expect(v("pfa")).toBeCloseTo(4 / 3);
    expect(v("dfa")).toBeCloseTo(44 / 3);
    expect(v("dpp")).toBeCloseTo(11);
    expect(v("nv")).toBeCloseTo(47 / 4);
    expect(v("nt")).toBeCloseTo(53 / 4);
    expect(v("natimortos")).toBeCloseTo((5 / 53) * 100);
    expect(v("mumificados")).toBeCloseTo((1 / 53) * 100);
    expect(v("lactacao")).toBeCloseTo(21);
    expect(v("gestacao")).toBeCloseTo(115);
    expect(v("iep")).toBeCloseTo((153 + 159 + 151 + 167) / 4);
    expect(v("idc")).toBeCloseTo((22 + 31) / 2);
    // 365 − partos/fêmea/ano × (gestação + lactação)
    expect(v("dnp")).toBeCloseTo(365 - (4 / 3) * (115 + 21));
  });

  it("taxa de parto pelas coberturas de um ciclo antes, com resultado conhecido", () => {
    // Coberturas de 02/09/2025 a 01/09/2026: 4 pariram, 1 retorno, 1 vazia, 1 perda; 1 ainda ativa.
    expect(v("parto")).toBeCloseTo((4 / 7) * 100);
    expect(v("retorno")).toBeCloseTo((1 / 7) * 100);
    expect(v("vazia")).toBeCloseTo((1 / 7) * 100);
    expect(v("perda")).toBeCloseTo((1 / 7) * 100);
    expect(n.get("parto")!.basis).toContain("7 coberturas de 02/09/2025 a 01/09/2026");
    expect(n.get("parto")!.basis).toContain("1 sem resultado lançado");
  });

  it("compara com o período anterior contando só desde o primeiro lançamento", () => {
    // 2025: partos desde 01/09 (122 dias), desmames desde 22/09 (101 dias), 3 fêmeas.
    expect(prev("pfa")).toBeCloseTo((2 / 3) * (365 / 122));
    expect(prev("dfa")).toBeCloseTo((19 / 3) * (365 / 101));
    expect(trend(v("dfa"), prev("dfa"), "up")?.tone).toBe("worse");
    expect(p.notice).toBeNull();
  });

  it("explica em que cada número se baseia", () => {
    expect(n.get("pfa")!.basis).toBe("4 partos em 365 dias · 3,0 fêmeas em média");
    expect(n.get("dfa")!.basis).toBe("44 leitões desmamados em 365 dias · 3,0 fêmeas em média");
    expect(n.get("dpp")!.basis).toBe("4 leitegadas desmamadas");
    expect(n.get("dnp")!.basis).toBe("Gestação de 115,0 dias e lactação de 21,0 dias");
  });

  it("não mostra número por ano com poucos dias de lançamento e diz quando aparece", () => {
    const d = farm();
    d.litters = [litter("n1", "a", "2026-11-12", { weaning_date: "2026-12-03" })];
    const q = buildProductivity(d, S, {
      from: "2026-01-01",
      to: "2026-12-14",
      today: "2026-12-14",
    });
    const m = byId(q.root);
    expect(m.get("pfa")!.value).toBeNull();
    expect(m.get("pfa")!.basis).toBe(
      "Só 33 dias com partos lançados (desde 12/11/2026); a conta por ano precisa de pelo menos 91. Aparece a partir de 10/02/2027.",
    );
    expect(m.get("dfa")!.value).toBeNull();
    expect(m.get("dnp")!.value).toBeNull();
    // Os números por parto já valem.
    expect(m.get("nv")!.value).toBe(12);
    expect(q.notice).toContain("Partos por fêmea por ano: a partir de 10/02/2027.");
    expect(q.notice).toContain("Desmamados por fêmea por ano: a partir de 03/03/2027.");
  });

  it("sem nenhum parto lançado até o fim do período, diz isso", () => {
    const q = buildProductivity(farm(), S, {
      from: "2024-01-01",
      to: "2024-12-31",
      today: "2026-12-14",
    });
    expect(byId(q.root).get("pfa")!.basis).toBe("Nenhum parto lançado até 31/12/2024.");
    expect(q.notice).toBeNull();
  });
});

describe("metas e comparação", () => {
  it("lê só metas conhecidas e com número válido", () => {
    expect(parseGoals(null)).toEqual({});
    expect(parseGoals("não é json")).toEqual({});
    expect(parseGoals("[1,2]")).toEqual({});
    expect(
      parseGoals(
        JSON.stringify({ dfa: 28, nv: "13", idc: -1, parto: 101, outra: 5, mortalidade: 8 }),
      ),
    ).toEqual({
      dfa: 28,
      mortalidade: 8,
    });
  });

  it("valida a meta digitada (vírgula vale como decimal)", () => {
    expect(goalError("dfa", "")).toBeNull();
    expect(goalError("dfa", "28,5")).toBeNull();
    expect(goalError("dfa", "abc")).toMatch(/maior que zero/);
    expect(goalError("parto", "120")).toMatch(/no máximo 100/);
  });

  it("diz se o número está na meta conforme o lado melhor", () => {
    expect(goalStatus(28, 26, "up")).toBe("ok");
    expect(goalStatus(24, 26, "up")).toBe("off");
    expect(goalStatus(6, 5, "down")).toBe("off");
    expect(goalStatus(4, 5, "down")).toBe("ok");
    expect(goalStatus(null, 5, "down")).toBeNull();
    expect(goalStatus(4, undefined, "down")).toBeNull();
  });

  it("compara com o período anterior", () => {
    expect(trend(10, 8, "up")).toEqual({ diff: 2, tone: "better" });
    expect(trend(10, 8, "down")).toEqual({ diff: 2, tone: "worse" });
    expect(trend(10, 10, "up")).toEqual({ diff: 0, tone: "same" });
    expect(trend(10, null, "up")).toBeNull();
  });

  it("formata cada tipo de número", () => {
    expect(fmtValue(14.666, "dec1")).toBe("14,7");
    expect(fmtValue(1.3333, "dec2")).toBe("1,33");
    expect(fmtValue(157.5, "days")).toBe("158 dias");
    expect(fmtValue(26.5, "days1")).toBe("26,5 dias");
    expect(fmtValue(57.142, "pct")).toBe("57,1%");
    expect(fmtValue(null, "pct")).toBe("—");
  });

  it("monta os períodos de análise", () => {
    const ps = productivityPeriods("2026-12-14");
    expect(ps.map((x) => [x.id, x.from, x.to])).toEqual([
      ["12m", "2025-12-15", "2026-12-14"],
      ["6m", "2026-06-16", "2026-12-14"],
      ["3m", "2026-09-15", "2026-12-14"],
      ["ano", "2026-01-01", "2026-12-14"],
      ["ano-passado", "2025-01-01", "2025-12-31"],
    ]);
  });
});

describe("mapa de produção por semana", () => {
  it("numera as semanas como o calendário (segunda a domingo)", () => {
    expect(isoWeek("2026-12-14")).toEqual({ year: 2026, week: 51 });
    expect(isoWeek("2026-01-01")).toEqual({ year: 2026, week: 1 });
    expect(isoWeek("2021-01-03")).toEqual({ year: 2020, week: 53 });
    expect(isoWeek("2024-12-30")).toEqual({ year: 2025, week: 1 });
    expect(mondayOf("2026-12-14")).toBe("2026-12-14");
    expect(mondayOf("2026-12-20")).toBe("2026-12-14");
  });

  it("virada 2026 → 2027: 2026 tem semana 53 (28/12 a 03/01) e o mapa atravessa o ano", () => {
    expect(isoWeek("2026-12-28")).toEqual({ year: 2026, week: 53 });
    expect(isoWeek("2027-01-03")).toEqual({ year: 2026, week: 53 });
    expect(isoWeek("2027-01-04")).toEqual({ year: 2027, week: 1 });
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
    const map = productionMap(farm(), S, "2027-01-06", 2, 2);
    expect(map.rows.map((r) => `${r.start} S${r.week}/${r.year}`)).toEqual([
      "2026-12-21 S52/2026",
      "2026-12-28 S53/2026",
      "2027-01-04 S1/2027",
      "2027-01-11 S2/2027",
      "2027-01-18 S3/2027",
    ]);
  });

  it("soma o lançado nas semanas passadas e mostra o previsto nas próximas", () => {
    const today = "2026-12-16"; // quarta; semana de 14 a 20/12
    const d: ProductivityInput = {
      sows: [sow("a"), sow("b"), sow("c")],
      sowEvents: [],
      breedings: [
        breeding("p1", "a", "2026-12-08", "ativo"), // semana passada
        breeding("p2", "b", addDays("2026-12-24", -114), "ativo"), // parto previsto 24/12
        breeding("p3", "c", addDays("2026-12-02", -114), "ativo"), // previsto 02/12: atrasado
      ],
      litters: [
        litter("l1", "a", "2026-12-09", {
          status: "maternidade",
          weaning_date: null,
          weaned: null,
          born_alive: 12,
          deaths: 2,
        }),
        litter("l2", "b", "2026-11-20", {
          status: "maternidade",
          weaning_date: null,
          weaned: null,
          born_alive: 11,
          deaths: 0,
          transfers_in: 1,
        }),
        litter("l3", "c", "2026-11-10", { weaning_date: "2026-12-10", weaned: 10 }),
        litter("l4", "c", "2026-12-10", { status: "cancelada", weaning_date: null }),
      ],
      litterEvents: [
        { litter_id: "l1", event_type: "morte", event_date: "2026-12-10", quantity: 2, note: null },
        {
          litter_id: "l3",
          event_type: "morte",
          event_date: "2026-12-10",
          quantity: 1,
          note: "Faltaram no desmame: a conta…",
        },
        { litter_id: "l4", event_type: "morte", event_date: "2026-12-10", quantity: 5, note: null },
      ],
      generalDeaths: [{ death_date: "2026-12-11", quantity: 3 }],
    };
    const map = productionMap(d, S, today, 2, 2);
    expect(map.rows.map((r) => [r.start, r.kind])).toEqual([
      ["2026-11-30", "past"],
      ["2026-12-07", "past"],
      ["2026-12-14", "current"],
      ["2026-12-21", "future"],
      ["2026-12-28", "future"],
    ]);
    const last = map.rows[1]!;
    expect(last).toMatchObject({
      breedings: 1,
      farrowings: 1,
      bornAlive: 12,
      weanedLitters: 1,
      weanedPiglets: 10,
    });
    // Mortes: 2 na porca + 3 no geral; a diferença do desmame e a leitegada cancelada não contam.
    expect(last.deaths).toBe(5);
    expect(last.expectedFarrowings).toBe(0);
    // l2 (20/11) sai na quinta 17/12 com 12 leitões na conta; l1 (09/12) na quinta 31/12.
    const cur = map.rows[2]!;
    expect(cur).toMatchObject({ expectedWeanings: 1, expectedPiglets: 12, expectedFarrowings: 0 });
    expect(map.rows[3]).toMatchObject({ expectedFarrowings: 1, expectedWeanings: 0 });
    expect(map.rows[4]).toMatchObject({ expectedWeanings: 1, expectedPiglets: 10 });
    expect(map.overdueFarrowings).toBe(1);
    expect(map.average).toMatchObject({
      weeks: 2,
      breedings: 0.5,
      farrowings: 0.5,
      weanedPiglets: 5,
      deaths: 2.5,
    });
  });
});

describe("plantel por ordem de parto e saídas", () => {
  it("separa as matrizes ativas pela ordem de parto e mostra vivos por parto em cada ordem", () => {
    const d = farm();
    d.sows.push(
      sow("v", { status: "vazia" }),
      sow("z", { status: "descartada" }),
      sow("q", { archived_at: "2026-01-01" }),
    );
    const prof = parityProfile(d);
    expect(prof.active).toBe(4); // a, b, g, v
    expect(prof.rows[0]).toMatchObject({ label: "Sem parto", sows: 2, pct: 50 });
    expect(prof.rows[3]).toMatchObject({ label: "3º parto", sows: 2, pct: 50, litters: 2 });
    // 1º parto: a1 e b1 (12 vivos cada); 3º: a3 (13) e b3 (12).
    expect(prof.rows[1]!.bornAlive).toBe(12);
    expect(prof.rows[3]!.bornAlive).toBe(12.5);
    expect(prof.rows[8]!.label).toBe("8º ou mais");
    expect(prof.averageParity).toBe(1.5);
  });

  it("mostra o que as matrizes que saíram produziram na vida", () => {
    const d = farm();
    d.sowEvents = [
      { sow_id: "b", event_type: "descarte", event_date: "2026-10-01" },
      { sow_id: "g", event_type: "morte", event_date: "2026-11-20" },
      { sow_id: "a", event_type: "transferencia", event_date: "2026-11-25" },
    ];
    const ex = herdExits(d, "2026-01-01", "2026-12-31");
    expect(ex).toMatchObject({ total: 2, culled: 1, died: 1, parity: 1.5 });
    // b: 3 partos, 34 vivos e 30 desmamados; g: nenhum parto.
    expect(ex.bornAlive).toBe(17);
    expect(ex.weaned).toBe(15);
  });
});

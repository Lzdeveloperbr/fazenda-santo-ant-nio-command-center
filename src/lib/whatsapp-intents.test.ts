import { describe, expect, it } from "vitest";
import {
  filterByAge,
  parseQuestion,
  phoneVariants,
} from "../../supabase/functions/_shared/farm-intents";
import {
  confirmation,
  correctIntent,
  findTags,
  generalDeathRecord,
  hasTag,
  intentFromJson,
  isCorrection,
  isGeneralDeath,
  parseDay,
  parseLookup,
  parseMessage,
  resolveTags,
  similarTags,
  summarize,
  usesLancar,
  validateIntent,
  type Intent,
} from "../../supabase/functions/_shared/farm-intents";
import { toMonitoring } from "./farm/mortality";

const T = "2026-11-29";

describe("bot do WhatsApp: entende o jeito de falar da granja", () => {
  it("parto em linguagem do dia a dia, com números por extenso", () => {
    expect(
      parseMessage("A porca 131 pariu hoje, 12 vivos, 1 natimorto e 2 morreram depois", T),
    ).toEqual({
      tipo: "parto",
      matriz: "131",
      data: T,
      vivos: 12,
      natimortos: 1,
      mumificados: 0,
      mortos: 2,
    });
    expect(parseMessage("matriz A0131 pariu ontem doze vivos dois mumificados", T)).toMatchObject({
      matriz: "A0131",
      data: "2026-11-28",
      vivos: 12,
      mumificados: 2,
    });
    expect(parseMessage("a 140 pariu 11 vivos", T)).toMatchObject({
      tipo: "parto",
      matriz: "140",
      vivos: 11,
    });
  });
  it("morte, peso, vacina, cobertura, desmame e cadastro", () => {
    expect(parseMessage("morreu um leitão da porca 131, esmagado", T)).toEqual({
      tipo: "morte",
      matriz: "131",
      data: T,
      quantidade: 1,
      causa: "esmagamento",
    });
    expect(parseMessage("pesei a 131 deu 215,5 kg", T)).toMatchObject({
      tipo: "peso",
      matriz: "131",
      kg: 215.5,
    });
    expect(parseMessage("vacinei as porcas 131 e 132 com parvovirose hoje", T)).toMatchObject({
      tipo: "vacina",
      matrizes: ["131", "132"],
      vacina: "parvovirose",
    });
    expect(parseMessage("vacinei todas contra circovirus", T)).toMatchObject({
      matrizes: ["TODAS"],
      vacina: "circovirus",
    });
    expect(parseMessage("cobri a porca 140 ontem com o cachaço 7", T)).toMatchObject({
      tipo: "cobertura",
      matriz: "140",
      data: "2026-11-28",
      reprodutor: "7",
      modo: "monta_natural",
    });
    expect(parseMessage("inseminei a 141 hoje", T)).toMatchObject({
      tipo: "cobertura",
      matriz: "141",
      modo: "inseminacao",
    });
    expect(parseMessage("desmamei a porca 131", T)).toMatchObject({
      tipo: "desmame",
      matriz: "131",
    });
    expect(parseMessage("cadastrar porca A0150", T)).toEqual({
      tipo: "nova_matriz",
      matriz: "A0150",
    });
    expect(parseMessage("bom dia", T)).toBeNull();
  });
  it("datas", () => {
    expect(parseDay("anteontem", T)).toBe("2026-11-27");
    expect(parseDay("dia 30", T)).toBe("2026-10-30");
    expect(parseDay("no 25/11", T)).toBe("2026-11-25");
    expect(parseDay("em 5/1", "2026-01-03")).toBe("2025-01-05");
  });
  it("valida antes de pedir confirmação", () => {
    expect(
      validateIntent(
        { tipo: "parto", matriz: "", data: T, vivos: 3, natimortos: 0, mumificados: 0, mortos: 0 },
        T,
      ),
    ).toMatch(/número da porca/);
    expect(
      validateIntent(
        { tipo: "parto", matriz: "1", data: T, vivos: 0, natimortos: 0, mumificados: 0, mortos: 0 },
        T,
      ),
    ).toMatch(/quantos/);
    expect(validateIntent({ tipo: "peso", matriz: "1", data: T, kg: 0 }, T)).toMatch(/peso/);
    expect(
      validateIntent(
        { tipo: "morte", matriz: "1", data: "2026-12-01", quantidade: 1, causa: null },
        T,
      ),
    ).toMatch(/futuro/);
    expect(findTags("porcas 131, 132 e 140")).toEqual(["131", "132", "140"]);
  });
  it("morte de leitão sem porca vai para o geral (a granja não lança por porca)", () => {
    const geral = parseMessage("morreram 2 leitões hoje, esmagados", T) as Extract<
      Intent,
      { tipo: "morte" }
    >;
    expect(geral).toEqual({
      tipo: "morte",
      matriz: "",
      data: T,
      quantidade: 2,
      causa: "esmagamento",
    });
    expect(hasTag(geral)).toBe(true);
    expect(isGeneralDeath(geral)).toBe(true);
    expect(validateIntent(geral, T)).toBeNull();
    expect(summarize(geral)).toBe(
      "✝️ *Morte de leitão* no geral (sem porca): 2 em 29/11/2026 (causa: esmagamento)",
    );
    expect(usesLancar(geral)).toBe(false);
    // Grava como o app: monitoramento sanitário, Mortalidade · Maternidade, com granja e autor.
    expect(generalDeathRecord(geral as Extract<Intent, { tipo: "morte" }>, "F1", "U1")).toEqual({
      ...toMonitoring({ quantity: 2, death_date: T, cause: "esmagamento" }),
      farm_id: "F1",
      created_by: "U1",
    });
    // Com a porca dita, continua na leitegada dela.
    const comPorca = parseMessage("morreu um leitão da porca 131", T)!;
    expect(isGeneralDeath(comPorca)).toBe(false);
    expect(summarize(comPorca)).toContain("na leitegada da porca *131*");
    // Quantidade fora do permitido e data no futuro continuam barradas.
    expect(validateIntent({ ...geral, quantidade: 0 }, T)).toMatch(/inválida/);
    expect(validateIntent({ ...geral, data: "2026-11-30" }, T)).toMatch(/futuro/);
    // A IA também pode mandar sem porca.
    expect(
      intentFromJson({ tipo: "morte", matriz: "", data: T, quantidade: 3, causa: "" }, T),
    ).toMatchObject({ tipo: "morte", matriz: "", quantidade: 3 });
  });
  it("confirmação e resumo", () => {
    expect(confirmation("Sim!")).toBe("sim");
    expect(confirmation("pode salvar")).toBe("sim");
    expect(confirmation("não")).toBe("nao");
    expect(confirmation("sim, mas eram 13")).toBeNull();
    expect(
      summarize({
        tipo: "parto",
        matriz: "131",
        data: T,
        vivos: 12,
        natimortos: 1,
        mumificados: 0,
        mortos: 2,
      }),
    ).toContain("29/11/2026");
  });
  it("resposta da IA só vira ação se tiver formato válido", () => {
    expect(intentFromJson({ tipo: "peso", matriz: "a131", kg: "210,5" }, T)).toEqual({
      tipo: "peso",
      matriz: "A131",
      data: T,
      kg: 210.5,
    });
    expect(intentFromJson({ tipo: "apagar_tudo" }, T)).toBeNull();
    expect(intentFromJson("x", T)).toBeNull();
  });
});

describe("bot do WhatsApp: perguntas", () => {
  it("entende as perguntas comuns", () => {
    expect(parseQuestion("quais porcas vão parir essa semana?")).toBe("partos_semana");
    expect(parseQuestion("tem vacina atrasada?")).toBe("vacinas_atrasadas");
    expect(parseQuestion("resumo de hoje")).toBe("resumo_dia");
    expect(parseQuestion("Resumo")).toBe("resumo_dia");
    expect(parseQuestion("quantas porcas tem?")).toBe("plantel");
    expect(parseQuestion("como tá a maternidade?")).toBe("maternidade");
    expect(parseQuestion("o que tem de tarefa pra hoje?")).toBe("tarefas");
  });
  it("lançamento não vira pergunta", () => {
    expect(parseQuestion("porca 131 pariu hoje, 12 vivos")).toBeNull();
    expect(parseQuestion("vacinei as porcas 131 e 132 com parvovirose")).toBeNull();
    expect(parseQuestion("quantas porcas pariram hoje?")).toBe("resumo_dia");
  });
});

describe("bot do WhatsApp: número brasileiro com e sem o 9", () => {
  it("acha as duas formas", () => {
    expect(phoneVariants("+55 44 99999-0000")).toEqual(["5544999990000", "554499990000"]);
    expect(phoneVariants("554499990000")).toEqual(["554499990000", "5544999990000"]);
    expect(phoneVariants("554433330000")).toEqual(["554433330000"]);
    expect(phoneVariants("14155550000")).toEqual(["14155550000"]);
  });
});

describe("porcas com nome e mensagem copiada", () => {
  const T = "2026-12-04";
  const known = ["CAIPIRA", "MOSA 300", '"61"', "A0131", "9", "11", "131"];
  it("nome novo derivado de um cadastrado (CAIPIRA 2) e cabeçalho copiado", () => {
    const msg =
      "[04/12, 08:43] Fulano de Tal: No momento Hoje a matriz CAIPIRA 2 pariu 11 leitões e nasceu 1 morto se ela n tiver registrada em matriz já registra";
    expect(parseMessage(msg, T, known)).toMatchObject({
      tipo: "parto",
      matriz: "CAIPIRA 2",
      data: T,
      vivos: 11,
      natimortos: 1,
      mortos: 0,
    });
  });
  it("acha brinco cadastrado com nome e espaço", () => {
    expect(parseMessage("a mosa 300 pariu 13 vivos", T, known)).toMatchObject({
      matriz: "MOSA 300",
      vivos: 13,
    });
    expect(parseMessage("caipira pariu 12 vivos", T, known)).toMatchObject({
      matriz: "CAIPIRA",
      vivos: 12,
    });
    expect(parseMessage("desmamei a 61", T, known)).toMatchObject({
      tipo: "desmame",
      matriz: "61",
    });
  });
  it("número curto cadastrado não confunde com contagem", () => {
    expect(parseMessage("porca 131 pariu 11 vivos e 9 natimortos", T, known)).toMatchObject({
      matriz: "131",
      vivos: 11,
      natimortos: 9,
    });
  });
  it("porca sem cadastro, só nome", () => {
    expect(parseMessage("matriz estrela pariu 10 vivos", T)).toMatchObject({
      matriz: "ESTRELA",
      vivos: 10,
    });
    expect(parseMessage("a matriz que pariu hoje teve 10 vivos", T)?.["matriz" as never]).toBe("");
  });
});

describe("transferência de leitões", () => {
  const T = "2026-12-04";
  const known = ["18", "87", "CAIPIRA", "MOSA 300"];
  it("doou sem destino", () => {
    expect(parseMessage("Matriz 18 doou 5 leitao", T, known)).toEqual({
      tipo: "transferencia",
      matriz: "18",
      para: "",
      data: T,
      quantidade: 5,
    });
  });
  it("deu para outra", () => {
    expect(parseMessage("a 18 deu 3 leitões para a 87", T, known)).toMatchObject({
      matriz: "18",
      para: "87",
      quantidade: 3,
    });
    expect(parseMessage("passei 2 leitoes da caipira pra mosa 300", T, known)).toMatchObject({
      matriz: "CAIPIRA",
      para: "MOSA 300",
      quantidade: 2,
    });
  });
  it("recebeu de outra", () => {
    expect(parseMessage("a 87 recebeu 4 leitões da 18", T, known)).toMatchObject({
      matriz: "18",
      para: "87",
      quantidade: 4,
    });
  });
  it("valida", () => {
    expect(
      validateIntent({ tipo: "transferencia", matriz: "", para: "", data: T, quantidade: 2 }, T),
    ).toMatch(/Faltou/);
    expect(
      validateIntent({ tipo: "transferencia", matriz: "18", para: "", data: T, quantidade: 2 }, T),
    ).toBeNull();
  });
});

describe("perguntas de fora vão para a conversa", () => {
  it("não confunde com as perguntas prontas", () => {
    expect(parseQuestion("qual o preço do suíno vivo hoje em SP?")).toBeNull();
    expect(parseQuestion("vai chover hoje?")).toBeNull();
    expect(parseQuestion("como tratar diarreia nos leitões?")).toBeNull();
    expect(parseQuestion("quanto de ração para 40 leitões?")).toBeNull();
  });
  it("as prontas continuam", () => {
    expect(parseQuestion("como foi hoje?")).toBe("resumo_dia");
    expect(parseQuestion("resumo de hoje")).toBe("resumo_dia");
    expect(parseQuestion("quais porcas vão parir essa semana?")).toBe("partos_semana");
    expect(parseQuestion("quais porcas desmamo quinta?")).toBe("desmame_quinta");
    expect(parseQuestion("o que tem pra fazer hoje?")).toBe("tarefas");
    expect(parseQuestion("como tá a maternidade?")).toBe("maternidade");
    expect(parseQuestion("quantas porcas tem?")).toBe("plantel");
  });
});

describe("filtro por idade na maternidade", () => {
  const ans =
    "🍼 *Maternidade*: 3 leitegada(s), 30 leitões vivos:\n• 11 — 8 leitões, 23 dia(s)\n• A0035 — 13 leitões, 10 dia(s)\n• 86 — 8 leitões, 7 dia(s)\n• A0127 — 10 leitões, 6 dia(s)";
  it("faixa", () => {
    const r = filterByAge("Quais são os leitões que tem de 7 a 10 dias de vida", ans);
    expect(r).toContain("A0035");
    expect(r).toContain("86 —");
    expect(r).not.toContain("A0127");
    expect(r).not.toContain("11 —");
    expect(r).toMatch(/2, 21 leitões/);
  });
  it("mais de / sem faixa", () => {
    expect(filterByAge("leitegadas com mais de 20 dias", ans)).toContain("11 —");
    expect(filterByAge("como tá a maternidade?", ans)).toBe(ans);
  });
});

describe("bot do WhatsApp: tudo que dá para lançar no app", () => {
  const K = ["131", "140", "150", "CAIPIRA", "87", "18"];
  const p = (t: string) => parseMessage(t, T, K);

  it("reprodução: prenhez e retorno ao cio", () => {
    expect(p("a 131 tá prenha, fiz o ultrassom")).toMatchObject({
      tipo: "diagnostico",
      matriz: "131",
      resultado: "positivo",
      metodo: "ultrassom",
    });
    expect(p("porca 140 deu vazia")).toMatchObject({
      tipo: "diagnostico",
      matriz: "140",
      resultado: "negativo",
    });
    expect(p("a 150 voltou no cio ontem")).toEqual({
      tipo: "retorno_cio",
      matriz: "150",
      data: "2026-11-28",
    });
  });

  it("leitões que mamam: vacina, ferro, castração", () => {
    expect(p("vacinei os leitões da 131")).toMatchObject({
      tipo: "vacina_leitoes",
      matriz: "131",
      vacina: "",
    });
    expect(p("vacinei os leitões da caipira contra micoplasma")).toMatchObject({
      tipo: "vacina_leitoes",
      matriz: "CAIPIRA",
      vacina: "Micoplasma",
    });
    expect(p("dei ferro nos leitões da 131")).toMatchObject({ tipo: "ferro", matriz: "131" });
    expect(p("castrei os leitões da 140")).toMatchObject({ tipo: "castracao", matriz: "140" });
    // vacina de matriz continua igual
    expect(p("vacinei as porcas 131 e 140 com parvovirose")).toMatchObject({
      tipo: "vacina",
      matrizes: ["131", "140"],
    });
  });

  it("remédio só como registro, sem dose", () => {
    expect(p("apliquei amoxicilina na 131")).toMatchObject({
      tipo: "medicacao",
      matriz: "131",
      alvo: "matriz",
      produto: "Amoxicilina",
    });
    // doação de leitões não vira remédio
    expect(p("a 18 deu 3 leitões para a 87")).toMatchObject({
      tipo: "transferencia",
      matriz: "18",
      para: "87",
      quantidade: 3,
    });
  });

  it("saída da porca: morte, descarte e venda", () => {
    expect(p("a 131 morreu")).toMatchObject({
      tipo: "baixa_matriz",
      matriz: "131",
      motivo: "morte",
    });
    expect(p("morreu 1 leitão da 131 esmagado")).toMatchObject({
      tipo: "morte",
      matriz: "131",
      quantidade: 1,
    });
    expect(p("descartei a 140 pro frigorífico")).toMatchObject({
      tipo: "baixa_matriz",
      matriz: "140",
      motivo: "descarte",
      destino: "Frigorífico",
    });
    expect(p("vendi a 150 por R$ 2.500,00")).toMatchObject({
      tipo: "baixa_matriz",
      matriz: "150",
      motivo: "venda",
      valor: 2500,
    });
    // parto com mortos depois não é morte da porca
    expect(p("porca 131 pariu hoje, 10 vivos, 2 morreram depois")).toMatchObject({
      tipo: "parto",
      vivos: 10,
      mortos: 2,
    });
  });

  it("anotação e tarefa (tarefa pode ser no futuro)", () => {
    expect(p("obs 131: mancando da pata de trás")).toMatchObject({
      tipo: "observacao",
      matriz: "131",
      texto: "mancando da pata de trás",
    });
    const t = p("lembrar de trocar o bebedouro amanhã");
    expect(t).toMatchObject({
      tipo: "tarefa",
      titulo: "Trocar o bebedouro amanhã",
      data: "2026-11-30",
    });
    expect(validateIntent(t!, T)).toBeNull();
    expect(p("me lembra de vacinar a 140 sexta")).toMatchObject({
      tipo: "tarefa",
      matriz: "140",
      data: "2026-12-04",
    });
  });

  it("financeiro: gasto, venda de leitões e conta a pagar", () => {
    expect(p("gastei R$ 900 de ração")).toMatchObject({
      tipo: "financeiro",
      lancamento: "despesa",
      valor: 900,
      categoria: "Ração",
      pago: true,
      data: T,
    });
    expect(p("vendi 10 leitões por 3 mil")).toMatchObject({
      tipo: "financeiro",
      lancamento: "receita",
      valor: 3000,
      categoria: "Venda de leitões",
    });
    const b = p("boleto do milho 4.000 reais vence dia 20");
    expect(b).toMatchObject({
      tipo: "financeiro",
      lancamento: "despesa",
      valor: 4000,
      categoria: "Ração",
      pago: false,
      data: "2026-12-20",
    });
    expect(validateIntent(b!, T)).toBeNull();
    expect(summarize(b!)).toContain("R$ 4.000,00");
    // sem valor não é financeiro
    expect(p("a 87 recebeu 3 leitões da 18")).toMatchObject({
      tipo: "transferencia",
      matriz: "18",
      para: "87",
    });
  });

  it("várias coisas numa mensagem viram um lote (linha sem porca usa a de cima)", () => {
    const l = p("porca 131 pariu hoje, 12 vivos\ndei ferro\ngastei 300 reais de remédio");
    expect(l?.tipo).toBe("lote");
    if (l?.tipo !== "lote") return;
    expect(l.acoes.map((a) => a.tipo)).toEqual(["parto", "ferro", "financeiro"]);
    expect(l.acoes[1]).toMatchObject({ matriz: "131" });
    expect(validateIntent(l, T)).toBeNull();
    expect(summarize(l)).toContain("3 lançamentos");
    // parto escrito em várias linhas continua um parto só
    expect(p("porca 131 pariu hoje\n12 vivos\n1 natimorto")).toMatchObject({
      tipo: "parto",
      vivos: 12,
      natimortos: 1,
    });
  });

  it("IA: JSON dos tipos novos e do lote, sem confiar no formato", () => {
    expect(
      intentFromJson(
        {
          tipo: "financeiro",
          lancamento: "receita",
          valor: "1.500,50",
          categoria: "Venda de leitões",
          pago: true,
        },
        T,
      ),
    ).toMatchObject({ valor: 1500.5, lancamento: "receita" });
    const l = intentFromJson(
      {
        tipo: "lote",
        acoes: [
          { tipo: "ferro", matriz: "131" },
          { tipo: "desmame", matriz: "140" },
        ],
      },
      T,
    );
    expect(l).toMatchObject({ tipo: "lote", acoes: [{ tipo: "ferro" }, { tipo: "desmame" }] });
    expect(
      intentFromJson({ tipo: "lote", acoes: [{ tipo: "ferro", matriz: "1" }, { tipo: "xyz" }] }, T),
    ).toBeNull();
    expect(
      validateIntent(
        intentFromJson(
          { tipo: "baixa_matriz", matriz: "1", motivo: "venda", data: "2099-01-01" },
          T,
        )!,
        T,
      ),
    ).toMatch(/futuro/);
  });
});

describe("bot do WhatsApp: frases com mais de uma porca ou valor solto", () => {
  const K = ["131", "86", "10063", "CAIPIRA", "00482"];
  const p = (t: string) => parseMessage(t, T, K);
  it("valor sem 'reais'", () => {
    expect(p("paguei a luz 350")).toMatchObject({
      tipo: "financeiro",
      valor: 350,
      categoria: "Energia",
    });
    expect(p("paguei a ração do dia 10/11 1.200")).toMatchObject({
      tipo: "financeiro",
      valor: 1200,
      categoria: "Ração",
    });
  });
  it("vacina/ferro/castração em várias leitegadas viram lote", () => {
    const l = p("vacinei os leitões da 86, 10063 e caipira");
    expect(l).toMatchObject({
      tipo: "lote",
      acoes: [{ matriz: "86" }, { matriz: "10063" }, { matriz: "CAIPIRA" }],
    });
    const f = p("dei ferro e castrei os leitões da 00482");
    expect(f).toMatchObject({
      tipo: "lote",
      acoes: [
        { tipo: "ferro", matriz: "00482" },
        { tipo: "castracao", matriz: "00482" },
      ],
    });
  });
});

describe("bot v3: ração, material, pesagem dos leitões e desmame com peso", () => {
  const D = "2026-12-04";
  const known = ["131", "132", "140", "150", "CAIPIRA", "CAIPIRA 2", "MOSA 300", "00482", "1310"];
  const p = (t: string) => parseMessage(t, D, known);

  it("ração que chegou e que foi usada (sacos, kg, toneladas)", () => {
    expect(p("chegaram 40 sacos de ração lactação")).toEqual({
      tipo: "racao",
      movimento: "entrada",
      produto: "lactacao",
      kg: null,
      sacos: 40,
      valor: null,
      data: D,
    });
    expect(p("usei 5 sacos de ração gestação")).toMatchObject({
      tipo: "racao",
      movimento: "consumo",
      produto: "gestacao",
      sacos: 5,
    });
    expect(p("tratei 300 kg de ração")).toMatchObject({
      tipo: "racao",
      movimento: "consumo",
      produto: "",
      kg: 300,
    });
    expect(p("chegaram 10 sacos de 40 kg de milho")).toMatchObject({
      tipo: "racao",
      sacos: 10,
      kg: 400,
      produto: "milho",
    });
  });

  it("compra de ração com preço vira lote (estoque + despesa); a prazo não muda o dia da chegada", () => {
    expect(p("chegaram 40 sacos de ração lactação por R$ 3.200")).toMatchObject({
      tipo: "lote",
      acoes: [
        { tipo: "racao", movimento: "entrada", sacos: 40, valor: 3200, data: D },
        {
          tipo: "financeiro",
          lancamento: "despesa",
          valor: 3200,
          categoria: "Ração",
          pago: true,
          data: D,
        },
      ],
    });
    expect(p("comprei 2 toneladas de milho por 3 mil, vence dia 20")).toMatchObject({
      tipo: "lote",
      acoes: [
        { tipo: "racao", kg: 2000, data: D },
        { tipo: "financeiro", valor: 3000, pago: false, data: "2026-12-20" },
      ],
    });
  });

  it("dinheiro continua sendo financeiro (não vira saída de material)", () => {
    expect(p("gastei R$ 900 de luz")).toMatchObject({
      tipo: "financeiro",
      valor: 900,
      categoria: "Energia",
    });
    expect(p("gastei 900 de luz")).toMatchObject({ tipo: "financeiro", valor: 900 });
    expect(p("gastei R$ 900 de ração")).toMatchObject({ tipo: "financeiro", categoria: "Ração" });
  });

  it("material do estoque", () => {
    expect(p("chegaram 2 caixas de luva")).toEqual({
      tipo: "estoque",
      movimento: "entrada",
      item: "luva",
      quantidade: 2,
      unidade: "caixas",
      data: D,
    });
    expect(p("usei 10 seringas")).toMatchObject({
      tipo: "estoque",
      movimento: "saida",
      item: "seringas",
      quantidade: 10,
    });
    expect(p("usei 3 agulhas na 131")).toMatchObject({
      tipo: "estoque",
      movimento: "saida",
      item: "agulhas",
      quantidade: 3,
    });
    expect(p("chegou 5 litros de desinfetante por 250 reais")).toMatchObject({
      tipo: "lote",
      acoes: [
        { tipo: "estoque", unidade: "litros", item: "desinfetante" },
        { tipo: "financeiro", valor: 250 },
      ],
    });
  });

  it("pesagem dos leitões: média ou total ('deu 80 kg' não é doação)", () => {
    expect(p("pesei os leitões da 131, média de 6,5 kg")).toEqual({
      tipo: "pesagem_leitoes",
      matriz: "131",
      data: D,
      peso_medio: 6.5,
      peso_total: null,
    });
    expect(p("a leitegada da 140 pesou 75 kg")).toMatchObject({
      tipo: "pesagem_leitoes",
      matriz: "140",
      peso_total: 75,
      peso_medio: null,
    });
    expect(p("pesei os leitões da 150 deu 80 kg no total")).toMatchObject({
      tipo: "pesagem_leitoes",
      matriz: "150",
      peso_total: 80,
    });
    expect(p("pesei a 131, 215 kg")).toMatchObject({ tipo: "peso", matriz: "131", kg: 215 });
  });

  it("desmame com quantidade e peso vai para a função nova; sem nada continua igual", () => {
    const d = p("desmamei a 131, 11 leitões, 75 kg no total")!;
    expect(d).toEqual({ tipo: "desmame", matriz: "131", data: D, quantidade: 11, peso_total: 75 });
    expect(usesLancar(d)).toBe(true);
    expect(p("desmamei a 131 com média de 7 kg")).toMatchObject({ peso_medio: 7 });
    const simples = p("desmamei a 131")!;
    expect(simples).toEqual({ tipo: "desmame", matriz: "131", data: D });
    expect(usesLancar(simples)).toBe(false);
    expect(validateIntent({ tipo: "desmame", matriz: "131", data: D, peso_medio: 70 }, D)).toMatch(
      /Peso médio/,
    );
  });

  it("brinco cadastrado escrito junto ('caipira2') e sugestões de brinco parecido", () => {
    expect(p("caipira2 pariu hoje 10 vivos")).toMatchObject({
      tipo: "parto",
      matriz: "CAIPIRA 2",
      vivos: 10,
    });
    expect(
      resolveTags(
        {
          tipo: "parto",
          matriz: "MOSA300",
          data: D,
          vivos: 1,
          natimortos: 0,
          mumificados: 0,
          mortos: 0,
        },
        known,
      ),
    ).toMatchObject({ matriz: "MOSA 300" });
    expect(similarTags("1311", known)).toEqual(["131", "1310"]);
    expect(similarTags("482", known)).toEqual(["00482"]);
    expect(similarTags("CAIPRA", known)).toEqual(["CAIPIRA"]);
    expect(similarTags("999", known)).toEqual([]);
  });

  it("resumos e JSON da IA dos tipos novos", () => {
    expect(summarize(p("chegaram 40 sacos de ração lactação")!)).toContain(
      "🌾 *Ração — chegou (entrada)*: 40 saco(s) de lactacao",
    );
    expect(summarize(p("pesei os leitões da 131, média de 6,5 kg")!)).toContain(
      "média de 6,5 kg por leitão",
    );
    expect(summarize(p("desmamei a 131, 11 leitões, 75 kg no total")!)).toContain("• Leitões: 11");
    expect(
      intentFromJson(
        { tipo: "racao", movimento: "consumo", produto: "Lactação", sacos: "3", kg: null },
        D,
      ),
    ).toMatchObject({ tipo: "racao", movimento: "consumo", sacos: 3, kg: null });
    expect(
      intentFromJson({ tipo: "pesagem_leitoes", matriz: "131", peso_medio: "6.5" }, D),
    ).toMatchObject({ peso_medio: 6.5, peso_total: null });
    expect(
      intentFromJson({ tipo: "desmame", matriz: "131", quantidade: 11, peso_medio: "6,8" }, D),
    ).toEqual({ tipo: "desmame", matriz: "131", data: D, quantidade: 11, peso_medio: 6.8 });
    expect(
      validateIntent(
        intentFromJson({ tipo: "estoque", movimento: "saida", item: "", quantidade: 2 }, D)!,
        D,
      ),
    ).toMatch(/qual material/);
  });
});

describe("bot v3: perguntas sobre os dados do app", () => {
  const known = ["131", "140", "CAIPIRA", "CAIPIRA 2", "MOSA 300"];
  const q = (t: string) => parseLookup(t, known);

  it("ficha da porca", () => {
    for (const t of [
      "ficha da 131",
      "ficha 131",
      "131?",
      "como tá a 131?",
      "quanto falta pra 131 parir?",
    ])
      expect(q(t)).toEqual({ topic: "ficha", arg: "131" });
    expect(q("e a 140?")).toEqual({ topic: "ficha", arg: "140" });
    expect(q("caipira?")).toEqual({ topic: "ficha", arg: "CAIPIRA" });
    expect(q("historico da mosa 300")).toEqual({ topic: "ficha", arg: "MOSA 300" });
    // Lançamento, conta ou dúvida não é ficha.
    expect(q("porca 131 pariu hoje 12 vivos")).toBeNull();
    expect(q("qual a dose de ivermectina pra porca 131?")).toBeNull();
    expect(q("quanto de ração uma porca come por dia?")).toBeNull();
    expect(q("quanto é 131 x 4?")).toBeNull();
  });

  it("financeiro, contas e estoque", () => {
    expect(q("quanto gastei esse mês?")).toEqual({ topic: "financeiro", arg: null });
    expect(q("quanto gastei mês passado?")).toEqual({ topic: "financeiro", arg: "mes_passado" });
    expect(q("qual o lucro do ano?")).toEqual({ topic: "financeiro", arg: "ano" });
    expect(q("como vender leitão mais caro?")).toBeNull();
    expect(q("tem conta pra pagar?")).toEqual({ topic: "contas", arg: null });
    expect(q("faz a conta de quanto de ração preciso pra 50 porcas?")).toBeNull();
    expect(q("quanto tem de ração lactação?")).toEqual({ topic: "estoque", arg: "racao lactacao" });
    expect(q("o que tá acabando?")).toEqual({ topic: "estoque", arg: "alertas" });
    expect(q("tem seringa?")).toEqual({ topic: "estoque", arg: "seringa" });
    expect(q("quanto custa a ração?")).toBeNull();
  });

  it("números, reprodução, vacina dos leitões, lançamentos e resumo da manhã", () => {
    expect(q("números do mês")).toEqual({ topic: "numeros", arg: null });
    expect(q("quantos partos teve esse mês?")).toEqual({ topic: "numeros", arg: null });
    expect(q("quantas mortes tivemos na semana?")).toEqual({ topic: "numeros", arg: "semana" });
    expect(q("quem tá pra cobrir?")).toEqual({ topic: "reproducao", arg: null });
    expect(q("quais porcas estão no cio?")).toEqual({ topic: "reproducao", arg: null });
    expect(q("quais leitões tem que vacinar?")).toEqual({ topic: "vacina_leitoes", arg: null });
    expect(q("o que eu lancei hoje?")).toEqual({ topic: "lancei", arg: null });
    expect(q("o que lançaram hoje todos?")).toEqual({ topic: "lancei", arg: "granja" });
    expect(q("resumo da manhã")).toEqual({ topic: "manha", arg: null });
  });

  it("as perguntas que já existiam continuam com a resposta de antes", () => {
    const old: [string, string][] = [
      ["quais porcas vão parir essa semana?", "partos_semana"],
      ["quais porcas desmamo quinta?", "desmame_quinta"],
      ["o que tem pra fazer hoje?", "tarefas"],
      ["tem vacina atrasada?", "vacinas_atrasadas"],
      ["resumo de hoje", "resumo_dia"],
      ["quantas porcas tem?", "plantel"],
      ["como tá a maternidade?", "maternidade"],
    ];
    for (const [t, topic] of old) {
      expect(q(t)).toBeNull();
      expect(parseQuestion(t)).toBe(topic);
    }
    expect(parseQuestion("qual a dose de ivermectina pra porca 131?")).toBeNull(); // vai para a conversa (sem dose)
  });
});

describe("bot v3: corrigir o resumo antes do SIM", () => {
  const D = "2026-12-04";
  const known = ["131", "132", "140", "CAIPIRA 2"];
  const parto = parseMessage("porca 131 pariu hoje 12 vivos 1 natimorto", D, known)!;
  const fix = (prev: unknown, t: string) =>
    isCorrection(t) ? correctIntent(prev as never, t, D, known) : "não é correção";

  it("reconhece correção (e não confunde com pergunta ou com o NÃO)", () => {
    expect(isCorrection("não, foram 11")).toBe(true);
    expect(isCorrection("é a 132")).toBe(true);
    expect(isCorrection("foi ontem")).toBe(true);
    expect(isCorrection("não")).toBe(false);
    expect(isCorrection("e a 140?")).toBe(false);
    expect(isCorrection("porca 131 pariu hoje")).toBe(false);
  });

  it("muda só o que foi dito", () => {
    expect(fix(parto, "não, foram 11")).toMatchObject({ matriz: "131", vivos: 11, natimortos: 1 });
    expect(fix(parto, "é a 132")).toMatchObject({ matriz: "132", vivos: 12 });
    expect(fix(parto, "foi ontem")).toMatchObject({ data: "2026-12-03", vivos: 12 });
    expect(fix(parto, "não, 11 vivos e 2 natimortos")).toMatchObject({ vivos: 11, natimortos: 2 });
    expect(fix(parto, "na verdade foi a caipira 2")).toMatchObject({ matriz: "CAIPIRA 2" });
    expect(fix(parto, "foi vacinada a 131 hoje")).toBeNull(); // não entendeu como correção: segue o fluxo normal
  });

  it("ração, material, desmame, morte e dinheiro", () => {
    const rac = parseMessage("chegaram 40 sacos de ração lactação", D, known)!;
    expect(fix(rac, "não, foram 30 sacos")).toMatchObject({ sacos: 30, kg: null });
    expect(fix(rac, "não, 500 kg")).toMatchObject({ sacos: null, kg: 500 });
    expect(fix(rac, "era ração gestação")).toMatchObject({ produto: "gestacao", sacos: 40 });
    expect(fix(rac, "não, usei")).toMatchObject({ movimento: "consumo" });
    const est = parseMessage("usei 10 seringas", D, known)!;
    expect(fix(est, "não, foram 30")).toMatchObject({ quantidade: 30, item: "seringas" });
    expect(fix(est, "não, era agulha")).toMatchObject({ item: "agulha", quantidade: 10 });
    const desm = parseMessage("desmamei a 131, 11 leitões, 75 kg no total", D, known)!;
    expect(fix(desm, "não, foram 12")).toMatchObject({ quantidade: 12, peso_total: 75 });
    expect(fix(desm, "não, média de 7 kg")).toEqual({
      tipo: "desmame",
      matriz: "131",
      data: D,
      quantidade: 11,
      peso_medio: 7,
    });
    const morte = parseMessage("morreu 1 leitão da 131 esmagado", D, known)!;
    expect(fix(morte, "não, foram 2")).toMatchObject({ quantidade: 2, causa: "esmagamento" });
    expect(fix(morte, "era diarreia")).toMatchObject({ quantidade: 1, causa: "diarreia" });
    const fin = parseMessage("gastei R$ 900 de luz", D, known)!;
    expect(fix(fin, "não, 950")).toMatchObject({ tipo: "financeiro", valor: 950 });
    expect(fix(fin, "não, era a pagar dia 20")).toMatchObject({ pago: false, data: "2026-12-20" });
  });
});

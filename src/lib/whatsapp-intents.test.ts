import { describe, expect, it } from "vitest";
import {
  filterByAge,
  parseQuestion,
  phoneVariants,
} from "../../supabase/functions/_shared/farm-intents";
import {
  confirmation,
  findTags,
  intentFromJson,
  parseDay,
  parseMessage,
  summarize,
  validateIntent,
} from "../../supabase/functions/_shared/farm-intents";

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
      "[04/12, 08:43] Alan Godoy: No momento Hoje a matriz CAIPIRA 2 pariu 11 leitões e nasceu 1 morto se ela n tiver registrada em matriz já registra";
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

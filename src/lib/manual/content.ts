/**
 * Manual da granja: conhecimento prático de suinocultura, escrito para a equipe.
 * Texto original, linguagem simples. Valores são REFERÊNCIAS GERAIS; o técnico, o
 * veterinário e o fabricante (diluente, vacina, remédio) definem o procedimento da granja.
 * Nunca traz dose de medicamento.
 */
export type Block =
  | { t: "p"; text: string }
  | { t: "list"; items: string[] }
  | { t: "steps"; items: string[] }
  | { t: "tip" | "warn" | "vet" | "no"; title: string; text?: string; items?: string[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "fig"; id: string; caption: string; arg?: string }
  | { t: "link"; to: string; label: string };

export type Section = { h: string; blocks: Block[] };
export type Chapter = {
  id: string;
  group: string;
  title: string;
  summary: string;
  sections: Section[];
};

export const MANUAL_GROUPS = [
  "Começo",
  "Reprodução",
  "Maternidade e leitões",
  "Saúde",
  "Gestão e lucro",
] as const;

export const CHAPTERS: Chapter[] = [
  {
    id: "comece-aqui",
    group: "Começo",
    title: "Comece aqui",
    summary: "Como usar o manual e organizar a granja em 4 passos.",
    sections: [
      {
        h: "Para que serve este manual",
        blocks: [
          {
            t: "p",
            text: "Aqui está o que a equipe precisa saber no dia a dia: reprodução, parto, leitões, saúde, remédios e como a granja ganha ou perde dinheiro. Cada capítulo termina com o lugar do sistema onde se registra aquilo.",
          },
          {
            t: "warn",
            title: "Referências gerais",
            text: "Os números (dias, temperaturas, tempos) são médias usadas em muitas granjas. O técnico, o veterinário e o fabricante do produto definem o procedimento da sua granja. Este manual não indica dose de remédio.",
          },
        ],
      },
      {
        h: "Organizar a granja em 4 passos",
        blocks: [
          {
            t: "steps",
            items: [
              "Cadastre todas as porcas com o número (brinco). Só o número já basta para começar.",
              "Registre todo dia: coberturas, partos, mortes e desmames. Sem registro, não dá para saber onde está o prejuízo.",
              'Siga o quadro "O que fazer hoje" da tela inicial: ele junta cio, partos, ferro, vacinas e tarefas.',
              "Uma vez por semana, olhe os indicadores (capítulo Lucro) com o patrão e escolha um ponto para melhorar.",
            ],
          },
          { t: "link", to: "/painel", label: "Abrir a tela inicial" },
        ],
      },
    ],
  },
  {
    id: "rotina",
    group: "Começo",
    title: "Rotina diária da granja",
    summary: "Lista do que fazer de manhã, à tarde e toda semana.",
    sections: [
      {
        h: "Visão geral",
        blocks: [{ t: "fig", id: "dailyRoutine", caption: "A rotina que evita perdas." }],
      },
      {
        h: "Manhã",
        blocks: [
          {
            t: "list",
            items: [
              "Conferir água (bebedouros funcionando) e comida de todos os lotes.",
              "Passar o cachaço na frente das porcas desmamadas e vazias e fazer o teste do lombo (cio).",
              "Olhar as porcas perto de parir (sinais de parto) e as que pariram nos últimos 3 dias (febre, apetite, úbere).",
              "Separar animais doentes e anotar o que viu.",
            ],
          },
        ],
      },
      {
        h: "Meio do dia",
        blocks: [
          {
            t: "list",
            items: [
              "Leitões: estão no calor? Todos mamando? Algum fraco, com diarreia ou mancando?",
              'Aplicações do dia (ferro, vacinas) conforme o quadro "O que fazer hoje".',
            ],
          },
        ],
      },
      {
        h: "Tarde",
        blocks: [
          {
            t: "list",
            items: [
              "Segundo teste de cio com o cachaço.",
              "Limpeza das baias, retirada de esterco e restos de ração.",
              "Registrar no sistema tudo o que aconteceu no dia e passar o turno.",
            ],
          },
        ],
      },
      {
        h: "Toda semana",
        blocks: [
          {
            t: "list",
            items: [
              "Conferir estoque de ração, remédios e validades.",
              "Pesar porcas e leitões conforme a rotina; conferir vacinas atrasadas no mapa.",
              "Reunião rápida com o patrão olhando os indicadores.",
            ],
          },
          { t: "link", to: "/rotina", label: "Rotina da equipe e passagem de turno" },
        ],
      },
    ],
  },
  {
    id: "cachaco",
    group: "Reprodução",
    title: "Cachaço: manejo e cuidados",
    summary: "Saúde, alimentação, calor e uso do reprodutor.",
    sections: [
      {
        h: "Por que o cachaço importa",
        blocks: [
          {
            t: "p",
            text: "Um cachaço com problema afeta dezenas de porcas. Ele serve para coleta de sêmen (inseminação) e também para estimular e detectar o cio nas porcas, passando na frente delas.",
          },
        ],
      },
      {
        h: "Cuidados",
        blocks: [
          {
            t: "list",
            items: [
              "Baia limpa, seca, com piso que não machuque os cascos e espaço para se movimentar.",
              "Ração própria de reprodutor e água à vontade; evitar que engorde demais ou fique magro.",
              "Calor faz mal ao sêmen: em dias quentes, sombra, ventilação e água. Depois de um período de muito calor ou febre, o sêmen pode ficar ruim por semanas.",
              "Cascos e pernas firmes: cachaço mancando não monta direito.",
              "Vacinas e exames pelo programa do veterinário; quarentena para animal novo.",
              "Intervalo entre coletas definido pelo técnico (coletar demais ou de menos piora o sêmen).",
            ],
          },
          {
            t: "warn",
            title: "Segurança",
            text: "Cachaço adulto é forte e pode atacar. Trabalhe com tábua de manejo, nunca fique encurralado e não entre sozinho na baia.",
          },
        ],
      },
    ],
  },
  {
    id: "coleta-semen",
    group: "Reprodução",
    title: "Coleta de sêmen do cachaço",
    summary: "Passo a passo da coleta com manequim e mão enluvada.",
    sections: [
      {
        h: "O caminho do sêmen",
        blocks: [{ t: "fig", id: "semenFlow", caption: "Da coleta à dose guardada." }],
      },
      {
        h: "Antes da coleta",
        blocks: [
          {
            t: "list",
            items: [
              'Sala de coleta limpa, piso que não escorrega e manequim ("porca de madeira") firme e limpo.',
              "Copo de coleta térmico, pré-aquecido (perto da temperatura do corpo), com filtro ou gaze descartável para segurar o gel.",
              "Luvas descartáveis sem talco; papel toalha.",
              "Laboratório pronto: diluente preparado e na temperatura indicada pelo fabricante.",
            ],
          },
        ],
      },
      {
        h: "Passo a passo",
        blocks: [
          {
            t: "steps",
            items: [
              "Leve o cachaço com calma até a sala; deixe-o cheirar e montar no manequim.",
              "Limpe a região do prepúcio com papel seco e esvazie o prepúcio (o líquido do prepúcio contamina o sêmen).",
              "Com luva limpa, quando o pênis sair, segure a ponta em espiral com firmeza (pressão contínua, como o colo do útero faria).",
              "Descarte o primeiro jato (mais claro, com sujeira e bactérias).",
              "Colete a parte branca e leitosa (a mais rica em espermatozoides) no copo com filtro.",
              "O gel fica no filtro; a última parte, aguada, pode ser descartada conforme o técnico.",
              "Mantenha o copo protegido de luz, frio e água. Leve logo ao laboratório.",
              "Anote: cachaço, data, hora, quem coletou.",
            ],
          },
          {
            t: "no",
            title: "Não faça",
            items: [
              "Não deixe água, sabão ou álcool encostar no sêmen: matam os espermatozoides.",
              "Não deixe o copo esfriar nem no sol.",
              "Não force o cachaço que não quer montar; avise o técnico.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "preparo-semen",
    group: "Reprodução",
    title: "Avaliação e preparo das doses",
    summary: "Volume, aspecto, motilidade, diluição e conservação.",
    sections: [
      {
        h: "Avaliação",
        blocks: [
          {
            t: "table",
            head: ["O que avaliar", "Como", "O que observar"],
            rows: [
              [
                "Volume",
                "Peso ou proveta (1 g ≈ 1 mL)",
                "Anotar sempre; muda muito entre cachaços",
              ],
              [
                "Aspecto e cor",
                "Olhar",
                "Branco-leitoso é o esperado; sangue, pus, cheiro ruim ou cor estranha = descartar e avisar",
              ],
              [
                "Motilidade",
                "Gota no microscópio com lâmina aquecida",
                "Proporção de espermatozoides se movendo para a frente; abaixo do mínimo do técnico, não usar",
              ],
              [
                "Concentração",
                "Fotômetro ou câmara de contagem",
                "Define quantas doses rende a coleta",
              ],
            ],
          },
        ],
      },
      {
        h: "Diluição e envase",
        blocks: [
          {
            t: "steps",
            items: [
              "Prepare o diluente com água própria (destilada ou indicada pelo fabricante), na temperatura indicada.",
              "O diluente deve estar na mesma temperatura do sêmen (diferença pequena), para não dar choque térmico.",
              "Coloque o diluente sobre o sêmen devagar, pela parede do recipiente, misturando suave.",
              "Calcule as doses: número de espermatozoides por dose e volume por dose seguem a recomendação do técnico ou da central (dose para inseminação tradicional e para pós-cervical são diferentes).",
              "Envase em bisnagas ou frascos limpos e identifique: cachaço, data e validade.",
            ],
          },
          {
            t: "tip",
            title: "Referência",
            text: "Muitas granjas trabalham com doses de algumas dezenas de mililitros a cerca de 100 mL e alguns bilhões de espermatozoides por dose. Os valores exatos vêm do técnico e do fabricante do diluente.",
          },
        ],
      },
      {
        h: "Conservação",
        blocks: [
          {
            t: "list",
            items: [
              "Deixe as doses esfriarem aos poucos até a temperatura de conservação (em geral 15 a 18 °C, conforme o diluente).",
              "Guarde em caixa ou conservadora com termômetro; anote a temperatura todo dia.",
              "Gire as doses suavemente uma vez por dia para não assentar.",
              "Use dentro da validade do diluente; mais velha, pior.",
              "Leve para o galpão em caixa térmica, sem bater e sem sol.",
            ],
          },
          {
            t: "no",
            title: "O que estraga a dose",
            items: [
              "Geladeira comum (frio demais).",
              "Calor ou sol.",
              "Água, sabão, álcool ou luva com talco.",
              "Sacudir com força.",
            ],
          },
          { t: "link", to: "/gestacao", label: "Lotes de sêmen no sistema (Gestação › Sêmen)" },
        ],
      },
    ],
  },
  {
    id: "cio",
    group: "Reprodução",
    title: "Cio: como identificar",
    summary: "Sinais, teste do lombo e quando inseminar.",
    sections: [
      {
        h: "O ciclo",
        blocks: [
          {
            t: "p",
            text: "O cio dura em média 2 a 3 dias e volta a cada cerca de 21 dias (18 a 24) quando a porca não emprenha. Depois do desmame, costuma voltar em 3 a 7 dias.",
          },
          { t: "fig", id: "cycle", caption: "O ciclo da porca." },
          {
            t: "tip",
            title: "Leitoa: quando cobrir pela 1ª vez",
            text: "Referência geral: por volta de 210 dias de vida e 135 a 150 kg, no 2º ou 3º cio (anote o 1º cio). O app avisa no calendário quando a leitoa com data de nascimento chega nessa idade. O técnico define a regra da granja.",
          },
        ],
      },
      {
        h: "Sinais",
        blocks: [
          { t: "fig", id: "heatSigns", caption: "Sinais antes e durante o cio." },
          {
            t: "table",
            head: ["Fase", "O que se vê"],
            rows: [
              [
                "Antes do cio",
                "Vulva inchando e avermelhando, porca inquieta, monta nas outras, mas ainda não aceita.",
              ],
              [
                "Cio",
                "Fica parada e firme no teste do lombo ou com o cachaço por perto; orelhas em pé; pode sair muco claro.",
              ],
              ["Fim do cio", "Vulva desincha; volta a se mexer quando pressionada."],
            ],
          },
        ],
      },
      {
        h: "Teste do lombo",
        blocks: [
          {
            t: "fig",
            id: "backTest",
            caption: "Pressão firme no lombo com o cachaço passando na frente.",
          },
          {
            t: "steps",
            items: [
              "Faça 2 vezes por dia, com o cachaço na frente das porcas.",
              "Pressione o lombo com as duas mãos. Em cio, ela trava as pernas e fica imóvel.",
              "Anote a hora em que começou a aceitar: ela guia a hora da inseminação.",
            ],
          },
          {
            t: "vet",
            title: "Avise o técnico/veterinário",
            items: [
              "Porca sem cio 7 a 10 dias depois do desmame.",
              "Corrimento com cheiro ruim, sangue ou pus (não é cio).",
              "Muitas porcas voltando ao cio depois de inseminadas.",
            ],
          },
          { t: "link", to: "/gestacao", label: "Registrar cio e cobertura" },
        ],
      },
    ],
  },
  {
    id: "inseminacao",
    group: "Reprodução",
    title: "Inseminação artificial",
    summary: "Passo a passo, momento certo e erros comuns.",
    sections: [
      {
        h: "Momento certo",
        blocks: [
          {
            t: "p",
            text: "A ovulação acontece mais para o fim do cio. Por isso muitas granjas fazem a primeira inseminação algumas horas depois que a porca passa a aceitar o teste do lombo e repetem a cada cerca de 24 horas enquanto ela continuar aceitando. Leitoas e porcas com cio que demorou podem ter protocolo diferente: siga o técnico.",
          },
        ],
      },
      {
        h: "Material",
        blocks: [
          {
            t: "list",
            items: [
              "Dose de sêmen dentro da validade, transportada sem calor e sem frio.",
              "Cateter (pipeta) descartável, um por porca.",
              "Gel lubrificante próprio, que não mata espermatozoide.",
              "Papel toalha descartável.",
            ],
          },
        ],
      },
      {
        h: "Passo a passo (inseminação tradicional)",
        blocks: [
          { t: "fig", id: "catheter", caption: "Ângulo de entrada do cateter (esquema)." },
          {
            t: "steps",
            items: [
              "Faça a inseminação com o cachaço passando na frente da porca: o estímulo ajuda o sêmen a subir.",
              "Limpe a vulva com papel seco (sem água e sem desinfetante).",
              "Coloque um pouco de gel na ponta do cateter, sem tocar a ponta com a mão.",
              "Abra os lábios da vulva e introduza o cateter para cima (cerca de 45°) e depois na horizontal.",
              "Ao sentir resistência (colo do útero), gire suavemente no sentido indicado pelo fabricante até travar.",
              "Encaixe a dose e deixe o sêmen descer devagar, sem apertar com força. Leva alguns minutos.",
              "Enquanto isso, faça pressão no lombo e nos flancos para estimular.",
              "No fim, deixe o cateter alguns instantes, depois retire girando ao contrário.",
              "Registre: porca, data, hora, dose (cachaço/lote) e quem inseminou.",
            ],
          },
          {
            t: "tip",
            title: "Inseminação pós-cervical",
            text: "Usa cateter com sonda interna que passa o colo do útero e dose menor. É feita em porcas (não em leitoas) e exige treinamento do técnico.",
          },
        ],
      },
      {
        h: "Erros comuns",
        blocks: [
          {
            t: "no",
            title: "Evite",
            items: [
              "Inseminar porca que não está aceitando o teste do lombo.",
              "Dose que pegou sol, esquentou ou esfriou demais.",
              "Apertar a bisnaga com força (o sêmen volta).",
              "Usar o mesmo cateter em duas porcas.",
              "Esquecer de registrar: sem a data da cobertura não há previsão de parto nem diagnóstico.",
            ],
          },
          { t: "link", to: "/manejo-guiado", label: "Registrar inseminação (Manejo guiado)" },
        ],
      },
    ],
  },
  {
    id: "gestacao",
    group: "Reprodução",
    title: "Gestação",
    summary: "Os 114 dias e o que fazer em cada fase.",
    sections: [
      {
        h: "Calendário",
        blocks: [
          {
            t: "p",
            text: "A gestação dura em média 114 dias (3 meses, 3 semanas e 3 dias), variando de 110 a 118.",
          },
          { t: "fig", id: "gestation", caption: "Linha do tempo da gestação." },
          {
            t: "table",
            head: ["Quando", "O que fazer"],
            rows: [
              ["Dia 0", "Registrar cobertura/inseminação."],
              ["Dias 18 a 24", "Teste de cio: se voltou, não emprenhou."],
              ["A partir de ~28", "Diagnóstico de gestação (ultrassom)."],
              ["Gestação", "Água e ração conforme o plano, vacinas pelo protocolo, sem brigas."],
              ["~1 semana antes", "Maternidade limpa, desinfetada e aquecida."],
            ],
          },
          {
            t: "vet",
            title: "Chame o veterinário",
            items: [
              "Aborto ou corrimento com sangue/pus.",
              "Porca prenhe sem comer por mais de um dia.",
            ],
          },
          { t: "link", to: "/gestacao", label: "Gestação e reprodução no sistema" },
        ],
      },
    ],
  },
  {
    id: "parto",
    group: "Maternidade e leitões",
    title: "Parto",
    summary: "Sinais de que vai parir, parto normal e sinais de perigo.",
    sections: [
      {
        h: "Como saber que vai parir",
        blocks: [
          { t: "fig", id: "farrowSigns", caption: "Sinais nos dias e horas antes do parto." },
          {
            t: "table",
            head: ["Quando", "Sinal"],
            rows: [
              ["3 a 1 dia antes", "Úbere cheio, vulva inchada."],
              ["~1 dia antes", "Faz ninho, inquieta, levanta e deita."],
              ["12 a 24 h antes", "Sai leite ao apertar as tetas."],
              ["Horas antes", "Respiração rápida, deita de lado, um pouco de líquido."],
            ],
          },
        ],
      },
      {
        h: "Parto normal (referência)",
        blocks: [
          {
            t: "list",
            items: [
              "Dura em geral 2 a 5 horas.",
              "Um leitão a cada 15 a 20 minutos em média.",
              "Secar o leitão, limpar o nariz, iodo no umbigo, calor e teta.",
            ],
          },
        ],
      },
      {
        h: "Sinais de perigo",
        blocks: [
          {
            t: "vet",
            title: "Chame o veterinário",
            items: [
              "Força por mais de 30 a 45 minutos sem nascer leitão.",
              "Parto passando de ~8 horas ou porca cansada que parou.",
              "Corrimento escuro com cheiro ruim ou muito sangue.",
              "Febre alta, porca muito abatida.",
            ],
          },
          {
            t: "warn",
            title: "Ocitocina",
            text: "Só com orientação do veterinário e nunca antes do colo do útero estar aberto ou com leitão travado.",
          },
          { t: "link", to: "/parto", label: "Registrar parto" },
        ],
      },
    ],
  },
  {
    id: "leitoes",
    group: "Maternidade e leitões",
    title: "Leitões até o desmame",
    summary: "Colostro, calor, umbigo, ferro e desmame.",
    sections: [
      {
        h: "Os quatro cuidados",
        blocks: [
          { t: "fig", id: "piglet", caption: "Os cuidados que mais salvam leitões." },
          {
            t: "table",
            head: ["Quando", "Cuidado"],
            rows: [
              ["Ao nascer", "Secar, limpar o nariz, iodo no umbigo, calor."],
              ["Primeiras horas", "Mamar o colostro (proteção do leitão). Ajude os fracos."],
              [
                "Primeiros dias",
                "Escamoteador quente: amontoados = frio; espalhados ofegando = quente demais.",
              ],
              ["Primeiros dias", "Ferro injetável pelo protocolo do veterinário (evita anemia)."],
              ["24 a 48 h", "Equalizar leitegadas (adoção) se precisar."],
              ["Desmame", "Na idade da granja; registrar quantidade, peso e destino."],
            ],
          },
          {
            t: "warn",
            title: "Leitão em risco",
            items: [
              "Fraco, frio, não mama.",
              "Pálido e ofegante (anemia).",
              "Diarreia e pele enrugada (desidratação).",
              "Esmagado: conferir cela e escamoteador.",
            ],
          },
          { t: "link", to: "/vacinas", label: "Ferro e vacinas dos leitões (Mapa › Leitegadas)" },
        ],
      },
    ],
  },
  {
    id: "exame",
    group: "Saúde",
    title: "Exame rápido do animal",
    summary: "Temperatura, apetite, respiração, fezes, pele e andar.",
    sections: [
      {
        h: "Temperatura",
        blocks: [
          { t: "fig", id: "thermometer", caption: "Faixa de temperatura retal (referência)." },
          {
            t: "steps",
            items: [
              "Termômetro limpo, de preferência digital.",
              "No ânus, encostado na parede do reto.",
              "Anote hora e valor; limpe o termômetro depois.",
            ],
          },
        ],
      },
      {
        h: "O que é normal e o que preocupa",
        blocks: [
          {
            t: "table",
            head: ["Olhe", "Normal", "Preocupa"],
            rows: [
              ["Temperatura", "Porca ≈ 38,5 a 39,2 °C", "Acima de ≈ 39,5 °C"],
              ["Apetite", "Come tudo", "Sobra ração, não levanta"],
              ["Respiração", "Calma", "Ofegante, tosse, boca aberta"],
              ["Fezes", "Formadas", "Líquidas, com sangue ou muco"],
              ["Pele", "Rosada", "Manchas roxas, losangos, crostas"],
              ["Andar", "Firme", "Mancando, articulação inchada"],
            ],
          },
        ],
      },
    ],
  },
  {
    id: "doencas",
    group: "Saúde",
    title: "Doenças comuns",
    summary: "Sinais, o que pode ser e o que fazer até o veterinário chegar.",
    sections: [
      {
        h: "Importante",
        blocks: [
          {
            t: "no",
            title: "Só o veterinário confirma a doença",
            text: "Muitas doenças têm sinais parecidos. Use esta lista para reconhecer cedo, separar o animal, registrar e chamar o veterinário.",
          },
        ],
      },
      ...(
        [
          [
            "febre",
            "MMA (mastite, metrite, agalaxia)",
            "Porca recém-parida: febre, não come, úbere quente e duro, leitões famintos.",
            "Medir temperatura; garantir leite aos leitões (adoção, sucedâneo); água.",
          ],
          [
            "diarreia",
            "Diarreias dos leitões",
            "Fezes amarelas ou aquosas, leitões molhados e desidratados. A idade em que começa ajuda o diagnóstico.",
            "Isolar, limpar, manter calor, hidratar e anotar idade e quantos.",
          ],
          [
            "tosse",
            "Doenças respiratórias",
            "Tosse, espirro, respiração difícil, febre, crescimento lento.",
            "Separar os piores; conferir ventilação e lotação.",
          ],
          [
            "pele",
            "Erisipela",
            "Manchas em losango na pele, febre alta, manqueira, abortos.",
            "Isolar; conferir vacinação.",
          ],
          [
            "magro",
            "Circovirose e refugagem",
            "Leitões emagrecendo aos poucos, pálidos, pelo arrepiado.",
            "Separar refugos; conferir vacinação.",
          ],
          [
            "aborto",
            "Problemas reprodutivos",
            "Muitos mumificados, natimortos, abortos, retorno ao cio.",
            "Registrar cada caso; guardar fetos para o veterinário.",
          ],
          [
            "leite",
            "Anemia por falta de ferro",
            "Leitão pálido, ofegante, fraco (2 a 3 semanas).",
            "Conferir se o ferro foi aplicado e registrado.",
          ],
          [
            "pele",
            "Sarna e piolho",
            "Coceira, esfrega na parede, crostas.",
            "Tratar o lote todo conforme o veterinário.",
          ],
          [
            "manca",
            "Cascos e articulações",
            "Manqueira, articulação inchada, ferida no casco.",
            "Cama seca, piso sem pontas.",
          ],
          [
            "alerta",
            "Prolapso",
            "Órgão para fora (massa vermelha).",
            "Urgente: manter limpo e úmido com pano limpo.",
          ],
        ] as const
      ).map(([fig, nome, sinais, fazer]) => ({
        h: nome,
        blocks: [
          { t: "fig" as const, id: "diseaseIcons", arg: fig, caption: "" },
          { t: "p" as const, text: `Sinais: ${sinais}` },
          { t: "p" as const, text: `Enquanto isso: ${fazer} Chame o veterinário.` },
        ],
      })),
      {
        h: "Registrar",
        blocks: [
          { t: "link", to: "/sanidade", label: "Registrar ocorrência em Saúde e prevenção" },
        ],
      },
    ],
  },
  {
    id: "notificacao",
    group: "Saúde",
    title: "Doenças de notificação obrigatória",
    summary: "Quando avisar o serviço veterinário oficial.",
    sections: [
      {
        h: "Atenção máxima",
        blocks: [
          {
            t: "no",
            title: "Avise imediatamente o veterinário e o serviço veterinário oficial do estado",
            text: "Peste Suína Clássica, Peste Suína Africana e Febre Aftosa, entre outras, são de notificação obrigatória.",
            items: [
              "Muitas mortes de repente.",
              "Febre alta em vários animais ao mesmo tempo.",
              "Manchas roxas nas orelhas, barriga e pernas.",
              "Feridas ou bolhas na boca, focinho e cascos.",
              "Abortos em série.",
            ],
          },
          {
            t: "steps",
            items: [
              "Não movimente animais, carcaças, ração ou equipamentos.",
              "Ninguém entra nem sai sem necessidade.",
              "Ligue para o veterinário e o serviço veterinário oficial.",
              "Anote quantos animais, desde quando e quais sinais.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "remedios",
    group: "Saúde",
    title: "Medicamentos e aplicação",
    summary: "Onde aplicar, regras e onde ver cada remédio da granja.",
    sections: [
      {
        h: "Onde aplicar",
        blocks: [
          {
            t: "fig",
            id: "injection",
            caption:
              "1 = músculo do pescoço (padrão). 2 e 3 = embaixo da pele, só se a bula permitir. Nunca no pernil.",
          },
          {
            t: "list",
            items: [
              "Agulha limpa; troque a cada leitegada e quando entortar.",
              "Limpe a tampa do frasco com álcool.",
              "mL = peso × mL por kg (o mL por kg vem da bula e do veterinário).",
              "Registre animal, produto, lote, dose e data (carência).",
            ],
          },
          {
            t: "no",
            title: "Nunca",
            items: [
              "Aplicar no pernil.",
              "Misturar remédios na mesma seringa.",
              "Antibiótico sem receita.",
              "Mandar para abate dentro da carência.",
            ],
          },
          {
            t: "link",
            to: "/farmacia-tabela",
            label: "Tabela da farmácia (para que serve cada remédio)",
          },
        ],
      },
    ],
  },
  {
    id: "biosseguranca",
    group: "Saúde",
    title: "Biossegurança e limpeza",
    summary: "Evitar que a doença entre e se espalhe.",
    sections: [
      {
        h: "Regras de ouro",
        blocks: [
          {
            t: "list",
            items: [
              "Visitas só com autorização; troca de roupa e botas.",
              "Animal novo passa por quarentena antes de juntar ao plantel.",
              "Maternidade lavada, desinfetada e seca entre lotes (vazio sanitário).",
              "Desinfetante só nas instalações, na diluição do rótulo.",
              "Controle de ratos, moscas e pássaros.",
              "Carcaças com destino correto, longe dos animais.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "lucro",
    group: "Gestão e lucro",
    title: "Como a granja ganha dinheiro",
    summary: "Indicadores que mostram onde está o prejuízo e o que fazer.",
    sections: [
      {
        h: "De onde vem o lucro",
        blocks: [
          { t: "fig", id: "profit", caption: "Quatro frentes que mais mexem no resultado." },
          {
            t: "p",
            text: "A granja vende leitões ou suínos. O lucro sobe quando cada porca produz mais leitões vivos por ano, quando menos leitões morrem e quando se gasta menos com desperdício.",
          },
        ],
      },
      {
        h: "Indicadores para olhar toda semana",
        blocks: [
          {
            t: "table",
            head: ["Indicador", "O que mostra", "Como melhorar"],
            rows: [
              [
                "Nascidos vivos por parto",
                "Qualidade da cobertura e saúde da porca",
                "Cio bem detectado, inseminação na hora certa, sêmen bem conservado",
              ],
              [
                "Mortalidade até o desmame",
                "Leitões perdidos na maternidade",
                "Calor, colostro, cela e escamoteador certos, atenção ao parto",
              ],
              [
                "Desmamados por porca por ano",
                "Produtividade real do plantel",
                "Somar as melhorias acima e reduzir dias sem produzir",
              ],
              [
                "Intervalo desmame–cio",
                "Dias que a porca fica parada",
                "Boa alimentação na lactação, estímulo com cachaço",
              ],
              [
                "Taxa de parto / retorno ao cio",
                "Quantas inseminadas pariram",
                "Detecção de cio 2× ao dia, registro correto",
              ],
              [
                "Porcas improdutivas",
                "Porcas comendo sem produzir",
                "Revisar com o veterinário e o patrão quem deve sair",
              ],
              [
                "Conversão alimentar e custo",
                "Ração gasta por kg produzido",
                "Comedouro regulado, ração sem desperdício, estoque controlado",
              ],
            ],
          },
          {
            t: "tip",
            title: "Tudo vem dos registros",
            text: "O sistema calcula estes números só com o que foi registrado. Se não registrar partos, mortes e desmames, os indicadores ficam errados.",
          },
          { t: "link", to: "/relatorios", label: "Relatórios e indicadores" },
          { t: "link", to: "/financeiro", label: "Financeiro" },
        ],
      },
      {
        h: "Onde a granja costuma perder dinheiro",
        blocks: [
          {
            t: "list",
            items: [
              "Cio não detectado: a porca fica um ciclo inteiro (~21 dias) comendo sem produzir.",
              "Leitões esmagados ou com frio nos primeiros dias.",
              "Ferro e vacinas atrasados: leitões e porcas doentes.",
              "Remédio vencido ou usado sem orientação.",
              "Ração caindo no chão, comedouro desregulado.",
              "Falta de registro: ninguém sabe onde está o problema.",
            ],
          },
        ],
      },
    ],
  },
  {
    id: "glossario",
    group: "Gestão e lucro",
    title: "Glossário",
    summary: "Palavras do dia a dia.",
    sections: [
      {
        h: "Palavras",
        blocks: [
          {
            t: "table",
            head: ["Palavra", "Significado"],
            rows: [
              ["Cio", "Período em que a porca aceita o macho ou a inseminação."],
              ["Reflexo de tolerância", "Porca parada quando se pressiona o lombo: sinal de cio."],
              ["Leitoa", "Fêmea que ainda não pariu."],
              ["Natimorto", "Leitão que nasceu morto, já formado."],
              ["Mumificado", "Feto que morreu na gestação e secou."],
              ["Colostro", "Primeiro leite, cheio de defesas."],
              ["Escamoteador", "Abrigo aquecido dos leitões."],
              ["Diluente", "Líquido que conserva e rende o sêmen em doses."],
              ["Motilidade", "Quantos espermatozoides se movem bem."],
              ["Carência", "Dias de espera depois do remédio antes do abate."],
              ["Intramuscular / Subcutâneo", "No músculo / embaixo da pele."],
              ["MMA", "Febre e falta de leite logo após o parto."],
            ],
          },
        ],
      },
    ],
  },
];

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Texto pesquisável de um capítulo. */
export function chapterText(c: Chapter): string {
  const parts: string[] = [c.title, c.summary];
  for (const s of c.sections) {
    parts.push(s.h);
    for (const b of s.blocks) {
      if ("text" in b && b.text) parts.push(b.text);
      if ("items" in b && b.items) parts.push(...b.items);
      if ("title" in b && b.title) parts.push(b.title);
      if (b.t === "table") parts.push(...b.head, ...b.rows.flat());
      if (b.t === "fig") parts.push(b.caption);
    }
  }
  return parts.join(" ");
}

export function searchManual(q: string, chapters = CHAPTERS): Chapter[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return chapters;
  return chapters.filter((c) => {
    const t = norm(chapterText(c));
    return words.every((w) => t.includes(w));
  });
}

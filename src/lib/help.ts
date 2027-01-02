/** Manual do sistema: textos de uso (não são dados da granja). */
export type HelpTopic = { id: string; area: string; title: string; steps: string[]; link?: string };

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "primeiro-acesso",
    area: "Começo",
    title: "Primeiro acesso e equipe",
    link: "/usuarios",
    steps: [
      "O administrador cria a conta e entra em Equipe e permissões.",
      "Gere um código de acesso e envie para o funcionário; ele cria a conta com o código e já entra na sua granja.",
      "Escolha o perfil de cada pessoa: administrador, gerente, veterinário, funcionário ou consulta (só leitura).",
      "As permissões valem no banco de dados: esconder um botão não é a única proteção.",
    ],
  },
  {
    id: "parametros",
    area: "Começo",
    title: "Ajustar os parâmetros da granja",
    link: "/configuracoes",
    steps: [
      "Em Configurações da granja › Parâmetros de manejo, informe os dias de gestação, diagnóstico e idade de desmame que a granja usa.",
      "Os lembretes de diagnóstico e desmame só são criados quando esses prazos estão preenchidos.",
    ],
  },
  {
    id: "matriz",
    area: "Rebanho",
    title: "Cadastrar uma matriz",
    link: "/matrizes",
    steps: [
      "Matrizes › Nova matriz. O brinco é obrigatório e não pode repetir entre matrizes ativas.",
      "No prontuário você adiciona foto, imprime o QR Code e vê toda a linha do tempo.",
      "Matriz descartada ou vendida deve ser arquivada (não apagada) para manter o histórico.",
    ],
  },
  {
    id: "cobertura",
    area: "Rebanho",
    title: "Registrar cobertura ou inseminação",
    link: "/manejo-guiado",
    steps: [
      "Manejo guiado › Cobertura / inseminação.",
      "Escolha a matriz (vazia ou coberta), informe o cio, o reprodutor ou o lote de sêmen e as doses.",
      "Ao confirmar, o sistema grava tudo de uma vez, baixa as doses do lote e cria os lembretes de retorno ao cio e diagnóstico.",
    ],
  },
  {
    id: "parto",
    area: "Maternidade",
    title: "Registrar um parto",
    link: "/parto",
    steps: [
      "Jeito rápido: toque em Parto (na tela inicial ou na barra de baixo), digite o número da matriz, o dia e quantos nasceram vivos, natimortos, mumificados e quantos morreram depois. Se a matriz não existir, o sistema oferece cadastrar.",
      "Manejo guiado › Parto. Escolha o ciclo ativo da matriz.",
      "Informe data, horários, intercorrências e os números de nascidos vivos, natimortos e mumificados.",
      "Opcional: crie o prontuário de cada leitão (sexo, peso, colostro, ferro).",
      "Se algo não fechar, o parto não é gravado pela metade: corrija e confirme de novo.",
    ],
  },
  {
    id: "morte-leitao",
    area: "Maternidade",
    title: "Morte ou transferência de leitão",
    link: "/maternidade",
    steps: [
      "Morte: na tela inicial toque em Morte (ou, na Maternidade, em Registrar morte) e diga quantos morreram, o dia e o motivo. Não precisa escolher a porca: entra no total da granja.",
      "As mortes lançadas no geral não saem da conta de cada porca. No desmame, conte os leitões e lance quantos saíram: a diferença fica como perda daquela leitegada.",
      "Transferência: use Adoção ou Mais ações na leitegada. Se quiser ligar uma morte a uma porca, também está em Mais ações › Morte nesta porca.",
    ],
  },
  {
    id: "desmame",
    area: "Maternidade",
    title: "Registrar o desmame",
    link: "/manejo-guiado",
    steps: [
      "Várias de uma vez: toque em Desmame na tela inicial e depois em “Desmamar de uma vez” (aparece quando há porcas da quinta de desmame). Confira quantos saíram de cada uma, desmarque quem fica e salve.",
      "Uma porca só, com peso: Manejo guiado › Desmame. Escolha a leitegada.",
      "Conte e informe quantos leitões saíram (vem a conta da porca; diminua se morreu leitão lançado no geral).",
      "Informe machos, fêmeas, peso médio ou os pesos individuais e o destino.",
      "A matriz volta para vazia e a tarefa de desmame da agenda é concluída. O desmame precisa de internet.",
      "Para avisar a equipe quais porcas desmamar, na tela inicial toque em “Mandar a lista no WhatsApp” no quadro do desmame de quinta.",
    ],
  },
  {
    id: "agenda",
    area: "Rotina",
    title: "Agenda e lembretes",
    link: "/agenda",
    steps: [
      "A agenda junta tarefas, previsões de parto, diagnósticos e desmames calculados pelas datas registradas.",
      "O sino no topo mostra o que é para hoje, incluindo o que ficou sem fazer.",
      "O que não for feito passa para o dia seguinte; o desmame, para a quinta seguinte.",
    ],
  },
  {
    id: "turno",
    area: "Rotina",
    title: "Passagem de turno",
    link: "/rotina",
    steps: [
      "Rotina da equipe › Passar turno: escreva o resumo, as pendências e as ocorrências.",
      "Quem assume clica em Confirmar recebimento. Depois disso o registro fica travado.",
    ],
  },
  {
    id: "resumo",
    area: "Rotina",
    title: "Resumo do dia ou da semana no WhatsApp",
    link: "/resumo-do-dia",
    steps: [
      "Menu › Resumo do dia. Escolha Dia ou Semana (de segunda a domingo) e a data.",
      "Toque em “Enviar no WhatsApp” para mandar partos, coberturas, desmames, mortes, milho usado e tarefas, ou em “Imprimir” para o papel.",
      "Só entra o que foi lançado no app.",
    ],
  },
  {
    id: "problema",
    area: "Rotina",
    title: "Relatar um problema no sistema",
    link: "/rotina",
    steps: [
      "Rotina da equipe › Problemas › Relatar problema.",
      "Diga o que fez, o que esperava e o que apareceu. Administrador ou gerente acompanha e marca como resolvido.",
    ],
  },
  {
    id: "offline",
    area: "Rotina",
    title: "Usar sem internet",
    steps: [
      "Abra o app uma vez com internet depois de entrar: ele baixa os dados e as telas para o aparelho (leva alguns segundos).",
      "Sem internet, o app abre normalmente e mostra a última cópia dos dados. O ícone de nuvem cortada no topo avisa que está sem conexão.",
      "Dá para lançar parto, morte, adoção, ferro, vacina e remédio, matriz nova, peso, volta ao cio, diagnóstico, levar para a maternidade, movimento de lote, caderno da baia e mutirão. Fica guardado no aparelho e vai sozinho quando a internet voltar, sem repetir.",
      "Desmame e cobertura precisam de internet: o app avisa na hora, e é só fazer de novo quando o sinal voltar.",
      "Se o servidor recusar algum lançamento, ele fica marcado no ícone do topo para você revisar ou tentar de novo.",
      "Ao sair da conta, a cópia dos dados é apagada do aparelho. Não limpe os dados do navegador com lançamentos pendentes.",
    ],
  },
  {
    id: "saude",
    area: "Saúde",
    title: "Medicamentos e protocolos",
    link: "/sanidade",
    steps: [
      "Registre aplicações com produto, lote, dose prescrita e carência.",
      "Os protocolos sanitários são cadastrados por administrador, gerente ou veterinário.",
      "O assistente de IA não prescreve medicamentos nem substitui o médico-veterinário.",
      "Para saber o que comprar: Menu › Vacinas, aba “Próximas doses”. O cartão “Para comprar” soma as doses de vacina, ferro e remédio dos próximos 30 dias e manda a lista no WhatsApp.",
    ],
  },
  {
    id: "whatsapp",
    area: "Rotina",
    title: "Lançar pelo WhatsApp (texto ou áudio)",
    link: "/configuracoes",
    steps: [
      'Mande para o número do bot, do seu jeito: "porca 131 pariu hoje, 12 vivos, 1 natimorto, 2 morreram depois".',
      "Também entende: morte de leitão, peso da porca, vacina, cobertura, desmame e cadastrar porca. Pode mandar áudio.",
      "O bot responde o que entendeu. Responda SIM para gravar ou NÃO para cancelar. Sem o SIM, nada entra no sistema.",
      'Também responde perguntas na hora, sem precisar de SIM: "quais porcas vão parir essa semana?", "tem vacina atrasada?", "resumo de hoje", "quantas porcas tem?", "como tá a maternidade?", "o que tem de tarefa?".',
      "Só números autorizados pelo administrador (Configurações › WhatsApp) podem usar.",
    ],
  },
  {
    id: "farmacia-tabela",
    area: "Saúde",
    title: "Tabela da farmácia (remédios, para que servem e dose)",
    link: "/farmacia-tabela",
    steps: [
      "Menu › Tabela da farmácia mostra cada remédio da granja: para que serve, via, se precisa de receita, carência e a dose orientada pelo veterinário.",
      "Quando faltam remédios identificados nas fotos da farmácia, o botão “Adicionar … produto(s)” cadastra todos de uma vez (os que já existem não são repetidos).",
      "A dose em mL é preenchida pelo veterinário (ou gerente/administrador) em Registrar dose, conforme a bula; fica gravada com o nome e a data.",
      "Use Imprimir para colar a tabela na farmácia. O sistema não indica dose: siga sempre a bula e o veterinário.",
    ],
  },
  {
    id: "cartao-gaiola",
    area: "Rebanho",
    title: "Cartão da porca para a gaiola",
    link: "/cartoes-matriz",
    steps: [
      "Menu › Cartão da porca (gaiola): escolha quais porcas (todas, gestantes, lactantes…) e toque em Imprimir. Saem 4 cartões por folha.",
      "Cada cartão tem número, raça, idade, partos, cobertura atual com parto previsto, últimos partos, vacinas e um QR Code que abre a ficha.",
      "O que não estiver registrado sai em branco para anotar à caneta. Na ficha da matriz, o botão Cartão da gaiola imprime só aquela porca.",
    ],
  },
  {
    id: "o-que-fazer-hoje",
    area: "Começo",
    title: "O que fazer hoje (tela inicial)",
    link: "/painel",
    steps: [
      "No topo da tela inicial aparece a lista do dia: ferro e vacinas dos leitões, vacinas das porcas, desmames, diagnósticos, partos previstos e tarefas.",
      "O que não for feito passa para o dia seguinte até ser registrado (desmame: quinta seguinte). Vem primeiro na lista, com a data em que era para ter sido feito. Toque no item para abrir a tela e registrar.",
      "A lista sai dos registros e dos protocolos do veterinário. Quando não há nada para fazer, o quadro não aparece.",
    ],
  },
  {
    id: "programacao",
    area: "Começo",
    title: "Programação da semana (imprimir ou mandar no grupo)",
    link: "/programacao",
    steps: [
      "Menu › Programação da semana (ou o quadro na tela inicial). Escolha “Próximos 7 dias” ou “Semana que vem”.",
      "Cada dia mostra o que fazer e quais porcas ou leitegadas: partos previstos, desmames de quinta, ferro, vacinas, cio, diagnóstico e tarefas.",
      "“Baixar PDF” gera a folha com um quadradinho para marcar cada uma; “Enviar PDF no WhatsApp” manda a folha e “Enviar como mensagem” manda a lista escrita.",
      "Marcar no papel não registra no app: depois de fazer, registre na tela (tocar no item abre a tela certa).",
    ],
  },
  {
    id: "manual",
    area: "Dia a dia",
    title: "Manual da granja (cio, sêmen, inseminação, parto, doenças, lucro)",
    link: "/manual",
    steps: [
      "Menu › Manual da granja reúne o conhecimento prático em capítulos curtos, com desenhos e passo a passo.",
      "Tem coleta de sêmen do cachaço, avaliação e preparo das doses, conservação, cio e inseminação artificial.",
      "Também gestação, parto, leitões, exame rápido, doenças comuns, biossegurança e como a granja ganha dinheiro.",
      "Use a busca (ex.: diarreia, ferro, diluente) e o botão Imprimir. Funciona sem internet. Não indica dose de remédio.",
    ],
  },
  {
    id: "relatorio-geral",
    area: "Gestão",
    title: "Relatório geral da semana (PDF)",
    link: "/relatorio-geral",
    steps: [
      "Menu › Relatório geral (PDF). Toque em “Últimos 7 dias”, “Semana passada” ou escolha as datas em De e Até. Para o resumo do ano, toque em “Este ano” ou “Ano passado”.",
      "O relatório traz resumo em texto, destaques, comparação com o período anterior (só quando há lançamentos nele) e tabelas de reprodução, partos, maternidade, desmame, sanidade, ração, plantel e financeiro.",
      "Toque em “Baixar PDF” ou em “Enviar no WhatsApp”. Em “O que entra no relatório” dá para tirar áreas, como o financeiro.",
      "Só aparecem números lançados no sistema; o que não foi lançado aparece como “—”.",
    ],
  },
  {
    id: "produtividade",
    area: "Gestão",
    title: "Produtividade da granja (DFA, metas e semanas)",
    link: "/produtividade",
    steps: [
      "Menu › Produtividade (DFA). No topo fica quantos leitões cada porca desmama por ano (DFA), que é partos por porca por ano × desmamados por leitegada.",
      "Embaixo, cada número que puxa o DFA: intervalo entre partos, dias parados, desmame até a cobertura, retorno ao cio, nascidos vivos, natimortos e mortalidade. Toque num número para ver como é calculado.",
      "Em “Definir metas” anote o que a granja quer alcançar: o número fica verde na meta e amarelo fora dela. As metas ficam salvas no aparelho.",
      "“Semana a semana” mostra coberturas, partos, desmamados e mortes de cada semana e o que está previsto nas próximas; “Plantel” mostra as porcas por ordem de parto.",
      "Os números por ano só aparecem com pelo menos 3 meses de partos e desmames lançados no app.",
    ],
  },
  {
    id: "fabrica-racao",
    area: "Dia a dia",
    title: "Anotar o milho da fábrica de ração",
    link: "/fabrica-racao",
    steps: [
      "Menu › Fábrica de ração. Toque em “Lançar o milho”, escolha o dia e escreva os quilos de milho de cada ração.",
      "Para passar a folha do papel, use “Salvar e ir para o dia” para ir direto ao próximo.",
      "Para corrigir, toque no dia na folha, mude o número e salve. Para zerar, apague o número e salve.",
      "O preço do milho é o indicador CEPEA/ESALQ do dia, atualizado sozinho. Se a granja paga outro preço, toque em “Usar o nosso preço”.",
      "O gasto da semana e do mês é uma estimativa: quilos ÷ 60 × preço da saca.",
      "Silo: toque em “Contar o silo” uma vez com o que tem lá. Quando chegar milho, toque em “Chegou milho” (quilos ou sacas e, se souber, o preço).",
      "O app mostra quanto deve ter no silo, para quantos dias dá e quantas sacas faltam para 30 dias; faltando uma semana ou menos, avisa na tela inicial. Para corrigir, conte de novo ou apague o lançamento errado.",
      "Para o PDF com texto, gráfico e tabelas, toque em “Relatório em PDF”, escolha o período e depois em “Enviar no WhatsApp” ou “Baixar PDF”.",
      "No relatório, “Este ano” e “Ano passado” trazem também o milho mês a mês.",
    ],
  },
  {
    id: "relatorios",
    area: "Gestão",
    title: "Relatórios e exportação",
    link: "/relatorios",
    steps: [
      "Escolha o relatório e o período. Todos os números vêm dos registros da granja.",
      "Baixe em PDF, Excel (.xlsx) ou CSV.",
    ],
  },
  {
    id: "backup",
    area: "Gestão",
    title: "Cópia de segurança",
    link: "/configuracoes",
    steps: [
      "Configurações da granja › Cópia de segurança › Gerar e baixar cópia (administrador ou gerente).",
      "Faça ao menos uma vez por semana e guarde fora do celular.",
      "Use Conferir uma cópia para ver se o arquivo está íntegro. A restauração é feita pelo responsável técnico, conforme o manual técnico.",
    ],
  },
];

export function searchHelp(query: string, topics = HELP_TOPICS): HelpTopic[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return topics;
  return topics.filter((t) => {
    const text = norm([t.area, t.title, ...t.steps].join(" "));
    return words.every((w) => text.includes(w));
  });
}

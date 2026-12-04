// Entende mensagens do dia a dia da granja (texto ou áudio transcrito) e transforma
// em uma ação estruturada. Sem dependências: roda no Deno (bot) e no Vitest (testes).
// A ação nunca é gravada direto: o bot mostra o resumo e só grava depois do "SIM".

export type Intent =
  | { tipo: "parto"; matriz: string; data: string; vivos: number; natimortos: number; mumificados: number; mortos: number }
  | { tipo: "morte"; matriz: string; data: string; quantidade: number; causa: string | null }
  | { tipo: "nova_matriz"; matriz: string }
  | { tipo: "peso"; matriz: string; data: string; kg: number }
  | { tipo: "vacina"; matrizes: string[]; data: string; vacina: string }
  | { tipo: "cobertura"; matriz: string; data: string; reprodutor: string | null; modo: "inseminacao" | "monta_natural" }
  | { tipo: "desmame"; matriz: string; data: string }
  /** Leitões passados de uma porca para outra (doação/adoção). `matriz` doa, `para` recebe; um dos dois pode faltar. */
  | { tipo: "transferencia"; matriz: string; para: string; data: string; quantidade: number };

export const INTENT_TYPES = ["parto", "morte", "nova_matriz", "peso", "vacina", "cobertura", "desmame", "transferencia"] as const;

/** A ação tem a(s) porca(s) que precisa? */
export function hasTag(i: Intent): boolean {
  if (i.tipo === "vacina") return i.matrizes.length > 0;
  if (i.tipo === "transferencia") return !!(i.matriz || i.para);
  return !!i.matriz;
}

const NUM_WORDS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18,
  dezenove: 19, vinte: 20,
};

/** Tira o cabeçalho de mensagem copiada do WhatsApp: "[04/12, 08:43] Fulano: ". */
export function stripCopied(text: string): string {
  return text.replace(/\[\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,? \d{1,2}:\d{2}(?::\d{2})?\]\s*[^:\n]{1,40}:\s*/g, " ");
}

export function normalize(text: string): string {
  let s = stripCopied(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  s = s.replace(/\b(nenhum|nenhuma)\b/g, "0");
  s = s.replace(/\b(zero|uma?|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte)\b/g, (w) => String(NUM_WORDS[w]));
  return s.replace(/\s+/g, " ").trim();
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (isoDay: string, n: number) => iso(new Date(Date.parse(`${isoDay}T12:00:00Z`) + n * 86_400_000));

/** hoje, ontem, anteontem, dd/mm, dd/mm/aaaa, "dia 12". Sem data: hoje. */
export function parseDay(s: string, today: string): string {
  if (/\banteontem\b/.test(s)) return addDays(today, -2);
  if (/\bontem\b/.test(s)) return addDays(today, -1);
  const full = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(s);
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  if (full) {
    let y = full[3] ? Number(full[3]) : ty;
    if (y < 100) y += 2000;
    const m = Number(full[2]), d = Number(full[1]);
    let out = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (!full[3] && out > today) out = `${y - 1}${out.slice(4)}`;
    return out;
  }
  const dia = /\bdia (\d{1,2})\b/.exec(s);
  if (dia) {
    const d = Number(dia[1]);
    let y = ty, m = tm;
    let out = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (out > today) { m -= 1; if (m === 0) { m = 12; y -= 1; } out = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; }
    return out;
  }
  return today;
}

const TAG = String.raw`([a-z]{0,3}-?\d{1,6}[a-z]?)`;
/** Palavras de contagem: "caipira 11 leitões" não é a porca "caipira 11". */
const COUNT_AFTER = String.raw`(?:leit|vivo|natimort|mort|mumific|filhote|kg|quilo|dia|anos?\b|mes)`;
/** Palavras que não são nome de porca ("matriz que pariu", "porca nova"). */
const NOT_NAME = new Set(
  "que de da do das dos e a o as os na no nas nos nova novo hoje ontem anteontem pariu pario morreu desmamei desmamou cobri cobriu inseminei vacinei pesei pesou ja nao tem foi esta ta com sem para pra dela dele ai la aqui toda todas todos cadastrada registrada".split(" "),
);
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Brincos citados. Primeiro procura os brincos que já existem na granja (`known`), inclusive
 * nomes como "CAIPIRA" ou "MOSA 300"; depois números ("porca 131", "A0131", "131 e 132");
 * por fim um nome depois de "porca/matriz" ("matriz caipira 2"), para porca ainda sem cadastro.
 */
export function findTags(s: string, known: string[] = []): string[] {
  const out: string[] = [];
  const found: [number, string][] = [];
  // 1) Brincos cadastrados, do mais comprido para o mais curto ("MOSA 300" antes de "300").
  const taken: [number, number][] = [];
  const list = [...new Set(known.map((k) => normalize(String(k)).replace(/["']/g, "")).filter((k) => k.length >= 1))]
    .sort((a, b) => b.length - a.length);
  for (const k of list) {
    // Só números curtos precisam de "porca/matriz/a" antes, para não confundir com "12 vivos".
    const numeric = /^\d+$/.test(k);
    const re = numeric
      ? new RegExp(String.raw`\b(?:porcas?|matriz(?:es)?|brincos?|n[o°º]?\.?|a|da|na|e)\s+(${escapeRe(k)})\b(?!\s*${COUNT_AFTER})`, "g")
      : new RegExp(String.raw`(?<![a-z0-9])(${escapeRe(k)})(?![a-z0-9])`, "g");
    for (const m of s.matchAll(re)) {
      const start = m.index! + m[0].length - m[1]!.length;
      const end = start + m[1]!.length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      // "caipira 2" quando só existe "caipira": é outra porca (ainda sem cadastro).
      const ext = new RegExp(String.raw`^\s?(\d{1,6})\b(?!\s*${COUNT_AFTER})`).exec(s.slice(end));
      if (!numeric && ext && !list.includes(`${k} ${ext[1]}`) && !list.includes(`${k}${ext[1]}`)) {
        found.push([start, `${k} ${ext[1]}`]);
        taken.push([start, end + ext[0].length]);
      } else {
        found.push([start, k]);
        taken.push([start, end]);
      }
    }
  }
  // Na ordem em que aparecem na frase (importa para "a 18 deu 3 leitões para a 87").
  for (const [, t] of found.sort((a, b) => a[0] - b[0])) out.push(t);
  if (out.length) return [...new Set(out.map((t) => t.toUpperCase()))];
  const re = new RegExp(String.raw`\b(?:porcas?|matriz(?:es)?|brincos?|numeros?|n[o°º]?\.?)\s+${TAG}((?:\s*(?:,|e)\s*${TAG})*)`, "g");
  for (const m of s.matchAll(re)) {
    out.push(m[1]!);
    if (m[2]) for (const x of m[2].matchAll(new RegExp(TAG, "g"))) out.push(x[1]!);
  }
  if (!out.length) {
    const code = /\b([a-z]{1,3}-?\d{2,6})\b/.exec(s);
    if (code) out.push(code[1]!);
  }
  if (!out.length) {
    // "matriz caipira 2", "porca mosa": nome depois de porca/matriz (ainda sem cadastro).
    const name = new RegExp(String.raw`\b(?:porca|matriz|leitoa)\s+([a-z]{2,15})(?:\s(\d{1,6})(?!\s*${COUNT_AFTER}))?\b`).exec(s);
    if (name && !NOT_NAME.has(name[1]!)) out.push(name[2] ? `${name[1]} ${name[2]}` : name[1]!);
  }
  if (!out.length) {
    // "a 140 pariu", "pesei a 131", "leitão da 131": artigo + número
    const art = /\b(?:a|da|na|o|do|no)\s+(\d{1,6}[a-z]?)\b(?!\s*(?:kg|quilos?|vivos?|leit|natimort|mumific|dias?\b))/.exec(s);
    if (art) out.push(art[1]!);
  }
  return [...new Set(out.map((t) => t.toUpperCase()))];
}

const n = (re: RegExp, s: string): number | null => {
  const m = re.exec(s);
  return m ? Number(m[1]) : null;
};

const CAUSES: [RegExp, string][] = [
  [/esmag/, "esmagamento"], [/diarr/, "diarreia"], [/fraco|fraqueza|refugo/, "fraco/refugo"],
  [/frio|hipotermia/, "frio"], [/fome|inanicao/, "inanição"], [/doen/, "doença"],
];

export function parseMessage(text: string, today: string, known: string[] = []): Intent | null {
  const s = normalize(text);
  const tags = findTags(s, known);
  const data = parseDay(s, today);
  const matriz = tags[0] ?? "";

  if (/\b(pariu|pario|parto|pariram|nasce(?:u|ram)|nascimento)\b/.test(s)) {
    const vivos = n(/(\d+)\s*(?:leitoes?\s*|filhotes?\s*)?vivos?/, s) ?? n(/vivos?\s*:?\s*(\d+)/, s) ?? n(/nasce(?:u|ram)\s*(\d+)(?!\s*mort)/, s) ?? n(/pariu\s*(\d+)/, s);
    const natimortos = n(/(\d+)\s*(?:leitoes?\s*)?(?:natimort\w*|nasce(?:u|ram)\s*mort\w*|mort[oa]s?\s*(?:ao|no)\s*nascer)/, s) ?? n(/natimort\w*\s*:?\s*(\d+)/, s) ?? n(/nasce(?:u|ram)\s*(\d+)\s*(?:leitoes?\s*)?mort/, s) ?? 0;
    const mumificados = n(/(\d+)\s*mumific\w*/, s) ?? n(/mumific\w*\s*:?\s*(\d+)/, s) ?? 0;
    const mortos = n(/(\d+)\s*(?:leitoes?\s*)?(?:morre\w*|mort[oa]s?)\s*(?:depois|apos|em seguida|logo)/, s) ?? n(/(?:depois|apos)\s*morre\w*\s*(\d+)/, s) ?? n(/morre\w*\s*(\d+)\s*depois/, s) ?? 0;
    return { tipo: "parto", matriz, data, vivos: vivos ?? 0, natimortos, mumificados, mortos };
  }
  // Doação/adoção de leitões: "a 18 doou 5 leitões (para a 87)", "a 87 recebeu 3 leitões da 18".
  const give = /\b(doou|doei|doaram|deu|dei|passou|passei|transferi\w*|tirou|tirei)\b/.test(s);
  const take = /\b(recebeu|recebi|adotou|adotei|adocao|pegou|ganhou)\b/.test(s);
  if ((give || take) && /\b(leit\w*|filhotes?)\b/.test(s)) {
    const quantidade =
      n(/(\d+)\s*(?:leitoes?|leitao|leitoezinhos?|filhotes?)/, s) ??
      n(/\b(?:doou|doei|deu|dei|passou|passei|transferiu|transferi|recebeu|recebi|adotou|pegou|ganhou)\s*(\d+)/, s) ??
      1;
    // Quem recebe: "para a 87" / "pra 87"; quem doa: "da 18" / "de 18".
    const recv = tags.find((t) => new RegExp(String.raw`\b(?:para|pra|p)\s*(?:a|o)?\s*(?:porca|matriz)?\s*${escapeRe(t.toLowerCase())}\b`).test(s));
    const src = tags.find((t) => new RegExp(String.raw`\b(?:da|de|do)\s*(?:porca|matriz)?\s*${escapeRe(t.toLowerCase())}\b`).test(s));
    let de = "", para = "";
    if (take && !give) {
      para = recv ?? tags.find((t) => t !== src) ?? "";
      de = src && src !== para ? src : "";
    } else {
      de = tags.find((t) => t !== recv) ?? "";
      para = recv && recv !== de ? recv : "";
    }
    return { tipo: "transferencia", matriz: de, para, data, quantidade };
  }
  if (/\bdesmam\w*/.test(s)) return { tipo: "desmame", matriz, data };
  if (/\b(morre(?:u|ram)|morte|morto|morta|obito)\b/.test(s)) {
    const quantidade = n(/(\d+)\s*(?:leitoes?|leitao|filhotes?)/, s) ?? n(/morre(?:u|ram)\s*(\d+)/, s) ?? 1;
    const causa = CAUSES.find(([re]) => re.test(s))?.[1] ?? null;
    return { tipo: "morte", matriz, data, quantidade, causa };
  }
  if (/\b(pes(?:ou|ei|ando|agem|o)|kg|quilos?)\b/.test(s)) {
    const m = /(\d+(?:[.,]\d+)?)\s*(?:kg|quilos?)/.exec(s) ?? /pes(?:ou|ei|o)\s*(\d+(?:[.,]\d+)?)/.exec(s);
    const kg = m ? Number(m[1]!.replace(",", ".")) : 0;
    return { tipo: "peso", matriz, data, kg };
  }
  if (/\bvacin\w*/.test(s)) {
    const vm = /\b(?:contra|com a|com o|com|vacina de|vacina da|vacina do)\s+([a-z][a-z0-9 \-]{1,40}?)(?:\s+(?:hoje|ontem|anteontem|dia|nas?|nos?|na porca|na matriz)\b|[.,;]|$)/.exec(s);
    const all = /\b(todas|todos)\b/.test(s);
    return { tipo: "vacina", matrizes: all ? ["TODAS"] : tags, data, vacina: vm ? vm[1]!.trim() : "" };
  }
  if (/\b(cobri\w*|cobertura|insemin\w*|cruz\w*|monta)\b/.test(s)) {
    const r = /\b(?:cachaco|varrao|reprodutor|macho|semen)\s+(?:n[o°º]?\.?\s*)?([a-z0-9-]{1,20})/.exec(s) ?? /\bcom (?:o |a )?(?!cachaco|varrao|reprodutor|macho|semen)([a-z0-9-]{1,20})/.exec(s);
    const reprodutor = r && !/^(hoje|ontem|anteontem|dia)$/.test(r[1]!) ? r[1]!.toUpperCase() : null;
    const modo = /insemin|semen|\bia\b/.test(s) ? "inseminacao" : "monta_natural";
    return { tipo: "cobertura", matriz, data, reprodutor, modo };
  }
  if (/\b(cadastr\w*|nova matriz|nova porca|chegou|comprei|entrou)\b/.test(s) && matriz) return { tipo: "nova_matriz", matriz };
  return null;
}

export function validateIntent(i: Intent, today: string): string | null {
  const needTag = "Faltou o número da porca (ex.: porca 131).";
  if ("data" in i && (!/^\d{4}-\d{2}-\d{2}$/.test(i.data) || i.data > today)) return "A data não pode ser no futuro.";
  switch (i.tipo) {
    case "parto": {
      if (!i.matriz) return needTag;
      const ns = [i.vivos, i.natimortos, i.mumificados, i.mortos];
      if (ns.some((x) => !Number.isInteger(x) || x < 0 || x > 40)) return "Números de leitões inválidos.";
      if (i.vivos + i.natimortos + i.mumificados === 0) return "Faltou dizer quantos leitões nasceram (ex.: 12 vivos).";
      if (i.mortos > i.vivos) return "Os que morreram depois não podem passar dos nascidos vivos.";
      return null;
    }
    case "morte":
      if (!i.matriz) return needTag;
      return Number.isInteger(i.quantidade) && i.quantidade >= 1 && i.quantidade <= 40 ? null : "Quantidade de mortes inválida.";
    case "nova_matriz":
      return i.matriz ? null : needTag;
    case "peso":
      if (!i.matriz) return needTag;
      return i.kg > 20 && i.kg < 500 ? null : "Faltou o peso em kg (entre 20 e 500), ex.: pesou 210 kg.";
    case "vacina":
      if (!i.matrizes.length) return "Faltou dizer quais porcas (ex.: porcas 131 e 132, ou todas).";
      return i.vacina.trim().length >= 2 ? null : "Faltou o nome da vacina (ex.: vacinei com parvovirose).";
    case "cobertura":
    case "desmame":
      return i.matriz ? null : needTag;
    case "transferencia":
      if (!i.matriz && !i.para) return "Faltou dizer de qual porca saíram (ou para qual foram) os leitões.";
      if (i.matriz && i.matriz === i.para) return "A porca que doa e a que recebe são a mesma.";
      return Number.isInteger(i.quantidade) && i.quantidade >= 1 && i.quantidade <= 30 ? null : "Quantidade de leitões inválida.";
  }
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Resumo em português para o "confirma?". */
export function summarize(i: Intent): string {
  switch (i.tipo) {
    case "parto":
      return `🐖 *Parto* da porca *${i.matriz}* em ${br(i.data)}\n• Nascidos vivos: ${i.vivos}\n• Natimortos: ${i.natimortos}\n• Mumificados: ${i.mumificados}\n• Morreram depois: ${i.mortos}`;
    case "morte":
      return `✝️ *Morte de leitão*: ${i.quantidade} na leitegada da porca *${i.matriz}* em ${br(i.data)}${i.causa ? ` (causa: ${i.causa})` : ""}`;
    case "nova_matriz":
      return `➕ *Cadastrar matriz* número *${i.matriz}*`;
    case "peso":
      return `⚖️ *Pesagem*: porca *${i.matriz}* com ${String(i.kg).replace(".", ",")} kg em ${br(i.data)}`;
    case "vacina":
      return `💉 *Vacina* ${i.vacina} em ${i.matrizes[0] === "TODAS" ? "*todas as matrizes ativas*" : `porca(s) *${i.matrizes.join(", ")}*`} em ${br(i.data)}`;
    case "cobertura":
      return `❤️ *${i.modo === "inseminacao" ? "Inseminação" : "Cobertura (monta natural)"}* da porca *${i.matriz}* em ${br(i.data)}${i.reprodutor ? ` com ${i.reprodutor}` : ""}`;
    case "desmame":
      return `🍼 *Desmame* da leitegada da porca *${i.matriz}* em ${br(i.data)}`;
    case "transferencia":
      return `🔁 *${i.quantidade} leitão(ões) transferido(s)* em ${br(i.data)}\n• Saíram da: ${i.matriz ? `*${i.matriz}*` : "não informado"}\n• Foram para: ${i.para ? `*${i.para}*` : "fora da maternidade / não informado"}`;
  }
}

export const HELP_TEXT = `Oi! Me mande do seu jeito, por texto ou áudio. Exemplos:
• "porca 131 pariu hoje, 12 vivos, 1 natimorto, 2 morreram depois"
• "morreu 1 leitão da 131, esmagado"
• "pesei a 131, 215 kg"
• "vacinei as porcas 131 e 132 com parvovirose"
• "cobri a 140 ontem com o cachaço 7"
• "desmamei a 131"
• "a 18 doou 3 leitões para a 87"
• "cadastrar porca A0150"
Eu mostro o que entendi e só gravo quando você responder *SIM*.

Também respondo perguntas:
• "quais porcas vão parir essa semana?"
• "quais porcas desmamo quinta?"
• "o que tem pra fazer hoje?"
• "tem vacina atrasada?"
• "resumo de hoje"
• "quantas porcas tem?" · "como tá a maternidade?" · "o que tem de tarefa?"

E qualquer outra dúvida (preço do suíno, clima, manejo, uma conta): eu pesquiso e respondo.
Depois que você confirma, apago a conversa e deixo só o ✅.`;

/** Resposta de confirmação ("sim") ou cancelamento ("não"). */
export function confirmation(text: string): "sim" | "nao" | null {
  const s = normalize(text).replace(/[!.]/g, "").trim();
  if (/^(sim|s|ok|pode|confirmo|confirma|isso|certo|salva|pode salvar|sim pode|ss|1 ?sim)$/.test(s)) return "sim";
  if (/^(nao|n|cancela|cancelar|errado|esquece|para)$/.test(s)) return "nao";
  return null;
}

/** Converte a saída da IA (JSON) numa ação válida, sem confiar no formato. */
export function intentFromJson(raw: unknown, today: string): Intent | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Math.round(Number(v)) : 0);
  const tag = (v: unknown) => str(v).toUpperCase().slice(0, 20);
  const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : today);
  switch (str(o["tipo"])) {
    case "parto": return { tipo: "parto", matriz: tag(o["matriz"]), data: day(o["data"]), vivos: int(o["vivos"]), natimortos: int(o["natimortos"]), mumificados: int(o["mumificados"]), mortos: int(o["mortos"]) };
    case "morte": return { tipo: "morte", matriz: tag(o["matriz"]), data: day(o["data"]), quantidade: int(o["quantidade"]) || 1, causa: str(o["causa"]).slice(0, 60) || null };
    case "nova_matriz": return { tipo: "nova_matriz", matriz: tag(o["matriz"]) };
    case "peso": return { tipo: "peso", matriz: tag(o["matriz"]), data: day(o["data"]), kg: typeof o["kg"] === "number" ? o["kg"] : Number(str(o["kg"]).replace(",", ".")) || 0 };
    case "vacina": return { tipo: "vacina", matrizes: Array.isArray(o["matrizes"]) ? o["matrizes"].map(tag).filter(Boolean).slice(0, 200) : [], data: day(o["data"]), vacina: str(o["vacina"]).slice(0, 80) };
    case "cobertura": return { tipo: "cobertura", matriz: tag(o["matriz"]), data: day(o["data"]), reprodutor: str(o["reprodutor"]).slice(0, 40) || null, modo: str(o["modo"]) === "inseminacao" ? "inseminacao" : "monta_natural" };
    case "desmame": return { tipo: "desmame", matriz: tag(o["matriz"]), data: day(o["data"]) };
    case "transferencia": return { tipo: "transferencia", matriz: tag(o["matriz"]), para: tag(o["para"]), data: day(o["data"]), quantidade: int(o["quantidade"]) || 1 };
    default: return null;
  }
}

/** Perguntas que o bot responde na hora, só lendo os dados (não grava nada). */
export const QUESTION_TOPICS = ["desmame_quinta", "partos_semana", "vacinas_atrasadas", "resumo_dia", "plantel", "maternidade", "tarefas"] as const;
export type QuestionTopic = (typeof QUESTION_TOPICS)[number];

/** Reconhece pergunta (antes de tentar entender como lançamento). */
export function parseQuestion(text: string): QuestionTopic | null {
  const s = normalize(text);
  const asking = /\?\s*$/.test(text.trim()) || /^(quantas?|quantos?|quais|qual|quem|tem|como|o que|oq|que|me (?:fala|diz|mostra|passa)|mostra|lista|ver|resumo|situacao|status)\b/.test(s);
  // Assunto de fora (preço, clima, como tratar, contas…): vai para a conversa com pesquisa.
  if (/\b(preco|precos|cotac\w*|valor|mercado|clima|chuva|chover|chove|tempo|temperatura|noticia\w*|como (?:trat|cuid|faz|fazer|evit|prevenir|melhor)\w*|por ?que|o que (?:e|sao|significa)|quanto (?:custa|da|de racao|racao)|racao|calcul\w*|conta|receita|dica\w*|explica\w*|sintoma\w*|doenca\w*|febre|tosse)\b/.test(s)) return null;
  if (/\bresumo\b/.test(s) && !/\bresumo do turno\b/.test(s)) return "resumo_dia";
  if (!asking) return null;
  if (/\b(parir|parto|partos|parindo|vao parir|vai parir|previs\w*)\b/.test(s) && !/\b(pariu|pariram)\b/.test(s)) return "partos_semana";
  // "quais porcas vou desmamar quinta?" (futuro) × "quantas desmamei hoje?" (já feito)
  if (/\bdesmam\w*/.test(s) && !/\bdesmam(ei|ou|aram|amos|ados?|adas?)\b/.test(s)) return "desmame_quinta";
  if (/\b(pariu|pariram|nasce\w*|morre\w*|desmam\w*|cobri\w*)\b/.test(s)) return "resumo_dia";
  if (/\bvacin\w*/.test(s)) return "vacinas_atrasadas";
  if (/\b(maternidade|leitoes|leitegada\w*|mamando)\b/.test(s)) return "maternidade";
  if (/\b(tarefa\w*|pendenc\w*|fazer hoje|afazer\w*|atrasad\w*|manejos?|(?:pra|para|a|de) fazer)\b/.test(s)) return "tarefas";
  if (/\b(porcas?|matriz(?:es)?|plantel|gestantes?|vazias?|cobertas?|lactantes?)\b/.test(s)) return "plantel";
  if (/\b(hoje|dia)\b/.test(s) && s.split(" ").length <= 6) return "resumo_dia";
  return null;
}

/**
 * Formas do mesmo celular brasileiro: o WhatsApp às vezes manda o número sem o 9 extra
 * (55 + DDD + 8 dígitos). Usado para achar o contato cadastrado nas duas formas.
 */
export function phoneVariants(raw: string): string[] {
  const p = raw.replace(/\D/g, "");
  const out = [p];
  if (p.startsWith("55") && p.length === 12 && /^[6-9]/.test(p.slice(4))) out.push(p.slice(0, 4) + "9" + p.slice(4));
  if (p.startsWith("55") && p.length === 13 && p[4] === "9") out.push(p.slice(0, 4) + p.slice(5));
  return out;
}

/**
 * "leitões de 7 a 10 dias", "mais de 20 dias", "menos de 5 dias": filtra as linhas
 * "• … N dia(s)" da resposta da maternidade. Sem faixa na pergunta, devolve igual.
 */
export function filterByAge(question: string, answer: string): string {
  const q = normalize(question);
  let lo = -Infinity, hi = Infinity;
  const range = /\b(?:de|entre)?\s*(\d{1,3})\s*(?:a|ate|e|-)\s*(\d{1,3})\s*dias?\b/.exec(q);
  const more = /\b(?:mais de|acima de|com mais de|maior(?:es)? que)\s*(\d{1,3})\s*dias?\b/.exec(q);
  const less = /\b(?:menos de|abaixo de|com menos de|menor(?:es)? que|ate)\s*(\d{1,3})\s*dias?\b/.exec(q);
  const exact = /\b(?:com|de)\s*(\d{1,3})\s*dias?\b/.exec(q);
  if (range) [lo, hi] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b) as [number, number];
  else if (more) lo = Number(more[1]) + 1;
  else if (less) hi = Number(less[1]) - (/\bate\b/.test(less[0]) ? 0 : 1);
  else if (exact) lo = hi = Number(exact[1]);
  else return answer;
  const lines = answer.split("\n");
  const items = lines.filter((l) => l.trim().startsWith("•"));
  const kept = items.filter((l) => {
    const m = /(\d+)\s*dia\(s\)/.exec(l);
    return m ? Number(m[1]) >= lo && Number(m[1]) <= hi : false;
  });
  const label = lo === hi ? `${lo} dias` : hi === Infinity ? `mais de ${lo - 1} dias` : lo === -Infinity ? `até ${hi} dias` : `${lo} a ${hi} dias`;
  if (!kept.length) return `🍼 Nenhuma leitegada com ${label} na maternidade.`;
  const total = kept.reduce((t, l) => t + Number(/—\s*(\d+)\s*leit/.exec(l)?.[1] ?? 0), 0);
  return `🍼 *Leitegadas com ${label}*: ${kept.length}, ${total} leitões\n${kept.join("\n")}`;
}

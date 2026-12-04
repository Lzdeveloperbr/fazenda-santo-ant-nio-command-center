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
  | { tipo: "transferencia"; matriz: string; para: string; data: string; quantidade: number }
  /** Exame de prenhez da cobertura em andamento. */
  | { tipo: "diagnostico"; matriz: string; data: string; resultado: "positivo" | "negativo" | "inconclusivo"; metodo: "ultrassom" | "veterinario" | "retorno_cio" | "outro" }
  | { tipo: "retorno_cio"; matriz: string; data: string }
  /** Vacina, ferro ou castração da leitegada que está mamando na porca. */
  | { tipo: "vacina_leitoes"; matriz: string; data: string; vacina: string }
  | { tipo: "ferro"; matriz: string; data: string }
  | { tipo: "castracao"; matriz: string; data: string }
  /** Só registra o que foi aplicado (nunca sugere dose). */
  | { tipo: "medicacao"; matriz: string; data: string; alvo: "matriz" | "leitegada"; produto: string; obs: string }
  /** Saída da porca do plantel. */
  | { tipo: "baixa_matriz"; matriz: string; data: string; motivo: "morte" | "descarte" | "venda"; valor: number | null; destino: string }
  | { tipo: "observacao"; matriz: string; data: string; texto: string }
  /** Lembrete; pode ser para o futuro e não precisa de porca. */
  | { tipo: "tarefa"; titulo: string; data: string; matriz: string }
  /** Gasto ou recebimento; data no futuro = conta a pagar/receber. */
  | { tipo: "financeiro"; lancamento: "receita" | "despesa"; valor: number; categoria: string; descricao: string; pago: boolean; data: string }
  /** Várias coisas numa mensagem só (uma por linha): confirma tudo com um SIM. */
  | { tipo: "lote"; acoes: Intent[] };

export const INTENT_TYPES = [
  "parto", "morte", "nova_matriz", "peso", "vacina", "cobertura", "desmame", "transferencia",
  "diagnostico", "retorno_cio", "vacina_leitoes", "ferro", "castracao", "medicacao", "baixa_matriz", "observacao", "tarefa", "financeiro",
] as const;

/** Tipos gravados pela função whatsapp_extra do banco (migration 0032). */
export const EXTRA_TYPES = new Set<string>(["diagnostico", "retorno_cio", "vacina_leitoes", "ferro", "castracao", "medicacao", "baixa_matriz", "observacao", "tarefa", "financeiro"]);

/** Tipos que podem ter data no futuro. */
const FUTURE_OK = new Set<string>(["tarefa", "financeiro"]);

/** A ação tem a(s) porca(s) que precisa? */
export function hasTag(i: Intent): boolean {
  if (i.tipo === "lote") return i.acoes.length > 0 && i.acoes.every(hasTag);
  if (i.tipo === "tarefa" || i.tipo === "financeiro") return true;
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

const WEEKDAYS: [RegExp, number][] = [
  [/\bdomingo\b/, 0], [/\bsegunda\b/, 1], [/\bterca\b/, 2], [/\bquarta\b/, 3], [/\bquinta\b/, 4], [/\bsexta\b/, 5], [/\bsabado\b/, 6],
];

/** Data de lembrete/conta: aceita futuro ("amanhã", "sexta", "dia 10", "10/12"). Sem data: hoje. */
export function parseFutureDay(s: string, today: string): string {
  if (/\bdepois de amanha\b/.test(s)) return addDays(today, 2);
  if (/\bamanha\b/.test(s)) return addDays(today, 1);
  if (/\b(ontem|anteontem)\b/.test(s)) return parseDay(s, today);
  const em = /\b(?:daqui a|em) (\d{1,3}) dias?\b/.exec(s);
  if (em) return addDays(today, Number(em[1]));
  const full = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(s);
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const fmt = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if (full) {
    let y = full[3] ? Number(full[3]) : ty;
    if (y < 100) y += 2000;
    let out = fmt(y, Number(full[2]), Number(full[1]));
    if (!full[3] && out < addDays(today, -60)) out = fmt(y + 1, Number(full[2]), Number(full[1]));
    return out;
  }
  const dia = /\bdia (\d{1,2})\b/.exec(s);
  if (dia) {
    const d = Number(dia[1]);
    let out = fmt(ty, tm, d);
    if (out < today) out = tm === 12 ? fmt(ty + 1, 1, d) : fmt(ty, tm + 1, d);
    return out;
  }
  const wd = WEEKDAYS.find(([re]) => re.test(s));
  if (wd) {
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    return addDays(today, ((wd[1] - now + 7) % 7) || 7);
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
      ? new RegExp(String.raw`(?:\b(?:porcas?|matriz(?:es)?|brincos?|n[o°º]?\.?|a|da|na|e)${k.length >= 2 ? "|," : ""})\s+(${escapeRe(k)})\b(?!\s*${COUNT_AFTER})`, "g")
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

/** Valor em reais: "R$ 1.500,00", "900 reais", "por 2 mil", "paguei 350". */
export function money(s: string): number | null {
  const pats = [
    /r\$\s*(\d[\d.]*(?:,\d{1,2})?)(?![\d.,]?\d)(\s*mil\b)?/,
    /(\d[\d.]*(?:,\d{1,2})?)(?![\d.,]?\d)(\s*mil)?\s*(?:reais|real|contos?|pilas?)\b/,
    /\b(?:por|custou|custo|valor(?: de)?|total(?: de)?|paguei|gastei|gastamos|recebi|recebemos|vendi|vendemos)\s*(\d[\d.]*(?:,\d{1,2})?)(?![\d.,]?\d)(\s*mil\b)?(?!\s*(?:leit|kg|quilo|sacos?|porc|matriz|cabec|animais|dias?\b|%))/,
  ];
  for (const re of pats) {
    const m = re.exec(s);
    if (!m) continue;
    const raw = m[1]!;
    const v = raw.includes(",") ? Number(raw.replace(/\./g, "").replace(",", ".")) : /\.\d{3}\b/.test(raw) ? Number(raw.replace(/\./g, "")) : Number(raw);
    if (Number.isFinite(v) && v > 0) return Math.round(v * (m[2] ? 1000 : 1) * 100) / 100;
  }
  return null;
}

/** Número solto numa frase de dinheiro ("paguei a luz 350"), que não é data, brinco nem quantidade. */
function looseMoney(s: string, tags: string[]): number | null {
  const t = s.replace(/\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/g, " ").replace(/\bdia \d{1,2}\b/g, " ");
  const all = [...t.matchAll(/(?<![\w.,])(\d[\d.]*(?:,\d{1,2})?)(?![\d.,]?\d)(\s*mil\b)?(?!\s*(?:leit|kg|quilo|sacos?|porc|matriz|cabec|animais|dias?\b|%|x\b|vezes))/g)]
    .filter((m) => !tags.includes(m[1]!.toUpperCase()));
  const m = all[all.length - 1];
  return m ? money(`r$ ${m[1]}${m[2] ?? ""}`) : null;
}

const EXPENSE_CATS: [RegExp, string][] = [
  [/racao|milho|soja|farelo|nucleo|premix|sacos? de/, "Ração"], [/vacina/, "Vacinas"],
  [/remedio|medicament|antibiotic|vermifug|farmacia|veterinari/, "Medicamentos"], [/\b(luz|energia)\b/, "Energia"], [/\bagua\b/, "Água"],
  [/conserto|manutenc|reforma|arrum/, "Manutenção"], [/equipament|bebedouro|comedouro|bomba|motor/, "Equipamentos"],
  [/salario|diaria|funcionari|mao de obra|peao/, "Mão de obra"], [/frete|transporte|combustivel|gasolina|diesel/, "Transporte"],
  [/semen|genetica|cachaco|reprodutor/, "Genética / sêmen"],
];
const INCOME_CATS: [RegExp, string][] = [
  [/leit/, "Venda de leitões"], [/terminad|cevad|gordos?\b|engorda/, "Venda de terminados"], [/descarte/, "Venda de descarte"],
  [/matriz|matrizes|porcas?\b|leitoas?/, "Venda de matrizes"], [/cachaco|reprodutor|varrao/, "Venda de reprodutores"],
  [/porcos?|animais|suinos?/, "Venda de animais"],
];

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Os tipos novos (manejo, saúde, saída de matriz, anotações, tarefas e financeiro). */
function parseExtra(s: string, text: string, today: string, tags: string[]): Intent | null {
  const matriz = tags[0] ?? "";
  const data = parseDay(s, today);
  const leit = /\b(leit\w*|filhotes?|leitegada)\b/.test(s);

  // Lembrete: "lembrar de vacinar a 131 sexta", "tarefa: consertar bebedouro amanhã".
  if (/^(?:me )?(?:lembr\w*|tarefa|agend\w*|anota(?:r)? (?:pra|para) (?:fazer|lembrar))\b/.test(s)) {
    const titulo = text.trim().replace(/^\s*(?:me\s+)?(?:lembr\S*|tarefa|agend\S*|anota(?:r)?\s+(?:pra|para)\s+(?:fazer|lembrar))\s*(?:de|que|:|-)?\s*/i, "").trim();
    return { tipo: "tarefa", titulo: cap(titulo).slice(0, 200), data: parseFutureDay(s, today), matriz };
  }

  // Venda de uma porca específica ("vendi a 131 por 2.500"): saída do plantel.
  if (/\bvend(?:i|eu|emos|eram|ida|ido)\b/.test(s) && matriz && !leit && !/\b\d+\s+(?:porc|matriz|animais|cabec)/.test(s)) {
    return { tipo: "baixa_matriz", matriz, data, motivo: "venda", valor: money(s), destino: "" };
  }

  // Dinheiro: "gastei 900 de ração", "paguei a luz 350", "vendi 10 leitões por 3 mil", "boleto do milho 4.000 vence dia 20".
  const finVerb = /\b(gast\w*|pague\w*|pagar|pago|compr\w*|despesa|conta|boleto|custou|receb\w*|receita|vend\w*|venda|entrou)\b/.test(s);
  const valor = money(s) ?? (finVerb && !leit ? looseMoney(s, tags) : null);
  if (valor !== null && /\b(gast\w*|pague\w*|pagar|pago|compr\w*|despesa|conta|boleto|custou|receb\w*|receita|vend\w*|venda|entrou)\b/.test(s)) {
    const lancamento = /\b(receb\w*|receita|vend\w*|venda|entrou)\b/.test(s) ? "receita" : "despesa";
    const cats = lancamento === "receita" ? INCOME_CATS : EXPENSE_CATS;
    const categoria = cats.find(([re]) => re.test(s))?.[1] ?? (lancamento === "receita" ? "Outras receitas" : "Outros");
    const pago = !/\b(a pagar|vou pagar|tenho que pagar|preciso pagar|vence\w*|vencimento|boleto|a receber|vou receber|fiado|parcela\w*)\b/.test(s);
    return { tipo: "financeiro", lancamento, valor, categoria, descricao: text.trim().slice(0, 300), pago, data: pago ? data : parseFutureDay(s, today) };
  }

  // Reprodução.
  if (/\b(volt\w*|retorn\w*|repet\w*|entrou)\s+(?:no |ao |pro |o |de )?cio\b|\brepetiu\b|\bretorno (?:de|ao) cio\b/.test(s)) {
    return tags.length > 1 ? { tipo: "lote", acoes: tags.slice(0, 20).map((t) => ({ tipo: "retorno_cio" as const, matriz: t, data })) } : { tipo: "retorno_cio", matriz, data };
  }
  if (/\b(prenha|prenhe|prenhez|emprenh\w*|pegou cria|gestante|ultra ?s?som\w*|diagnostic\w*|vazia|nao pegou|positiv[oa]|negativ[oa]|inconclusiv\w*)\b/.test(s)) {
    const resultado = /\b(vazia|nao (?:pegou|emprenhou|esta prenha|ta prenha|deu prenha)|negativ\w*|falhou)\b/.test(s) ? "negativo"
      : /\b(inconclusiv\w*|duvid\w*|nao deu (?:pra|para) ver)\b/.test(s) ? "inconclusivo" : "positivo";
    const metodo = /ultra ?s?som|ecograf|aparelho/.test(s) ? "ultrassom" : /veterinari|\bvet\b/.test(s) ? "veterinario" : "outro";
    return { tipo: "diagnostico", matriz, data, resultado, metodo };
  }

  // Leitegada que está mamando: "dei ferro e castrei os leitões da 131 e da 140" vira um lote.
  const procs: Intent[] = [];
  const many = tags.length ? tags : [""];
  if (/\bferr(?:o|agem|ei|amos)\b/.test(s) && !/\b(ferrament\w*|ferrug\w*)\b/.test(s)) for (const t of many) procs.push({ tipo: "ferro", matriz: t, data });
  if (/\bcastr\w*/.test(s)) for (const t of many) procs.push({ tipo: "castracao", matriz: t, data });
  if (/\bvacin\w*/.test(s) && leit) {
    const vm = /\b(?:contra|com a|com o|com|vacina de|vacina da|vacina do)\s+(?!os\b|as\b)([a-z][a-z0-9 \-]{1,40}?)(?:\s+(?:hoje|ontem|anteontem|dia|nas?|nos?|da|do|de)\b|[.,;]|$)/.exec(s);
    const vacina = vm && !/leit|filhote/.test(vm[1]!) ? cap(vm[1]!.trim()) : "";
    for (const t of many) procs.push({ tipo: "vacina_leitoes", matriz: t, data, vacina });
  }
  if (procs.length) return procs.length === 1 ? procs[0]! : { tipo: "lote", acoes: procs.slice(0, 20) };

  // Remédio aplicado (só registro; dose e carência são com o veterinário).
  const med = /\b(?:apliquei|aplicamos|aplicado|aplicada|injetei|dei|demos|tratei com|tratando com|medique\w* com|medicad[ao] com)\s+(?:o |a |um |uma |1 )?(?:remedio |medicamento |injecao (?:de )?|antibiotico )?([a-z][a-z0-9\-]{2,30}(?: [a-z0-9\-]{2,20})?)/.exec(s);
  const medWord = /\b(remedio|medicament\w*|antibiotic\w*|injec\w*|injetei|apliquei|aplicamos|aplicad[ao]|medique\w*|medicad[ao]|tratei|tratando)\b/.test(s);
  if (med && matriz && (medWord || !leit) && !/^(leit|filhote|racao|comida|agua|leite|banho|cria|parto|os |as |na |no |pra |para )/.test(`${med[1]} `)) {
    const produto = med[1]!.replace(/\s+(?:na|no|nas|nos|pra|para|em|hoje|ontem|anteontem|dia|porca|matriz|leitoes|leitao|da|do)$/, "").trim();
    return { tipo: "medicacao", matriz, data, alvo: leit ? "leitegada" : "matriz", produto: cap(produto), obs: "" };
  }

  // Anotação na ficha: "obs 131: mancando da pata de trás".
  const obs = /^(?:obs|observac\w*|anota\w*|nota)\b\.?\s*(?:(?:na|no|da|do|ficha|porca|matriz)\s+)*([a-z]{0,12}\s?\d{1,6}[a-z]?|[a-z]{2,15})?\s*:/.exec(s);
  if (/^(?:obs|observac\w*|anota\w*|nota)\b/.test(s) && (matriz || obs?.[1])) {
    const texto = (text.includes(":") ? text.slice(text.indexOf(":") + 1) : text.replace(/^\s*\S+\s*/, "")).trim();
    return { tipo: "observacao", matriz: matriz || obs![1]!.trim().toUpperCase(), data, texto: texto.slice(0, 500) };
  }
  // Saída da porca: descarte (morte da porca fica junto da regra de morte, abaixo do parto).
  if (/\bdescart\w*/.test(s) && matriz) {
    return { tipo: "baixa_matriz", matriz, data, motivo: "descarte", valor: money(s), destino: /frigorif|abate/.test(s) ? "Frigorífico" : "" };
  }
  return null;
}

/**
 * Entende a mensagem. Várias linhas (ou separadas por ";") em que cada uma é um lançamento
 * viram um lote, confirmado com um SIM só. Linha sem porca usa a porca da linha de cima.
 */
export function parseMessage(text: string, today: string, known: string[] = []): Intent | null {
  const lines = stripCopied(text).split(/\n|;/).map((l) => l.trim()).filter((l) => l.length > 2);
  if (lines.length >= 2 && lines.length <= 20) {
    const acoes = lines.map((l) => parseOne(l, today, known));
    if (acoes.every(Boolean)) {
      let prev = "";
      for (const a of acoes as Intent[]) {
        if ("matriz" in a && a.tipo !== "transferencia" && a.tipo !== "tarefa") {
          if (!a.matriz && prev) a.matriz = prev;
          prev = a.matriz || prev;
        }
      }
      return { tipo: "lote", acoes: acoes as Intent[] };
    }
  }
  return parseOne(text, today, known);
}

function parseOne(text: string, today: string, known: string[]): Intent | null {
  const s = normalize(text);
  const tags = findTags(s, known);
  const data = parseDay(s, today);
  const matriz = tags[0] ?? "";
  const extra = parseExtra(s, stripCopied(text).trim(), today, tags);
  if (extra) return extra;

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
  // "a 131 morreu", "morreu a porca 131": a própria porca (sem falar de leitão).
  if (/\b(morre(?:u|ram)|morte|morto|morta|obito)\b/.test(s) && matriz && !/\b(leit\w*|filhotes?)\b/.test(s) &&
    (/\b(porca|matriz|leitoa)\b/.test(s) || /^(?:a |o )?\S+ (?:morreu|morta|foi a obito)\b/.test(s))) {
    const causa = CAUSES.find(([re]) => re.test(s))?.[1] ?? "";
    return { tipo: "baixa_matriz", matriz, data, motivo: "morte", valor: null, destino: causa };
  }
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
  if (i.tipo === "lote") {
    if (!i.acoes.length || i.acoes.length > 20) return "Mande no máximo 20 lançamentos por mensagem.";
    for (const [k, a] of i.acoes.entries()) {
      const e = a.tipo === "lote" ? "Lote dentro de lote." : validateIntent(a, today);
      if (e) return `Linha ${k + 1}: ${e}`;
    }
    return null;
  }
  if ("data" in i && !/^\d{4}-\d{2}-\d{2}$/.test(i.data)) return "Data inválida.";
  if ("data" in i && i.data > today && !FUTURE_OK.has(i.tipo)) return "A data não pode ser no futuro.";
  if (i.tipo === "financeiro" && i.pago && i.data > today) return "Conta já paga não pode ter data no futuro.";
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
    case "diagnostico":
    case "retorno_cio":
    case "vacina_leitoes":
    case "ferro":
    case "castracao":
      return i.matriz ? null : needTag;
    case "medicacao":
      if (!i.matriz) return needTag;
      return i.produto.trim().length >= 2 ? null : "Faltou o nome do remédio (ex.: apliquei amoxicilina na 131).";
    case "baixa_matriz":
      if (!i.matriz) return needTag;
      return i.valor === null || (i.valor >= 0 && i.valor < 1_000_000) ? null : "Valor inválido.";
    case "observacao":
      if (!i.matriz) return needTag;
      return i.texto.trim().length >= 2 ? null : "Faltou o que anotar.";
    case "tarefa":
      if (i.titulo.trim().length < 3) return "Faltou dizer o que é para fazer.";
      return i.data <= addDays(today, 400) ? null : "Data muito longe.";
    case "financeiro":
      if (!(i.valor > 0 && i.valor < 10_000_000)) return "Faltou o valor em reais (ex.: gastei R$ 900 de ração).";
      return i.data <= addDays(today, 400) ? null : "Data muito longe.";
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
    case "diagnostico":
      return `🩺 *Diagnóstico de prenhez* da porca *${i.matriz}* em ${br(i.data)}: *${i.resultado === "positivo" ? "prenha (positivo)" : i.resultado === "negativo" ? "vazia (negativo)" : "inconclusivo"}*${i.metodo === "ultrassom" ? " por ultrassom" : i.metodo === "veterinario" ? " pelo veterinário" : ""}`;
    case "retorno_cio":
      return `🔄 *Retorno ao cio* da porca *${i.matriz}* em ${br(i.data)} (a cobertura atual não pegou)`;
    case "vacina_leitoes":
      return `💉 *Vacina nos leitões* da porca *${i.matriz}* em ${br(i.data)}: ${i.vacina || "Vacina dos leitões (7 a 10 dias)"}`;
    case "ferro":
      return `🩸 *Ferro nos leitões* da porca *${i.matriz}* em ${br(i.data)}`;
    case "castracao":
      return `✂️ *Castração* dos machos da leitegada da porca *${i.matriz}* em ${br(i.data)}`;
    case "medicacao":
      return `💊 *Medicamento aplicado* (${i.alvo === "leitegada" ? `leitões da porca *${i.matriz}*` : `porca *${i.matriz}*`}) em ${br(i.data)}: ${i.produto}${i.obs ? `\n• Obs.: ${i.obs}` : ""}`;
    case "baixa_matriz":
      return `📤 *Saída da porca* *${i.matriz}* em ${br(i.data)}: ${i.motivo === "morte" ? "morte" : i.motivo === "venda" ? "venda" : "descarte"}${i.valor !== null ? ` por ${brl(i.valor)}` : ""}${i.destino ? ` (${i.destino})` : ""}`;
    case "observacao":
      return `📝 *Anotação* na ficha da porca *${i.matriz}* em ${br(i.data)}:\n"${i.texto}"`;
    case "tarefa":
      return `📌 *Tarefa* para ${br(i.data)}${i.matriz ? ` (porca *${i.matriz}*)` : ""}:\n${i.titulo}`;
    case "financeiro":
      return `${i.lancamento === "receita" ? "💰 *Receita*" : "💸 *Despesa*"} de *${brl(i.valor)}* — ${i.categoria}\n• ${i.pago ? `Pago em ${br(i.data)}` : `${i.lancamento === "receita" ? "A receber" : "A pagar"} até ${br(i.data)}`}\n• ${i.descricao}`;
    case "lote":
      return `📋 *${i.acoes.length} lançamentos*\n\n${i.acoes.map((a, k) => `*${k + 1}.* ${summarize(a)}`).join("\n\n")}`;
  }
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;

export const HELP_TEXT = `Oi! Me mande do seu jeito, por texto ou áudio. Exemplos:
• "porca 131 pariu hoje, 12 vivos, 1 natimorto, 2 morreram depois"
• "morreu 1 leitão da 131, esmagado"
• "pesei a 131, 215 kg"
• "vacinei as porcas 131 e 132 com parvovirose"
• "cobri a 140 ontem com o cachaço 7"
• "desmamei a 131"
• "a 18 doou 3 leitões para a 87"
• "cadastrar porca A0150"
• "a 131 tá prenha, ultrassom" · "a 140 voltou no cio"
• "vacinei os leitões da 131" · "dei ferro nos leitões da 131" · "castrei os leitões da 131"
• "apliquei amoxicilina na 131" (só registro, a dose é com o veterinário)
• "a 131 morreu" · "descartei a 140" · "vendi a 150 por 2.500"
• "obs 131: mancando da pata de trás"
• "lembrar de trocar o bebedouro da baia 3 sexta"
• "gastei R$ 900 de ração" · "vendi 10 leitões por 3 mil" · "boleto do milho 4.000 vence dia 20"
Pode mandar várias coisas de uma vez, uma por linha.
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
export function intentFromJson(raw: unknown, today: string, depth = 0): Intent | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Math.round(Number(v)) : 0);
  const tag = (v: unknown) => str(v).toUpperCase().slice(0, 20);
  const dec = (v: unknown) => {
    const x = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(/\./g, "").replace(",", ".")) : NaN;
    return Number.isFinite(x) ? Math.round(x * 100) / 100 : null;
  };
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
    case "diagnostico": {
      const r = str(o["resultado"]), m = str(o["metodo"]);
      return { tipo: "diagnostico", matriz: tag(o["matriz"]), data: day(o["data"]), resultado: r === "negativo" || r === "inconclusivo" ? r : "positivo", metodo: m === "ultrassom" || m === "veterinario" || m === "retorno_cio" ? m : "outro" };
    }
    case "retorno_cio": return { tipo: "retorno_cio", matriz: tag(o["matriz"]), data: day(o["data"]) };
    case "vacina_leitoes": return { tipo: "vacina_leitoes", matriz: tag(o["matriz"]), data: day(o["data"]), vacina: str(o["vacina"]).slice(0, 80) };
    case "ferro": return { tipo: "ferro", matriz: tag(o["matriz"]), data: day(o["data"]) };
    case "castracao": return { tipo: "castracao", matriz: tag(o["matriz"]), data: day(o["data"]) };
    case "medicacao": return { tipo: "medicacao", matriz: tag(o["matriz"]), data: day(o["data"]), alvo: str(o["alvo"]) === "leitegada" ? "leitegada" : "matriz", produto: str(o["produto"]).slice(0, 80), obs: str(o["obs"]).slice(0, 200) };
    case "baixa_matriz": {
      const m = str(o["motivo"]);
      return { tipo: "baixa_matriz", matriz: tag(o["matriz"]), data: day(o["data"]), motivo: m === "venda" || m === "morte" ? m : "descarte", valor: dec(o["valor"]), destino: str(o["destino"]).slice(0, 60) };
    }
    case "observacao": return { tipo: "observacao", matriz: tag(o["matriz"]), data: day(o["data"]), texto: str(o["texto"]).slice(0, 500) };
    case "tarefa": return { tipo: "tarefa", titulo: str(o["titulo"]).slice(0, 200), data: day(o["data"]), matriz: tag(o["matriz"]) };
    case "financeiro": return {
      tipo: "financeiro", lancamento: str(o["lancamento"]) === "receita" ? "receita" : "despesa", valor: dec(o["valor"]) ?? 0,
      categoria: str(o["categoria"]).slice(0, 60) || "Outros", descricao: str(o["descricao"]).slice(0, 300), pago: o["pago"] !== false, data: day(o["data"]),
    };
    case "lote": {
      if (depth > 0 || !Array.isArray(o["acoes"])) return null;
      const acoes = o["acoes"].slice(0, 20).map((a) => intentFromJson(a, today, 1));
      if (!acoes.length || acoes.some((a) => !a)) return null;
      return acoes.length === 1 ? acoes[0]! : { tipo: "lote", acoes: acoes as Intent[] };
    }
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

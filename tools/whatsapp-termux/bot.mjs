// Ponte WhatsApp → site da Fazenda Santo Antônio, rodando no Termux (Android) com Baileys.
//
// O que faz:
//  - Conecta no SEU WhatsApp como "aparelho conectado" (código de pareamento, sem QR).
//  - Repassa ao bot do site só: o que você escreve na conversa "Você" (mensagem para mim)
//    e o que os números de ALLOWED mandam para você. Nenhuma outra conversa sai do celular.
//  - O site entende (regras + IA), responde o resumo e só grava depois do "SIM".
//  - Texto, áudio e foto (página do caderno vira lançamento para conferir).
//  - Todo dia no horário de DAILY_AT manda o resumo da manhã na conversa "Você".
//
// Atenção: o Baileys não é oficial do WhatsApp. O WhatsApp pode bloquear números que usam
// automação não oficial. Use com moderação e por sua conta.
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  isJidGroup,
  jidNormalizedUser,
  normalizeMessageContent,
  useMultiFileAuthState,
} from "baileys";
import pino from "pino";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = join(HERE, "auth");

// ---------- configuração (.env) ----------
function loadEnv() {
  const file = join(HERE, ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

// A biblioteca de criptografia do WhatsApp (libsignal) escreve direto no console a cada troca
// de sessão ("Closing session: SessionEntry {...}"). É normal e não é erro: escondemos esse
// barulho da tela e do bot.log. QUIET=0 no .env mostra tudo (para investigar problema).
if (String(process.env.QUIET ?? "1") !== "0") {
  const NOISE =
    /^(Closing (?:open |stale open )?session|Opening session|Removing old closed session|Decrypted message with closed session|Session (?:error|already (?:closed|open))|Failed to decrypt|Bad MAC|Migrating session|V1 session storage migration)/i;
  for (const k of ["log", "info", "warn", "error", "debug"]) {
    const orig = console[k].bind(console);
    console[k] = (...a) => {
      if (typeof a[0] === "string" && NOISE.test(a[0].trim())) return;
      orig(...a);
    };
  }
}

const digits = (s) => String(s ?? "").replace(/\D/g, "");
/** Celular brasileiro com e sem o 9 extra. */
function variants(p) {
  const out = [p];
  if (p.startsWith("55") && p.length === 12 && /^[6-9]/.test(p.slice(4)))
    out.push(p.slice(0, 4) + "9" + p.slice(4));
  if (p.startsWith("55") && p.length === 13 && p[4] === "9") out.push(p.slice(0, 4) + p.slice(5));
  return out;
}

const CFG = {
  url: String(process.env.FUNCTION_URL ?? "").trim(),
  secret: String(process.env.BRIDGE_SECRET ?? "").trim(),
  phone: digits(process.env.PHONE),
  allowed: new Set(
    String(process.env.ALLOWED ?? "")
      .split(",")
      .map(digits)
      .filter(Boolean)
      .flatMap(variants),
  ),
  selfChat: String(process.env.SELF_CHAT ?? "1") !== "0",
  /** 1 = depois do SIM/NÃO apaga a conversa do lançamento e deixa só o ✅. */
  clean: String(process.env.CLEAN ?? "1") !== "0",
  /** Minutos até apagar perguntas e respostas (0 = não apaga). */
  answerTtl: Math.max(0, Number(process.env.ANSWER_TTL ?? "10") || 0),
  /** Horário (HH:MM) do resumo da manhã na conversa "Você"; 0 = não manda. */
  dailyAt: (() => {
    const v = String(process.env.DAILY_AT ?? "06:30").trim();
    if (v === "0" || v === "" || /^(nao|não|off)$/i.test(v)) return "";
    const m = v.match(/^(\d{1,2})(?:[:h](\d{2}))?$/i);
    if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return "06:30";
    return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
  })(),
  /** Outros números que também recebem o resumo da manhã (só vale para quem está em ALLOWED). */
  dailyTo: String(process.env.DAILY_TO ?? "")
    .split(",")
    .map(digits)
    .filter(Boolean),
  tz: String(process.env.TZ_NAME ?? "America/Sao_Paulo").trim(),
};

function fail(msg) {
  console.error(`\n❌ ${msg}\n   Abra o arquivo de configuração com:  nano .env\n`);
  process.exit(2); // 2 = parar (o iniciar.sh não reinicia)
}
if (
  !/^https:\/\/[a-z0-9-]+\.(supabase\.co|lovable\.cloud)\/functions\/v1\/whatsapp-bot$/.test(
    CFG.url,
  )
)
  fail("FUNCTION_URL inválida no .env.");
if (CFG.secret.length < 24)
  fail("BRIDGE_SECRET precisa ter pelo menos 24 caracteres (a mesma senha do Supabase).");
if (CFG.phone.length < 12 || CFG.phone.length > 13)
  fail("PHONE precisa ser o seu número com DDI e DDD (ex.: 55 + DDD + número).");

const log = pino({ level: "silent" });
const say = (...a) => console.log(new Date().toLocaleTimeString("pt-BR"), ...a);

// ---------- envio ao site ----------
async function forward(payload) {
  let last = "";
  for (let tent = 1; tent <= 3; tent++) {
    try {
      const r = await fetch(CFG.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-bridge-secret": CFG.secret },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60_000),
      });
      if (r.status === 403)
        return {
          replies: ["⚠️ A senha da ponte não confere com a do site (BRIDGE_SECRET)."],
          state: "error",
        };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = await r.json();
      return {
        replies: Array.isArray(body.replies) ? body.replies.map(String) : [],
        state: String(body.state ?? "answer"),
      };
    } catch (e) {
      last = e?.message ?? String(e);
      await new Promise((res) => setTimeout(res, tent * 3000));
    }
  }
  say("Falha ao falar com o site:", last);
  return {
    replies: [
      "⚠️ Não consegui falar com o site agora (sem internet?). Mande de novo daqui a pouco.",
    ],
    state: "error",
  };
}

// ---------- WhatsApp ----------
const BOT_TAG = "🐷 *Bot da granja*";
const MAX_PHOTO = 8 * 1024 * 1024;
const STARTED_AT = Math.floor(Date.now() / 1000);
const sentByBot = new Set();
const remember = (id) => {
  if (!id) return;
  sentByBot.add(id);
  if (sentByBot.size > 500) sentByBot.delete(sentByBot.values().next().value);
};
let queue = Promise.resolve();
/** Conexão atual (troca quando reconecta). */
let current = null;

// ---------- limpeza da conversa ----------
// Mensagens de um lançamento ainda aberto (o que você mandou + as respostas do bot), por conversa.
// Quando você responde SIM (ou NÃO), tudo isso é apagado "para todos" e fica só o ✅.
// Só dá para apagar mensagens enviadas por este número (as do seu irmão ficam no celular dele).
const threads = new Map();
const keep = (chat, key) => {
  if (!key?.fromMe) return;
  const list = threads.get(chat) ?? [];
  list.push(key);
  threads.set(chat, list.slice(-40));
};
async function wipe(sock, chat, extra = []) {
  const keys = [...(threads.get(chat) ?? []), ...extra].filter((k) => k?.fromMe);
  threads.delete(chat);
  for (const key of keys) {
    await sock.sendMessage(chat, { delete: key }).catch(() => {});
    await new Promise((r) => setTimeout(r, 350)); // devagar, para o WhatsApp não estranhar
  }
  if (keys.length) say(`🧹 ${keys.length} mensagem(ns) apagada(s).`);
}
let pairingAsked = false;

async function phoneOf(sock, jid) {
  if (!jid) return "";
  if (jid.endsWith("@s.whatsapp.net")) return digits(jid.split("@")[0].split(":")[0]);
  if (jid.endsWith("@lid")) {
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID(jid);
      if (pn) return digits(pn.split("@")[0].split(":")[0]);
    } catch {
      /* sem mapeamento ainda */
    }
  }
  return "";
}

async function onMessage(sock, m) {
  const chat = m.key.remoteJid ?? "";
  if (!m.message || isJidGroup(chat) || chat === "status@broadcast" || chat.endsWith("@newsletter"))
    return;
  if (sentByBot.has(m.key.id)) return;
  // Só mensagens novas (não reprocessa histórico ao reconectar).
  const t = m.messageTimestamp;
  const ts = t && typeof t === "object" ? (t.toNumber?.() ?? Number(t.low)) : Number(t ?? 0);
  if (ts && ts < STARTED_AT - 120) return;

  const me = CFG.phone;
  const myLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : "";
  const chatPhone = (await phoneOf(sock, chat)) || (await phoneOf(sock, m.key.remoteJidAlt));
  const isSelf = variants(me).includes(chatPhone) || (myLid && jidNormalizedUser(chat) === myLid);

  let from;
  if (m.key.fromMe) {
    if (!isSelf || !CFG.selfChat) return; // o que você manda para outras pessoas não sai do celular
    from = me;
  } else {
    if (!chatPhone || !CFG.allowed.has(chatPhone)) return; // só números liberados
    from = chatPhone;
  }

  const content = normalizeMessageContent(m.message);
  // Apagar, reagir ou editar não é mensagem nova (e o bot mesmo apaga mensagens).
  if (content?.protocolMessage || content?.reactionMessage || content?.editedMessage) return;
  const text = content?.conversation ?? content?.extendedTextMessage?.text ?? "";
  if (text.startsWith(BOT_TAG)) return; // resposta do próprio bot
  const audio = content?.audioMessage;
  const image = content?.imageMessage;
  let payload;
  if (image) {
    const fl = image.fileLength;
    const size = fl && typeof fl === "object" ? (fl.toNumber?.() ?? Number(fl.low)) : Number(fl ?? 0);
    if (size > MAX_PHOTO) {
      await reply(sock, chat, m, "Foto muito grande. Mande uma foto normal (não como documento), por favor.");
      return;
    }
    const buf = await downloadMediaMessage(
      m,
      "buffer",
      {},
      { logger: log, reuploadRequest: sock.updateMediaMessage },
    );
    if (buf.length > MAX_PHOTO) {
      await reply(sock, chat, m, "Foto muito grande. Mande uma foto normal (não como documento), por favor.");
      return;
    }
    payload = {
      from,
      id: m.key.id,
      type: "image",
      image_base64: buf.toString("base64"),
      mime: image.mimetype || "image/jpeg",
      caption: image.caption ?? "",
    };
  } else if (audio) {
    if ((audio.seconds ?? 0) > 180) {
      await reply(sock, chat, m, "Áudio muito longo. Mande até 3 minutos, por favor.");
      return;
    }
    const buf = await downloadMediaMessage(
      m,
      "buffer",
      {},
      { logger: log, reuploadRequest: sock.updateMediaMessage },
    );
    payload = {
      from,
      id: m.key.id,
      type: "audio",
      audio_base64: buf.toString("base64"),
      mime: audio.mimetype || "audio/ogg",
    };
  } else if (text.trim()) {
    payload = { from, id: m.key.id, type: "text", text };
  } else {
    payload = { from, id: m.key.id, type: "other" };
  }

  say(
    `📩 ${isSelf ? "Você" : "+" + from}: ${image ? `📷 foto ${(image.caption ?? "").slice(0, 60)}` : audio ? "🎤 áudio" : text.slice(0, 80)}`,
  );
  if (!isSelf) await sock.readMessages([m.key]).catch(() => {});
  await sock.sendPresenceUpdate("composing", chat).catch(() => {});
  const { replies, state } = await forward(payload);
  const finished = state === "saved" || state === "cancelled";
  const sentKeys = [];
  // O ✅ final vai sem citar a mensagem (que vai ser apagada).
  for (const r of replies)
    sentKeys.push(await reply(sock, chat, finished && CFG.clean ? null : m, r));
  await sock.sendPresenceUpdate("paused", chat).catch(() => {});
  if (!CFG.clean) return;
  if (state === "saved") {
    await wipe(sock, chat, [m.key]); // fica só o ✅
  } else if (state === "cancelled") {
    await new Promise((r) => setTimeout(r, 4000));
    await wipe(sock, chat, [m.key, ...sentKeys]);
  } else if (state === "pending" || state === "error" || state === "ignored") {
    keep(chat, m.key);
    for (const k of sentKeys) keep(chat, k);
    if (state !== "pending") later(sock, chat, [m.key, ...sentKeys]);
  } else if (state === "answer") {
    // Perguntas e respostas: dá tempo de ler e depois somem.
    later(sock, chat, [m.key, ...sentKeys]);
  }
}

/** Apaga estas mensagens daqui a ANSWER_TTL minutos (se o bot continuar ligado). */
function later(sock, chat, keys) {
  if (!CFG.answerTtl) return;
  const mine = keys.filter((k) => k?.fromMe);
  if (!mine.length) return;
  setTimeout(async () => {
    const open = threads.get(chat);
    if (open)
      threads.set(
        chat,
        open.filter((k) => !mine.some((x) => x.id === k.id)),
      );
    for (const key of mine) {
      await (current ?? sock).sendMessage(chat, { delete: key }).catch(() => {});
      await new Promise((r) => setTimeout(r, 350));
    }
    say(`🧹 ${mine.length} mensagem(ns) antiga(s) apagada(s).`);
  }, CFG.answerTtl * 60_000).unref?.();
}

async function reply(sock, chat, quoted, text) {
  const sent = await sock.sendMessage(
    chat,
    { text: `${BOT_TAG}\n${text}` },
    quoted ? { quoted } : {},
  );
  remember(sent?.key?.id);
  say(`↪️  ${text.split("\n")[0].slice(0, 80)}`);
  return sent?.key;
}

// ---------- resumo da manhã ----------
// Uma vez por dia, a partir de DAILY_AT (até 4 h depois, se o celular estava desligado),
// pede ao site o "resumo da manhã" e manda na conversa "Você" (e para DAILY_TO).
// O site também não repete: cada dia tem um id único.
const DAILY_FILE = join(HERE, ".daily");
function nowParts() {
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: CFG.tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
  } catch {
    parts = new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
  }
  const g = (t) => parts.find((p) => p.type === t)?.value ?? "00";
  return { day: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")) };
}
let dailyBusy = false;
let dailyRetryAt = 0;
async function dailyTick() {
  if (!CFG.dailyAt || dailyBusy || !current?.user || Date.now() < dailyRetryAt) return;
  const { day, minutes } = nowParts();
  const [h, mi] = CFG.dailyAt.split(":").map(Number);
  const start = h * 60 + mi;
  if (minutes < start || minutes > start + 240) return;
  const last = existsSync(DAILY_FILE) ? readFileSync(DAILY_FILE, "utf8").trim() : "";
  if (last === day) return;
  dailyBusy = true;
  try {
    const sock = current;
    // Só números liberados em ALLOWED recebem (além de você).
    const others = CFG.dailyTo.filter((n) => CFG.allowed.has(n) && !variants(CFG.phone).includes(n));
    let reached = false;
    for (const n of [CFG.phone, ...others]) {
      const { replies, state } = await forward({ from: n, id: `daily-${day}-${n}`, type: "text", text: "resumo da manhã" });
      if (state === "error") continue;
      reached = true;
      if (!replies.length) continue;
      let chat = "";
      if (n === CFG.phone) chat = jidNormalizedUser(sock.user.id);
      else {
        const [hit] = await sock.onWhatsApp(n).catch(() => []);
        chat = hit?.exists ? hit.jid : "";
      }
      if (!chat) continue;
      for (const r of replies) await reply(sock, chat, null, r); // este não é apagado sozinho
      say(`☀️ Resumo da manhã enviado para ${n === CFG.phone ? "você" : "+" + n}.`);
    }
    if (reached) writeFileSync(DAILY_FILE, day);
    else dailyRetryAt = Date.now() + 15 * 60_000; // site fora do ar: tenta de novo em 15 min
  } catch (e) {
    dailyRetryAt = Date.now() + 15 * 60_000;
    say("Resumo da manhã falhou:", e?.message ?? e);
  } finally {
    dailyBusy = false;
  }
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    logger: log,
    browser: Browsers.ubuntu("Chrome"),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  sock.ev.on("creds.update", saveCreds);
  current = sock;

  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr && !state.creds.registered && !pairingAsked) {
      pairingAsked = true;
      try {
        const code = await sock.requestPairingCode(CFG.phone);
        const pretty = code?.match(/.{1,4}/g)?.join("-") ?? code;
        console.log("\n==============================================");
        console.log(`  CÓDIGO DE PAREAMENTO:  ${pretty}`);
        console.log("==============================================");
        console.log("No celular: WhatsApp › ⋮ › Aparelhos conectados › Conectar aparelho");
        console.log("› Conectar com número de telefone › digite o código acima.\n");
      } catch (e) {
        pairingAsked = false;
        say("Não consegui pedir o código:", e?.message ?? e);
      }
    }
    if (connection === "open") {
      pairingAsked = false;
      say(
        `✅ Conectado como +${CFG.phone}. Liberados: ${process.env.ALLOWED || "nenhum"}${CFG.selfChat ? ' + conversa "Você"' : ""}.`,
      );
    }
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error(
          "\n❌ Desconectado pelo celular. Apague a pasta auth (rm -rf auth) e rode de novo para parear.\n",
        );
        process.exit(2);
      }
      say(`Conexão caiu (${code ?? "?"}). Reconectando em 5 s…`);
      setTimeout(() => start().catch((e) => say("Erro ao reconectar:", e?.message ?? e)), 5000);
    }
  });

  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type !== "notify" && type !== "append") return;
    for (const m of messages) {
      queue = queue
        .then(() => onMessage(sock, m))
        .catch((e) => say("Erro na mensagem:", e?.message ?? e));
    }
  });
}

process.on("unhandledRejection", (e) => say("Erro:", e?.message ?? e));
export { onMessage };
if (process.env.FSA_NO_START !== "1") {
  say("Iniciando a ponte do WhatsApp da Fazenda Santo Antônio…");
  start();
  if (CFG.dailyAt) {
    say(`☀️ Resumo da manhã todo dia às ${CFG.dailyAt} (DAILY_AT=0 no .env desliga).`);
    setInterval(() => dailyTick().catch(() => {}), 60_000);
  }
}

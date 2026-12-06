// IA usada pelas funções do servidor (perguntas sobre a granja e apoio sanitário).
//
// Ordem de preferência:
//   1. Google Gemini — tem cota grátis. Secret GEMINI_API_KEY, criada em
//      https://aistudio.google.com/apikey. Modelo opcional em GEMINI_MODEL
//      (padrão gemini-2.5-flash).
//   2. OpenAI — paga, alternativa. Secret OPENAI_API_KEY e OPENAI_MODEL
//      (padrão gpt-4o-mini).
// Se as duas existirem e o Gemini falhar, a OpenAI é tentada. As chaves ficam só
// nos segredos das funções, nunca no aplicativo nem nos registros.
//
// Este arquivo não importa nada de fora, para poder ser conferido sem internet.

export type AIProvider = "gemini" | "openai";
export type AIImage = { mime: string; base64: string };
export type AIRequest = {
  system: string;
  text: string;
  /** Pede resposta em JSON (quem chama ainda confere o formato). */
  json?: boolean;
  /** Formato da resposta para o Gemini (Schema da API, tipos em maiúsculas). */
  schema?: Record<string, unknown>;
  temperature?: number;
  /** Limite de tamanho da resposta na OpenAI. No Gemini o tamanho é pedido no texto. */
  maxTokens?: number;
  image?: AIImage | null;
  timeoutMs?: number;
};
export type AIResult =
  | { ok: true; text: string; provider: AIProvider; model: string }
  | { ok: false; error: "not_configured" | "rate_limited" | "failed" };

// Lido por globalThis para este arquivo também rodar nos testes do aplicativo.
type DenoEnv = { Deno?: { env: { get(name: string): string | undefined } } };
const env = (name: string) => ((globalThis as DenoEnv).Deno?.env.get(name) ?? "").trim();
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";

/** Provedores com chave configurada, na ordem em que serão tentados. */
export function aiProviders(): AIProvider[] {
  const list: AIProvider[] = [];
  if (env("GEMINI_API_KEY")) list.push("gemini");
  if (env("OPENAI_API_KEY")) list.push("openai");
  return list;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

/** Lê JSON mesmo que venha entre crases de bloco de código. */
export function parseJsonText(raw: string): unknown {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(text);
}

async function callGemini(req: AIRequest, useSchema = true): Promise<AIResult> {
  const model = env("GEMINI_MODEL") || "gemini-2.5-flash";
  const parts: unknown[] = [{ text: req.text }];
  if (req.image) parts.push({ inline_data: { mime_type: req.image.mime, data: req.image.base64 } });
  const schema = req.json && req.schema && useSchema ? req.schema : null;
  const r = await fetch(`${GEMINI}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": env("GEMINI_API_KEY"), "Content-Type": "application/json" },
    signal: AbortSignal.timeout(req.timeoutMs ?? 60_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: req.temperature ?? 0.1,
        ...(req.json ? { responseMimeType: "application/json" } : {}),
        ...(schema ? { responseSchema: schema } : {}),
      },
    }),
  }).catch((e) => {
    console.error("gemini sem resposta", e instanceof Error ? e.name : "erro");
    return null;
  });
  if (!r) return { ok: false, error: "failed" };
  if (!r.ok) {
    const detail = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
    console.error("gemini", r.status, detail);
    // Se o modelo escolhido não aceitar o formato pedido, tenta de novo só com JSON.
    if (r.status === 400 && schema) return callGemini(req, false);
    return { ok: false, error: r.status === 429 ? "rate_limited" : "failed" };
  }
  const out = await r.json().catch(() => null);
  const text = ((out?.candidates?.[0]?.content?.parts ?? []) as { text?: string }[])
    .map((p) => p?.text ?? "")
    .join("")
    .trim();
  if (!text) {
    console.error(
      "gemini resposta vazia",
      out?.candidates?.[0]?.finishReason ?? out?.promptFeedback?.blockReason ?? "sem motivo",
    );
    return { ok: false, error: "failed" };
  }
  return { ok: true, text, provider: "gemini", model };
}

async function callOpenAI(req: AIRequest): Promise<AIResult> {
  const model = env("OPENAI_MODEL") || "gpt-4o-mini";
  const content = req.image
    ? [
        { type: "text", text: req.text },
        {
          type: "image_url",
          image_url: { url: `data:${req.image.mime};base64,${req.image.base64}`, detail: "auto" },
        },
      ]
    : req.text;
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("OPENAI_API_KEY")}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(req.timeoutMs ?? 60_000),
    body: JSON.stringify({
      model,
      temperature: req.temperature ?? 0.1,
      ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
      ...(req.json ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: req.system },
        { role: "user", content },
      ],
    }),
  }).catch((e) => {
    console.error("openai sem resposta", e instanceof Error ? e.name : "erro");
    return null;
  });
  if (!r) return { ok: false, error: "failed" };
  if (!r.ok) {
    const detail = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
    console.error("openai", r.status, detail);
    return { ok: false, error: r.status === 429 ? "rate_limited" : "failed" };
  }
  const out = await r.json().catch(() => null);
  const text = String(out?.choices?.[0]?.message?.content ?? "").trim();
  if (!text) return { ok: false, error: "failed" };
  return { ok: true, text, provider: "openai", model };
}

/** Pergunta à IA configurada. Nunca lança erro: devolve ok=false com o motivo. */
export async function askAI(req: AIRequest): Promise<AIResult> {
  const providers = aiProviders();
  if (!providers.length) return { ok: false, error: "not_configured" };
  let last: AIResult = { ok: false, error: "failed" };
  for (const provider of providers) {
    last = provider === "gemini" ? await callGemini(req) : await callOpenAI(req);
    if (last.ok) return last;
  }
  return last;
}

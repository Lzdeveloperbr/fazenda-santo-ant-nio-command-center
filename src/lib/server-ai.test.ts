import { afterEach, describe, expect, it, vi } from "vitest";
import { askAI, parseJsonText, toBase64 } from "../../supabase/functions/_shared/ai.ts";

function setEnv(vars: Record<string, string>) {
  (globalThis as { Deno?: unknown }).Deno = { env: { get: (name: string) => vars[name] } };
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const geminiText = (text: string) => ok({ candidates: [{ content: { parts: [{ text }] } }] });
const openaiText = (text: string) => ok({ choices: [{ message: { content: text } }] });

afterEach(() => {
  delete (globalThis as { Deno?: unknown }).Deno;
  vi.unstubAllGlobals();
});

describe("IA do servidor", () => {
  it("sem chave nenhuma avisa que não está configurada e não chama nada", async () => {
    setEnv({});
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await askAI({ system: "s", text: "t" })).toEqual({ ok: false, error: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("usa o Gemini quando há GEMINI_API_KEY, com a chave só no cabeçalho", async () => {
    setEnv({ GEMINI_API_KEY: "chave-g", OPENAI_API_KEY: "chave-o" });
    const fetchMock = vi.fn().mockResolvedValue(geminiText(" resposta "));
    vi.stubGlobal("fetch", fetchMock);
    const r = await askAI({
      system: "regras",
      text: "pergunta",
      json: true,
      schema: { type: "OBJECT" },
    });
    expect(r).toEqual({
      ok: true,
      text: "resposta",
      provider: "gemini",
      model: "gemini-2.5-flash",
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/models/gemini-2.5-flash:generateContent");
    expect(String(url)).not.toContain("chave-g");
    expect(init.headers["x-goog-api-key"]).toBe("chave-g");
    const body = JSON.parse(init.body);
    expect(body.systemInstruction.parts[0].text).toBe("regras");
    expect(body.contents[0].parts[0].text).toBe("pergunta");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toEqual({ type: "OBJECT" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("se o Gemini recusar o formato, tenta de novo sem ele", async () => {
    setEnv({ GEMINI_API_KEY: "g" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("schema inválido", { status: 400 }))
      .mockResolvedValueOnce(geminiText('{"a":1}'));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await askAI({ system: "s", text: "t", json: true, schema: { type: "OBJECT" } });
    expect(r.ok).toBe(true);
    expect(
      JSON.parse(fetchMock.mock.calls[1]![1].body).generationConfig.responseSchema,
    ).toBeUndefined();
  });

  it("limite do plano grátis vira rate_limited; com OpenAI configurada, ela responde", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    setEnv({ GEMINI_API_KEY: "g" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("cota", { status: 429 })));
    expect(await askAI({ system: "s", text: "t" })).toEqual({ ok: false, error: "rate_limited" });

    setEnv({ GEMINI_API_KEY: "g", OPENAI_API_KEY: "o", OPENAI_MODEL: "modelo-x" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("cota", { status: 429 }))
      .mockResolvedValueOnce(openaiText("da openai"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await askAI({ system: "s", text: "t", maxTokens: 50 })).toEqual({
      ok: true,
      text: "da openai",
      provider: "openai",
      model: "modelo-x",
    });
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(String(url)).toBe("https://api.openai.com/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer o");
    expect(JSON.parse(init.body).max_tokens).toBe(50);
  });

  it("a foto vai junto: inline no Gemini e como data URL na OpenAI", async () => {
    const image = { mime: "image/png", base64: "QUJD" };
    setEnv({ GEMINI_API_KEY: "g" });
    let fetchMock = vi.fn().mockResolvedValue(geminiText("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await askAI({ system: "s", text: "t", image });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).contents[0].parts[1]).toEqual({
      inline_data: { mime_type: "image/png", data: "QUJD" },
    });

    setEnv({ OPENAI_API_KEY: "o" });
    fetchMock = vi.fn().mockResolvedValue(openaiText("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await askAI({ system: "s", text: "t", image, json: true });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[1].content[1].image_url.url).toBe("data:image/png;base64,QUJD");
  });

  it("resposta vazia ou falha de rede não quebra: devolve failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    setEnv({ GEMINI_API_KEY: "g" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ candidates: [] })));
    expect(await askAI({ system: "s", text: "t" })).toEqual({ ok: false, error: "failed" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("rede")));
    expect(await askAI({ system: "s", text: "t" })).toEqual({ ok: false, error: "failed" });
  });

  it("lê JSON mesmo entre crases e converte bytes para base64", () => {
    expect(parseJsonText('```json\n{"x":2}\n```')).toEqual({ x: 2 });
    expect(parseJsonText(' {"x":3} ')).toEqual({ x: 3 });
    expect(toBase64(new TextEncoder().encode("ABC"))).toBe("QUJD");
  });
});

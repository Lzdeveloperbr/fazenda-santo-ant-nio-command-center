import { describe, expect, it } from "vitest";
import {
  aiTestMessage,
  appOrigin,
  feedUrl,
  googleCalendarAddUrl,
  newFeedToken,
  sha256Hex,
  webcalUrl,
} from "./integrations";

describe("integrações", () => {
  it("código do link: 43 letras base64url, diferente a cada vez", () => {
    const a = newFeedToken();
    const b = newFeedToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it("resumo SHA-256 em hexadecimal (o mesmo que o servidor calcula)", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("endereços da agenda", () => {
    const url = feedUrl("https://x.supabase.co/", "tok_-1");
    expect(url).toBe("https://x.supabase.co/functions/v1/calendar-feed?t=tok_-1");
    expect(webcalUrl(url)).toBe("webcal://x.supabase.co/functions/v1/calendar-feed?t=tok_-1");
    expect(googleCalendarAddUrl(url)).toBe(
      "https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fx.supabase.co%2Ffunctions%2Fv1%2Fcalendar-feed%3Ft%3Dtok_-1",
    );
  });

  it("guarda só a origem do app quando é http/https", () => {
    expect(appOrigin("https://santo-ant.lovable.app")).toBe("https://santo-ant.lovable.app");
    expect(appOrigin("http://127.0.0.1:5173")).toBe("http://127.0.0.1:5173");
    expect(appOrigin("file://")).toBeNull();
    expect(appOrigin(undefined)).toBeNull();
  });

  it("mensagens do teste da IA", () => {
    expect(aiTestMessage({ ok: true, provider: "gemini", model: "gemini-2.5-flash" })).toContain(
      "Google Gemini (grátis)",
    );
    expect(aiTestMessage({ ok: false, error: "rate_limited" })).toContain("limite grátis");
    expect(aiTestMessage({ ok: false, error: "not_configured" })).toContain("Nenhuma chave");
    expect(aiTestMessage({ ok: false, error: "failed" })).toContain("colada inteira");
  });
});

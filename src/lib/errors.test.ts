import { describe, expect, it } from "vitest";
import {
  friendlyError,
  functionErrorMessage,
  isMissingSchema,
  isNetworkError,
  NETWORK_MESSAGE,
} from "./errors";

describe("mensagens de erro", () => {
  it("regras do banco passam como estão", () => {
    expect(
      friendlyError({ code: "P0001", message: "A data da pesagem não pode ser futura." }),
    ).toBe("A data da pesagem não pode ser futura.");
  });
  it("traduz erros técnicos conhecidos", () => {
    expect(
      friendlyError({
        code: "PGRST205",
        message: "Could not find the table 'public.sow_weighings' in the schema cache",
      }),
    ).toMatch(/atualização do banco/);
    expect(
      friendlyError({ code: "42501", message: "new row violates row-level security policy" }),
    ).toMatch(/permissão/);
    expect(friendlyError({ code: "23505", message: "duplicate key" })).toMatch(/registro igual/);
    expect(friendlyError(new TypeError("Failed to fetch"))).toMatch(/Sem conexão/);
    expect(friendlyError(null)).toMatch(/Não foi possível/);
    expect(friendlyError({ message: "Invalid login credentials" })).toBe(
      "E-mail ou senha incorretos.",
    );
  });
  it("explica o desmame recusado quando a conta da porca mudou", () => {
    expect(
      friendlyError({
        code: "P0001",
        message: "O desmame precisa registrar todos os 12 leitões vivos da leitegada.",
      }),
    ).toMatch(/agora é de 12 leitões.*desmame de novo/);
  });
  it("detecta tabela ou coluna ausente", () => {
    expect(
      isMissingSchema({ code: "42703", message: "column sows.weight_date does not exist" }),
    ).toBe(true);
    expect(isMissingSchema({ code: "23505", message: "x" })).toBe(false);
  });
});

describe("functionErrorMessage", () => {
  it("usa o texto que a função devolveu no corpo", async () => {
    const error = {
      context: new Response(JSON.stringify({ error: "IA no limite" }), { status: 429 }),
    };
    expect(await functionErrorMessage(error, "padrão")).toBe("IA no limite");
  });
  it("sem corpo legível, usa o texto padrão", async () => {
    expect(await functionErrorMessage(null, "padrão")).toBe("padrão");
    expect(await functionErrorMessage({ context: new Response("não é json") }, "padrão")).toBe(
      "padrão",
    );
    expect(await functionErrorMessage(new Error("x"), "padrão")).toBe("padrão");
  });
  it("sem sinal o pedido nem chega à função: diz que falta internet", async () => {
    const error = Object.assign(new Error("Failed to send a request to the Edge Function"), {
      name: "FunctionsFetchError",
      context: new TypeError("Failed to fetch"),
    });
    expect(await functionErrorMessage(error, "padrão")).toBe(NETWORK_MESSAGE);
    // Tempo esgotado (não é falta de sinal) continua com o texto da tela.
    const timeout = Object.assign(new Error("Failed to send a request to the Edge Function"), {
      name: "FunctionsFetchError",
      context: new DOMException("The operation was aborted.", "AbortError"),
    });
    expect(await functionErrorMessage(timeout, "padrão")).toBe("padrão");
  });
});

describe("isNetworkError", () => {
  it("reconhece falha de rede do navegador e do supabase", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError({ message: "TypeError: Failed to fetch", code: "" })).toBe(true);
    expect(isNetworkError({ message: "Load failed" })).toBe(true);
    expect(isNetworkError("NetworkError when attempting to fetch resource.")).toBe(true);
  });
  it("não confunde recusa do banco com falta de internet", () => {
    expect(isNetworkError({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});

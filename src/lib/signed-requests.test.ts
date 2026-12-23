import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isNetworkError } from "./errors";
import { guardSignedRequests } from "./signed-requests";

const URL_BASE = "http://banco.local";
const KEY = "chave-publica";

/** Aparelho que ficou horas sem sinal: sessão guardada com a chave de acesso vencida. */
function device(expired = true) {
  const now = Math.floor(Date.now() / 1000);
  const store = new Map<string, string>([
    [
      "sessao",
      JSON.stringify({
        access_token: "chave-da-conta",
        refresh_token: "renovacao",
        expires_at: expired ? now - 3600 : now + 3600,
        expires_in: 3600,
        token_type: "bearer",
        user: { id: "u1", email: "u1@granja.local" },
      }),
    ],
  ]);
  const sent: { path: string; authorization: string | null }[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.startsWith("/auth/")) throw new TypeError("Failed to fetch");
    sent.push({
      path: url.pathname,
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    return new Response("[]", { headers: { "Content-Type": "application/json" } });
  };
  const client = createClient(URL_BASE, KEY, {
    global: { fetch },
    auth: {
      storageKey: "sessao",
      storage: {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => void store.set(k, v),
        removeItem: (k) => void store.delete(k),
      },
      autoRefreshToken: false,
    },
  });
  return { client, sent, store };
}

/** A renovação tenta por até 30 s antes de desistir. */
async function settle<T>(work: PromiseLike<T>): Promise<T> {
  const done = Promise.resolve(work);
  await vi.advanceTimersByTimeAsync(120_000);
  return done;
}

afterEach(() => vi.useRealTimers());

describe("pedidos ao banco depois de muito tempo sem internet", () => {
  it("sem a proteção, a biblioteca manda o pedido sem a conta (o problema)", async () => {
    vi.useFakeTimers();
    const { client, sent } = device();
    await settle(client.from("sows").update({ status: "vazia" }).eq("id", "s1").select("id"));
    expect(sent).toEqual([{ path: "/rest/v1/sows", authorization: `Bearer ${KEY}` }]);
  });

  it("com a proteção, nada é enviado sem a conta e conta como falta de internet", async () => {
    vi.useFakeTimers();
    const { client, sent } = device();
    guardSignedRequests(client);
    const update = await settle(
      client.from("sows").update({ status: "vazia" }).eq("id", "s1").select("id"),
    );
    const read = await settle(client.from("sows").select("id"));
    const rpc = await settle(client.rpc("farm_users"));
    expect(sent).toEqual([]);
    for (const res of [update, read, rpc]) {
      expect(res.data).toBeNull();
      expect(isNetworkError(res.error)).toBe(true);
    }
  });

  it("com a chave em dia, o pedido vai com a conta", async () => {
    const { client, sent } = device(false);
    guardSignedRequests(client);
    guardSignedRequests(client); // chamar de novo não empilha
    const res = await client.from("sows").select("id");
    expect(res.error).toBeNull();
    expect(sent).toEqual([{ path: "/rest/v1/sows", authorization: "Bearer chave-da-conta" }]);
  });

  it("sem ninguém conectado no aparelho, os pedidos seguem como antes", async () => {
    const { client, sent, store } = device();
    store.clear();
    guardSignedRequests(client);
    const res = await client.from("sows").select("id");
    expect(res.error).toBeNull();
    expect(sent).toEqual([{ path: "/rest/v1/sows", authorization: `Bearer ${KEY}` }]);
  });
});

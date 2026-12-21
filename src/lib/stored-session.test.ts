import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { forgetStoredSession, storedUser } from "./stored-session";

// Endereço local que ninguém escuta: o teste nunca fala com um servidor de verdade.
const URL_LOCAL = "http://127.0.0.1:9";
const CHAVE = "sb-127-auth-token"; // nome que o cliente do Supabase usa para guardar a sessão

function memoria(async = false) {
  const itens = new Map<string, string>();
  const ler = (k: string) => itens.get(k) ?? null;
  return {
    itens,
    getItem: async ? (k: string) => Promise.resolve(ler(k)) : ler,
    setItem: (k: string, v: string) => void itens.set(k, v),
    removeItem: (k: string) => void itens.delete(k),
  };
}

async function cliente(storage: ReturnType<typeof memoria>) {
  const c = createClient(URL_LOCAL, "chave-publica-de-teste", {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  });
  await c.auth.initialize(); // armazenamento ainda vazio: nada é pedido à rede
  return c;
}

const vencida = (user: unknown) =>
  JSON.stringify({
    access_token: "a",
    refresh_token: "r",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) - 7200, // venceu há 2 horas
    user,
  });

describe("storedUser (abrir sem internet com a sessão guardada)", () => {
  it("lê a sessão que o cliente do login guarda, mesmo com a chave de acesso vencida", async () => {
    const storage = memoria();
    const c = await cliente(storage);
    storage.setItem(CHAVE, vencida({ id: "u1", email: "gerente@granja.local" }));
    await expect(storedUser(c.auth)).resolves.toMatchObject({ id: "u1" });
  });

  it("funciona com armazenamento que responde depois (prévia do editor)", async () => {
    const storage = memoria(true);
    const c = await cliente(storage);
    storage.setItem(CHAVE, vencida({ id: "u2" }));
    await expect(storedUser(c.auth)).resolves.toMatchObject({ id: "u2" });
  });

  it("sem sessão, sem chave de renovação, sem usuário ou com texto estragado: não abre", async () => {
    const storage = memoria();
    const c = await cliente(storage);
    await expect(storedUser(c.auth)).resolves.toBeNull();
    storage.setItem(CHAVE, JSON.stringify({ access_token: "a", user: { id: "u1" } }));
    await expect(storedUser(c.auth)).resolves.toBeNull();
    storage.setItem(CHAVE, vencida(null));
    await expect(storedUser(c.auth)).resolves.toBeNull();
    storage.setItem(CHAVE, vencida({ id: "" }));
    await expect(storedUser(c.auth)).resolves.toBeNull();
    storage.setItem(CHAVE, "{quebrado");
    await expect(storedUser(c.auth)).resolves.toBeNull();
    await expect(storedUser({})).resolves.toBeNull();
  });

  it("depois de sair (sessão apagada pelo login) volta a não abrir", async () => {
    const storage = memoria();
    const c = await cliente(storage);
    storage.setItem(CHAVE, vencida({ id: "u1" }));
    await expect(storedUser(c.auth)).resolves.toMatchObject({ id: "u1" });
    storage.removeItem(CHAVE);
    await expect(storedUser(c.auth)).resolves.toBeNull();
  });
});

describe("forgetStoredSession (sair da conta sem internet)", () => {
  it("apaga a sessão guardada sem usar a internet e avisa as telas que a conta saiu", async () => {
    const storage = memoria();
    const c = await cliente(storage);
    const eventos: string[] = [];
    c.auth.onAuthStateChange((evento) => void eventos.push(evento));
    storage.setItem(CHAVE, vencida({ id: "u1" }));
    storage.setItem(`${CHAVE}-code-verifier`, "v");
    await forgetStoredSession(c.auth);
    expect([...storage.itens.keys()]).toEqual([]);
    await expect(storedUser(c.auth)).resolves.toBeNull();
    expect(eventos).toContain("SIGNED_OUT");
  });

  it("sem a limpeza da biblioteca, apaga direto do armazenamento", async () => {
    const storage = memoria();
    storage.setItem(CHAVE, vencida({ id: "u1" }));
    storage.setItem(`${CHAVE}-user`, JSON.stringify({ user: { id: "u1" } }));
    storage.setItem("outra-coisa", "fica");
    await forgetStoredSession({ storageKey: CHAVE, storage });
    expect([...storage.itens.keys()]).toEqual(["outra-coisa"]);
    await forgetStoredSession({}); // nada para apagar: não quebra
  });
});

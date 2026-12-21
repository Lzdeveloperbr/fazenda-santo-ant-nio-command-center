import type { User } from "@supabase/supabase-js";

type AuthStorage = { getItem: (key: string) => string | null | Promise<string | null> };

/**
 * Usuário da sessão guardada no aparelho, lido direto do armazenamento do login: não usa a
 * internet, não espera o servidor e não tenta renovar a chave de acesso.
 *
 * Serve só para abrir o app com a cópia do aparelho quando não há internet (ou o servidor não
 * responde), mesmo que a chave de acesso tenha vencido (ela dura cerca de 1 hora). A biblioteca
 * do login, nesse caso, responde "sem sessão" sem apagar nada, e o app mandava para a tela de
 * entrar, que não funciona sem internet. O servidor continua conferindo cada leitura e gravação
 * (regras do banco), e a chave é renovada sozinha quando a internet volta; se o servidor recusar
 * a sessão, a biblioteca apaga a cópia guardada e esta função passa a responder `null`.
 */
export async function storedUser(auth: object): Promise<User | null> {
  const { storageKey, storage, userStorage } = auth as {
    storageKey?: unknown;
    storage?: AuthStorage | null;
    userStorage?: AuthStorage | null;
  };
  if (typeof storageKey !== "string" || !storage) return null;
  try {
    const session = parse(await storage.getItem(storageKey));
    if (typeof session?.refresh_token !== "string" || !session.refresh_token) return null;
    let user = session.user;
    // Alguns modos do login guardam o usuário separado da sessão.
    if (!isUser(user) && userStorage)
      user = parse(await userStorage.getItem(`${storageKey}-user`))?.user;
    return isUser(user) ? user : null;
  } catch {
    return null;
  }
}

type StoredSession = { refresh_token?: unknown; user?: unknown } | null;

function parse(raw: string | null): StoredSession {
  if (!raw) return null;
  const value: unknown = JSON.parse(raw);
  return value && typeof value === "object" ? (value as StoredSession) : null;
}

function isUser(value: unknown): value is User {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { id?: unknown }).id === "string" &&
    !!(value as { id: string }).id
  );
}

/**
 * Apaga do aparelho a sessão guardada, sem depender da internet. Usado ao sair da conta: sem
 * internet (ou com a chave vencida), a saída da biblioteca do login falhava depois de ~25 s
 * sem apagar nada, e o próximo a abrir o app neste celular entrava com a conta de quem saiu.
 * Usa a mesma limpeza da biblioteca quando ela existe (também impede que uma renovação ainda
 * em andamento grave a sessão de volta e avisa as telas que a conta saiu).
 */
export async function forgetStoredSession(auth: object): Promise<void> {
  const client = auth as {
    storageKey?: unknown;
    storage?: { removeItem: (key: string) => void | Promise<void> } | null;
    _removeSession?: () => Promise<void>;
  };
  try {
    if (typeof client._removeSession === "function") {
      await client._removeSession();
      return;
    }
  } catch {
    // segue para apagar direto
  }
  const { storageKey, storage } = client;
  if (typeof storageKey !== "string" || !storage) return;
  for (const key of [storageKey, `${storageKey}-code-verifier`, `${storageKey}-user`]) {
    try {
      await storage.removeItem(key);
    } catch {
      // armazenamento bloqueado: nada guardado para apagar
    }
  }
}

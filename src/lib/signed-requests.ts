import { storedUser } from "./stored-session";

type Auth = { getSession: () => Promise<{ data: { session: unknown } }> };
type Rest = { fetch?: typeof fetch };

const guarded = new WeakSet<Rest>();

/**
 * Pedidos ao banco só saem com a conta de quem está no aparelho.
 *
 * Depois de muito tempo sem internet a chave de acesso vence; se a renovação falha, a
 * biblioteca do login passa até 1 minuto respondendo "sem sessão" e o pedido sai só com a chave
 * pública. O banco então responde como se não houvesse ninguém: listas vazias nas leituras e
 * "nenhuma linha mudou" nas alterações, e o que estava guardado no aparelho parecia já tratado.
 * Nessa janela o pedido não é enviado e conta como falta de internet: a tela mantém a cópia e a
 * fila espera. Sem ninguém conectado no aparelho (tela de entrar), nada muda.
 */
export function guardSignedRequests(client: object) {
  const { auth, rest } = client as { auth: Auth; rest?: Rest };
  const send = rest?.fetch;
  if (!rest || !send || guarded.has(rest)) return;
  guarded.add(rest);
  rest.fetch = async (input, init) => {
    const { data } = await auth.getSession();
    if (!data.session && (await storedUser(auth))) throw new TypeError("Failed to fetch");
    return send(input, init);
  };
}

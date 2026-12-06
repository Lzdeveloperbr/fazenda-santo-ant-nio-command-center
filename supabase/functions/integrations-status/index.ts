// Ajustes › Integrações: diz quais chaves estão cadastradas nos segredos das
// funções (só sim/não, nunca o valor) e, se pedido, faz um teste curto da IA.
// Só administrador e gerente (mesma regra da aba Sistema).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { aiProviders, askAI } from "../_shared/ai.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
const has = (name: string) => Boolean((Deno.env.get(name) ?? "").trim());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Autenticação necessária" }, 401);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      {
        global: { headers: { Authorization: authHeader } },
      },
    );
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) return json({ error: "Sessão inválida" }, 401);
    const { data: allowed, error: roleError } = await supabase.rpc("can_view_audit");
    if (roleError) return json({ error: "Não foi possível validar o acesso à fazenda." }, 500);
    if (allowed !== true)
      return json({ error: "Só administrador ou gerente vê as integrações." }, 403);

    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) ?? {};
    } catch {
      body = {};
    }

    const status = {
      ai: {
        gemini: has("GEMINI_API_KEY"),
        openai: has("OPENAI_API_KEY"),
        gemini_model: (Deno.env.get("GEMINI_MODEL") ?? "").trim() || "gemini-2.5-flash",
      },
      whatsapp: {
        cloud_api:
          has("WHATSAPP_TOKEN") && has("WHATSAPP_APP_SECRET") && has("WHATSAPP_VERIFY_TOKEN"),
        bridge: has("WHATSAPP_BRIDGE_SECRET"),
      },
      readonly_api: has("FARM_READONLY_TOKEN"),
    };

    if (body.test === "ai") {
      if (!aiProviders().length)
        return json({ ...status, test: { ok: false, error: "not_configured" } });
      const r = await askAI({
        system: "Você testa a conexão. Responda somente com a palavra: ok",
        text: "teste",
        temperature: 0,
        maxTokens: 5,
        timeoutMs: 30_000,
      });
      return json({
        ...status,
        test: r.ok
          ? { ok: true, provider: r.provider, model: r.model }
          : { ok: false, error: r.error },
      });
    }
    return json(status);
  } catch (e) {
    console.error("integrations-status", e instanceof Error ? e.message : "erro");
    return json({ error: "Não foi possível conferir as integrações." }, 500);
  }
});

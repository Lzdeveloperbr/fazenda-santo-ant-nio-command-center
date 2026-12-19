// Leitura dos dados da granja para o assistente (Claude), SOMENTE LEITURA.
//
// Quem chama precisa mandar o cabeçalho x-readonly-token igual ao secret
// FARM_READONLY_TOKEN (senha longa criada pelo dono). Sem o secret configurado,
// a função fica desligada. Só lê tabelas de manejo da granja (nada de usuários,
// contatos ou auditoria) e nunca grava. Para cortar o acesso: apague o secret.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { readAll } from "../_shared/pages.ts";

const env = (k: string) => Deno.env.get(k) ?? "";

/** Tabelas liberadas para leitura (dados de manejo; sem dados pessoais). */
const TABLES: Record<string, string> = {
  sows: "sows",
  litters: "litters",
  breedings: "breedings",
  litter_events: "litter_events",
  sow_events: "sow_events",
  pregnancy_diagnoses: "pregnancy_diagnoses",
  vaccination_records: "vaccination_records",
  medication_records: "medication_records",
  piglet_identifications: "piglet_identifications",
  health_protocols: "health_protocols",
  farm_settings: "farm_settings",
  tasks: "tasks",
  sow_weighings: "sow_weighings",
  farm_pens: "farm_pens",
};
const MAX_ROWS = 5000;

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const secret = env("FARM_READONLY_TOKEN");
  if (secret.length < 32) return new Response("Desligado: configure FARM_READONLY_TOKEN.", { status: 503 });
  if (!sameSecret(req.headers.get("x-readonly-token") ?? "", secret))
    return new Response("Forbidden", { status: 403 });

  const url = new URL(req.url);
  const asked = (url.searchParams.get("tables") ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const names = asked.length ? asked.filter((t) => t in TABLES) : Object.keys(TABLES);
  if (!names.length) return Response.json({ error: "tabela não liberada" }, { status: 400 });

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
  const out: Record<string, unknown> = { today: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()) };
  for (const n of names) {
    // Em páginas: o servidor devolve no máximo 1000 linhas por pedido, mesmo com .limit(5000).
    try {
      out[n] = await readAll(
        (a, b) => db.from(TABLES[n]!).select("*").order("id").range(a, b),
        MAX_ROWS,
      );
    } catch (e) {
      out[n] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return Response.json(out, { headers: { "Cache-Control": "no-store" } });
});

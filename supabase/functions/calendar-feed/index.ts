// Agenda no celular: devolve os manejos previstos da granja no formato de calendário (.ics).
// O Google Agenda e o iPhone buscam este endereço sozinhos, sem login. Por isso a função
// roda com verify_jwt = false (supabase/config.toml) e a proteção é o código secreto do
// link: o banco guarda só o resumo SHA-256 dele (tabela calendar_feeds, migration 0035).
// Só leitura: nada é gravado além da hora da última leitura do link.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CARRY_DAYS } from "../_shared/auto-schedule.ts";
import { scheduleToEvents } from "../_shared/farm-calendar.ts";
import { loadFarmSchedule } from "../_shared/farm-schedule.ts";
import { buildIcs } from "../_shared/ics.ts";

const env = (name: string) => Deno.env.get(name) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
const notFound = () => text("Link de agenda inválido ou cancelado.", 404);

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return text("Método não permitido", 405);
  const token = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[A-Za-z0-9_-]{40,128}$/.test(token)) return notFound();
  try {
    const { data: feed, error } = await db
      .from("calendar_feeds")
      .select("id, farm_id, app_url, created_by, revoked_at, last_seen_at")
      .eq("token_hash", await sha256Hex(token))
      .maybeSingle();
    if (error) throw error;
    if (!feed || feed.revoked_at) return notFound();
    // Quem criou o link precisa continuar ativo nesta granja; se sair, o link para.
    const { data: access, error: accessError } = await db
      .from("user_access")
      .select("active, farm_id")
      .eq("user_id", feed.created_by)
      .maybeSingle();
    if (accessError) throw accessError;
    if (!access?.active || access.farm_id !== feed.farm_id) return notFound();

    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
      new Date(),
    );
    const [{ items, protocols }, farm] = await Promise.all([
      loadFarmSchedule(db, feed.farm_id, day, 60, CARRY_DAYS),
      db.from("farms").select("name").eq("id", feed.farm_id).maybeSingle(),
    ]);
    const ics = buildIcs({
      name: `Manejos · ${farm.data?.name ?? "Granja"}`,
      description:
        "Manejos previstos pelas datas registradas no app (partos, diagnósticos, desmames, vacinas). São lembretes, não registros.",
      events: scheduleToEvents(items, protocols, feed.app_url),
      now: new Date(),
    });
    if (!feed.last_seen_at || Date.now() - Date.parse(feed.last_seen_at) > 3_600_000) {
      await db
        .from("calendar_feeds")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("id", feed.id);
    }
    return new Response(req.method === "HEAD" ? null : ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="manejos-granja.ics"',
        "Cache-Control": "private, max-age=900",
      },
    });
  } catch (e) {
    console.error("calendar-feed", e instanceof Error ? e.message : "erro");
    return text("Agenda indisponível agora. Tente mais tarde.", 503);
  }
});

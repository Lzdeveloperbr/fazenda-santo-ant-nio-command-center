import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { functionErrorMessage } from "@/lib/errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** O que a função integrations-status responde: só sim/não, nunca o valor das chaves. */
export type IntegrationsStatus = {
  ai: { gemini: boolean; openai: boolean; gemini_model: string };
  whatsapp: { cloud_api: boolean; bridge: boolean };
  readonly_api: boolean;
};
export type AITest =
  | { ok: true; provider: "gemini" | "openai"; model: string }
  | { ok: false; error: "not_configured" | "rate_limited" | "failed" };

export const integrationsStatusQuery = queryOptions({
  queryKey: ["integrations-status"],
  staleTime: 5 * 60_000,
  retry: false,
  queryFn: async (): Promise<IntegrationsStatus> => {
    const { data, error } = await supabase.functions.invoke("integrations-status", { body: {} });
    if (error)
      throw new Error(
        await functionErrorMessage(
          error,
          "Não deu para conferir agora. Se o app acabou de ser atualizado, falta publicar a função integrations-status no Lovable.",
        ),
      );
    return data as IntegrationsStatus;
  },
});

export async function testAI(): Promise<AITest> {
  const { data, error } = await supabase.functions.invoke("integrations-status", {
    body: { test: "ai" },
  });
  if (error) throw new Error(await functionErrorMessage(error, "Não deu para testar a IA agora."));
  return (data as { test: AITest }).test;
}

export function aiTestMessage(t: AITest): string {
  if (t.ok)
    return `Funcionando: ${t.provider === "gemini" ? "Google Gemini (grátis)" : "OpenAI"} · ${t.model}.`;
  if (t.error === "not_configured") return "Nenhuma chave de IA encontrada nos segredos.";
  if (t.error === "rate_limited")
    return "A chave funciona, mas o limite grátis do momento acabou. Tente de novo em alguns minutos.";
  return "A IA não respondeu. Confira se a chave foi colada inteira, sem espaços, e tente de novo.";
}

// ---- Agenda no celular ----

export type CalendarFeed = {
  id: string;
  label: string;
  created_at: string;
  revoked_at: string | null;
  last_seen_at: string | null;
};

// Migration 0035 is optional and may not exist yet in the connected database.
// Preserve the authenticated client/RLS; model only its documented pending table.
type FeedRow = CalendarFeed & { token_hash: string; app_url: string | null; farm_id: string; created_by: string };
type CalendarDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      calendar_feeds: { Row: FeedRow; Insert: { token_hash: string; label: string; app_url: string | null }; Update: { revoked_at: string }; Relationships: [] };
    };
  };
};
export const calendarClient = supabase as unknown as SupabaseClient<CalendarDatabase>;

export const calendarFeedsQuery = queryOptions({
  queryKey: ["calendar_feeds"],
  retry: false,
  queryFn: async (): Promise<CalendarFeed[]> => {
    const { data, error } = await calendarClient
      .from("calendar_feeds")
      .select("id, label, created_at, revoked_at, last_seen_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data ?? [];
  },
});

/** Código secreto do link: 32 bytes aleatórios em base64url (43 letras). */
export function newFeedToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Só este resumo vai para o banco; o código em si aparece uma vez na tela. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function feedUrl(supabaseUrl: string, token: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/calendar-feed?t=${encodeURIComponent(token)}`;
}

/** iPhone abre direto a assinatura com webcal://. */
export const webcalUrl = (url: string) => url.replace(/^https?:\/\//, "webcal://");

/** Google Agenda: abre a tela "Adicionar agenda" com o link já preenchido. */
export const googleCalendarAddUrl = (url: string) =>
  `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(url))}`;

/** Endereço do app guardado com o link (só origem http/https), para os lembretes abrirem a tela certa. */
export function appOrigin(origin: string | undefined): string | null {
  return origin && /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?$/.test(origin) ? origin : null;
}

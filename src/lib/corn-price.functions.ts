import { createServerFn } from "@tanstack/react-start";
import { CEPEA_WIDGET_URL, parseCepeaWidget, type CornQuote } from "@/lib/farm/corn-price";

// Public price only: no farm records, session or caller-supplied URL.
let cached: { quote: CornQuote; until: number } | null = null;
let pending: Promise<CornQuote | null> | null = null;

async function lookUp() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
  try {
    const response = await fetch(CEPEA_WIDGET_URL, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; corn-price-reader/1.0)" },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? parseCepeaWidget(await response.text(), today) : null;
  } catch {
    return null;
  }
}

export const getCornPrice = createServerFn({ method: "GET" }).handler(async () => {
  if (cached && cached.until > Date.now()) return { quote: cached.quote };
  pending ??= lookUp().finally(() => (pending = null));
  const quote = await pending;
  if (quote) cached = { quote, until: Date.now() + 3 * 60 * 60_000 };
  // Se o CEPEA não responder, vale o último preço que o servidor buscou (com a data dele).
  return { quote: quote ?? cached?.quote ?? null };
});

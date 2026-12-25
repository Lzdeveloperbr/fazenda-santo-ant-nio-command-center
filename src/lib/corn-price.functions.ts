import { createServerFn } from "@tanstack/react-start";
import {
  CEPEA_WIDGET_URL,
  NOTICIAS_URL,
  parseCepeaWidget,
  parseNoticiasAgricolas,
  type CornQuote,
} from "@/lib/farm/corn-price";

// Fonte oficial primeiro; a segunda só se a primeira não responder.
const SOURCES = [
  { url: CEPEA_WIDGET_URL, parse: parseCepeaWidget },
  { url: NOTICIAS_URL, parse: parseNoticiasAgricolas },
];

// Public price only: no farm records, session or caller-supplied URL.
let cached: { quote: CornQuote; until: number } | null = null;
let pending: Promise<CornQuote | null> | null = null;

async function lookUp() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
  for (const source of SOURCES) {
    try {
      const response = await fetch(source.url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; corn-price-reader/1.0)" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) continue;
      const quote = source.parse(await response.text(), today);
      if (quote) return quote;
    } catch {
      /* tenta a próxima fonte */
    }
  }
  return null;
}

export const getCornPrice = createServerFn({ method: "GET" }).handler(async () => {
  if (cached && cached.until > Date.now()) return { quote: cached.quote };
  pending ??= lookUp().finally(() => (pending = null));
  const quote = await pending;
  if (quote) cached = { quote, until: Date.now() + 3 * 60 * 60_000 };
  // Se as fontes falharem, vale o último preço que o servidor buscou (com a data dele).
  return { quote: quote ?? cached?.quote ?? null };
});

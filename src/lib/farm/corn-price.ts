/**
 * Preço do milho: indicador diário CEPEA/ESALQ (Campinas), em reais por saca de 60 kg.
 * Só leitura de páginas públicas; nada da granja é enviado.
 */
export type CornQuote = { price: number; date: string; source: string; url: string };

/** Texto visível de uma página ou do widget do CEPEA (um document.write de HTML). */
export function visibleText(src: string) {
  return src
    .replace(/\\(["'/])/g, "$1")
    .replace(/["']\s*\)\s*;?\s*document\.write(ln)?\s*\(\s*["']/g, "")
    .replace(/\\[nrt]/g, " ")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const DATE = String.raw`(\d{2})/(\d{2})/(\d{4})`;
const VALUE = String.raw`(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2,4})`;

const DAY = 86_400_000;

/** Barra leitura errada da página: preço fora do possível ou data velha/no futuro. */
function quote(m: string[], today: string, source: string, url: string): CornQuote | null {
  const [day, month, year, raw] = m as [string, string, string, string];
  const date = `${year}-${month}-${day}`;
  const price = Number(raw.replace(/\./g, "").replace(",", "."));
  const age = (Date.parse(today) - Date.parse(date)) / DAY;
  if (!(price >= 20 && price <= 300) || !(age >= -1 && age <= 30)) return null;
  return { price: Math.round(price * 100) / 100, date, source, url };
}

export const CEPEA_WIDGET_URL =
  "https://cepea.org.br/br/widgetproduto.js.php?id_indicador%5B%5D=77";
/** Página do indicador para a pessoa conferir (o endereço acima é o widget lido pelo app). */
export const CEPEA_PAGE_URL = "https://cepea.org.br/br/indicador/milho.aspx";
export const NOTICIAS_URL =
  "https://www.noticiasagricolas.com.br/cotacoes/milho/indicador-cepea-esalq-milho";

export function parseCepeaWidget(src: string, today: string) {
  const rows = visibleText(src).matchAll(new RegExp(`${DATE}(.{0,200}?)${VALUE}`, "g"));
  for (const r of rows) {
    if (!/milho/i.test(r[4]!)) continue;
    return quote([r[1]!, r[2]!, r[3]!, r[5]!], today, "CEPEA/ESALQ (Campinas)", CEPEA_PAGE_URL);
  }
  return null;
}

export function parseNoticiasAgricolas(html: string, today: string) {
  const text = visibleText(html);
  const start = text.search(/indicador[^.]{0,60}esalq/i);
  if (start < 0) return null;
  const r = new RegExp(`${DATE}\\s+${VALUE}`).exec(text.slice(start));
  if (!r) return null;
  return quote(r.slice(1), today, "CEPEA/ESALQ (Campinas), via Notícias Agrícolas", NOTICIAS_URL);
}

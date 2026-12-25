/**
 * Preço do milho: indicador diário CEPEA/ESALQ (Campinas), em reais por saca de 60 kg.
 * Lido do widget que o próprio CEPEA oferece para outros sites (dados CC BY-NC 4.0, com a
 * fonte citada na tela). Nada da granja é enviado.
 */
export type CornQuote = { price: number; date: string; source: string; url: string };

/** Endereço lido pelo app (o widget) e a página para a pessoa conferir. */
export const CEPEA_WIDGET_URL =
  "https://cepea.org.br/br/widgetproduto.js.php?id_indicador%5B%5D=77";
export const CEPEA_PAGE_URL = "https://cepea.org.br/br/indicador/milho.aspx";

/** Texto visível do widget (um document.write de HTML). */
function visibleText(src: string) {
  return src
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ");
}

const ROW = /(\d{2})\/(\d{2})\/(\d{4}) Milho\b.{0,60}?R\$ ?(\d{1,3}(?:\.\d{3})*,\d{2})/i;
const DAY = 86_400_000;

/** Lê a linha do milho. Devolve null se não achar ou se o preço ou a data não fizerem sentido. */
export function parseCepeaWidget(src: string, today: string): CornQuote | null {
  const row = ROW.exec(visibleText(src));
  if (!row) return null;
  const [day, month, year, raw] = row.slice(1) as [string, string, string, string];
  const date = `${year}-${month}-${day}`;
  const price = Number(raw.replace(/\./g, "").replace(",", "."));
  const age = (Date.parse(today) - Date.parse(date)) / DAY;
  if (!(price >= 20 && price <= 300) || !(age >= -1 && age <= 30)) return null;
  return { price, date, source: "CEPEA/ESALQ (Campinas)", url: CEPEA_PAGE_URL };
}

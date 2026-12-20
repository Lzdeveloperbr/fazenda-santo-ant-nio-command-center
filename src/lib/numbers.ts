/**
 * Valor em reais digitado do jeito brasileiro: "1.500,00", "1500,5", "1.500", "R$ 35,90".
 * Ponto seguido de grupos de 3 dígitos é separador de milhar ("1.500" = mil e quinhentos);
 * vírgula é a casa decimal. Também aceita "1500.50" (ponto decimal com 1 ou 2 casas).
 * Vazio → null; texto que não é número → NaN, para a tela avisar em vez de gravar outro valor.
 */
export function parseMoneyBR(raw: string | null | undefined): number | null {
  const s = String(raw ?? "")
    .replace(/R\$/i, "")
    .replace(/\s+/g, "");
  if (!s) return null;
  let plain: string;
  if (s.includes(",")) {
    // "1.500,00": pontos são milhar e só pode haver uma vírgula.
    if (!/^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+,\d+$/.test(s)) return NaN;
    plain = s.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s) && !/^-?0\./.test(s)) {
    plain = s.replace(/\./g, "");
  } else {
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    plain = s;
  }
  return Math.round(Number(plain) * 100) / 100;
}

/** Valor em reais para mostrar na confirmação: 1500 → "1.500,00". */
export const brMoney = (n: number) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

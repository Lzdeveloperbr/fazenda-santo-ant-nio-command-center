/**
 * CNPJ do fornecedor: confere os dígitos e busca os dados públicos na Receita pela BrasilAPI
 * (grátis, sem chave). Só busca quando a pessoa toca em "Buscar"; o CPF não tem consulta.
 * Aceita o CNPJ numérico e o alfanumérico (letras nas 12 primeiras posições, a partir de 2026).
 */

/** Tira pontos, barra, traço e espaços; letras em maiúsculas. */
export const cleanDocument = (value: string) => value.toUpperCase().replace(/[^0-9A-Z]/g, "");

const WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const charValue = (c: string) => c.charCodeAt(0) - 48;
function checkDigit(base: string): number {
  const weights = WEIGHTS.slice(WEIGHTS.length - base.length);
  const sum = [...base].reduce((acc, c, i) => acc + charValue(c) * weights[i]!, 0);
  const r = sum % 11;
  return r < 2 ? 0 : 11 - r;
}

export function isValidCnpj(value: string): boolean {
  const c = cleanDocument(value);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  const d1 = checkDigit(c.slice(0, 12));
  const d2 = checkDigit(c.slice(0, 12) + d1);
  return c.endsWith(`${d1}${d2}`);
}

export const looksLikeCpf = (value: string) => /^\d{11}$/.test(cleanDocument(value));

export function formatCnpj(value: string): string {
  const c = cleanDocument(value);
  if (c.length !== 14) return value.trim();
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
}

export function formatPhoneBR(value: string): string {
  const d = value.replace(/\D/g, "");
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  return value.trim();
}

export type CnpjInfo = {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  phone: string | null;
  email: string | null;
  activity: string | null;
  address: string | null;
  status: string | null;
  active: boolean;
};

type BrasilApiField =
  | "cnpj"
  | "razao_social"
  | "nome_fantasia"
  | "descricao_situacao_cadastral"
  | "cnae_fiscal_descricao"
  | "descricao_tipo_de_logradouro"
  | "logradouro"
  | "numero"
  | "complemento"
  | "bairro"
  | "municipio"
  | "uf"
  | "cep"
  | "ddd_telefone_1"
  | "ddd_telefone_2"
  | "email";

const str = (v: unknown) =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";

/** Lê a resposta da BrasilAPI sem confiar no formato: campo estranho vira vazio. */
export function parseCnpjResponse(json: unknown): CnpjInfo | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const r = json as Partial<Record<BrasilApiField, unknown>>;
  const legalName = str(r.razao_social);
  if (legalName.length < 2) return null;
  const cepDigits = str(r.cep).replace(/\D/g, "");
  const cep = cepDigits ? cepDigits.padStart(8, "0") : "";
  const street = [str(r.descricao_tipo_de_logradouro), str(r.logradouro)].filter(Boolean).join(" ");
  const number = str(r.numero);
  const extra = str(r.complemento);
  const city = [str(r.municipio), str(r.uf)].filter(Boolean).join("/");
  const address = [
    [street, number].filter(Boolean).join(", ") + (extra ? ` - ${extra}` : ""),
    str(r.bairro),
    city,
    cep ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : "",
  ]
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" · ");
  const phoneRaw = str(r.ddd_telefone_1) || str(r.ddd_telefone_2);
  const email = str(r.email).toLowerCase();
  const status = str(r.descricao_situacao_cadastral) || null;
  const tradeName = str(r.nome_fantasia);
  return {
    cnpj: cleanDocument(str(r.cnpj)),
    legalName,
    tradeName: tradeName && tradeName !== legalName ? tradeName : null,
    phone: phoneRaw.replace(/\D/g, "").length >= 10 ? formatPhoneBR(phoneRaw) : null,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    activity: str(r.cnae_fiscal_descricao) || null,
    address: address || null,
    status,
    active: status?.toUpperCase() === "ATIVA",
  };
}

/** Texto para Observações, dizendo de onde veio e quando. */
export function cnpjNotes(info: CnpjInfo, today: string): string {
  const [y, m, d] = today.split("-");
  return [
    `Dados da Receita (BrasilAPI) em ${d}/${m}/${y}:`,
    info.tradeName ? `Nome fantasia: ${info.tradeName}` : null,
    info.activity ? `Atividade: ${info.activity}` : null,
    info.address ? `Endereço: ${info.address}` : null,
    info.status ? `Situação: ${info.status}` : null,
  ]
    .filter((x): x is string => !!x)
    .join("\n");
}

export type CnpjLookup = { ok: true; info: CnpjInfo } | { ok: false; message: string };

export async function lookupCnpj(
  value: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CnpjLookup> {
  const cnpj = cleanDocument(value);
  if (!isValidCnpj(cnpj)) return { ok: false, message: "CNPJ inválido: confira os números." };
  try {
    const r = await fetchImpl(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      headers: { Accept: "application/json" },
      ...(typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(15_000) } : {}),
    });
    if (r.status === 404)
      return { ok: false, message: "CNPJ não encontrado na Receita. Confira os números." };
    if (r.status === 400)
      return {
        ok: false,
        message: "A consulta não aceitou este CNPJ. Confira os números ou preencha à mão.",
      };
    if (r.status === 429)
      return { ok: false, message: "Muitas consultas seguidas. Espere um minuto e tente de novo." };
    if (!r.ok)
      return { ok: false, message: "A consulta de CNPJ está fora do ar agora. Preencha à mão." };
    const info = parseCnpjResponse(await r.json());
    return info
      ? { ok: true, info }
      : { ok: false, message: "A consulta respondeu sem os dados esperados. Preencha à mão." };
  } catch {
    return { ok: false, message: "Sem conexão com a consulta de CNPJ agora. Preencha à mão." };
  }
}

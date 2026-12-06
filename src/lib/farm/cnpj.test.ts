import { describe, expect, it, vi } from "vitest";
import {
  cleanDocument,
  cnpjNotes,
  formatCnpj,
  formatPhoneBR,
  isValidCnpj,
  looksLikeCpf,
  lookupCnpj,
  parseCnpjResponse,
} from "./cnpj";

const sample = {
  cnpj: "00000000000191",
  razao_social: "BANCO DO BRASIL SA",
  nome_fantasia: "DIRECAO GERAL",
  descricao_situacao_cadastral: "ATIVA",
  cnae_fiscal_descricao: "Bancos múltiplos, com carteira comercial",
  descricao_tipo_de_logradouro: "",
  logradouro: "SAUN QUADRA 5 BLOCO B TORRE I, II, III",
  numero: "SN",
  complemento: "ANDAR T I SL S101",
  bairro: "ASA NORTE",
  municipio: "BRASILIA",
  uf: "DF",
  cep: "70040912",
  ddd_telefone_1: "6134939002",
  ddd_telefone_2: "",
  email: null,
};

describe("CNPJ do fornecedor", () => {
  it("confere os dígitos, inclusive o CNPJ com letras", () => {
    expect(isValidCnpj("00.000.000/0001-91")).toBe(true);
    expect(isValidCnpj("00.000.000/0001-92")).toBe(false);
    expect(isValidCnpj("11.111.111/1111-11")).toBe(false);
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true);
    expect(isValidCnpj("12.abc.345/01de-35")).toBe(true);
    expect(isValidCnpj("12.ABC.345/01DE-36")).toBe(false);
    expect(isValidCnpj("123")).toBe(false);
  });

  it("limpa e formata", () => {
    expect(cleanDocument(" 00.000.000/0001-91 ")).toBe("00000000000191");
    expect(formatCnpj("00000000000191")).toBe("00.000.000/0001-91");
    expect(formatCnpj("12abc34501de35")).toBe("12.ABC.345/01DE-35");
    expect(looksLikeCpf("123.456.789-09")).toBe(true);
    expect(formatPhoneBR("6134939002")).toBe("(61) 3493-9002");
    expect(formatPhoneBR("11987654321")).toBe("(11) 98765-4321");
    expect(formatPhoneBR("123")).toBe("123");
  });

  it("lê a resposta da BrasilAPI e monta as observações", () => {
    const info = parseCnpjResponse(sample)!;
    expect(info).toMatchObject({
      legalName: "BANCO DO BRASIL SA",
      tradeName: "DIRECAO GERAL",
      phone: "(61) 3493-9002",
      email: null,
      status: "ATIVA",
      active: true,
    });
    expect(info.address).toBe(
      "SAUN QUADRA 5 BLOCO B TORRE I, II, III, SN - ANDAR T I SL S101 · ASA NORTE · BRASILIA/DF · CEP 70040-912",
    );
    const notes = cnpjNotes(info, "2026-12-06");
    expect(notes.split("\n")[0]).toBe("Dados da Receita (BrasilAPI) em 06/12/2026:");
    expect(notes).toContain("Situação: ATIVA");
    expect(parseCnpjResponse({ ...sample, descricao_situacao_cadastral: "BAIXADA" })!.active).toBe(
      false,
    );
    expect(parseCnpjResponse({ ...sample, email: "Contato@Empresa.com.br " })!.email).toBe(
      "contato@empresa.com.br",
    );
    expect(parseCnpjResponse({ message: "não encontrado" })).toBeNull();
    expect(parseCnpjResponse(null)).toBeNull();
    expect(parseCnpjResponse([sample])).toBeNull();
  });

  it("busca só CNPJ válido e explica cada falha", async () => {
    const never = vi.fn();
    expect(await lookupCnpj("123", never as never)).toEqual({
      ok: false,
      message: "CNPJ inválido: confira os números.",
    });
    expect(never).not.toHaveBeenCalled();

    const ok = vi.fn().mockResolvedValue(new Response(JSON.stringify(sample), { status: 200 }));
    const found = await lookupCnpj("00.000.000/0001-91", ok as never);
    expect(found.ok).toBe(true);
    expect(String(ok.mock.calls[0]![0])).toBe(
      "https://brasilapi.com.br/api/cnpj/v1/00000000000191",
    );

    for (const [status, text] of [
      [404, "não encontrado"],
      [429, "Espere um minuto"],
      [500, "fora do ar"],
    ] as const) {
      const r = await lookupCnpj(
        "00000000000191",
        vi.fn().mockResolvedValue(new Response("{}", { status })) as never,
      );
      expect(r.ok).toBe(false);
      expect(!r.ok && r.message).toContain(text);
    }
    const offline = await lookupCnpj(
      "00000000000191",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) as never,
    );
    expect(!offline.ok && offline.message).toContain("Sem conexão");
  });
});

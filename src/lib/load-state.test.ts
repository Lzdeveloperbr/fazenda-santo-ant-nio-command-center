import { describe, expect, it } from "vitest";
import { loadFailed, shownNumber } from "./load-state";

describe("loadFailed", () => {
  it("só acusa falha quando a leitura deu erro e não há cópia dos dados", () => {
    expect(loadFailed({ isError: true, data: undefined })).toBe(true);
    // Erro ao atualizar, mas a cópia guardada no aparelho continua na tela.
    expect(loadFailed({ isError: true, data: [] })).toBe(false);
    expect(loadFailed({ isError: true, data: [{ id: "1" }] })).toBe(false);
    // Ainda carregando ou leitura desligada: não é falha.
    expect(loadFailed({ isError: false, data: undefined, fetchStatus: "fetching" })).toBe(false);
    expect(loadFailed({ isError: false, data: undefined, fetchStatus: "idle" })).toBe(false);
  });

  it("sem internet e sem cópia no aparelho também bloqueia a tela", () => {
    expect(loadFailed({ isError: false, data: undefined, fetchStatus: "paused" })).toBe(true);
    // Sem internet, mas com a cópia do aparelho: mostra a cópia.
    expect(loadFailed({ isError: false, data: [], fetchStatus: "paused" })).toBe(false);
  });

  it("tabela que ainda não existe no banco não bloqueia a tela", () => {
    const missing = { code: "42P01", message: 'relation "x" does not exist' };
    expect(loadFailed({ isError: true, data: undefined, error: missing })).toBe(false);
    const offline = { message: "TypeError: Failed to fetch" };
    expect(loadFailed({ isError: true, data: undefined, error: offline })).toBe(true);
  });

  it("basta uma leitura essencial falhar", () => {
    expect(loadFailed({ isError: false, data: [] }, { isError: true, data: undefined })).toBe(true);
    expect(loadFailed()).toBe(false);
  });
});

describe("shownNumber", () => {
  it("mostra reticências enquanto carrega e o número depois", () => {
    expect(shownNumber(true, 0)).toBe("…");
    expect(shownNumber(false, 0)).toBe(0);
    expect(shownNumber(false, 12)).toBe(12);
  });
});

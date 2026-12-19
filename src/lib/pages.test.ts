import { describe, expect, it } from "vitest";
import { PAGE_SIZE, readAll, readAllOrEmpty } from "./pages";

/** Servidor de mentira que, como o de verdade, nunca devolve mais de 1000 linhas por pedido. */
function server(total: number) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i + 1 }));
  const calls: [number, number][] = [];
  const page = (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + PAGE_SIZE);
    return Promise.resolve({ data: rows.slice(from, end), error: null });
  };
  return { page, calls };
}

describe("readAll", () => {
  it("lê todas as páginas quando há mais de 1000 linhas", async () => {
    const s = server(2500);
    const out = await readAll<{ id: number }>(s.page);
    expect(out).toHaveLength(2500);
    expect(out[0]!.id).toBe(1);
    expect(out[2499]!.id).toBe(2500);
    expect(s.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("para na primeira página quando cabe tudo nela", async () => {
    const s = server(40);
    expect(await readAll(s.page)).toHaveLength(40);
    expect(s.calls).toHaveLength(1);
  });

  it("número exato de 1000 pede mais uma página (vazia) para ter certeza", async () => {
    const s = server(1000);
    expect(await readAll(s.page)).toHaveLength(1000);
    expect(s.calls).toHaveLength(2);
  });

  it("respeita o máximo pedido pela tela", async () => {
    const s = server(7000);
    const out = await readAll(s.page, 2500);
    expect(out).toHaveLength(2500);
    expect(s.calls.at(-1)).toEqual([2000, 2499]);
  });

  it("erro do banco vira erro com o código preservado", async () => {
    const page = () =>
      Promise.resolve({ data: null, error: { message: "sem permissão", code: "42501" } });
    await expect(readAll(page)).rejects.toMatchObject({ message: "sem permissão", code: "42501" });
  });

  it("tabela que não existe vira lista vazia só no readAllOrEmpty", async () => {
    const page = () =>
      Promise.resolve({ data: null, error: { message: "relation does not exist", code: "42P01" } });
    expect(await readAllOrEmpty(page)).toEqual([]);
    await expect(readAll(page)).rejects.toMatchObject({ code: "42P01" });
  });
});

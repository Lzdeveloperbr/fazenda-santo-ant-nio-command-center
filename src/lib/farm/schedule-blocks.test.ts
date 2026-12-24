import { describe, expect, it } from "vitest";
import { groupByTitle } from "./schedule-blocks";

const item = (title: string, who: string, carriedFrom?: string, detail = "Referência") => ({
  title,
  who,
  carriedFrom,
  detail,
});

describe("groupByTitle", () => {
  it("um bloco por manejo, na ordem em que aparecem, contando o que ficou de antes", () => {
    const blocks = groupByTitle([
      item("Vacina pré-parto", "113", "2026-11-28"),
      item("Levar para a maternidade", "112", "2026-11-29"),
      item("Vacina pré-parto", "120"),
    ]);
    expect(blocks.map((b) => [b.title, b.items.map((i) => i.who), b.carried])).toEqual([
      ["Vacina pré-parto", ["113", "120"], 1],
      ["Levar para a maternidade", ["112"], 1],
    ]);
  });
  it("texto repetido aparece uma vez no bloco; textos diferentes ficam em cada linha", () => {
    expect(groupByTitle([item("Ferro", "101"), item("Ferro", "102")])[0]!.detail).toBe(
      "Referência",
    );
    expect(
      groupByTitle([
        item("Cobrir", "128", undefined, "Desmamada em 30/11"),
        item("Cobrir", "129", undefined, "Desmamada em 29/11"),
      ])[0]!.detail,
    ).toBeNull();
  });
});

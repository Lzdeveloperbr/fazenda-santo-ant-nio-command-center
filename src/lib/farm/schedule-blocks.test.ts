import { describe, expect, it } from "vitest";
import { groupByTitle } from "./schedule-blocks";

const item = (title: string, who: string, status: string, detail = "Referência") => ({
  title,
  who,
  status,
  detail,
});

describe("groupByTitle", () => {
  it("um bloco por manejo, na ordem em que aparecem, contando os atrasados", () => {
    const blocks = groupByTitle([
      item("Vacina pré-parto", "113", "atrasado"),
      item("Levar para a maternidade", "112", "atrasado"),
      item("Vacina pré-parto", "120", "hoje"),
    ]);
    expect(blocks.map((b) => [b.title, b.items.map((i) => i.who), b.late])).toEqual([
      ["Vacina pré-parto", ["113", "120"], 1],
      ["Levar para a maternidade", ["112"], 1],
    ]);
  });
  it("texto repetido aparece uma vez no bloco; textos diferentes ficam em cada linha", () => {
    expect(
      groupByTitle([item("Ferro", "101", "hoje"), item("Ferro", "102", "hoje")])[0]!.detail,
    ).toBe("Referência");
    expect(
      groupByTitle([
        item("Cobrir", "128", "hoje", "Desmamada em 30/11"),
        item("Cobrir", "129", "hoje", "Desmamada em 29/11"),
      ])[0]!.detail,
    ).toBeNull();
  });
});

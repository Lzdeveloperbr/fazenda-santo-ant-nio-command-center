import { describe, expect, it } from "vitest";
import { isEmptyDay, summarizeDay, summarizeRange, summaryMessage } from "./daily-summary";

const D = "2026-11-27";
const data = {
  breedings: [
    { sow_id: "a", breeding_date: D },
    { sow_id: "b", breeding_date: "2026-11-26" },
  ],
  litters: [
    {
      sow_id: "b",
      farrowing_date: D,
      born_alive: 12,
      stillborn: 1,
      mummified: 1,
      weaning_date: null,
      weaned: null,
    },
    {
      sow_id: "c",
      farrowing_date: "2026-11-01",
      born_alive: 10,
      stillborn: 0,
      mummified: 0,
      weaning_date: D,
      weaned: 9,
    },
  ],
  litterEvents: [
    { event_type: "morte", event_date: D, quantity: 2 },
    { event_type: "entrada", event_date: D, quantity: 1 },
  ],
  sowEvents: [{ sow_id: "a", event_type: "observacao", event_date: D }],
  diagnoses: [
    { diagnosis_date: D, result: "positivo" },
    { diagnosis_date: D, result: "negativo" },
  ],
  tasks: [
    { title: "Vacinar", status: "concluida", due_date: D, completed_at: `${D}T15:00:00` },
    { title: "Limpar", status: "pendente", due_date: "2026-11-20", completed_at: null },
    { title: "Futuro", status: "pendente", due_date: "2026-12-20", completed_at: null },
  ],
};

describe("resumo do dia", () => {
  it("conta só o que foi registrado no dia", () => {
    const s = summarizeDay(D, data, (id) => id.toUpperCase());
    expect(s.breedings).toEqual(["A"]);
    expect(s.farrowings).toEqual([{ sow: "B", alive: 12, dead: 2 }]);
    expect(s.weanings).toEqual([{ sow: "C", weaned: 9 }]);
    expect(s.pigletDeaths).toBe(2);
    expect(s.diagnoses).toEqual({ positive: 1, negative: 1 });
    expect(s.tasksDone).toEqual(["Vacinar"]);
    expect(s.tasksOpen).toEqual(["Limpar"]);
    expect(isEmptyDay(s)).toBe(false);
  });
  it("soma as mortes lançadas no geral naquele dia", () => {
    const general = [
      { death_date: D, quantity: 3 },
      { death_date: "2020-01-01", quantity: 5 },
    ];
    expect(summarizeDay(D, { ...data, general }, (x) => x).pigletDeaths).toBe(5);
  });
  it("dia sem registros", () => {
    expect(isEmptyDay(summarizeDay("2020-01-01", data, (x) => x))).toBe(true);
  });
});

describe("resumo no WhatsApp", () => {
  const tag = (id: string) => ({ a: "101", b: "102", c: "103" })[id] ?? "?";
  const label = (t: string) => (t === "observacao" ? "Observação" : t);
  const message = (over: Partial<Parameters<typeof summaryMessage>[0]>) =>
    summaryMessage({
      period: "dia",
      when: "27/11/2026",
      summary: summarizeDay(D, data, tag),
      farmName: "Fazenda X",
      eventLabel: label,
      ...over,
    });

  it("conta o que foi registrado, com os números das porcas", () => {
    const text = message({});
    expect(text.split("\n").slice(0, 3)).toEqual(["*Resumo do dia* — Fazenda X", "27/11/2026", ""]);
    expect(text).toContain("• Partos: 1 (102: 12 vivos e 2 mortos ao nascer)");
    expect(text).toContain("• Coberturas: 1 (matrizes 101)");
    expect(text).toContain("• Desmames: 1 (103: 9 leitões)");
    expect(text).toContain("• Mortes de leitões: 2");
    expect(text).toContain("• Diagnósticos de gestação: 1 positivo(s), 1 negativo(s)");
    expect(text).toContain("• Ocorrências: 101: Observação");
    expect(text).not.toContain("Nenhum manejo");
    const one = message({
      summary: { ...summarizeDay(D, data, tag), weanings: [{ sow: "104", weaned: 1 }] },
    });
    expect(one).toContain("104: 1 leitão)");
  });

  it("sem nada diz que não houve registro, sem linhas zeradas; milho conta como registro", () => {
    const empty = summarizeDay("2027-01-01", { ...data, tasks: [] }, tag);
    expect(message({ when: "01/01/2027", summary: empty })).toBe(
      "*Resumo do dia* — Fazenda X\n01/01/2027\n\nNenhum manejo registrado neste dia.",
    );
    expect(message({ period: "semana", summary: empty, corn: "900 kg (15 sacas)" })).toBe(
      "*Resumo da semana* — Fazenda X\n27/11/2026\n\n• Milho usado na fábrica: 900 kg (15 sacas)",
    );
  });

  it("semana soma os dias, com as pontas", () => {
    const week = summarizeRange("2026-11-23", "2026-11-29", data, tag);
    expect(week.breedings).toEqual(["101", "102"]);
    expect(week.farrowings).toHaveLength(1);
    expect(week.pigletDeaths).toBe(2);
    expect(summarizeRange("2026-11-28", "2026-12-04", data, tag).breedings).toEqual([]);
    expect(message({ period: "semana", summary: week })).toContain("*Resumo da semana*");
  });
});

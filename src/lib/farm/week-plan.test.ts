import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AgendaItem } from "./agenda";
import type { AutoItem } from "./auto-schedule";
import { buildWeekPlan, compactWho, planCounts, planMessage, weekRange } from "./week-plan";
import { weekPlanPdfDoc } from "./week-plan-pdf";

// Sexta-feira, 25/12/2026 (Natal).
const TODAY = "2026-12-25";

const auto = (
  p: Partial<AutoItem> & Pick<AutoItem, "id" | "date" | "title" | "who">,
): AutoItem => ({
  detail: "",
  href: "/gestacao",
  status: "hoje",
  ...p,
});
const ag = (p: Partial<AgendaItem> & Pick<AgendaItem, "id" | "date" | "kind" | "title">) =>
  ({ done: false, estimated: false, href: "/tarefas", ...p }) as AgendaItem;

function plan(over: Partial<Parameters<typeof buildWeekPlan>[0]> = {}) {
  const [from, to] = weekRange(TODAY, "7dias");
  return buildWeekPlan({
    today: TODAY,
    from,
    to,
    calendar: [],
    agenda: [],
    protocols: [],
    litters: [],
    weaningPlans: [],
    weaningAge: 21,
    sowTag: (id) => id,
    withBills: false,
    ...over,
  });
}

describe("intervalo da semana", () => {
  it("próximos 7 dias começam hoje", () => {
    expect(weekRange(TODAY, "7dias")).toEqual(["2026-12-25", "2026-12-31"]);
  });
  it("semana que vem vai de segunda a domingo", () => {
    expect(weekRange(TODAY, "proxima")).toEqual(["2026-12-28", "2027-01-03"]);
    expect(weekRange("2026-12-28", "proxima")).toEqual(["2027-01-04", "2027-01-10"]); // segunda
    expect(weekRange("2026-12-27", "proxima")).toEqual(["2026-12-28", "2027-01-03"]); // domingo
  });
});

describe("programação da semana", () => {
  it("junta o mesmo manejo num dia, com cada porca e o que passou de antes", () => {
    const days = plan({
      calendar: [
        auto({
          id: "1",
          date: TODAY,
          title: "Aplicar ferro nos leitões",
          who: "Leitegada da 45",
          carriedFrom: "2026-12-23",
          action: { type: "litter", litterId: "l", sowId: "s", kind: "ferro", name: "Ferro" },
        }),
        auto({
          id: "2",
          date: TODAY,
          title: "Aplicar ferro nos leitões",
          who: "Leitegada da 9",
          action: { type: "litter", litterId: "m", sowId: "t", kind: "ferro", name: "Ferro" },
        }),
        auto({
          id: "3",
          date: "2026-12-28",
          title: "Parto previsto",
          who: "Matriz 12",
          shortcut: { fluxo: "parto", ciclo: "c" },
        }),
        auto({ id: "4", date: "2027-01-01", title: "Fora da semana", who: "Matriz 1" }),
      ],
    });
    expect(days.map((d) => d.date)).toHaveLength(7);
    expect(days[0]!.holiday?.name).toBe("Natal");
    expect(days[0]!.tasks).toHaveLength(1);
    expect(days[0]!.tasks[0]).toMatchObject({
      group: "leitoes",
      title: "Aplicar ferro nos leitões",
    });
    expect(days[0]!.tasks[0]!.who).toEqual([
      { label: "Leitegada da 9" },
      { label: "Leitegada da 45", since: "2026-12-23" },
    ]);
    expect(days[3]!.tasks[0]!.group).toBe("parto");
    expect(JSON.stringify(days)).not.toContain("Fora da semana");
  });

  it("desmame na quinta, data marcada manda e o que passou vai para a próxima quinta", () => {
    const litter = (id: string, sow: string, farrowing: string) => ({
      id,
      sow_id: sow,
      farrowing_date: farrowing,
      status: "maternidade",
    });
    const days = plan({
      litters: [
        litter("a", "12", "2026-12-05"), // 26/12 faz 21 dias: quinta 31/12
        litter("b", "45", "2026-11-20"), // era 17/12: passa para quinta 31/12
        litter("c", "7", "2026-12-10"), // data marcada para 29/12
        { ...litter("d", "3", "2026-11-01"), status: "desmamada" },
      ],
      weaningPlans: [{ litter_id: "c", weaning_date: "2026-12-29" }],
      // A agenda repete o desmame previsto; a tarefa criada no parto também.
      agenda: [
        ag({ id: "dp-a", date: "2026-12-31", kind: "desmame", title: "Desmame previsto · 12" }),
        ag({ id: "tk-1", date: "2026-12-31", kind: "tarefa", title: "Desmame previsto · 12" }),
      ],
      // O calendário também traz o desmame: não pode duplicar.
      calendar: [
        auto({
          id: "a-desmame",
          date: "2026-12-31",
          title: "Desmame (quinta-feira)",
          who: "Leitegada da 12",
          shortcut: { fluxo: "desmame", leitegada: "a" },
        }),
      ],
    });
    const thursday = days.find((d) => d.date === "2026-12-31")!;
    expect(thursday.tasks).toHaveLength(1);
    expect(thursday.tasks[0]!.who).toEqual([
      { label: "Matriz 12", note: "26 dias" },
      { label: "Matriz 45", note: "41 dias", since: "2026-12-17" },
    ]);
    expect(days.find((d) => d.date === "2026-12-29")!.tasks[0]!.who).toEqual([
      { label: "Matriz 7", note: "19 dias, data marcada" },
    ]);
    expect(planCounts(days)).toEqual([expect.objectContaining({ id: "desmame", count: 3 })]);
  });

  it("da agenda entram tarefas e saúde; contas só quando pedidas; o que o calendário já tem não", () => {
    const agenda = [
      ag({
        id: "tk-9",
        date: TODAY,
        kind: "tarefa",
        title: "Limpar a caixa d'água",
        detail: "Geral",
        carriedFrom: "2026-12-20",
      }),
      ag({ id: "md-1", date: "2026-12-26", kind: "tratamento", title: "Fim do tratamento: X · 4" }),
      ag({ id: "fn-1", date: "2026-12-26", kind: "conta", title: "A pagar: Ração" }),
      ag({ id: "vc-1", date: "2026-12-26", kind: "vacina", title: "Vacina · 2ª dose" }),
      ag({ id: "pt-1", date: "2026-12-26", kind: "parto", title: "Parto previsto · 4" }),
      ag({ id: "pc-p1-c-2026-12-27", date: "2026-12-27", kind: "protocolo", title: "Coberto" }),
      ag({ id: "pc-p2-b-2026-12-27", date: "2026-12-27", kind: "protocolo", title: "Do lote 3" }),
      ag({ id: "hv-1", date: "2026-12-27", kind: "revisao", title: "Feita", done: true }),
    ];
    const protocols = [
      { id: "p1", target: "matriz", kind: "vacina", anchor: "cobertura" },
      { id: "p2", target: "lote", kind: "vacina", anchor: "entrada_lote" },
    ];
    const days = plan({ agenda, protocols });
    const titles = days.flatMap((d) => d.tasks.map((t) => t.title));
    expect(titles).toEqual(["Limpar a caixa d'água", "Fim do tratamento: X · 4", "Do lote 3"]);
    expect(days[0]!.tasks[0]).toMatchObject({ since: "2026-12-20", detail: "Geral", who: [] });
    expect(plan({ agenda, protocols, withBills: true })[1]!.tasks.map((t) => t.title)).toContain(
      "A pagar: Ração",
    );
  });

  it("junta os nomes repetidos na mensagem", () => {
    expect(
      compactWho([
        { label: "Matriz 12" },
        { label: "Matriz 45", since: "2026-12-22" },
        { label: "Leitegada da 7" },
      ]),
    ).toBe("matrizes 12, 45 (era 22/12); leitegada da 7");
  });

  it("monta a mensagem do WhatsApp dia a dia", () => {
    const days = plan({
      calendar: [auto({ id: "1", date: TODAY, title: "Parto previsto", who: "Matriz 12" })],
    });
    const text = planMessage({ farmName: "Fazenda Teste", days });
    expect(text).toContain("*Programação da semana* — Fazenda Teste\n25/12 a 31/12");
    expect(text).toContain("*Sexta-feira, 25/12* (Natal)\n• Parto previsto: matriz 12");
    expect(text).toContain("*Quinta-feira, 31/12*\nNada programado");
  });

  it("gera o PDF com todos os dias", async () => {
    const days = plan({
      calendar: Array.from({ length: 40 }, (_, i) =>
        auto({
          id: String(i),
          date: TODAY,
          title: "Aplicar ferro nos leitões",
          detail: "Ferro injetável do dia 1 ao 3 de vida.",
          who: `Leitegada da ${100 + i}`,
          ...(i % 3 === 0 ? { carriedFrom: "2026-12-22" } : {}),
        }),
      ),
      agenda: [ag({ id: "tk", date: "2026-12-29", kind: "tarefa", title: "Pintar a baia 2" })],
    });
    const doc = await weekPlanPdfDoc({
      farmName: "Fazenda Santo Antônio",
      days,
      generatedAt: "25/12/2026 às 08:00",
      author: "Teste",
    });
    const out = doc.output("arraybuffer");
    expect(out.byteLength).toBeGreaterThan(3000);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const dir = process.env["REPORT_PDF_OUT"];
    if (dir) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "semana.pdf"), Buffer.from(out));
    }
  });
});

import { describe, expect, it } from "vitest";
import { recordedDoseItems } from "../../../supabase/functions/_shared/recorded-doses.ts";
import { loadFarmSchedule } from "../../../supabase/functions/_shared/farm-schedule.ts";
import type { AutoItem } from "../../../supabase/functions/_shared/auto-schedule.ts";

const day = "2026-12-14";
const sows = [
  { id: "s1", ear_tag: "101", status: "gestante", archived_at: null },
  { id: "s2", ear_tag: "102", status: "descartada", archived_at: null },
  { id: "s3", ear_tag: "105", status: "lactante", archived_at: null },
];
const litters = [{ id: "l1", sow_id: "s3", status: "maternidade" }];
const rec = (o: Partial<Parameters<typeof recordedDoseItems>[0][number]>) => ({
  sow_id: "s1",
  litter_id: null,
  animal_scope: "matriz",
  vaccine_name: "SUISENG",
  vaccination_date: "2026-11-23",
  next_due_date: "2026-12-14",
  notes: "Dose: 1ª dose · próxima: 2ª dose",
  ...o,
});
const opts = { day, ahead: 0, back: 30, sows, litters };

describe("próximas doses anotadas no resumo e na agenda", () => {
  it("a 2ª dose anotada na 1ª aparece no dia", () => {
    const [item, ...rest] = recordedDoseItems([rec({})], [], opts);
    expect(rest).toHaveLength(0);
    expect(item).toMatchObject({
      date: "2026-12-14",
      title: "SUISENG · 2ª dose",
      who: "Matriz 101",
      status: "hoje",
      href: "/vacinas",
    });
    expect(item?.detail).toContain("23/11/2026");
  });

  it("vale só a última aplicação: depois da 2ª dose o lembrete some", () => {
    const items = recordedDoseItems(
      [
        rec({}),
        rec({ vaccine_name: "Suiseng", vaccination_date: "2026-12-14", next_due_date: null }),
      ],
      [],
      opts,
    );
    expect(items).toHaveLength(0);
  });

  it("não repete o que o calendário automático já lembra, nem porca fora do plantel", () => {
    const auto: AutoItem[] = [
      {
        id: "a1",
        date: day,
        title: "SUISENG",
        detail: "",
        who: "Matriz 101",
        href: "/vacinas",
        status: "hoje",
        action: { type: "sow_vaccine", sowId: "s1", name: "Suiseng®" },
      },
    ];
    expect(recordedDoseItems([rec({})], auto, opts)).toHaveLength(0);
    expect(recordedDoseItems([rec({ sow_id: "s2" })], [], opts)).toHaveLength(0);
  });

  it("fora da janela não entra; atrasada até 30 dias entra como atrasada", () => {
    expect(recordedDoseItems([rec({ next_due_date: "2026-12-15" })], [], opts)).toHaveLength(0);
    expect(recordedDoseItems([rec({ next_due_date: "2026-11-10" })], [], opts)).toHaveLength(0);
    const [late] = recordedDoseItems([rec({ next_due_date: "2026-12-01" })], [], opts);
    expect(late?.status).toBe("atrasado");
  });

  it("leitegada mostra a porca e leva para a maternidade", () => {
    const [item] = recordedDoseItems(
      [
        rec({
          sow_id: null,
          litter_id: "l1",
          animal_scope: "leitegada",
          vaccine_name: "Circovírus",
          notes: null,
        }),
      ],
      [],
      opts,
    );
    expect(item).toMatchObject({
      who: "Leitegada da 105",
      title: "Circovírus · próxima dose",
      href: "/maternidade",
    });
  });
});

/**
 * Banco de mentira: guarda o que foi pedido e devolve as linhas de cada tabela.
 * Como o servidor de verdade, nunca entrega mais de 1000 linhas por pedido.
 */
function fakeDb(tables: Record<string, unknown[]>) {
  const calls: { table: string; select: string; eq: [string, unknown][] }[] = [];
  return {
    calls,
    from(table: string) {
      const call = { table, select: "", eq: [] as [string, unknown][] };
      calls.push(call);
      const rows = tables[table] ?? [];
      const result = { data: rows.slice(0, 1000), error: null };
      const q = {
        range: (from: number, to: number) =>
          Promise.resolve({
            data: rows.slice(from, Math.min(to + 1, from + 1000)),
            error: null,
          }),
        select(c: string) {
          call.select = c;
          return q;
        },
        eq(c: string, v: unknown) {
          call.eq.push([c, v]);
          return q;
        },
        is: () => q,
        gte: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: () => Promise.resolve({ data: {}, error: null }),
        then: (ok: (r: typeof result) => unknown) => Promise.resolve(result).then(ok),
      };
      return q;
    },
  };
}

describe("calendário do WhatsApp e da agenda com as doses anotadas", () => {
  it("junta a dose anotada aos manejos e filtra pela granja", async () => {
    const db = fakeDb({
      sows: sows.map((s) => ({ ...s, category: "matriz", birth_date: null, weight_kg: null })),
      vaccination_records: [rec({})],
    });
    const { items } = await loadFarmSchedule(db, "farm-1", day, 0, 30);
    expect(items.map((i) => `${i.title} — ${i.who}`)).toContain("SUISENG · 2ª dose — Matriz 101");
    const vac = db.calls.find((c) => c.table === "vaccination_records");
    expect(vac?.select).toContain("next_due_date");
    expect(vac?.eq).toContainEqual(["farm_id", "farm-1"]);
    expect(db.calls.every((c) => c.eq.some(([k, v]) => k === "farm_id" && v === "farm-1"))).toBe(
      true,
    );
  });

  it("granja com mais de 1000 matrizes: lê todas as páginas e não perde a porca", async () => {
    const many = Array.from({ length: 1200 }, (_, i) => ({
      id: `m${i + 1}`,
      ear_tag: String(i + 1),
      status: "gestante",
      archived_at: null,
      category: "matriz",
      birth_date: null,
      weight_kg: null,
    }));
    const db = fakeDb({ sows: many, vaccination_records: [rec({ sow_id: "m1150" })] });
    const { items, tag } = await loadFarmSchedule(db, "farm-1", day, 0, 30);
    expect(tag("m1150")).toBe("1150");
    expect(items.map((i) => `${i.title} — ${i.who}`)).toContain("SUISENG · 2ª dose — Matriz 1150");
    expect(db.calls.filter((c) => c.table === "sows")).toHaveLength(2);
  });
});

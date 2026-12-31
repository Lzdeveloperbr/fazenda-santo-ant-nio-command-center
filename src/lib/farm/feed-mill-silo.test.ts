import { describe, expect, it } from "vitest";
import {
  activeEntries,
  farmPrice,
  millDays,
  millEntry,
  millRecord,
  type MillEntry,
} from "./feed-mill";
import { averageUse, purchases, sacasToBuy, siloStatus } from "./feed-mill-silo";

const TODAY = "2026-12-25";
let n = 0;
/** Grava como o app grava e lê de volta. */
const entry = (e: Parameters<typeof millRecord>[0]): MillEntry => {
  const r = millRecord(e);
  return millEntry({ id: `r${++n}`, monitoring_date: r.monitoring_date, notes: r.notes })!;
};
const use = (date: string, kg: number) =>
  entry({ date, at: `${date}T17:00:00Z`, kg: { gestacao: kg } });
const count = (date: string, kg: number, at = `${date}T18:00:00Z`, before = false) =>
  entry({ date, at, silo: { kg, before } });
const arrive = (date: string, kg: number, at = `${date}T10:00:00Z`, price?: number) =>
  entry({ date, at, arrival: { kg, ...(price ? { price } : {}) } });
const sheet = (list: MillEntry[]) => millDays(activeEntries(list));

describe("chegada e contagem gravadas e lidas", () => {
  it("guarda tudo e não muda a folha nem o preço sem pedir", () => {
    const a = arrive("2026-12-20", 12_000, undefined, 64.5);
    expect(a.arrival).toEqual({ kg: 12_000, price: 64.5 });
    expect(a.price).toBeUndefined();
    expect(farmPrice([a])).toBeNull();
    expect(millDays([a]).size).toBe(0);
    expect(count("2026-12-20", 0).silo).toEqual({ kg: 0 });
    expect(count("2026-12-20", 5, undefined, true).silo).toEqual({ kg: 5, before: true });
    // Chegada com preço "usar nas estimativas".
    const b = entry({
      date: TODAY,
      at: `${TODAY}T10:00:00Z`,
      arrival: { kg: 600, price: 70 },
      price: 70,
    });
    expect(farmPrice([b])).toEqual({ price: 70, date: TODAY });
  });

  it("apagar tira a chegada, a contagem e o preço dela", () => {
    const b = entry({
      date: TODAY,
      at: `${TODAY}T10:00:00Z`,
      arrival: { kg: 600, price: 70 },
      price: 70,
    });
    const undo = entry({ date: TODAY, at: `${TODAY}T11:00:00Z`, cancels: b.id });
    expect(activeEntries([b, undo])).toEqual([undo]);
    expect(farmPrice(activeEntries([b, undo]))).toBeNull();
    expect(siloStatus([b, undo], new Map(), TODAY).moves).toEqual([]);
  });

  it("recusa números impossíveis", () => {
    const bad = millEntry({
      id: "x",
      monitoring_date: TODAY,
      notes: JSON.stringify({ v: 1, em: "", chegada: { kg: -5 }, silo: { kg: "muito" } }),
    })!;
    expect(bad.arrival).toBeUndefined();
    expect(bad.silo).toBeUndefined();
  });
});

describe("quanto tem no silo", () => {
  it("contagem mais chegadas menos o uso depois dela", () => {
    const list = [
      use("2026-12-19", 300), // antes da contagem
      use("2026-12-20", 300), // no dia, antes de contar (já descontado)
      count("2026-12-20", 5_000),
      arrive("2026-12-18", 9_999), // chegou antes: já contado
      arrive("2026-12-22", 1_000),
      use("2026-12-21", 400),
      use("2026-12-23", 600),
    ];
    const s = siloStatus(list, sheet(list), TODAY);
    expect(s).toMatchObject({ arrivedSince: 1_000, usedSince: 1_000, balance: 5_000 });
    expect(s.count?.date).toBe("2026-12-20");
  });

  it("no dia da contagem: o que chegou depois entra; contagem antes da ração desconta o dia", () => {
    const list = [
      count("2026-12-24", 2_000, "2026-12-24T07:00:00Z", true),
      use("2026-12-24", 300),
      arrive("2026-12-24", 6_000, "2026-12-24T09:00:00Z"),
    ];
    expect(siloStatus(list, sheet(list), TODAY).balance).toBe(2_000 + 6_000 - 300);
    const counted = [
      count("2026-12-24", 8_000, "2026-12-24T18:00:00Z"),
      entry({
        date: "2026-12-24",
        at: "2026-12-24T19:00:00Z",
        arrival: { kg: 6_000, counted: true },
      }),
    ];
    expect(siloStatus(counted, sheet(counted), TODAY).balance).toBe(8_000);
  });

  it("vale a última contagem (corrigir é só contar de novo)", () => {
    const list = [
      count("2026-12-20", 5_000),
      count("2026-12-22", 100, "2026-12-22T18:00:00Z"),
      count("2026-12-22", 900, "2026-12-22T18:05:00Z"),
    ];
    expect(siloStatus(list, sheet(list), TODAY).balance).toBe(900);
  });

  it("sem contagem não inventa saldo", () => {
    const list = [arrive("2026-12-20", 5_000)];
    expect(siloStatus(list, sheet(list), TODAY)).toMatchObject({ balance: null, daysLeft: null });
  });
});

describe("para quantos dias dá", () => {
  const daily = (from: number, to: number, kg: number) =>
    Array.from({ length: to - from + 1 }, (_, i) =>
      use(`2026-12-${String(from + i).padStart(2, "0")}`, kg),
    );

  it("média por dia de calendário, sem punir o dia de hoje ainda sem anotação", () => {
    const list = [...daily(11, 24, 500), count("2026-12-24", 3_000)];
    const s = siloStatus(list, sheet(list), TODAY);
    expect(s.avgPerDay).toBe(500);
    expect(s.daysLeft).toBe(6);
  });

  it("fabricando dia sim, dia não, a média é por dia", () => {
    const list = daily(11, 24, 500).filter((_, i) => i % 2 === 0);
    expect(averageUse(sheet(list), TODAY)).toBe(250); // 7 dias de 500 kg em 14
  });

  it("usa só as últimas 4 semanas", () => {
    const list = [use("2026-10-01", 9_000), ...daily(1, 24, 100)];
    expect(averageUse(sheet(list), TODAY)).toBe(Math.round((100 * 24 * 100) / 28) / 100);
  });

  it("com poucos dias ou parado há mais de uma semana, não calcula", () => {
    expect(averageUse(sheet(daily(21, 24, 500)), TODAY)).toBeNull();
    expect(averageUse(sheet(daily(1, 15, 500)), TODAY)).toBeNull();
    expect(averageUse(new Map(), TODAY)).toBeNull();
  });
});

describe("compras do período", () => {
  it("soma quilos, gasto e preço médio; sem preço fica de fora do gasto", () => {
    const list = [
      arrive("2026-12-02", 6_000, undefined, 60),
      arrive("2026-12-10", 3_000, undefined, 72),
      arrive("2026-12-15", 600),
      arrive("2026-11-30", 999, undefined, 10),
    ];
    const s = siloStatus(list, sheet(list), TODAY);
    expect(purchases(s.moves, "2026-12-01", "2026-12-31")).toMatchObject({
      kg: 9_600,
      value: 6_000 + 3_600,
      avgSaca: 64,
      unpricedKg: 600,
    });
  });
});

describe("quanto comprar para 30 dias", () => {
  // 200 kg por dia nas últimas semanas.
  const daily = Array.from({ length: 14 }, (_, i) =>
    use(`2026-12-${String(11 + i).padStart(2, "0")}`, 200),
  );
  const status = (list: MillEntry[]) => siloStatus(list, sheet(list), TODAY);

  it("desconta o que tem no silo e arredonda para saca inteira", () => {
    // 30 × 200 = 6.000 kg; no silo, 1.000 → faltam 5.000 kg = 83,3 → 84 sacas.
    expect(sacasToBuy(status([...daily, count(TODAY, 1000, `${TODAY}T08:00:00Z`)]))).toBe(84);
    // Faltando exatamente 10 sacas, não arredonda para 11.
    expect(sacasToBuy(status([...daily, count(TODAY, 5400)]))).toBe(10);
  });

  it("0 quando o que tem já cobre; sem contagem ou sem uso, não arrisca", () => {
    expect(sacasToBuy(status([...daily, count(TODAY, 9000)]))).toBe(0);
    expect(sacasToBuy(status(daily))).toBeNull();
    expect(sacasToBuy(status([count(TODAY, 1000)]))).toBeNull();
  });
});

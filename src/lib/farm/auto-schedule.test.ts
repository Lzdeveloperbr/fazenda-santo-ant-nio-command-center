import { describe, expect, it } from "vitest";
import {
  autoSchedule,
  CARRY_DAYS,
  carriedDate,
  carryOver,
  cycleTimeline,
  isMaternityPen,
  isWeaningTitle,
} from "./auto-schedule";

const tag = () => "10";
describe("calendário automático", () => {
  it("cobertura 01/08 → maternidade 18/11 e parto 23/11", () => {
    const t = cycleTimeline("2026-08-01");
    expect(t.find((s) => s.key === "mat")?.date).toBe("2026-11-18");
    expect(t.find((s) => s.key === "parto")?.date).toBe("2026-11-23");
  });
  it("ferro no 3º dia após o parto", () => {
    const items = autoSchedule(
      [],
      [{ id: "l", sow_id: "s", farrowing_date: "2026-11-27", status: "maternidade" }],
      tag,
      "2026-11-30",
    );
    expect(items.find((i) => i.id === "l-ferro")).toMatchObject({
      date: "2026-11-30",
      status: "hoje",
    });
  });
  it("não pede diagnóstico já feito", () => {
    const c = {
      id: "c",
      sow_id: "s",
      breeding_date: "2026-11-01",
      cycle_status: "ativo",
      pregnancy_check: "positivo",
      heat_check: "nao_apresentou",
    };
    expect(autoSchedule([c], [], tag, "2026-11-30").some((i) => i.id === "c-diag")).toBe(false);
  });
});

describe("calendário automático: protocolo do veterinário e o que já foi feito", () => {
  const proto = (o: Record<string, unknown>) => ({
    id: "p",
    name: "Ferro injetável",
    product: null,
    kind: "ferro",
    target: "leitegada",
    anchor: "nascimento",
    offset_days: 2,
    active: true,
    validated_at: "2026-11-01",
    ...o,
  });
  const lit = { id: "l", sow_id: "s", farrowing_date: "2026-11-27", status: "maternidade" };
  it("protocolo validado troca a data de referência", () => {
    const items = autoSchedule([], [lit], tag, "2026-11-30", 14, 7, { protocols: [proto({})] });
    expect(items.some((i) => i.id === "l-ferro")).toBe(false);
    expect(items.find((i) => i.id === "l-pp")).toMatchObject({
      date: "2026-11-29",
      status: "atrasado",
    });
  });
  it("protocolo sem validação não vale", () => {
    const items = autoSchedule([], [lit], tag, "2026-11-30", 14, 7, {
      protocols: [proto({ validated_at: null })],
    });
    expect(items.some((i) => i.id === "l-ferro")).toBe(true);
  });
  it("some depois de registrado", () => {
    const items = autoSchedule([], [lit], tag, "2026-11-30", 14, 7, {
      protocols: [proto({})],
      litterMeds: [
        { litter_id: "l", product_name: "ferro injetável", administration_start: "2026-11-29" },
      ],
    });
    expect(items.some((i) => i.id === "l-pp")).toBe(false);
    const ref = autoSchedule([], [lit], tag, "2026-11-30", 14, 7, {
      piglets: [{ litter_id: "l", status: "ativo", iron_date: "2026-11-29" }],
    });
    expect(ref.some((i) => i.id === "l-ferro")).toBe(false);
  });
  it("vacina pré-parto da porca: referência 21 dias antes, some com vacina registrada no fim da gestação", () => {
    const c = {
      id: "c",
      sow_id: "s",
      breeding_date: "2026-09-01",
      cycle_status: "ativo",
      pregnancy_check: "positivo",
      heat_check: "nao_apresentou",
    };
    const a = autoSchedule([c], [], tag, "2026-12-02", 14, 7);
    expect(a.find((i) => i.id === "c-vac")).toMatchObject({
      date: "2026-12-03",
      action: { type: "sow_vaccine" },
    });
    const b = autoSchedule([c], [], tag, "2026-12-02", 14, 7, {
      sowVaccines: [{ sow_id: "s", vaccine_name: "Qualquer", vaccination_date: "2026-11-30" }],
    });
    expect(b.some((i) => i.id === "c-vac")).toBe(false);
  });
  it("gestação configurada muda o parto previsto", () => {
    expect(cycleTimeline("2026-08-01", 115).find((s) => s.key === "parto")?.date).toBe(
      "2026-11-24",
    );
  });
});

describe("ferro registrado com outro nome (Ferron)", () => {
  it("some do calendário mesmo com protocolo de nome diferente", () => {
    const lit = { id: "l", sow_id: "s", farrowing_date: "2026-11-27", status: "maternidade" };
    const proto = {
      id: "p",
      name: "Ferro injetável nos leitões",
      product: null,
      kind: "ferro",
      target: "leitegada",
      anchor: "nascimento",
      offset_days: 3,
      active: true,
      validated_at: "2026-11-01",
    };
    const meds = [{ litter_id: "l", product_name: "Ferron", administration_start: "2026-12-02" }];
    expect(
      autoSchedule([], [lit], tag, "2026-12-02", 14, 7, {
        protocols: [proto],
        litterMeds: meds,
      }).some((i) => i.id === "l-pp"),
    ).toBe(false);
    expect(
      autoSchedule([], [lit], tag, "2026-12-02", 14, 7, { litterMeds: meds }).some(
        (i) => i.id === "l-ferro",
      ),
    ).toBe(false);
  });
});

describe("castração no calendário", () => {
  const lit = [{ id: "l", sow_id: "s", farrowing_date: "2026-11-27", status: "maternidade" }];
  const castra = (opts = {}) =>
    autoSchedule([], lit, tag, "2026-12-02", 14, 7, opts).find((i) => i.id === "l-castra");
  it("tem botão Feito no 5º dia", () => {
    expect(castra()).toMatchObject({ status: "hoje", action: { kind: "castracao" } });
  });
  it("some com os machos castrados ou anotação na leitegada", () => {
    const p = (castration_date: string | null) => ({
      litter_id: "l",
      status: "ativo",
      iron_date: null,
      sex: "macho",
      castration_date,
    });
    expect(castra({ piglets: [p("2026-12-01"), p("2026-12-01")] })).toBeUndefined();
    expect(castra({ piglets: [p("2026-12-01"), p(null)] })).toBeDefined();
    expect(
      castra({
        litterMeds: [
          {
            litter_id: "l",
            product_name: "Castração dos machos",
            administration_start: "2026-12-01",
          },
        ],
      }),
    ).toBeUndefined();
  });
});

describe("cio pós-desmame", () => {
  const weaned = {
    id: "l",
    sow_id: "s",
    farrowing_date: "2026-11-05",
    status: "desmamada",
    weaning_date: "2026-11-26",
  };
  const cio = (cycles: Parameters<typeof autoSchedule>[0] = [], opts = {}) =>
    autoSchedule(cycles, [weaned], tag, "2026-12-02", 14, 7, opts).find((i) => i.id === "wl-cio");
  it("lembra 4 dias depois do desmame e continua até cobrir", () => {
    expect(cio()).toMatchObject({ date: "2026-11-30", status: "atrasado", href: "/gestacao" });
  });
  it("some com a cobertura registrada", () => {
    const c = {
      id: "c",
      sow_id: "s",
      breeding_date: "2026-12-01",
      cycle_status: "ativo",
      pregnancy_check: "pendente",
      heat_check: "pendente",
    };
    expect(cio([c])).toBeUndefined();
  });
  it("não lembra de porca descartada ou arquivada", () => {
    expect(cio([], { sows: [{ id: "s", status: "descartada" }] })).toBeUndefined();
    expect(cio([], { sows: [] })).toBeUndefined();
    expect(cio([], { sows: [{ id: "s", status: "vazia" }] })).toBeDefined();
  });
});

describe("leitoa na idade da 1ª cobertura", () => {
  const g = (o: Record<string, unknown> = {}) => ({
    id: "g1",
    status: "vazia",
    category: "leitoa",
    birth_date: "2026-05-10",
    weight_kg: 140,
    ...o,
  });
  const find = (sow: ReturnType<typeof g>, cycles: Parameters<typeof autoSchedule>[0] = []) =>
    autoSchedule(cycles, [], tag, "2026-12-02", 14, 7, { sows: [sow] }).find(
      (i) => i.id === "gg1-leitoa",
    );
  it("aparece aos 210 dias com o último peso", () => {
    expect(find(g())).toMatchObject({ date: "2026-12-06", status: "proximo" });
    expect(find(g())?.detail).toContain("140 kg");
  });
  it("não aparece sem nascimento, para matriz ou depois da 1ª cobertura", () => {
    expect(find(g({ birth_date: null }))).toBeUndefined();
    expect(find(g({ category: "matriz" }))).toBeUndefined();
    const c = {
      id: "c",
      sow_id: "g1",
      breeding_date: "2026-11-30",
      cycle_status: "ativo",
      pregnancy_check: "pendente",
      heat_check: "pendente",
    };
    expect(find(g(), [c])).toBeUndefined();
  });
});

describe("atalhos do calendário", () => {
  it("diagnóstico pendente leva o ciclo; parto e desmame levam o atalho", () => {
    const c = {
      id: "c",
      sow_id: "s",
      breeding_date: "2026-11-01",
      cycle_status: "ativo",
      pregnancy_check: "pendente",
      heat_check: "nao_apresentou",
    };
    const diag = autoSchedule([c], [], tag, "2026-11-29").find((i) => i.id === "c-diag");
    expect(diag?.diagnose).toEqual({ breedingId: "c", sowId: "s", breedingDate: "2026-11-01" });
    const parto = autoSchedule([{ ...c, breeding_date: "2026-08-11" }], [], tag, "2026-12-02").find(
      (i) => i.id === "c-parto",
    );
    expect(parto).toMatchObject({ shortcut: { fluxo: "parto", ciclo: "c" } });
    expect(parto?.diagnose).toBeUndefined();
    const cio = autoSchedule(
      [{ ...c, heat_check: "pendente", breeding_date: "2026-11-14" }],
      [],
      tag,
      "2026-12-02",
    ).find((i) => i.id === "c-cio");
    expect(cio?.heat).toEqual({ breedingId: "c", sowId: "s", breedingDate: "2026-11-14" });
  });
});

describe("levar para a maternidade", () => {
  const c = {
    id: "c",
    sow_id: "s",
    breeding_date: "2026-08-11",
    cycle_status: "ativo",
    pregnancy_check: "positivo",
    heat_check: "nao_apresentou",
  };
  const mat = (opts = {}) =>
    autoSchedule([c], [], tag, "2026-12-02", 14, 7, opts).find((i) => i.id === "c-mat");
  it("tem o botão Levar e some com a porca numa baia da maternidade", () => {
    expect(mat()?.move).toEqual({ sowId: "s" });
    expect(
      mat({ sows: [{ id: "s", status: "gestante", pen_id: "m1" }], maternityPens: ["m1"] }),
    ).toBeUndefined();
    expect(
      mat({ sows: [{ id: "s", status: "gestante", pen_id: "g1" }], maternityPens: ["m1"] }),
    ).toBeDefined();
  });
  it("reconhece o setor pelo nome", () => {
    expect(isMaternityPen({ sector: "Sala de Maternidade 2" })).toBe(true);
    expect(isMaternityPen({ sector: "Gestação" })).toBe(false);
  });
});

describe("vermífugo e vacina pré-parto de referência", () => {
  const c = {
    id: "c",
    sow_id: "s",
    breeding_date: "2026-08-20",
    cycle_status: "ativo",
    pregnancy_check: "positivo",
    heat_check: "nao_apresentou",
  };
  const get = (id: string, opts = {}) =>
    autoSchedule([c], [], tag, "2026-12-02", 14, 7, opts).find((i) => i.id === id);
  it("vermífugo 10 dias antes do parto com Feito; some com o registrado", () => {
    expect(get("c-verm")).toMatchObject({
      date: "2026-12-02",
      action: { type: "sow_med", name: "Vermífugo" },
    });
    const sowMeds = [{ sow_id: "s", product_name: "Ivomec", administration_start: "2026-11-30" }];
    expect(get("c-verm", { sowMeds })).toBeUndefined();
  });
  it("vacina pré-parto segue a gestação configurada", () => {
    expect(get("c-vac", { gestationDays: 118 })?.date).toBe("2026-11-25");
  });
});

describe("o que não foi feito passa para o dia seguinte", () => {
  // Parto na sexta 04/12; ferro no 3º dia (07/12); desmame na quinta 31/12 (27 dias).
  const lit = { id: "l", sow_id: "s", farrowing_date: "2026-12-04", status: "maternidade" };
  const on = (today: string) =>
    carryOver(autoSchedule([], [lit], tag, today, 14, CARRY_DAYS), today);
  const ferro = (today: string) => on(today).find((i) => i.id === "l-ferro");

  it("no dia seguinte aparece como de hoje, com a data em que era para ter sido feito", () => {
    expect(ferro("2026-12-07")).toMatchObject({ date: "2026-12-07", status: "hoje" });
    expect(ferro("2026-12-07")?.carriedFrom).toBeUndefined();
    for (const today of ["2026-12-08", "2026-12-25"])
      expect(ferro(today)).toMatchObject({
        date: today,
        status: "hoje",
        carriedFrom: "2026-12-07",
      });
  });
  it("sai da lista depois de 30 dias sem registro", () => {
    expect(ferro("2027-01-07")).toBeUndefined();
  });
  it("desmame não feito vai para a quinta seguinte, não para o dia seguinte", () => {
    const wean = (today: string) => on(today).find((i) => i.id === "l-desmame");
    expect(wean("2026-12-31")).toMatchObject({ date: "2026-12-31", status: "hoje" });
    expect(wean("2027-01-01")).toMatchObject({
      date: "2027-01-07",
      status: "proximo",
      carriedFrom: "2026-12-31",
    });
    expect(wean("2027-01-07")).toMatchObject({ date: "2027-01-07", status: "hoje" });
    expect(wean("2027-01-08")?.date).toBe("2027-01-14");
  });
  it("mostra primeiro o que ficou há mais tempo", () => {
    const list = on("2026-12-10").filter((i) => i.status === "hoje");
    expect(list.map((i) => i.carriedFrom)).toEqual(["2026-12-07", "2026-12-09"]);
  });
  it("vale para tarefas de desmame pelo título", () => {
    expect(isWeaningTitle("Desmame previsto · 123")).toBe(true);
    expect(isWeaningTitle("Desmamar a 123")).toBe(true);
    expect(isWeaningTitle("Lavar baia após o desmame")).toBe(false);
    expect(carriedDate("2026-12-31", "2027-01-01", true)).toBe("2027-01-07");
    expect(carriedDate("2026-12-31", "2027-01-01")).toBe("2027-01-01");
    expect(carriedDate("2027-01-09", "2027-01-01")).toBe("2027-01-09");
  });
  it("não pede observar o cio depois do diagnóstico", () => {
    const c = {
      id: "c",
      sow_id: "s",
      breeding_date: "2026-11-01",
      cycle_status: "ativo",
      pregnancy_check: "positivo",
      heat_check: "pendente",
    };
    expect(autoSchedule([c], [], tag, "2026-12-02", 14, CARRY_DAYS).map((i) => i.id)).not.toContain(
      "c-cio",
    );
  });
});

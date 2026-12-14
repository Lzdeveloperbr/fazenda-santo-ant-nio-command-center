import { describe, expect, it } from "vitest";
import { autoSchedule, type AutoItem } from "./auto-schedule";
import { suisengSchedule, suisengSteps } from "./suiseng";
import {
  dueDoses,
  planDose,
  readDoseNote,
  stripDoseNote,
  vaccineSeries,
  withDoseNote,
  withDueDoses,
  type DoseRecord,
} from "./vaccine-doses";

const proto = (o: Record<string, unknown> = {}) => ({
  id: "p1",
  name: "Coli 1ª dose",
  product: "Vacina E",
  kind: "vacina",
  target: "matriz",
  anchor: "parto",
  offset_days: -42,
  repeat_every_days: null as number | null,
  active: true,
  validated_at: "2026-11-01" as string | null,
  ...o,
});
const coli = [proto(), proto({ id: "p2", name: "Coli 2ª dose", offset_days: -21 })];
// Cobertura 03/10/2026, parto previsto 25/01/2027 (114 dias).
const cycle = { start: "2026-10-03", cover: "2026-10-03", farrowing: "2027-01-25", pregnant: true };

describe("esquema de doses pelo protocolo", () => {
  it("junta as doses do mesmo produto em ordem e prefere as validadas", () => {
    const [s] = vaccineSeries(
      [...coli, proto({ id: "p3", name: "Coli rascunho", validated_at: null, offset_days: -60 })],
      "matriz",
    );
    expect(s?.name).toBe("Vacina E");
    expect(s?.doses.map((d) => d.proto.id)).toEqual(["p1", "p2"]);
    expect(s?.validated).toBe(true);
    expect(s?.names.has("coli rascunho")).toBe(true);
  });

  it("1ª dose no dia certo: a 2ª fica 21 dias depois", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "Vacina E",
      applied: "2026-12-14",
      prior: [],
      cycle,
      protocols: coli,
    });
    expect(p).toMatchObject({
      label: "1ª dose",
      next: { label: "2ª dose", date: "2027-01-04" },
      source: "protocolo",
    });
    expect(p.basis).toContain("21 dias depois da 1ª dose");
    expect(p.options).toEqual(["1ª dose", "2ª dose", "Reforço"]);
  });

  it("1ª dose atrasada empurra a 2ª (intervalo); adiantada espera o dia do protocolo", () => {
    const late = planDose({
      target: "matriz",
      vaccine: "Coli 1ª dose",
      applied: "2026-12-21",
      prior: [],
      cycle,
      protocols: coli,
    });
    expect(late.next?.date).toBe("2027-01-11");
    const early = planDose({
      target: "matriz",
      vaccine: "Vacina E",
      applied: "2026-12-06",
      prior: [],
      cycle,
      protocols: coli,
    });
    expect(early.next?.date).toBe("2027-01-04");
    expect(early.basis).toContain("21 dias antes do parto");
  });

  it("2ª dose do ciclo: a próxima é no próximo ciclo; aplicação de outro ciclo não conta", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "Vacina E",
      applied: "2027-01-04",
      prior: [{ date: "2026-12-14" }, { date: "2026-05-01" }],
      cycle,
      protocols: coli,
    });
    expect(p.label).toBe("2ª dose");
    expect(p.next).toBeNull();
    expect(p.basis).toContain("próximo ciclo");
  });

  it("reforço a cada X dias quando o protocolo repete", () => {
    const yearly = [
      proto({
        name: "Influenza",
        product: null,
        anchor: "entrada_lote",
        offset_days: 0,
        repeat_every_days: 180,
      }),
    ];
    const first = planDose({
      target: "matriz",
      vaccine: "influenza",
      applied: "2026-12-14",
      prior: [],
      protocols: yearly,
    });
    expect(first).toMatchObject({
      label: "1ª dose",
      next: { label: "Reforço", date: "2027-06-12" },
    });
    const again = planDose({
      target: "matriz",
      vaccine: "Influenza",
      applied: "2027-06-12",
      prior: [{ date: "2026-12-14" }],
      protocols: yearly,
    });
    expect(again).toMatchObject({
      label: "Reforço",
      next: { label: "Reforço", date: "2027-12-09" },
    });
  });

  it("protocolo sem validação ainda calcula, mas avisa", () => {
    const p = planDose({
      target: "leitegada",
      vaccine: "Myco",
      applied: "2026-12-14",
      prior: [],
      cycle: { start: "2026-12-07", cover: null, farrowing: "2026-12-07" },
      protocols: [
        proto({
          id: "a",
          name: "Myco",
          product: null,
          target: "leitegada",
          anchor: "nascimento",
          offset_days: 7,
          validated_at: null,
        }),
        proto({
          id: "b",
          name: "Myco",
          product: null,
          target: "leitegada",
          anchor: "nascimento",
          offset_days: 21,
          validated_at: null,
        }),
      ],
    });
    expect(p).toMatchObject({
      label: "1ª dose",
      next: { label: "2ª dose", date: "2026-12-28" },
      source: "protocolo_pendente",
    });
    expect(p.warn).toContain("não validado");
  });

  it("a pessoa pode escolher a dose e a conta acompanha", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "Vacina E",
      applied: "2026-12-14",
      prior: [],
      cycle,
      protocols: coli,
      chosen: "2ª dose",
    });
    expect(p).toMatchObject({ label: "2ª dose", next: null });
  });
});

describe("SUISENG pela bula", () => {
  it("1ª dose na gestação: 2ª no maior entre 21 dias depois e 21 dias antes do parto", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "Suiseng",
      applied: "2026-12-14",
      prior: [],
      cycle,
      protocols: [],
    });
    expect(p).toMatchObject({
      label: "1ª dose",
      next: { label: "2ª dose", date: "2027-01-04" },
      source: "bula",
    });
    const late = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2026-12-20",
      prior: [],
      cycle,
      protocols: [],
    });
    expect(late.next?.date).toBe("2027-01-10");
  });

  it("2ª dose fecha o esquema inicial; série anterior comprovada vira reforço", () => {
    const second = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2027-01-04",
      prior: [{ date: "2026-12-14" }],
      cycle,
      protocols: [],
    });
    expect(second).toMatchObject({ label: "2ª dose", next: null });
    const booster = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2027-01-04",
      prior: [{ date: "2026-05-01" }, { date: "2026-05-22" }],
      cycle,
      protocols: [],
    });
    expect(booster).toMatchObject({ label: "Reforço", next: null });
  });

  it("sem data da cobertura: 2ª dose 21 dias depois da 1ª, sem aviso", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2026-12-14",
      prior: [],
      protocols: [],
    });
    expect(p.next).toEqual({ label: "2ª dose", date: "2027-01-04" });
    expect(p.warn).toBeNull();
    expect(p.basis).toContain("bula");
    const second = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2027-01-04",
      prior: [{ date: "2026-12-14" }],
      protocols: [],
    });
    expect(second).toMatchObject({ label: "2ª dose", next: null, warn: null });
  });

  it("sem data da cobertura: o reforço repete o intervalo que a granja escreveu", () => {
    const history = [
      {
        sow_id: "s9",
        litter_id: null,
        animal_scope: "matriz",
        vaccine_name: "Suiseng",
        vaccination_date: "2026-06-01",
        next_due_date: "2026-10-29",
        notes: "Dose: 2ª dose · próxima: Reforço",
      },
    ];
    const p = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2027-01-04",
      prior: [{ date: "2026-12-14" }],
      protocols: [],
      history,
    });
    expect(p).toMatchObject({
      label: "2ª dose",
      next: { label: "Reforço", date: "2027-06-03" },
      source: "historico",
      warn: null,
    });
  });

  it("parto previsto já chegou: 21 dias depois, com aviso do parto", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2027-01-25",
      prior: [],
      cycle,
      protocols: [],
    });
    expect(p.next?.date).toBe("2027-02-15");
    expect(p.warn).toContain("já chegou");
  });

  it("1ª dose muito perto do parto: avisa que a 2ª cai depois do parto", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2027-01-15",
      prior: [],
      cycle,
      protocols: [],
    });
    expect(p.next?.date).toBe("2027-02-05");
    expect(p.warn).toContain("depois do parto previsto");
  });

  it("validado pelo veterinário, o protocolo manda no lugar da bula", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "SUISENG",
      applied: "2026-12-14",
      prior: [],
      cycle,
      protocols: [proto({ product: "SUISENG", offset_days: -21, repeat_every_days: null })],
    });
    expect(p.source).toBe("protocolo");
  });

  it("a data da 2ª dose anotada na 1ª vale no cronograma e intervalo curto pede revisão", () => {
    const s = suisengSteps("2026-10-03", "2027-01-25", [
      { date: "2026-12-14", next: "2027-01-06" },
    ]);
    expect(s.steps[1]?.date).toBe("2027-01-06");
    expect(s.review).toBe(false);
    const short = suisengSteps("2026-10-03", "2027-01-25", [
      { date: "2026-12-14", next: "2026-12-30" },
    ]);
    expect(short.review).toBe(true);
    // Aplicada na data anotada (antes da bula) conta.
    const done = suisengSteps("2026-10-03", "2027-01-25", [
      { date: "2026-12-14", next: "2026-12-30" },
      { date: "2026-12-30" },
    ]);
    expect(done.steps[1]?.applied).toBe("2026-12-30");
  });
});

describe("mesmo intervalo da última vez (sem protocolo)", () => {
  const hist: DoseRecord[] = [
    {
      sow_id: "x",
      litter_id: null,
      animal_scope: "matriz",
      vaccine_name: "Parvovirose",
      vaccination_date: "2026-11-01",
      next_due_date: "2026-11-29",
      notes: "Dose: 1ª dose · próxima: 2ª dose\nlote 3",
    },
    {
      sow_id: "y",
      litter_id: null,
      animal_scope: "matriz",
      vaccine_name: "parvovirose",
      vaccination_date: "2026-11-10",
      next_due_date: "2027-05-09",
      notes: null,
    },
  ];
  it("repete o intervalo anotado para a mesma dose", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "Parvovirose ",
      applied: "2026-12-14",
      prior: [],
      protocols: [],
      history: hist,
    });
    expect(p).toMatchObject({
      label: "1ª dose",
      next: { label: "2ª dose", date: "2027-01-11" },
      source: "historico",
    });
  });
  it("sem anotação da mesma dose, deixa em branco (não chuta)", () => {
    const p = planDose({
      target: "matriz",
      vaccine: "Parvovirose",
      applied: "2026-12-14",
      prior: [{ date: "2026-11-15", notes: "Dose: 1ª dose · próxima: 2ª dose" }],
      protocols: [],
      history: hist,
    });
    expect(p).toMatchObject({ label: "2ª dose", next: null, source: "nenhuma" });
  });
});

describe("anotação da dose na observação", () => {
  it("põe, lê, troca e tira a linha da dose", () => {
    const n = withDoseNote("lote 22", "1ª dose", "2ª dose");
    expect(n).toBe("Dose: 1ª dose · próxima: 2ª dose\nlote 22");
    expect(readDoseNote(n)).toEqual({ label: "1ª dose", next: "2ª dose" });
    expect(withDoseNote(n, "2ª dose")).toBe("Dose: 2ª dose\nlote 22");
    expect(stripDoseNote(n)).toBe("lote 22");
    expect(readDoseNote("Vacinei hoje")).toBeNull();
    expect(withDoseNote(null, null)).toBeNull();
  });
});

describe("lista única de doses pendentes", () => {
  const today = "2026-12-14";
  const sows = [
    { id: "s1", ear_tag: "12", status: "gestante" },
    { id: "s2", ear_tag: "15", status: "vazia" },
    { id: "s3", ear_tag: "20", status: "descartada" },
  ];
  const cycles = [
    {
      id: "c1",
      sow_id: "s1",
      breeding_date: "2026-10-03",
      expected_farrowing: "2027-01-25",
      cycle_status: "ativo",
      pregnancy_check: "positivo",
    },
  ];
  const rec = (o: Partial<DoseRecord>): DoseRecord => ({
    id: Math.random().toString(36).slice(2),
    sow_id: "s2",
    litter_id: null,
    animal_scope: "matriz",
    vaccine_name: "Parvovirose",
    vaccination_date: "2026-11-16",
    next_due_date: "2026-12-14",
    notes: "Dose: 1ª dose · próxima: 2ª dose",
    ...o,
  });
  const suiseng = (records: DoseRecord[]) => suisengSchedule(sows, cycles, records, [], today);
  const reference: AutoItem = {
    id: "c1-vac",
    date: "2027-01-04",
    title: "Vacina pré-parto",
    detail: "Referência: cerca de 21 dias antes do parto.",
    who: "Matriz 12",
    href: "/gestacao",
    status: "proximo",
    action: { type: "sow_vaccine", sowId: "s1", name: "Vacina pré-parto" },
  };

  it("junta SUISENG e a próxima dose anotada, sem a referência repetida", () => {
    const records = [rec({})];
    const list = dueDoses({
      today,
      sows,
      cycles,
      litters: [],
      records,
      protocols: [],
      auto: [reference],
      suiseng: suiseng(records),
    });
    expect(list.map((d) => [d.who, d.title, d.date, d.status])).toEqual([
      ["Matriz 12", "SUISENG · 1ª dose", "2026-12-14", "hoje"],
      ["Matriz 15", "Parvovirose · 2ª dose", "2026-12-14", "hoje"],
    ]);
    expect(list[0]?.action).toMatchObject({
      dose: "1ª dose",
      next: { label: "2ª dose", date: "2027-01-04" },
    });
    expect(list[1]).toMatchObject({
      source: "anotada",
      basis: "Data anotada na aplicação de 16/11/2026 (1ª dose).",
    });
  });

  it("aplicação mais nova sem próxima dose encerra o lembrete; porca descartada não aparece", () => {
    const records = [
      rec({}),
      rec({ vaccination_date: "2026-12-10", next_due_date: null, notes: "Dose: 2ª dose" }),
      rec({ sow_id: "s3" }),
    ];
    const list = dueDoses({
      today,
      sows,
      cycles,
      litters: [],
      records,
      protocols: [],
      auto: [],
      suiseng: [],
    });
    expect(list).toEqual([]);
  });

  it("SUISENG anotado não aparece duas vezes", () => {
    const records = [
      rec({
        sow_id: "s1",
        vaccine_name: "SUISENG",
        vaccination_date: "2026-12-14",
        next_due_date: "2027-01-06",
      }),
    ];
    const list = dueDoses({
      today: "2026-12-15",
      sows,
      cycles,
      litters: [],
      records,
      protocols: [],
      auto: [],
      suiseng: suisengSchedule(sows, cycles, records, [], "2026-12-15"),
    });
    expect(list.map((d) => [d.title, d.date])).toEqual([["SUISENG · 2ª dose", "2027-01-06"]]);
  });

  it("vacina de grupo vai para a sanidade", () => {
    const list = dueDoses({
      today,
      sows,
      cycles,
      litters: [],
      records: [
        rec({
          sow_id: null,
          animal_scope: "grupo",
          target_group: "Creche",
          vaccine_name: "Circovírus",
          notes: null,
        }),
      ],
      protocols: [],
      auto: [],
      suiseng: [],
    });
    expect(list[0]).toMatchObject({
      who: "Creche",
      title: "Circovírus · Próxima dose",
      href: "/sanidade",
    });
  });

  it("na tela, as vacinas do calendário viram a lista única dentro da janela", () => {
    const items: AutoItem[] = [
      reference,
      {
        id: "c1-diag",
        date: today,
        title: "Diagnóstico",
        detail: "",
        who: "Matriz 12",
        href: "/gestacao",
        status: "hoje",
      },
    ];
    const records = [
      rec({}),
      rec({ sow_id: "s2", vaccine_name: "Rinite", next_due_date: "2027-03-01" }),
    ];
    const doses = dueDoses({
      today,
      sows,
      cycles,
      litters: [],
      records,
      protocols: [],
      auto: items,
      suiseng: suiseng(records),
    });
    const merged = withDueDoses(items, doses, today, 14, 30);
    expect(merged.map((i) => i.title)).toEqual([
      "Diagnóstico",
      "SUISENG · 1ª dose",
      "Parvovirose · 2ª dose",
    ]);
  });
});

describe("calendário automático com esquema de doses", () => {
  const tag = () => "12";
  const lit = { id: "l", sow_id: "s", farrowing_date: "2026-12-01", status: "maternidade" };
  const myco = [
    proto({
      id: "m1",
      name: "Myco",
      product: "Myco X",
      target: "leitegada",
      anchor: "nascimento",
      offset_days: 7,
    }),
    proto({
      id: "m2",
      name: "Myco reforço",
      product: "Myco X",
      target: "leitegada",
      anchor: "nascimento",
      offset_days: 21,
    }),
  ];
  it("mostra uma dose por vez e a 2ª depois da 1ª registrada", () => {
    const before = autoSchedule([], [lit], tag, "2026-12-08", 14, 7, { protocols: myco });
    const vac = before.filter((i) => i.action?.type === "litter" && i.action.kind === "vacina");
    expect(vac.map((i) => [i.title, i.date])).toEqual([["Myco X · 1ª dose", "2026-12-08"]]);
    expect(vac[0]?.action).toMatchObject({
      dose: "1ª dose",
      next: { label: "2ª dose", date: "2026-12-22" },
    });
    const after = autoSchedule([], [lit], tag, "2026-12-10", 14, 7, {
      protocols: myco,
      litterVaccines: [{ litter_id: "l", vaccine_name: "Myco", vaccination_date: "2026-12-10" }],
    });
    const v2 = after.filter((i) => i.action?.type === "litter" && i.action.kind === "vacina");
    expect(v2.map((i) => [i.title, i.date])).toEqual([["Myco X · 2ª dose", "2026-12-24"]]);
  });
  it("a próxima dose anotada na aplicação manda na data", () => {
    const items = autoSchedule([], [lit], tag, "2026-12-10", 14, 7, {
      protocols: myco,
      litterVaccines: [
        {
          litter_id: "l",
          vaccine_name: "Myco X",
          vaccination_date: "2026-12-08",
          next_due_date: "2026-12-20",
        },
      ],
    });
    expect(items.find((i) => i.title === "Myco X · 2ª dose")?.date).toBe("2026-12-20");
  });
  it("esquema completo some da lista", () => {
    const items = autoSchedule([], [lit], tag, "2026-12-23", 14, 7, {
      protocols: myco,
      litterVaccines: [
        { litter_id: "l", vaccine_name: "Myco X", vaccination_date: "2026-12-08" },
        { litter_id: "l", vaccine_name: "Myco X", vaccination_date: "2026-12-22" },
      ],
    });
    expect(items.some((i) => i.title.startsWith("Myco X"))).toBe(false);
  });
});

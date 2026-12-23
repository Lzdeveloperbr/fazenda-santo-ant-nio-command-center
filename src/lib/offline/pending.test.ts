import { describe, expect, it } from "vitest";
import {
  addPending,
  applyPendingCycles,
  applyPendingLitterEvents,
  applyPendingPigletDeaths,
  applyPendingUpdates,
  asVaccine,
  farrowingOnlyIf,
  hasUnmarked,
  pendingCycleOps,
  pendingRows,
  pigletMark,
} from "./pending";
import type { QueuedOp } from "./queue";

const op = (over: Partial<QueuedOp>): QueuedOp => ({
  id: "x",
  kind: "insert",
  table: "vaccination_records",
  payload: { id: "x" },
  label: "x",
  userId: "u1",
  createdAt: "2026-01-05T10:00:00Z",
  attempts: 0,
  status: "pendente",
  ...over,
});

describe("o que ainda está só no aparelho", () => {
  it("conta inclusões aguardando ou recém-enviadas, nunca as recusadas", () => {
    expect(
      pendingRows([
        op({ payload: { id: "a" } }),
        op({ payload: { id: "b" }, status: "enviado" }),
        op({ payload: { id: "c" }, status: "erro" }),
        op({ kind: "update", payload: { id: "d" } }),
      ]).map((p) => p["id"]),
    ).toEqual(["a", "b"]);
  });
  it("não repete o que o servidor já trouxe", () => {
    const server = [{ id: "a" }];
    expect(addPending(server, [{ id: "a" }])).toBe(server);
    expect(addPending(server, [{ id: "a" }, { id: "b" }])).toEqual([{ id: "a" }, { id: "b" }]);
  });
  it("completa as colunas da vacina guardada", () => {
    expect(
      asVaccine({ id: "a", vaccine_name: "PCV", vaccination_date: "2026-01-05" }),
    ).toMatchObject({ litter_id: null, sow_id: null, next_due_date: null, vaccine_name: "PCV" });
  });
  it("marca os leitões como o servidor faria (ativos, da leitegada, ainda sem a data)", () => {
    const mark = pigletMark("l1", "castration_date", "2026-01-07", "castra", "macho");
    const pigs = [
      { litter_id: "l1", status: "ativo", sex: "macho", castration_date: null },
      { litter_id: "l1", status: "ativo", sex: "femea", castration_date: null },
      { litter_id: "l1", status: "morto", sex: "macho", castration_date: null },
      { litter_id: "l2", status: "ativo", sex: "macho", castration_date: null },
      { litter_id: "l1", status: "ativo", sex: "macho", castration_date: "2026-01-01" },
    ];
    const queued = op({ ...mark, kind: "update", payload: mark.payload });
    expect(applyPendingUpdates(pigs, [queued]).map((p) => p.castration_date)).toEqual([
      "2026-01-07",
      null,
      null,
      null,
      "2026-01-01",
    ]);
    expect(hasUnmarked(pigs, mark)).toBe(true);
    expect(hasUnmarked(applyPendingUpdates(pigs, [queued]), mark)).toBe(false);
    expect(hasUnmarked(undefined, mark)).toBe(true);
  });
});

describe("ciclos com o que foi lançado sem internet", () => {
  const cycle = (id: string, sow: string, date: string) => ({
    id,
    sow_id: sow,
    breeding_date: date,
    cycle_status: "ativo",
    pregnancy_check: "pendente",
    heat_check: "pendente",
  });
  const cycles = [cycle("novo", "s1", "2026-02-10"), cycle("velho", "s1", "2026-01-01")];
  const diag = (result: string, breeding = "velho") =>
    op({
      table: "pregnancy_diagnoses",
      payload: {
        id: "d",
        breeding_id: breeding,
        sow_id: "s1",
        diagnosis_date: "2026-02-01",
        result,
      },
    });
  const heat = (date: string, status: QueuedOp["status"] = "pendente") =>
    op({
      table: "sow_events",
      status,
      payload: { id: "h", sow_id: "s1", event_type: "retorno_cio", event_date: date },
    });

  it("diagnóstico muda só o ciclo indicado, como no banco", () => {
    expect(applyPendingCycles(cycles, [diag("positivo")])[1]).toMatchObject({
      pregnancy_check: "positivo",
      cycle_status: "ativo",
    });
    expect(applyPendingCycles(cycles, [diag("negativo")])[1]).toMatchObject({
      cycle_status: "negativo",
      closed_at: "2026-02-01",
    });
    expect(applyPendingCycles(cycles, [diag("positivo")])[0]).toBe(cycles[0]);
  });

  it("retorno ao cio fecha a cobertura mais recente, nunca uma feita depois do cio", () => {
    const [novo, velho] = applyPendingCycles(cycles, [heat("2026-03-02")]);
    expect(novo).toMatchObject({ cycle_status: "retorno", heat_check: "apresentou" });
    expect(velho!.cycle_status).toBe("ativo");
    // Cio visto em 20/01; a cobertura de 10/02 veio depois e continua ativa.
    expect(applyPendingCycles(cycles, [heat("2026-01-20")])[0]!.cycle_status).toBe("ativo");
    expect(applyPendingCycles(cycles, [heat("2026-03-02", "erro")])[0]!.cycle_status).toBe("ativo");
  });

  it("não voltou ao cio só vale se o ciclo ainda estiver pendente", () => {
    const update = op({
      id: "velho",
      kind: "update",
      table: "breedings",
      payload: { heat_check: "nao_apresentou" },
      onlyIf: { heat_check: "pendente", cycle_status: "ativo" },
    });
    expect(applyPendingCycles(cycles, [update])[1]!.heat_check).toBe("nao_apresentou");
    expect(
      applyPendingCycles([{ ...cycles[1]!, heat_check: "apresentou" }], [update])[0]!.heat_check,
    ).toBe("apresentou");
  });

  it("sabe o que falta enviar de uma porca antes de cobrir de novo", () => {
    const ops = [heat("2026-03-02"), diag("positivo"), heat("2026-03-02", "enviado")];
    expect(pendingCycleOps(ops, "s1")).toHaveLength(2);
    expect(pendingCycleOps(ops, "s2")).toHaveLength(0);
  });
});

describe("leitegadas com o que foi lançado sem internet", () => {
  const litter = {
    id: "l1",
    deaths: 1,
    transfers_in: 0,
    transfers_out: 0,
    avg_weight: null as number | null,
  };
  const event = (event_type: string, extra: Record<string, unknown> = {}) =>
    op({
      table: "litter_events",
      payload: { id: "e", litter_id: "l1", event_type, quantity: 2, ...extra },
    });

  it("soma mortes, adoções e peso como o banco", () => {
    const [l] = applyPendingLitterEvents(
      [litter],
      [
        event("morte"),
        event("transferencia_saida"),
        event("transferencia_entrada", { quantity: 3 }),
        event("pesagem", { quantity: 0, value: 4.2 }),
      ],
      0,
    );
    expect(l).toMatchObject({ deaths: 3, transfers_out: 2, transfers_in: 3, avg_weight: 4.2 });
  });

  it("o enviado conta só até a tela reler do servidor", () => {
    const sent = { ...event("morte"), status: "enviado" as const, sentAt: 1000 };
    expect(applyPendingLitterEvents([litter], [sent], 900)[0]!.deaths).toBe(3);
    expect(applyPendingLitterEvents([litter], [sent], 1100)[0]).toBe(litter);
  });

  it("não soma o que o servidor recusou", () => {
    const refused = { ...event("morte"), status: "erro" as const };
    expect(applyPendingLitterEvents([litter], [refused], 0)[0]).toBe(litter);
  });

  it("leitão identificado morto sai da lista de vivos", () => {
    const pigs = [
      { id: "p1", status: "ativo" },
      { id: "p2", status: "ativo" },
    ];
    expect(
      applyPendingPigletDeaths(pigs, [event("morte", { piglet_id: "p2" })]).map((p) => p.status),
    ).toEqual(["ativo", "morto"]);
  });
});

describe("parto guardado sem internet", () => {
  const lactante = op({
    id: "s1",
    kind: "update",
    table: "sows",
    payload: { status: "lactante" },
    onlyIf: farrowingOnlyIf("vazia"),
  });
  const sow = (status: string) => [{ id: "s1", status }];

  it("vale para a porca como o aparelho viu ou ainda coberta/gestante", () => {
    for (const status of ["vazia", "coberta", "gestante"])
      expect(applyPendingUpdates(sow(status), [lactante])[0]!.status).toBe("lactante");
    expect(applyPendingUpdates(sow("descartada"), [lactante])[0]!.status).toBe("descartada");
  });

  it("enviado não cobre o que foi lido depois (ex.: desmame)", () => {
    const sent = { ...lactante, status: "enviado" as const, sentAt: 1000 };
    expect(applyPendingUpdates(sow("vazia"), [sent], 900)[0]!.status).toBe("lactante");
    expect(applyPendingUpdates(sow("vazia"), [sent], 1100)[0]!.status).toBe("vazia");
  });
});

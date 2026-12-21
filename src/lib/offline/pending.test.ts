import { describe, expect, it } from "vitest";
import {
  addPending,
  applyPendingUpdates,
  asVaccine,
  hasUnmarked,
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

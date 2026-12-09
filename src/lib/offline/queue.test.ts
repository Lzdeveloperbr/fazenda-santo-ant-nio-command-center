import { describe, expect, it } from "vitest";
import {
  enqueueMany as enqueueManyG,
  readQueue as readQ,
  retry as retryG,
  syncQueue as syncQ,
} from "./queue";
import {
  discard,
  enqueue,
  isNetworkError,
  readQueue,
  retry,
  saveOrQueue,
  syncQueue,
  type QueuedOp,
  type Remote,
  type Storage,
  upgradeOp,
} from "./queue";

const mem = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};
const op = (id: string, over: Partial<QueuedOp> = {}) => ({
  id,
  kind: "insert" as const,
  table: "litter_events" as const,
  payload: { id, quantity: 1 },
  label: `Morte ${id}`,
  userId: "u1",
  ...over,
});

describe("fila offline", () => {
  it("guarda por usuário e não duplica o mesmo registro", () => {
    const s = mem();
    enqueue(s, op("a"));
    enqueue(s, op("a"));
    enqueue(s, op("b", { userId: "u2" }));
    expect(readQueue(s, "u1").map((o) => o.id)).toEqual(["a"]);
    expect(readQueue(s, "u2").map((o) => o.id)).toEqual(["b"]);
  });
  it("sem conexão vai para a fila; com conexão só diz salvo após confirmação", async () => {
    const s = mem();
    const ok: Remote = async () => ({ error: null });
    expect(await saveOrQueue(s, op("a"), ok, false)).toEqual({ state: "na_fila" });
    expect(await saveOrQueue(s, op("b"), ok, true)).toEqual({ state: "salvo" });
    const down: Remote = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await saveOrQueue(s, op("c"), down, true)).toEqual({ state: "na_fila" });
    const refused: Remote = async () => ({
      error: { code: "P0001", message: "Quantidade maior que os leitões vivos" },
    });
    expect(await saveOrQueue(s, op("d"), refused, true)).toEqual({
      state: "erro",
      message: "Quantidade maior que os leitões vivos",
    });
    expect(readQueue(s, "u1").map((o) => o.id)).toEqual(["a", "c"]);
  });
  it("sincroniza em ordem, trata id duplicado como já salvo e marca recusas", async () => {
    const s = mem();
    enqueue(s, op("a"));
    enqueue(s, op("b"));
    enqueue(s, op("c"));
    const seen: string[] = [];
    const remote: Remote = async (o) => {
      seen.push(o.id);
      if (o.id === "a") return { error: { code: "23505", message: "duplicate key" } };
      if (o.id === "b") return { error: { message: "Saldo insuficiente" } };
      return { error: null };
    };
    const r = await syncQueue(s, "u1", remote);
    expect(seen).toEqual(["a", "b", "c"]);
    expect(r).toMatchObject({ sent: 2, failed: 1, remaining: 1 });
    expect(readQueue(s, "u1")[0]).toMatchObject({
      id: "b",
      status: "erro",
      error: "Saldo insuficiente",
    });
    retry(s, "u1", "b");
    expect(readQueue(s, "u1")[0]?.status).toBe("pendente");
    discard(s, "u1", "b");
    expect(readQueue(s, "u1")).toEqual([]);
  });
  it("para no primeiro erro de rede sem perder nada", async () => {
    const s = mem();
    enqueue(s, op("a"));
    enqueue(s, op("b"));
    const r = await syncQueue(s, "u1", async () => ({
      error: { message: "TypeError: Failed to fetch" },
    }));
    expect(r).toMatchObject({ sent: 0, stoppedOffline: true, remaining: 2 });
    expect(readQueue(s, "u1")[0]?.attempts).toBe(1);
    expect(isNetworkError({ message: "permission denied" })).toBe(false);
    expect(isNetworkError(null, false)).toBe(true);
  });
});

describe("fila offline: lançamentos em sequência (matriz → parto → mortes)", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };
  const ops = [
    {
      id: "s1",
      kind: "insert" as const,
      table: "sows" as const,
      payload: { id: "s1", ear_tag: "A1" },
      label: "Matriz A1",
      userId: "u",
      group: "g1",
    },
    {
      id: "l1",
      kind: "insert" as const,
      table: "litters" as const,
      payload: { id: "l1", sow_id: "s1" },
      label: "Parto A1",
      userId: "u",
      group: "g1",
    },
    {
      id: "e1",
      kind: "insert" as const,
      table: "litter_events" as const,
      payload: { id: "e1", litter_id: "l1" },
      label: "Mortes",
      userId: "u",
      group: "g1",
    },
    {
      id: "w1",
      kind: "upsert" as const,
      table: "sow_weighings" as const,
      onConflict: "sow_id,weighed_on",
      payload: { id: "w1" },
      label: "Peso",
      userId: "u",
    },
  ];
  it("envia na ordem e trata upsert", async () => {
    const st = mem();
    enqueueManyG(st, ops);
    const seen: string[] = [];
    const r = await syncQ(st, "u", async (op) => {
      seen.push(`${op.kind}:${op.id}`);
      return { error: null };
    });
    expect(seen).toEqual(["insert:s1", "insert:l1", "insert:e1", "upsert:w1"]);
    expect(r).toMatchObject({ sent: 4, remaining: 0 });
  });
  it("recusa no meio segura o resto do mesmo grupo, mas não os outros", async () => {
    const st = mem();
    enqueueManyG(st, ops);
    const r = await syncQ(st, "u", async (op) =>
      op.id === "l1" ? { error: { code: "23514", message: "valor inválido" } } : { error: null },
    );
    expect(r.sent).toBe(2); // s1 e w1
    const left = readQ(st, "u");
    expect(left.map((o) => [o.id, o.status])).toEqual([
      ["l1", "erro"],
      ["e1", "erro"],
    ]);
    expect(left[1]!.error).toMatch(/anterior/);
    retryG(st, "u", "l1");
    expect(readQ(st, "u").every((o) => o.status === "pendente")).toBe(true);
    const r2 = await syncQ(st, "u", async () => ({ error: null }));
    expect(r2).toMatchObject({ sent: 2, remaining: 0 });
  });
});

describe("fila offline: mortes no geral guardadas para a tabela antiga", () => {
  it("passam para o monitoramento sanitário com o mesmo id e voltam a ser enviadas", () => {
    const st = mem();
    const legacy = {
      id: "d1",
      kind: "insert",
      table: "piglet_deaths",
      payload: { id: "d1", quantity: 2, death_date: "2026-12-08", cause: "Frio", notes: null },
      label: "2 morte(s) de leitão no geral · 08/12",
      userId: "u1",
      createdAt: "2026-12-08T10:00:00Z",
      attempts: 1,
      status: "erro",
      error: "Could not find the table 'public.piglet_deaths' in the schema cache",
    };
    st.setItem("fsa-offline-queue:u1", JSON.stringify([legacy]));
    const [o] = readQueue(st, "u1");
    expect(o).toMatchObject({
      id: "d1",
      table: "monitoring_records",
      status: "pendente",
      payload: {
        id: "d1",
        monitoring_type: "sanitario",
        indicator: "mortalidade",
        production_phase: "Maternidade",
        monitoring_date: "2026-12-08",
        deaths: 2,
        notes: "Motivo: Frio",
      },
    });
    expect(o).not.toHaveProperty("error");
    // Os outros registros não mudam.
    const other = op("x1") as unknown as QueuedOp;
    expect(upgradeOp(other)).toBe(other);
  });
});

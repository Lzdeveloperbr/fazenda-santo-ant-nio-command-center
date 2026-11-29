import { describe, expect, it } from "vitest";
import { CACHE_VERSION, shouldPersist, usableSnapshot } from "./persist";

describe("cópia offline dos dados", () => {
  it("não guarda auditoria, equipe nem WhatsApp", () => {
    expect(shouldPersist(["sows"], "success")).toBe(true);
    expect(shouldPersist(["audit-logs", 1], "success")).toBe(false);
    expect(shouldPersist(["farm-users"], "success")).toBe(false);
    expect(shouldPersist(["whatsapp_messages"], "success")).toBe(false);
    expect(shouldPersist(["sows"], "error")).toBe(false);
  });
  it("só usa a cópia do mesmo usuário, da mesma versão e recente", () => {
    const now = Date.parse("2026-11-29T12:00:00Z");
    const ok = {
      v: CACHE_VERSION,
      userId: "u1",
      savedAt: now - 1000,
      state: { queries: [], mutations: [] },
    };
    expect(usableSnapshot(ok, "u1", now)).toBe(ok);
    expect(usableSnapshot(ok, "u2", now)).toBeNull();
    expect(usableSnapshot({ ...ok, v: 0 }, "u1", now)).toBeNull();
    expect(usableSnapshot({ ...ok, savedAt: now - 31 * 86_400_000 }, "u1", now)).toBeNull();
    expect(usableSnapshot("lixo", "u1", now)).toBeNull();
  });
});

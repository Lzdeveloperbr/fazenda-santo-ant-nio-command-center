import { describe, expect, it } from "vitest";
import { missingReference, REFERENCE_PROTOCOL } from "./reference-protocol";

describe("modelo de protocolo de referência", () => {
  it("só dias, sem produto nem dose, e cabe nas regras do banco", () => {
    const names = REFERENCE_PROTOCOL.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    for (const r of REFERENCE_PROTOCOL) {
      expect(r.offset_days).toBeGreaterThanOrEqual(-120);
      expect(r.offset_days).toBeLessThanOrEqual(400);
      expect(r.name.trim().length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(r)).not.toMatch(/\d\s*(mL|ml|mg)\b/);
      expect(r).not.toHaveProperty("product");
    }
  });
  it("não repete o que a granja já tem", () => {
    expect(
      missingReference([{ name: "ferro injetável nos leitoes" }]).map((r) => r.name),
    ).not.toContain("Ferro injetável nos leitões");
    expect(missingReference([])).toHaveLength(REFERENCE_PROTOCOL.length);
  });
});

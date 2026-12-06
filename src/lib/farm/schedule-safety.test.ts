import { it, expect } from "vitest";
import { canRecordScheduledAction } from "./schedule-safety";
const action = { type: "sow_vaccine", sowId: "s", name: "Pré-parto" } as const;
const p = { name: "Pré-parto", product: null, kind: "vacina", target: "matriz", active: true, validated_at: "2026-12-06" };
it("datas automáticas não autorizam vacina sem protocolo validado", () => {
  expect(canRecordScheduledAction(action, [])).toBe(false);
  expect(canRecordScheduledAction(action, [{ ...p, validated_at: null }])).toBe(false);
  expect(canRecordScheduledAction(action, [{ ...p, active: false }])).toBe(false);
});
it("protocolo validado da vacina e do grupo corretos permite confirmação manual", () => {
  expect(canRecordScheduledAction(action, [p])).toBe(true);
  expect(canRecordScheduledAction(action, [{ ...p, target: "leitegada" }])).toBe(false);
  expect(canRecordScheduledAction(action, [{ ...p, name: "Outra vacina" }])).toBe(false);
});
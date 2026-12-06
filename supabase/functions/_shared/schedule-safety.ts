import type { AutoAction } from "./auto-schedule.ts";
type Protocol = {
  active: boolean;
  validated_at: string | null;
  name: string;
  product: string | null;
  target: string;
  kind: string;
};
const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
/** Datas de referência não autorizam registrar vacinas/vermífugos sem protocolo validado. */
export function canRecordScheduledAction(action: AutoAction | undefined, protocols: Protocol[]) {
  if (!action) return false;
  const needsProtocol =
    action.type !== "litter" || action.kind === "vacina" || action.kind === "medicacao";
  if (!needsProtocol) return true;
  const target = action.type === "litter" ? "leitegada" : "matriz";
  const vaccine =
    action.type === "sow_vaccine" || (action.type === "litter" && action.kind === "vacina");
  return protocols.some(
    (p) =>
      p.active &&
      p.validated_at &&
      p.target === target &&
      (vaccine ? p.kind === "vacina" : p.kind !== "vacina") &&
      [p.name, p.product].some((name) => name && norm(name) === norm(action.name)),
  );
}

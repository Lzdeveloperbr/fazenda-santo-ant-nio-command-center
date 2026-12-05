/**
 * Linha curta da lista de matrizes: o que está acontecendo com a porca agora,
 * montada só com o que foi registrado (cobertura, diagnóstico, parto, desmame).
 * Nada é estimado além da data de parto prevista que o próprio ciclo já guarda.
 */
import { daysBetween } from "./gestation";

type LastBreeding = {
  breeding_date: string;
  expected_farrowing: string | null;
  pregnancy_check: string;
  cycle_status?: string | null;
};
type LastLitter = { farrowing_date: string; status: string; weaning_date: string | null };

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ago = (n: number) => (n <= 0 ? "hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`);
const births = (n: number) => (n === 0 ? "nunca pariu" : n === 1 ? "1 parto" : `${n} partos`);

export function sowLine(
  status: string,
  lastB: LastBreeding | undefined,
  lastL: LastLitter | undefined,
  live: number | null,
  parity: number,
  today: string,
): string {
  if (status === "lactante" && lastL?.status === "maternidade") {
    const piglets = live === null ? "" : live === 1 ? " · 1 leitão" : ` · ${live} leitões`;
    return `Pariu ${ago(daysBetween(lastL.farrowing_date, today))}${piglets}`;
  }
  // Cobertura que veio depois do último parto: é o ciclo atual.
  const current = lastB && (!lastL || lastB.breeding_date >= lastL.farrowing_date) ? lastB : null;
  if ((status === "gestante" || status === "coberta") && current) {
    const day = daysBetween(current.breeding_date, today);
    const due = current.expected_farrowing ? ` · parto ${ddmm(current.expected_farrowing)}` : "";
    if (status === "gestante") return `Dia ${day} de gestação${due}`;
    const noDiag = current.pregnancy_check === "pendente" ? " · sem diagnóstico" : "";
    return `Coberta ${ago(day)}${noDiag}`;
  }
  if (status === "vazia") {
    if (current?.cycle_status === "retorno") return `Voltou ao cio · ${births(parity)}`;
    if (current?.cycle_status === "negativo" || current?.pregnancy_check === "negativo")
      return `Diagnóstico negativo · ${births(parity)}`;
    if (lastL?.weaning_date && !current)
      return `Desmamou ${ago(daysBetween(lastL.weaning_date, today))} · ${births(parity)}`;
  }
  return births(parity).replace(/^n/, "N");
}

/**
 * Calendário automático de referência: gera os manejos a partir da data da
 * cobertura (matriz) e da data do parto (leitegada). Nada é gravado; são
 * estimativas de referência geral — o protocolo do veterinário prevalece.
 */
import { addDays, daysBetween } from "./gestation";

export type AutoStep = { offset: number; title: string; detail: string; key: string };

/** Dias contados a partir da cobertura/inseminação. */
export const SOW_STEPS: AutoStep[] = [
  { key: "cio", offset: 18, title: "Observar retorno ao cio", detail: "Observar do dia 18 ao 21. Se não voltar ao cio, provável gestação." },
  { key: "diag", offset: 28, title: "Diagnóstico de gestação", detail: "Ultrassom ou confirmação entre 28 e 35 dias." },
  { key: "vac1", offset: 84, title: "Vacina pré-parto (1ª dose)", detail: "Referência: E. coli / clostrídios cerca de 30 dias antes do parto." },
  { key: "vac2", offset: 100, title: "Vacina pré-parto (reforço) e vermífugo", detail: "Referência: cerca de 14 dias antes do parto." },
  { key: "mat", offset: 109, title: "Levar para a maternidade", detail: "Lavar a matriz e a baia; levar cerca de 5 dias antes do parto." },
  { key: "parto", offset: 114, title: "Parto previsto", detail: "Gestação média de 114 dias (pode variar de 112 a 117)." },
];

/** Dias contados a partir do parto. */
export const LITTER_STEPS: AutoStep[] = [
  { key: "colostro", offset: 0, title: "Colostro e aquecimento", detail: "Garantir que todos mamem nas primeiras horas; escamoteador aquecido." },
  { key: "ferro", offset: 3, title: "Aplicar ferro nos leitões", detail: "Ferro injetável do dia 1 ao 3 de vida." },
  { key: "castra", offset: 5, title: "Castração dos machos", detail: "Fazer até o 7º dia de vida." },
  { key: "vac", offset: 21, title: "Vacina dos leitões", detail: "Referência: circovírus e micoplasma por volta de 21 dias." },
  { key: "desmame", offset: 24, title: "Desmame", detail: "Entre 21 e 28 dias de vida." },
];

export type AutoItem = {
  id: string; date: string; title: string; detail: string; who: string;
  href: "/gestacao" | "/maternidade"; status: "atrasado" | "hoje" | "proximo";
};

type Cycle = { id: string; sow_id: string; breeding_date: string; cycle_status: string; pregnancy_check: string; heat_check: string };
type Lit = { id: string; sow_id: string; farrowing_date: string; status: string };

export function autoSchedule(
  cycles: Cycle[], litters: Lit[], tag: (sowId: string) => string, today: string, ahead = 14, back = 7,
): AutoItem[] {
  const out: AutoItem[] = [];
  const push = (id: string, base: string, s: AutoStep, who: string, href: AutoItem["href"]) => {
    const date = addDays(base, s.offset);
    const d = daysBetween(today, date);
    if (d > ahead || d < -back) return;
    out.push({ id: `${id}-${s.key}`, date, title: s.title, detail: s.detail, who, href,
      status: d < 0 ? "atrasado" : d === 0 ? "hoje" : "proximo" });
  };
  for (const c of cycles) {
    if (c.cycle_status !== "ativo") continue;
    for (const s of SOW_STEPS) {
      if (s.key === "cio" && c.heat_check !== "pendente") continue;
      if (s.key === "diag" && c.pregnancy_check !== "pendente") continue;
      push(c.id, c.breeding_date, s, "Matriz " + tag(c.sow_id), "/gestacao");
    }
  }
  for (const l of litters) {
    if (l.status !== "maternidade") continue;
    for (const s of LITTER_STEPS) push(l.id, l.farrowing_date, s, "Leitegada da " + tag(l.sow_id), "/maternidade");
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Linha do tempo completa de um ciclo (para mostrar na ficha). */
export function cycleTimeline(breedingDate: string) {
  const farrow = addDays(breedingDate, 114);
  return [
    ...SOW_STEPS.map((s) => ({ ...s, date: addDays(breedingDate, s.offset) })),
    ...LITTER_STEPS.filter((s) => s.offset > 0).map((s) => ({ ...s, date: addDays(farrow, s.offset) })),
  ];
}

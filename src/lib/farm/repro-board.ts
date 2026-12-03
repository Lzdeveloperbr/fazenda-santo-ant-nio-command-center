/**
 * Quadro da reprodução: cada porca na etapa em que está, calculado só dos registros
 * (coberturas, partos, desmames, baias). Nada é gravado aqui.
 */
import { addDays, daysBetween } from "./gestation";

export type ReproStage =
  "cobrir" | "cio" | "diagnostico" | "cobertas" | "gestantes" | "maternidade";

export const REPRO_STAGES: { key: ReproStage; title: string; hint: string }[] = [
  {
    key: "cobrir",
    title: "Para cobrir",
    hint: "Desmamadas, vazias, que voltaram ao cio e leitoas.",
  },
  { key: "cio", title: "Observar retorno ao cio", hint: "Dia 18 a 25 depois da cobertura." },
  {
    key: "diagnostico",
    title: "Diagnóstico de gestação",
    hint: "Cobertas há 28 dias ou mais, sem diagnóstico.",
  },
  { key: "cobertas", title: "Cobertas (aguardando)", hint: "Até o dia 17: só acompanhar." },
  { key: "gestantes", title: "Gestantes", hint: "Diagnóstico positivo, ainda longe do parto." },
  {
    key: "maternidade",
    title: "Levar para a maternidade",
    hint: "Perto do parto e fora da maternidade.",
  },
];

type Sow = {
  id: string;
  ear_tag: string;
  status: string;
  archived_at?: string | null;
  category?: string | null;
  birth_date?: string | null;
  pen_id?: string | null;
};
type Cycle = {
  id: string;
  sow_id: string;
  breeding_date: string;
  cycle_status: string;
  pregnancy_check: string;
  heat_check: string;
  closed_at?: string | null;
};
type Lit = {
  id: string;
  sow_id: string;
  farrowing_date: string;
  status: string;
  weaning_date?: string | null;
};

export type ReproCard = {
  sowId: string;
  tag: string;
  stage: ReproStage;
  /** Dias na etapa (ou de gestação), para ordenar e mostrar. */
  days: number | null;
  line: string;
  /** Ciclo ativo, quando houver (diagnóstico / cio / parto). */
  cycle?: { breedingId: string; breedingDate: string };
  /** Atenção: passou do prazo esperado. */
  late: boolean;
};

const br = (iso: string) => iso.split("-").reverse().join("/");
const OUT = ["morta", "descartada", "transferida", "vendida"];

export function reproBoard(
  sows: Sow[],
  cycles: Cycle[],
  litters: Lit[],
  today: string,
  opts: { gestationDays?: number; maternityPens?: string[] } = {},
): ReproCard[] {
  const gest = opts.gestationDays ?? 114;
  const out: ReproCard[] = [];
  for (const s of sows) {
    if (s.archived_at || OUT.includes(s.status)) continue;
    const mine = litters.filter((l) => l.sow_id === s.id && l.status !== "cancelada");
    // Mamando fica com a maternidade, a menos que a porca já tenha voltado para a reprodução.
    const nursing = mine.filter((l) => l.status === "maternidade");
    if (nursing.length && !strandedLitters(nursing, [s], cycles).length) continue;
    const c = cycles.find((x) => x.sow_id === s.id && x.cycle_status === "ativo");
    const base = { sowId: s.id, tag: s.ear_tag };
    if (c) {
      const day = daysBetween(c.breeding_date, today);
      const cycle = { breedingId: c.id, breedingDate: c.breeding_date };
      const due = addDays(c.breeding_date, gest);
      const inMat = !!s.pen_id && !!opts.maternityPens?.includes(s.pen_id);
      if (day >= gest - 7) {
        out.push({
          ...base,
          stage: "maternidade",
          days: day,
          line: inMat
            ? `Já na maternidade · parto previsto ${br(due)} (dia ${day})`
            : `Parto previsto ${br(due)} · dia ${day} de gestação`,
          cycle,
          late: !inMat && day >= gest - 5,
        });
      } else if (c.pregnancy_check === "positivo") {
        out.push({
          ...base,
          stage: "gestantes",
          days: day,
          line: `Dia ${day} de gestação · parto previsto ${br(due)}`,
          cycle,
          late: false,
        });
      } else if (day >= 28) {
        out.push({
          ...base,
          stage: "diagnostico",
          days: day,
          line: `Coberta em ${br(c.breeding_date)} · dia ${day}${c.pregnancy_check === "inconclusivo" ? " · último diagnóstico inconclusivo" : ""}`,
          cycle,
          late: day > 35,
        });
      } else if (day >= 18 && c.heat_check === "pendente") {
        out.push({
          ...base,
          stage: "cio",
          days: day,
          line: `Coberta em ${br(c.breeding_date)} · dia ${day}`,
          cycle,
          late: day > 21,
        });
      } else {
        out.push({
          ...base,
          stage: "cobertas",
          days: day,
          line:
            day >= 18
              ? `Dia ${day} · não voltou ao cio · diagnóstico a partir do dia 28`
              : `Coberta em ${br(c.breeding_date)} · dia ${day} · observar cio a partir do dia 18`,
          cycle,
          late: false,
        });
      }
      continue;
    }
    // Sem ciclo ativo e sem leitegada mamando: está para cobrir.
    const weaned = mine
      .filter((l) => l.weaning_date)
      .sort((a, b) => b.weaning_date!.localeCompare(a.weaning_date!))[0];
    const closed = cycles
      .filter((x) => x.sow_id === s.id && x.cycle_status !== "ativo" && x.cycle_status !== "parido")
      .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0];
    const closedOn = closed ? (closed.closed_at?.slice(0, 10) ?? closed.breeding_date) : null;
    let line: string;
    let since: string | null = null;
    if (closed && closedOn && (!weaned || closedOn >= weaned.weaning_date!)) {
      since = closedOn;
      line =
        closed.cycle_status === "retorno"
          ? `Voltou ao cio · cobertura de ${br(closed.breeding_date)} não pegou`
          : closed.cycle_status === "negativo"
            ? `Diagnóstico negativo · cobertura de ${br(closed.breeding_date)}`
            : `Ciclo de ${br(closed.breeding_date)} encerrado (${closed.cycle_status})`;
    } else if (weaned) {
      since = weaned.weaning_date!;
      line = `Desmamada em ${br(since)}`;
    } else if (s.category === "leitoa" || s.category === "em_preparacao" || !mine.length) {
      line = s.birth_date
        ? `Leitoa · ${daysBetween(s.birth_date, today)} dias de vida`
        : "Leitoa / sem cobertura registrada";
    } else {
      line = "Vazia";
    }
    const days = since ? daysBetween(since, today) : null;
    out.push({
      ...base,
      stage: "cobrir",
      days,
      line: days !== null ? `${line} · há ${days} dia(s)` : line,
      late: !!weaned && since === weaned.weaning_date && days !== null && days > 7,
    });
  }
  const order = (c: ReproCard) => (c.days === null ? -1 : c.days);
  return out.sort(
    (a, b) => order(b) - order(a) || a.tag.localeCompare(b.tag, "pt-BR", { numeric: true }),
  );
}

/**
 * Leitegadas ainda "na maternidade" cuja porca já voltou para a reprodução (vazia,
 * coberta, gestante ou com cobertura depois do parto): os leitões precisam sair dela
 * com o registro de desmame.
 */
export function strandedLitters<L extends Lit>(litters: L[], sows: Sow[], cycles: Cycle[]): L[] {
  return litters.filter((l) => {
    if (l.status !== "maternidade") return false;
    const s = sows.find((x) => x.id === l.sow_id);
    if (!s || s.archived_at || OUT.includes(s.status)) return false;
    if (["vazia", "coberta", "gestante"].includes(s.status)) return true;
    return cycles.some((c) => c.sow_id === l.sow_id && c.breeding_date > l.farrowing_date);
  });
}

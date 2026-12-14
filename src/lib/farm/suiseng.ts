import { isActiveSowStatus } from "./reproduction";

export const SUISENG_SOURCE = "https://www.bulario.vet.br/2016/06/bula-suiseng.html";
export const SUISENG_MANUFACTURER = "https://www.hipra.com/pt/saude-animal/produtos/suiseng";
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const validDate = (date: string | null | undefined): date is string =>
  !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
const normalize = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
// SUISENG DIFF is a different product and must never count for this schedule.
export const isSuiseng = (name: string) => /^suiseng(?:\s*®)?$/.test(normalize(name));

type Sow = { id: string; ear_tag: string; status: string };
type Cycle = {
  id: string;
  sow_id: string;
  breeding_date: string;
  expected_farrowing: string | null;
  cycle_status: string;
  pregnancy_check: string;
};
type Record = {
  sow_id: string | null;
  animal_scope: string;
  vaccine_name: string;
  vaccination_date: string;
  /** Próxima dose anotada na aplicação: vale como data da 2ª dose do esquema inicial. */
  next_due_date?: string | null;
};
type Litter = { sow_id: string; breeding_id: string | null; farrowing_date: string };
export type SuisengStep = { label: string; date: string; applied: string | null };
export type SuisengRow = {
  sowId: string;
  tag: string;
  farrowing: string;
  history: "serie_comprovada" | "conferir";
  steps: SuisengStep[];
  next: SuisengStep | null;
  status: "atrasada" | "hoje" | "proxima" | "programada" | "registrada";
  review: boolean;
};
export type SuisengShot = { date: string; next?: string | null };

/** Aplicações SUISENG de uma porca: uma por dia, em ordem, com a próxima dose anotada. */
export function suisengShots(records: Record[], sowId: string, until: string): SuisengShot[] {
  const byDay = new Map<string, SuisengShot>();
  for (const r of records) {
    if (r.sow_id !== sowId || r.animal_scope !== "matriz" || !isSuiseng(r.vaccine_name)) continue;
    if (!validDate(r.vaccination_date) || r.vaccination_date > until) continue;
    const cur = byDay.get(r.vaccination_date);
    const next = validDate(r.next_due_date) ? r.next_due_date : null;
    byDay.set(r.vaccination_date, { date: r.vaccination_date, next: cur?.next ?? next });
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Etapas de um ciclo pela bula (referência): esquema inicial de 2 doses (42 e 21 dias antes do
 * parto, com 21 dias entre elas) ou, com série anterior comprovada nos registros, reforço 21 dias
 * antes do parto. A 2ª dose usa a data anotada na 1ª, quando houver.
 */
export function suisengSteps(breedingDate: string, farrowing: string, shots: SuisengShot[]) {
  const dates = shots.map((s) => s.date);
  const previous = dates.filter((d) => d < breedingDate);
  const established = previous.some((d, i) =>
    previous.slice(i + 1).some((second) => second >= addDays(d, 21)),
  );
  const current = dates.filter((d) => d >= breedingDate);
  const firstDue = addDays(farrowing, -42);
  const finalDue = addDays(farrowing, -21);
  let steps: SuisengStep[];
  let shortGap = false;
  if (established) {
    steps = [
      {
        label: "Reforço pré-parto",
        date: finalDue,
        applied: current.find((d) => d >= finalDue) ?? null,
      },
    ];
  } else {
    const first = current.find((d) => d >= firstDue) ?? null;
    const computed = first && addDays(first, 21) > finalDue ? addDays(first, 21) : finalDue;
    const noted = first ? (shots.find((s) => s.date === first)?.next ?? null) : null;
    const secondDue = noted && noted > (first ?? "") ? noted : computed;
    // Aplicação conta a partir da data anotada (se antes) ou da data da bula.
    const accept = secondDue < computed ? secondDue : computed;
    shortGap = !!first && secondDue < addDays(first, 21);
    steps = [
      { label: "1ª dose · esquema inicial", date: firstDue, applied: first },
      {
        label: "2ª dose · esquema inicial",
        date: secondDue,
        applied: first ? (current.find((d) => d >= accept && d !== first) ?? null) : null,
      },
    ];
  }
  const review =
    steps.some((s) => s.date >= farrowing) || current.some((d) => d < firstDue) || shortGap;
  return { established, steps, review };
}

/** Reference only: never infers prior immunisation from parity or writes an application. */
export function suisengSchedule(
  sows: Sow[],
  cycles: Cycle[],
  records: Record[],
  litters: Litter[],
  today: string,
): SuisengRow[] {
  const result: SuisengRow[] = [];
  for (const sow of sows.filter((s) => isActiveSowStatus(s.status))) {
    const cycle = cycles
      .filter((c) => c.sow_id === sow.id)
      .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0];
    if (
      !cycle ||
      cycle.cycle_status !== "ativo" ||
      cycle.pregnancy_check === "negativo" ||
      !validDate(cycle.expected_farrowing) ||
      cycle.expected_farrowing < today ||
      cycle.breeding_date > today ||
      litters.some(
        (l) =>
          l.breeding_id === cycle.id ||
          (l.sow_id === sow.id && l.farrowing_date >= cycle.breeding_date),
      )
    )
      continue;
    const farrowing = cycle.expected_farrowing;
    const { established, steps, review } = suisengSteps(
      cycle.breeding_date,
      farrowing,
      suisengShots(records, sow.id, today),
    );
    const next = steps.find((s) => !s.applied) ?? null;
    result.push({
      sowId: sow.id,
      tag: sow.ear_tag,
      farrowing,
      history: established ? "serie_comprovada" : "conferir",
      steps,
      next,
      status: !next
        ? "registrada"
        : next.date < today
          ? "atrasada"
          : next.date === today
            ? "hoje"
            : next.date <= addDays(today, 14)
              ? "proxima"
              : "programada",
      review,
    });
  }
  return result.sort(
    (a, b) =>
      (a.next?.date ?? "9999").localeCompare(b.next?.date ?? "9999") ||
      a.tag.localeCompare(b.tag, "pt-BR", { numeric: true }),
  );
}

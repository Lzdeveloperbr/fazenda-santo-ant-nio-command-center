import { isActiveSowStatus } from "./reproduction";

export const SUISENG_SOURCE = "https://www.bulario.vet.br/2016/06/bula-suiseng.html";
export const SUISENG_MANUFACTURER = "https://www.hipra.com/pt/saude-animal/produtos/suiseng";
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const validDate = (date: string | null): date is string =>
  !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
const normalize = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
// SUISENG DIFF is a different product and must never count for this schedule.
export const isSuiseng = (name: string) => /^suiseng(?:\s*®)?$/.test(normalize(name));

type Sow = { id: string; ear_tag: string; status: string };
type Cycle = { id: string; sow_id: string; breeding_date: string; expected_farrowing: string | null; cycle_status: string; pregnancy_check: string };
type Record = { sow_id: string | null; animal_scope: string; vaccine_name: string; vaccination_date: string };
type Litter = { sow_id: string; breeding_id: string | null; farrowing_date: string };
export type SuisengStep = { label: string; date: string; applied: string | null };
export type SuisengRow = {
  sowId: string; tag: string; farrowing: string;
  history: "serie_comprovada" | "conferir";
  steps: SuisengStep[]; next: SuisengStep | null;
  status: "atrasada" | "hoje" | "proxima" | "programada" | "registrada";
  review: boolean;
};

/** Reference only: never infers prior immunisation from parity or writes an application. */
export function suisengSchedule(sows: Sow[], cycles: Cycle[], records: Record[], litters: Litter[], today: string): SuisengRow[] {
  const result: SuisengRow[] = [];
  for (const sow of sows.filter((s) => isActiveSowStatus(s.status))) {
    const cycle = cycles.filter((c) => c.sow_id === sow.id)
      .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0];
    if (!cycle || cycle.cycle_status !== "ativo" || cycle.pregnancy_check === "negativo" ||
      !validDate(cycle.expected_farrowing) || cycle.expected_farrowing < today ||
      cycle.breeding_date > today ||
      litters.some((l) => l.breeding_id === cycle.id || (l.sow_id === sow.id && l.farrowing_date >= cycle.breeding_date))) continue;
    const farrowing = cycle.expected_farrowing;
    const dates = [...new Set(records.filter((r) => r.sow_id === sow.id && r.animal_scope === "matriz" &&
      isSuiseng(r.vaccine_name) && validDate(r.vaccination_date) && r.vaccination_date <= today)
      .map((r) => r.vaccination_date))].sort();
    const previous = dates.filter((d) => d < cycle.breeding_date);
    const established = previous.some((d, i) => previous.slice(i + 1).some((second) => second >= addDays(d, 21)));
    const current = dates.filter((d) => d >= cycle.breeding_date);
    const firstDue = addDays(farrowing, -42);
    const finalDue = addDays(farrowing, -21);
    let steps: SuisengStep[];
    if (established) {
      steps = [{ label: "Reforço pré-parto", date: finalDue, applied: current.find((d) => d >= finalDue) ?? null }];
    } else {
      const first = current.find((d) => d >= firstDue) ?? null;
      const secondDue = first && addDays(first, 21) > finalDue ? addDays(first, 21) : finalDue;
      steps = [
        { label: "1ª dose · esquema inicial", date: firstDue, applied: first },
        { label: "2ª dose · esquema inicial", date: secondDue,
          applied: first ? current.find((d) => d >= secondDue && d !== first) ?? null : null },
      ];
    }
    const next = steps.find((s) => !s.applied) ?? null;
    result.push({ sowId: sow.id, tag: sow.ear_tag, farrowing,
      history: established ? "serie_comprovada" : "conferir", steps, next,
      status: !next ? "registrada" : next.date < today ? "atrasada" : next.date === today ? "hoje" : next.date <= addDays(today, 14) ? "proxima" : "programada",
      review: steps.some((s) => s.date >= farrowing) || current.some((d) => d < firstDue),
    });
  }
  return result.sort((a, b) => (a.next?.date ?? "9999").localeCompare(b.next?.date ?? "9999") || a.tag.localeCompare(b.tag, "pt-BR", { numeric: true }));
}
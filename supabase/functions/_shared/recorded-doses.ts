// Próxima dose anotada nas vacinas, como lembrete do resumo do WhatsApp e da agenda do celular.
// Mesma regra da tela inicial: vale a última aplicação de cada vacina em cada animal.
// É só lembrete: não grava nada.
import type { AutoItem } from "./auto-schedule.ts";
import {
  animalKey,
  latestApplications,
  readDoseNote,
  vaccineKey,
  type AppliedDose,
} from "./vaccine-series.ts";

export type RecordedDose = AppliedDose & { notes?: string | null };
type Lit = { id: string; sow_id: string; status: string };

/** Situações de matriz que ainda recebem lembrete (as mesmas do app). */
const ACTIVE = new Set(["vazia", "coberta", "gestante", "lactante"]);

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const br = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Lembretes das próximas doses anotadas na janela (de `back` dias atrás a `ahead` dias à frente).
 * Pula o animal e a vacina que o calendário automático (`existing`) já lembra.
 */
export function recordedDoseItems(
  records: RecordedDose[],
  existing: AutoItem[],
  o: {
    day: string;
    ahead: number;
    back: number;
    sows: { id: string; ear_tag: string; status: string; archived_at?: string | null }[];
    litters: Lit[];
  },
): AutoItem[] {
  const from = addDays(o.day, -o.back);
  const to = addDays(o.day, o.ahead);
  const tag = new Map(o.sows.map((s) => [s.id, s.ear_tag]));
  const active = new Set(
    o.sows.filter((s) => !s.archived_at && ACTIVE.has(s.status)).map((s) => s.id),
  );
  const litters = new Map(o.litters.map((l) => [l.id, l]));
  const covered = new Set<string>();
  for (const it of existing) {
    const a = it.action;
    if (a?.type === "sow_vaccine") covered.add(`m:${a.sowId}|${vaccineKey(a.name)}`);
    else if (a?.type === "litter" && a.kind === "vacina")
      covered.add(`l:${a.litterId}|${vaccineKey(a.name)}`);
  }
  const out: AutoItem[] = [];
  for (const r of latestApplications(records)) {
    const due = r.next_due_date;
    if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due) || due < from || due > to) continue;
    let who: string;
    let animal: string;
    let href: AutoItem["href"];
    if (r.animal_scope === "matriz") {
      if (!r.sow_id || !active.has(r.sow_id)) continue;
      who = `Matriz ${tag.get(r.sow_id) ?? "?"}`;
      animal = `m:${r.sow_id}`;
      href = "/vacinas";
    } else if (r.animal_scope === "leitegada" || r.animal_scope === "leitao") {
      const l = r.litter_id ? litters.get(r.litter_id) : undefined;
      if (!l || l.status === "cancelada") continue;
      const t = tag.get(l.sow_id) ?? "?";
      who =
        r.animal_scope === "leitao"
          ? `Leitão ${r.piglet_identifier?.trim() ?? ""} (da ${t})`.replace("  ", " ")
          : `Leitegada da ${t}`;
      animal = `l:${l.id}`;
      href = "/maternidade";
    } else {
      who = r.target_group?.trim() || "Grupo";
      animal = animalKey(r) ?? "g:";
      href = "/sanidade";
    }
    const key = `${animal}|${vaccineKey(r.vaccine_name)}`;
    if (covered.has(key)) continue;
    covered.add(key);
    const note = readDoseNote(r.notes);
    out.push({
      id: `anotada-${key.replace(/[^\w-]+/g, "-")}-${due}`,
      date: due,
      title: `${r.vaccine_name.trim()} · ${note?.next ?? "próxima dose"}`,
      detail: `Data anotada na aplicação de ${br(r.vaccination_date)}${note ? ` (${note.label})` : ""}.`,
      who,
      href,
      status: due < o.day ? "atrasado" : due === o.day ? "hoje" : "proximo",
    });
  }
  return out;
}

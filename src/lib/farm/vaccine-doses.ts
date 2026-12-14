/**
 * Doses de vacina: qual dose está sendo aplicada (1ª, 2ª, reforço) e quando vem a próxima,
 * para já deixar a data anotada no registro, e a lista única de doses pendentes (tela inicial e
 * mapa de vacinação), sem repetir a mesma dose vinda de fontes diferentes.
 *
 * De onde sai a data da próxima dose, nesta ordem (nada é inventado):
 * 1. protocolo validado pelo veterinário (doses do mesmo produto em sequência; reforço a cada X dias);
 * 2. bula do SUISENG, já usada no cronograma da tela inicial (referência, confirmar com o veterinário);
 * 3. protocolo cadastrado ainda sem validação (marcado);
 * 4. o mesmo intervalo que a granja anotou da última vez para a mesma dose desta vacina.
 * Sem nenhum deles, a data fica em branco para a pessoa escrever.
 */
import { addDays, daysBetween } from "./gestation";
import { isActiveSowStatus } from "./reproduction";
import { isSuiseng, suisengSteps, type SuisengRow, type SuisengShot } from "./suiseng";
import type { AutoAction, AutoItem } from "./auto-schedule";
import {
  anchorText,
  BOOSTER,
  findSeries,
  followingDose,
  normName,
  ordinalDose,
  readDoseNote,
  seriesDoseLabel,
  seriesInCycle,
  SINGLE_DOSE,
  vaccineSeries,
  type SeriesDose,
  type SeriesProto,
  type VaccineSeries,
} from "../../../supabase/functions/_shared/vaccine-series.ts";

export * from "../../../supabase/functions/_shared/vaccine-series.ts";

export type DoseTarget = "matriz" | "leitegada" | "grupo";
/** Ciclo da matriz (cobertura e parto, previsto ou real) ou parto da leitegada. */
export type DoseCycle = {
  start: string;
  cover: string | null;
  farrowing: string | null;
  /** Matriz prenhe (parto ainda previsto). */
  pregnant?: boolean;
};
export type DoseRecord = {
  id?: string;
  sow_id: string | null;
  litter_id: string | null;
  animal_scope: string;
  piglet_identifier?: string | null;
  target_group?: string | null;
  pen_id?: string | null;
  vaccine_name: string;
  vaccination_date: string;
  next_due_date: string | null;
  notes?: string | null;
};
export type DoseSource = "protocolo" | "protocolo_pendente" | "bula" | "historico" | "nenhuma";
export type DosePlan = {
  /** Dose que está sendo aplicada. */
  label: string;
  /** Doses que a pessoa pode escolher. */
  options: string[];
  next: { label: string; date: string } | null;
  /** De onde veio a data (ou por que não há próxima). */
  basis: string;
  source: DoseSource;
  warn: string | null;
};
export type DosePlanInput = {
  target: DoseTarget;
  vaccine: string;
  applied: string;
  /** Aplicações desta vacina neste animal; as do mesmo dia ou depois são ignoradas. */
  prior: { date: string; next?: string | null; notes?: string | null }[];
  cycle?: DoseCycle | null;
  protocols: SeriesProto[];
  gestationDays?: number;
  /** Aplicações desta vacina no mesmo tipo de animal, para repetir o intervalo anotado. */
  history?: DoseRecord[];
  /** Dose escolhida pela pessoa; sem ela, a conta decide. */
  chosen?: string | null;
};

const GENERIC = [ordinalDose(1), ordinalDose(2), ordinalDose(3), BOOSTER, SINGLE_DOSE];
const SUISENG_OPTIONS = [ordinalDose(1), ordinalDose(2), BOOSTER];
const br = (iso: string) => iso.split("-").reverse().join("/");
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Chave da vacina: SUISENG em qualquer grafia; o resto pelo nome normalizado. */
export const vaccineKey = (name: string) => (isSuiseng(name) ? "suiseng" : normName(name));

/** Uma aplicação por dia, antes da data informada, em ordem. */
function earlier(prior: DosePlanInput["prior"], applied: string) {
  const byDay = new Map<string, { date: string; next: string | null; notes: string | null }>();
  for (const p of prior) {
    if (!p.date || p.date >= applied) continue;
    const cur = byDay.get(p.date);
    byDay.set(p.date, {
      date: p.date,
      next: cur?.next ?? p.next ?? null,
      notes: cur?.notes ?? p.notes ?? null,
    });
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Dose a aplicar e a próxima, com a fonte da data. */
export function planDose(i: DosePlanInput): DosePlan {
  const gest = i.gestationDays ?? 114;
  const name = i.vaccine.trim();
  const before = earlier(i.prior, i.applied);
  if (!name)
    return {
      label: ordinalDose(1),
      options: GENERIC,
      next: null,
      basis: "Escolha a vacina para o app calcular a próxima dose.",
      source: "nenhuma",
      warn: null,
    };
  // Vacina de grupo segue os protocolos de lote.
  const protoTarget = i.target === "grupo" ? "lote" : i.target;
  const series = findSeries(vaccineSeries(i.protocols, protoTarget, gest), name);
  if (series?.validated) return fromSeries(series, i, before, gest);
  if (i.target === "matriz" && isSuiseng(name)) return fromSuiseng(i, before, gest);
  if (series) return fromSeries(series, i, before, gest);
  return fromHistory(i, before);
}

function fromSeries(
  s: VaccineSeries,
  i: DosePlanInput,
  before: ReturnType<typeof earlier>,
  gest: number,
): DosePlan {
  const n = s.doses.length;
  const options =
    n > 1
      ? [...s.doses.map((_, k) => ordinalDose(k + 1)), BOOSTER]
      : [seriesDoseLabel(s, 0), BOOSTER];
  const c = i.cycle ?? null;
  const farrowing = c?.farrowing ?? (c?.cover ? addDays(c.cover, gest) : null);
  const at = (d: SeriesDose): string | null => {
    if (!c) return null;
    if (s.target === "leitegada") return farrowing ? addDays(farrowing, d.offset) : null;
    if (d.anchor === "cobertura") return c.cover ? addDays(c.cover, d.offset) : null;
    if (d.anchor === "parto") return farrowing ? addDays(farrowing, d.offset) : null;
    return null;
  };
  // Doses do ciclo (ou da leitegada) contam só as aplicações deste ciclo.
  const base = s.target === "leitegada" ? (farrowing ?? c?.start) : (c?.cover ?? c?.start);
  const from = seriesInCycle(s) && base ? addDays(base, Math.min(0, s.doses[0]!.pos)) : null;
  const counted = from ? before.filter((b) => b.date >= from) : before;
  let index = counted.length;
  if (i.chosen && options.includes(i.chosen))
    index = i.chosen === BOOSTER ? n : n > 1 ? options.indexOf(i.chosen) : 0;
  const label = index >= n ? BOOSTER : seriesDoseLabel(s, index);
  const who = s.validated
    ? "protocolo do veterinário"
    : "protocolo ainda sem validação do veterinário";
  const warn = s.validated
    ? null
    : "Protocolo ainda não validado: confira a data com o veterinário.";
  const fol =
    index < n
      ? followingDose(s, index, i.applied, at)
      : s.repeat
        ? { label: BOOSTER, date: addDays(i.applied, s.repeat), gap: s.repeat, byAnchor: false }
        : null;
  if (fol) {
    const nx = s.doses[index + 1];
    const basis =
      fol.byAnchor && nx
        ? `${anchorText(nx.anchor, nx.offset, s.target)} · ${who}.`
        : !nx && s.repeat
          ? `Reforço a cada ${s.repeat} dias · ${who}.`
          : `${fol.gap} dias depois da ${lower(label)} · ${who}.`;
    return {
      label,
      options,
      next: { label: fol.label, date: fol.date },
      basis,
      source: s.validated ? "protocolo" : "protocolo_pendente",
      warn,
    };
  }
  const why =
    s.target === "matriz" && seriesInCycle(s)
      ? "Próxima dose no próximo ciclo: o app avisa depois da próxima cobertura"
      : n > 1
        ? "Esquema completo"
        : "Dose única no protocolo, sem próxima dose";
  return {
    label,
    options,
    next: null,
    basis: `${why} · ${who}.`,
    source: s.validated ? "protocolo" : "protocolo_pendente",
    warn,
  };
}

const SUISENG_REF = "bula do SUISENG (confirme com o veterinário)";

/**
 * SUISENG pela bula. O normal na granja é não ter a data da cobertura: aí a conta sai só das
 * doses registradas (1ª → 2ª em 21 dias). Com parto previsto, a 2ª respeita os 21 dias antes do parto.
 */
function fromSuiseng(i: DosePlanInput, before: ReturnType<typeof earlier>, gest: number): DosePlan {
  const c = i.cycle ?? null;
  const farrowing = c?.farrowing ?? (c?.cover ? addDays(c.cover, gest) : null);
  const plan = (
    label: string,
    next: DosePlan["next"],
    basis: string,
    warn: string | null = null,
    source: DoseSource = "bula",
  ): DosePlan => ({ label, options: SUISENG_OPTIONS, next, basis, source, warn });
  const done = "Esquema inicial completo. Depois, reforço antes de cada parto";
  const boosterWhy = "Reforço antes de cada parto";

  if (c?.pregnant && c.cover && farrowing && i.applied < farrowing) {
    const shots: SuisengShot[] = [...before, { date: i.applied, next: null }];
    const { established, steps, review } = suisengSteps(c.cover, farrowing, shots);
    const reviewWarn = review ? "Data fora do esquema da bula: confira com o veterinário." : null;
    const first = () => {
      const byGap = addDays(i.applied, 21);
      const final = addDays(farrowing, -21);
      const date = final > byGap ? final : byGap;
      return plan(
        ordinalDose(1),
        { label: ordinalDose(2), date },
        date === byGap
          ? `21 dias depois da 1ª · ${SUISENG_REF}.`
          : `21 dias antes do parto previsto (${br(farrowing)}) · ${SUISENG_REF}.`,
        date >= farrowing
          ? `A 2ª dose cai depois do parto previsto (${br(farrowing)}): confira com o veterinário.`
          : null,
      );
    };
    if (
      i.chosen === ordinalDose(1) ||
      (!i.chosen && !established && steps[0]?.applied === i.applied)
    )
      return first();
    if (
      i.chosen === ordinalDose(2) ||
      (!i.chosen && !established && steps[1]?.applied === i.applied)
    )
      return plan(ordinalDose(2), null, `${done} · ${SUISENG_REF}.`, reviewWarn);
    if (i.chosen === BOOSTER || established)
      return plan(BOOSTER, null, `${boosterWhy} · ${SUISENG_REF}.`, reviewWarn);
    // Aplicação antes da data da bula: conta como 1ª se não houver outra neste ciclo.
    if (!before.some((b) => b.date >= c.cover!)) return first();
    return plan(
      ordinalDose(2),
      null,
      `${done} · ${SUISENG_REF}.`,
      "Menos de 21 dias depois da 1ª dose: confira com o veterinário.",
    );
  }
  // Sem data de cobertura (ou parto previsto já passado): conta pelas doses registradas.
  const label =
    i.chosen && SUISENG_OPTIONS.includes(i.chosen)
      ? i.chosen
      : before.length === 0
        ? ordinalDose(1)
        : before.length === 1
          ? ordinalDose(2)
          : BOOSTER;
  const due =
    c?.pregnant && farrowing && i.applied >= farrowing
      ? `O parto previsto (${br(farrowing)}) já chegou: confira com o veterinário.`
      : null;
  if (label === ordinalDose(1))
    return plan(
      label,
      { label: ordinalDose(2), date: addDays(i.applied, 21) },
      `21 dias depois da 1ª · ${SUISENG_REF}.`,
      due,
    );
  // Reforço sem data do parto: repete o intervalo que a granja escreveu da última vez.
  const again = learned(i, label);
  if (again) return plan(label, again.next, again.basis, due, "historico");
  return plan(
    label,
    null,
    `${label === BOOSTER ? boosterWhy : done} (bula). Sem data da cobertura: escreva a data se quiser o lembrete; nas próximas vezes o app repete o mesmo intervalo.`,
    due,
  );
}

/** O intervalo que a granja escreveu da última vez para a mesma dose desta vacina. */
function learned(i: DosePlanInput, label: string): Pick<DosePlan, "next" | "basis"> | null {
  const key = vaccineKey(i.vaccine);
  const ref = (i.history ?? [])
    .filter(
      (r) =>
        vaccineKey(r.vaccine_name) === key &&
        !!r.next_due_date &&
        r.next_due_date > r.vaccination_date &&
        readDoseNote(r.notes)?.label === label,
    )
    .sort((a, b) => b.vaccination_date.localeCompare(a.vaccination_date))[0];
  if (!ref) return null;
  const gap = daysBetween(ref.vaccination_date, ref.next_due_date!);
  return {
    next: {
      label: readDoseNote(ref.notes)?.next ?? "Próxima dose",
      date: addDays(i.applied, gap),
    },
    basis: `Mesmo intervalo da última ${lower(label)} lançada na granja (${gap} dias, em ${br(ref.vaccination_date)}). Confira.`,
  };
}

function fromHistory(i: DosePlanInput, before: ReturnType<typeof earlier>): DosePlan {
  // A dose anotada na aplicação anterior diz qual é esta; sem anotação, conta as aplicações.
  const lastNext = before.length ? readDoseNote(before[before.length - 1]!.notes)?.next : null;
  const auto =
    lastNext && GENERIC.includes(lastNext)
      ? lastNext
      : before.length === 0
        ? ordinalDose(1)
        : before.length === 1
          ? ordinalDose(2)
          : BOOSTER;
  const label = i.chosen && GENERIC.includes(i.chosen) ? i.chosen : auto;
  if (label === SINGLE_DOSE)
    return {
      label,
      options: GENERIC,
      next: null,
      basis: "Dose única: sem próxima dose.",
      source: "nenhuma",
      warn: null,
    };
  const again = learned(i, label);
  if (again) return { label, options: GENERIC, ...again, source: "historico", warn: null };
  return {
    label,
    options: GENERIC,
    next: null,
    basis:
      "Sem protocolo para esta vacina: escreva a data da próxima dose uma vez. Nas próximas vezes o app preenche sozinho com o mesmo intervalo.",
    source: "nenhuma",
    warn: null,
  };
}

// ---- Lista única de doses pendentes ---------------------------------------------------------

export type DueDose = {
  id: string;
  date: string;
  status: "atrasada" | "hoje" | "proxima" | "programada";
  daysLate: number;
  target: "matriz" | "leitegada" | "grupo";
  sowId: string | null;
  litterId: string | null;
  who: string;
  vaccine: string;
  /** Dose ("2ª dose", "Reforço"); vazio nas referências gerais. */
  label: string;
  /** Título do lembrete (vacina e dose). */
  title: string;
  basis: string;
  source: "protocolo" | "referencia" | "suiseng" | "anotada";
  href: "/vacinas" | "/maternidade" | "/gestacao" | "/sanidade";
  action?: AutoAction;
  review: boolean;
};

type DueSow = { id: string; ear_tag: string; status: string; archived_at?: string | null };
type DueCycle = {
  id: string;
  sow_id: string;
  breeding_date: string;
  expected_farrowing: string | null;
  cycle_status: string;
};
type DueLitter = {
  id: string;
  sow_id: string;
  farrowing_date: string;
  status: string;
  breeding_id?: string | null;
};
export type DueInput = {
  today: string;
  sows: DueSow[];
  cycles: DueCycle[];
  litters: DueLitter[];
  records: DoseRecord[];
  protocols: SeriesProto[];
  gestationDays?: number;
  /** Itens do calendário automático (protocolos e referências de vacina). */
  auto: AutoItem[];
  suiseng: SuisengRow[];
};

type VaccineAction = Exclude<AutoAction, { type: "sow_med" }>;
const isVaccineAction = (a: AutoAction | undefined): a is VaccineAction =>
  !!a && (a.type === "sow_vaccine" || (a.type === "litter" && a.kind === "vacina"));

/** O lembrete é uma vacina (as vacinas vão para a lista única de doses). */
export const isVaccineItem = (i: AutoItem) => isVaccineAction(i.action);

const statusOf = (date: string, today: string): DueDose["status"] =>
  date < today
    ? "atrasada"
    : date === today
      ? "hoje"
      : date <= addDays(today, 7)
        ? "proxima"
        : "programada";

/** Ciclo atual da matriz para a conta das doses: cobertura ativa ou leitegada na maternidade. */
export function doseCycleFor(
  sowId: string,
  cycles: DueCycle[],
  litters: DueLitter[],
  gestationDays = 114,
): DoseCycle | null {
  const b = cycles
    .filter((x) => x.sow_id === sowId && x.cycle_status === "ativo")
    .sort((a, c) => c.breeding_date.localeCompare(a.breeding_date))[0];
  if (b)
    return {
      start: b.breeding_date,
      cover: b.breeding_date,
      farrowing: b.expected_farrowing ?? addDays(b.breeding_date, gestationDays),
      pregnant: true,
    };
  const l = litters
    .filter((x) => x.sow_id === sowId && x.status === "maternidade")
    .sort((a, c) => c.farrowing_date.localeCompare(a.farrowing_date))[0];
  if (!l) return null;
  const lb = l.breeding_id ? cycles.find((x) => x.id === l.breeding_id) : undefined;
  return {
    start: lb?.breeding_date ?? l.farrowing_date,
    cover: lb?.breeding_date ?? null,
    farrowing: l.farrowing_date,
    pregnant: false,
  };
}

/** Animal do registro (matriz, leitegada, leitão ou grupo), para achar a última aplicação. */
export function animalKey(r: DoseRecord): string | null {
  if (r.animal_scope === "matriz") return r.sow_id ? `m:${r.sow_id}` : null;
  if (r.animal_scope === "leitegada") return r.litter_id ? `l:${r.litter_id}` : null;
  if (r.animal_scope === "leitao")
    return r.litter_id ? `p:${r.litter_id}:${normName(r.piglet_identifier ?? "")}` : null;
  return `g:${normName(r.target_group ?? "")}:${r.pen_id ?? ""}`;
}

/** Última aplicação de cada vacina em cada animal: a próxima dose anotada nela é a que vale. */
export function latestApplications(records: DoseRecord[]) {
  const last = new Map<string, DoseRecord>();
  for (const r of records) {
    const a = animalKey(r);
    if (!a) continue;
    const k = `${a}|${vaccineKey(r.vaccine_name)}`;
    const cur = last.get(k);
    if (
      !cur ||
      r.vaccination_date > cur.vaccination_date ||
      (r.vaccination_date === cur.vaccination_date && !cur.next_due_date && !!r.next_due_date)
    )
      last.set(k, r);
  }
  return [...last.values()];
}

/**
 * Doses pendentes de todas as fontes, uma por animal e vacina:
 * protocolo/referência do calendário automático, cronograma SUISENG e próxima dose anotada.
 */
export function dueDoses(i: DueInput): DueDose[] {
  const gest = i.gestationDays ?? 114;
  const today = i.today;
  const tag = new Map(i.sows.map((s) => [s.id, s.ear_tag]));
  const active = new Set(
    i.sows.filter((s) => !s.archived_at && isActiveSowStatus(s.status)).map((s) => s.id),
  );
  const sowSeries = vaccineSeries(i.protocols, "matriz", gest);
  const litterSeries = vaccineSeries(i.protocols, "leitegada", gest);
  // Mesma vacina com nomes diferentes (nome do protocolo x produto) conta como uma só.
  const canon = (target: string, name: string) => {
    const list = target === "matriz" ? sowSeries : target === "leitegada" ? litterSeries : [];
    const s = findSeries(list, name);
    return s ? `s:${s.key}` : vaccineKey(name);
  };
  const out: DueDose[] = [];
  const covered = new Set<string>();
  const suisengSows = new Set(i.suiseng.map((r) => r.sowId));
  const protocolSuiseng = sowSeries.some((s) => s.validated && [...s.names].some(isSuiseng));

  // 1. Calendário automático (protocolos validados e referências gerais).
  for (const it of i.auto) {
    const a = it.action;
    if (!isVaccineAction(a)) continue;
    const sowId = a.sowId;
    const litterId = a.type === "litter" ? a.litterId : null;
    const target = a.type === "litter" ? "leitegada" : "matriz";
    const reference = it.detail.startsWith("Referência");
    // Vacina pré-parto de referência: na porca com cronograma SUISENG, vale o SUISENG.
    if (reference && target === "matriz" && suisengSows.has(sowId) && !protocolSuiseng) continue;
    covered.add(`${litterId ? `l:${litterId}` : `m:${sowId}`}|${canon(target, a.name)}`);
    out.push({
      id: it.id,
      date: it.date,
      status: statusOf(it.date, today),
      daysLate: Math.max(0, daysBetween(it.date, today)),
      target,
      sowId,
      litterId,
      who: it.who,
      vaccine: a.name,
      label: a.dose ?? "",
      title: it.title,
      basis: it.detail,
      source: reference ? "referencia" : "protocolo",
      href: it.href === "/maternidade" ? "/maternidade" : "/vacinas",
      action: a,
      review: false,
    });
  }

  // 2. Cronograma SUISENG (bula), quando o veterinário não validou um protocolo próprio dele.
  if (!protocolSuiseng)
    for (const r of i.suiseng) {
      if (!r.next) continue;
      const k = `m:${r.sowId}|suiseng`;
      if (covered.has(k)) continue;
      covered.add(k);
      const step = r.next;
      const first = step.label.startsWith("1ª");
      const second = step.label.startsWith("2ª");
      const label = first ? ordinalDose(1) : second ? ordinalDose(2) : BOOSTER;
      const nextIfToday = first
        ? {
            label: ordinalDose(2),
            date: (() => {
              const byGap = addDays(today, 21);
              const final = addDays(r.farrowing, -21);
              return final > byGap ? final : byGap;
            })(),
          }
        : null;
      out.push({
        id: `suiseng-${r.sowId}-${label}`,
        date: step.date,
        status: statusOf(step.date, today),
        daysLate: Math.max(0, daysBetween(step.date, today)),
        target: "matriz",
        sowId: r.sowId,
        litterId: null,
        who: `Matriz ${r.tag}`,
        vaccine: "SUISENG",
        label,
        title: `SUISENG · ${label}`,
        basis: first
          ? `42 dias antes do parto (previsto ${br(r.farrowing)}) · bula.`
          : second
            ? `21 dias depois da 1ª dose, até 21 dias antes do parto · bula.`
            : `21 dias antes do parto (previsto ${br(r.farrowing)}) · bula.`,
        source: "suiseng",
        href: "/vacinas",
        action: {
          type: "sow_vaccine",
          sowId: r.sowId,
          name: "SUISENG",
          dose: label,
          next: nextIfToday,
        },
        review: r.review,
      });
    }

  // 3. Próxima dose anotada na última aplicação (o que não estiver acima).
  const litterById = new Map(i.litters.map((l) => [l.id, l]));
  for (const r of latestApplications(i.records)) {
    if (!r.next_due_date) continue;
    const scope = r.animal_scope;
    let target: DueDose["target"];
    let who: string;
    let sowId: string | null = r.sow_id;
    let litterId: string | null = null;
    if (scope === "matriz") {
      if (!r.sow_id || !active.has(r.sow_id)) continue;
      target = "matriz";
      who = `Matriz ${tag.get(r.sow_id) ?? "?"}`;
    } else if (scope === "leitegada" || scope === "leitao") {
      const l = r.litter_id ? litterById.get(r.litter_id) : undefined;
      if (!l || l.status === "cancelada") continue;
      target = "leitegada";
      litterId = l.id;
      sowId = l.sow_id;
      const t = tag.get(l.sow_id) ?? "?";
      who =
        scope === "leitao"
          ? `Leitão ${r.piglet_identifier ?? ""} (da ${t})`.replace("  ", " ")
          : `Leitegada da ${t}${l.status === "desmamada" ? " (desmamada)" : ""}`;
    } else {
      target = "grupo";
      who = r.target_group?.trim() || "Grupo";
    }
    const animal =
      scope === "matriz" ? `m:${r.sow_id}` : litterId ? `l:${litterId}` : animalKey(r)!;
    const k = `${animal}|${canon(target, r.vaccine_name)}`;
    if (covered.has(k)) continue;
    covered.add(k);
    const note = readDoseNote(r.notes);
    const label = note?.next ?? "Próxima dose";
    const action: VaccineAction | undefined =
      target === "matriz" && sowId
        ? { type: "sow_vaccine", sowId, name: r.vaccine_name.trim() }
        : target === "leitegada" && litterId && sowId && scope === "leitegada"
          ? {
              type: "litter",
              litterId,
              sowId,
              kind: "vacina",
              name: r.vaccine_name.trim(),
            }
          : undefined;
    if (action) {
      const plan = planDose({
        target: target === "matriz" ? "matriz" : "leitegada",
        vaccine: r.vaccine_name,
        applied: today,
        prior: i.records
          .filter(
            (x) =>
              animalKey(x) === animalKey(r) &&
              vaccineKey(x.vaccine_name) === vaccineKey(r.vaccine_name),
          )
          .map((x) => ({
            date: x.vaccination_date,
            next: x.next_due_date,
            notes: x.notes ?? null,
          })),
        cycle:
          target === "matriz" && sowId
            ? doseCycleFor(sowId, i.cycles, i.litters, gest)
            : litterId
              ? {
                  start: litterById.get(litterId)!.farrowing_date,
                  cover: null,
                  farrowing: litterById.get(litterId)!.farrowing_date,
                }
              : null,
        protocols: i.protocols,
        gestationDays: gest,
        history: i.records.filter((x) => x.animal_scope === scope),
        chosen: note?.next ?? null,
      });
      action.dose = plan.label;
      action.next = plan.next;
    }
    out.push({
      id: `anotada-${r.id ?? k}`,
      date: r.next_due_date,
      status: statusOf(r.next_due_date, today),
      daysLate: Math.max(0, daysBetween(r.next_due_date, today)),
      target,
      sowId,
      litterId,
      who,
      vaccine: r.vaccine_name.trim(),
      label,
      title: `${r.vaccine_name.trim()} · ${label}`,
      basis: `Data anotada na aplicação de ${br(r.vaccination_date)}${note ? ` (${lower(note.label)})` : ""}.`,
      source: "anotada",
      href: target === "grupo" ? "/sanidade" : target === "leitegada" ? "/maternidade" : "/vacinas",
      ...(action ? { action } : {}),
      review: false,
    });
  }

  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.who.localeCompare(b.who, "pt-BR", { numeric: true }),
  );
}

/** Lembretes do calendário com as vacinas trocadas pela lista única de doses (janela da tela). */
export function withDueDoses(
  items: AutoItem[],
  doses: DueDose[],
  today: string,
  ahead: number,
  back: number,
): AutoItem[] {
  const from = addDays(today, -back);
  const to = addDays(today, ahead);
  const vaccines: AutoItem[] = doses
    .filter((d) => d.date >= from && d.date <= to)
    .map((d) => ({
      id: d.id,
      date: d.date,
      title: d.title,
      detail: d.basis,
      who: d.who,
      href: d.href,
      status: d.date < today ? "atrasado" : d.date === today ? "hoje" : "proximo",
      ...(d.action ? { action: d.action } : {}),
    }));
  return [...items.filter((i) => !isVaccineItem(i)), ...vaccines].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.who.localeCompare(b.who, "pt-BR", { numeric: true }),
  );
}

/**
 * Calendário automático: gera os manejos a partir da data da cobertura (matriz) e da
 * data do parto (leitegada). Nada é gravado aqui.
 * - Vacinas, ferro e vermífugo seguem os protocolos VALIDADOS pelo veterinário quando
 *   existem; sem protocolo, usa datas de referência geral (marcadas como referência).
 * - O que já foi registrado (vacina na porca no ciclo, ferro/vacina na leitegada) some.
 */
// Compartilhado entre o app (src/lib/farm/auto-schedule.ts reexporta) e o bot do WhatsApp:
// sem dependências, para rodar no navegador e no Deno.
import {
  addDaysISO as addDays,
  nextThursday,
  weaningThursday as weaningDateFor,
} from "./weaning-answer.ts";
import {
  distinctShots,
  followingDose,
  nextSeriesDose,
  normName,
  vaccineSeries,
  type SeriesDose,
} from "./vaccine-series.ts";

const daysBetween = (from: string, to: string) =>
  Math.round(
    (new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000,
  );

export type AutoStep = { offset: number; title: string; detail: string; key: string };

/** Dias contados a partir da cobertura/inseminação (gestação padrão de 114 dias). */
export const SOW_STEPS: AutoStep[] = [
  {
    key: "cio",
    offset: 18,
    title: "Observar retorno ao cio",
    detail: "Observar do dia 18 ao 21. Se não voltar ao cio, provável gestação.",
  },
  {
    key: "diag",
    offset: 28,
    title: "Diagnóstico de gestação",
    detail: "Ultrassom ou confirmação entre 28 e 35 dias.",
  },
  {
    key: "vac",
    offset: 93,
    title: "Vacina pré-parto",
    detail:
      "Referência: cerca de 21 dias antes do parto (leitoas: 1ª dose ~42 dias antes). Vacina e dia: veterinário.",
  },
  {
    key: "verm",
    offset: 104,
    title: "Vermífugo antes da maternidade",
    detail: "Referência: cerca de 10 dias antes do parto.",
  },
  {
    key: "mat",
    offset: 109,
    title: "Levar para a maternidade",
    detail: "Lavar a matriz e a baia; levar cerca de 5 dias antes do parto.",
  },
  {
    key: "parto",
    offset: 114,
    title: "Parto previsto",
    detail: "Gestação média de 114 dias (pode variar de 112 a 117).",
  },
];

/** Dias contados a partir do parto. */
export const LITTER_STEPS: AutoStep[] = [
  {
    key: "colostro",
    offset: 0,
    title: "Colostro e aquecimento",
    detail: "Garantir que todos mamem nas primeiras horas; escamoteador aquecido.",
  },
  {
    key: "ferro",
    offset: 3,
    title: "Aplicar ferro nos leitões",
    detail: "Ferro injetável do dia 1 ao 3 de vida.",
  },
  {
    key: "castra",
    offset: 5,
    title: "Castração dos machos",
    detail: "Fazer até o 7º dia de vida.",
  },
  {
    key: "vac",
    offset: 21,
    title: "Vacina dos leitões",
    detail: "Referência: circovírus e micoplasma por volta de 21 dias.",
  },
  {
    key: "desmame",
    offset: 24,
    title: "Desmame (quinta-feira)",
    detail: "Na quinta em que a leitegada tiver a idade mínima de desmame.",
  },
];

/** Setor de maternidade pelo nome (ex.: "Maternidade", "Sala de maternidade 2"). */
export const isMaternityPen = (p: { sector: string }) =>
  p.sector.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().includes("matern");

/** Referência geral para a 1ª cobertura da leitoa (dias de vida). */
export const GILT_FIRST_SERVICE_DAYS = 210;

/** Dose que o "Feito" anota e a próxima já calculada (aplicando hoje), pelo esquema da vacina. */
export type DoseMark = {
  dose?: string;
  next?: { label: string; date: string } | null;
};

/** O que o botão "Feito" registra. */
export type AutoAction =
  | ({ type: "sow_vaccine"; sowId: string; name: string } & DoseMark)
  | { type: "sow_med"; sowId: string; name: string }
  | ({
      type: "litter";
      litterId: string;
      sowId: string;
      kind: "vacina" | "ferro" | "medicacao" | "castracao";
      name: string;
    } & DoseMark);

export type AutoItem = {
  id: string;
  date: string;
  title: string;
  detail: string;
  who: string;
  href: "/gestacao" | "/maternidade" | "/vacinas" | "/tarefas" | "/sanidade";
  /** Atalho para registrar direto (ex.: cobertura da porca no manejo guiado). */
  shortcut?:
    | { fluxo: "cobertura"; matriz: string }
    | { fluxo: "parto"; ciclo: string }
    | { fluxo: "desmame"; leitegada: string };
  status: "atrasado" | "hoje" | "proximo";
  action?: AutoAction;
  /** Levar a porca para uma baia da maternidade. */
  move?: { sowId: string };
  /** Diagnóstico de gestação pendente deste ciclo. */
  diagnose?: { breedingId: string; sowId: string; breedingDate: string };
  /** Observação do retorno ao cio deste ciclo. */
  heat?: { breedingId: string; sowId: string; breedingDate: string };
  /** Dia em que era para ter sido feito (passou para hoje; desmame: para a próxima quinta). */
  carriedFrom?: string;
};

/** Até quantos dias um manejo sem registro continua passando para o dia seguinte. */
export const CARRY_DAYS = 30;

/**
 * O que não foi feito no dia passa para o dia seguinte, e assim por diante, até ser registrado.
 * O desmame passa para a próxima quinta, o dia de desmame da granja. Nada é gravado: muda só o
 * dia em que o lembrete aparece, e a data original continua à vista.
 */
export function carriedDate(date: string, today: string, weaning = false): string {
  if (date >= today) return date;
  return weaning ? nextThursday(today) : today;
}

/** Tarefa de desmame pelo título ("Desmame previsto · 123", "Desmamar a 123"). */
export const isWeaningTitle = (title: string) => /^\s*desmam/i.test(title);

/** Aplica a regra de passar para o dia seguinte nos itens do calendário automático. */
export function carryOver(items: AutoItem[], today: string): AutoItem[] {
  return items
    .map((i): AutoItem => {
      if (i.date >= today) return i;
      const date = carriedDate(i.date, today, i.shortcut?.fluxo === "desmame");
      return { ...i, date, carriedFrom: i.date, status: date === today ? "hoje" : "proximo" };
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.carriedFrom ?? a.date).localeCompare(b.carriedFrom ?? b.date),
    );
}

type Cycle = {
  id: string;
  sow_id: string;
  breeding_date: string;
  cycle_status: string;
  pregnancy_check: string;
  heat_check: string;
};
type Lit = {
  id: string;
  sow_id: string;
  farrowing_date: string;
  status: string;
  weaning_date?: string | null;
};
type Proto = {
  id: string;
  name: string;
  product: string | null;
  kind: string;
  target: string;
  anchor: string;
  offset_days: number;
  repeat_every_days?: number | null;
  active: boolean;
  validated_at: string | null;
};
/** Vacina registrada; a próxima dose anotada (se houver) manda na data da dose seguinte. */
type VacRec = {
  vaccine_name: string;
  vaccination_date: string;
  next_due_date?: string | null;
};
export type AutoOptions = {
  /** Plantel ativo: porca fora da lista (arquivada), descartada ou morta não gera lembrete. */
  sows?: {
    id: string;
    status: string;
    archived_at?: string | null;
    category?: string | null;
    birth_date?: string | null;
    weight_kg?: number | null;
    pen_id?: string | null;
  }[];
  /** Baias do setor de maternidade: porca já numa delas não precisa do aviso "Levar". */
  maternityPens?: string[];
  gestationDays?: number;
  /** Idade mínima de desmame (dias); o desmame cai na quinta seguinte. */
  weaningAgeDays?: number;
  protocols?: Proto[];
  sowVaccines?: (VacRec & { sow_id: string | null })[];
  sowMeds?: { sow_id: string | null; product_name: string; administration_start: string }[];
  litterVaccines?: (VacRec & { litter_id: string | null })[];
  litterMeds?: { litter_id: string | null; product_name: string; administration_start: string }[];
  piglets?: {
    litter_id: string;
    status: string;
    iron_date: string | null;
    sex?: string | null;
    castration_date?: string | null;
  }[];
};

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const label = (p: Proto) => p.product?.trim() || p.name;
const names = (p: Proto) => new Set([p.name, p.product].filter((x): x is string => !!x).map(norm));
const SOW_KINDS = ["vacina", "vermifugacao"];
const LITTER_KINDS = ["vacina", "ferro", "medicacao"];

/** Protocolos que viram lembrete neste calendário (os demais, como entrada de lote, só na agenda). */
export const coveredByCalendar = (p: { target: string; kind: string; anchor: string }) =>
  (p.target === "matriz" &&
    SOW_KINDS.includes(p.kind) &&
    (p.anchor === "parto" || p.anchor === "cobertura")) ||
  (p.target === "leitegada" &&
    LITTER_KINDS.includes(p.kind) &&
    (p.anchor === "parto" || p.anchor === "nascimento"));

export function autoSchedule(
  cycles: Cycle[],
  litters: Lit[],
  tag: (sowId: string) => string,
  today: string,
  ahead = 14,
  back = 7,
  opts: AutoOptions = {},
): AutoItem[] {
  const gest = opts.gestationDays ?? 114;
  const valid = (opts.protocols ?? []).filter((p) => p.active && p.validated_at);
  const sowProtos = valid.filter((p) => p.target === "matriz" && coveredByCalendar(p));
  const litterProtos = valid.filter((p) => p.target === "leitegada" && coveredByCalendar(p));
  // Vacinas do mesmo produto viram um esquema (1ª dose, 2ª dose…) em vez de lembretes soltos.
  const sowSeries = vaccineSeries(sowProtos, "matriz", gest);
  const litterSeries = vaccineSeries(litterProtos, "leitegada", gest);
  const out: AutoItem[] = [];
  const push = (
    id: string,
    base: string,
    s: AutoStep,
    who: string,
    href: AutoItem["href"],
    action?: AutoAction,
    stepBack = back,
    shortcut?: AutoItem["shortcut"],
    /** Ciclo da porca: habilita diagnóstico/observação de cio direto no aviso. */
    cycle?: AutoItem["diagnose"],
  ) => {
    const date = addDays(base, s.offset);
    const d = daysBetween(today, date);
    if (d > ahead || d < -stepBack) return;
    out.push({
      id: `${id}-${s.key}`,
      date,
      title: s.title,
      detail: s.detail,
      who,
      href,
      status: d < 0 ? "atrasado" : d === 0 ? "hoje" : "proximo",
      ...(action ? { action } : {}),
      ...(shortcut ? { shortcut } : {}),
      ...(s.key === "diag" && cycle ? { diagnose: cycle } : {}),
      ...(s.key === "cio" && cycle ? { heat: cycle } : {}),
      ...(s.key === "mat" && cycle ? { move: { sowId: cycle.sowId } } : {}),
    });
  };

  for (const c of cycles) {
    if (c.cycle_status !== "ativo") continue;
    const who = "Matriz " + tag(c.sow_id);
    const mine = (opts.sowVaccines ?? []).filter(
      (v) => v.sow_id === c.sow_id && v.vaccination_date >= c.breeding_date,
    );
    const myMeds = (opts.sowMeds ?? []).filter(
      (m) => m.sow_id === c.sow_id && m.administration_start >= c.breeding_date,
    );
    for (const s of SOW_STEPS) {
      // Com o diagnóstico feito, observar o cio não faz mais sentido.
      if (s.key === "cio" && (c.heat_check !== "pendente" || c.pregnancy_check !== "pendente"))
        continue;
      if (s.key === "diag" && c.pregnancy_check !== "pendente") continue;
      if (s.key === "mat") {
        const pen = opts.sows?.find((x) => x.id === c.sow_id)?.pen_id;
        if (pen && opts.maternityPens?.includes(pen)) continue;
      }
      if (s.key === "vac" || s.key === "verm") {
        if (sowProtos.length) continue; // o protocolo do veterinário manda
        if (s.key === "verm") {
          // Referência: some com vermífugo registrado no fim da gestação deste ciclo.
          if (
            myMeds.some(
              (m) =>
                m.administration_start >= addDays(c.breeding_date, 60) &&
                /verm|ivomec|dectomax|doramec|abamec|fenbend|albend|levamis|panacur/.test(
                  norm(m.product_name),
                ),
            )
          )
            continue;
          push(c.id, c.breeding_date, { ...s, offset: gest - 10 }, who, "/gestacao", {
            type: "sow_med",
            sowId: c.sow_id,
            name: "Vermífugo",
          });
          continue;
        }
        if (s.key === "vac") {
          // Referência: some quando houver vacina registrada no fim da gestação deste ciclo.
          if (mine.some((v) => v.vaccination_date >= addDays(c.breeding_date, 60))) continue;
          push(c.id, c.breeding_date, { ...s, offset: gest - 21 }, who, "/gestacao", {
            type: "sow_vaccine",
            sowId: c.sow_id,
            name: "Vacina pré-parto",
          });
          continue;
        }
      }
      const offset =
        s.key === "parto"
          ? gest
          : s.key === "mat"
            ? gest - 5
            : s.key === "vac"
              ? gest - 21
              : s.key === "verm"
                ? gest - 10
                : s.offset;
      push(
        c.id,
        c.breeding_date,
        { ...s, offset },
        who,
        "/gestacao",
        undefined,
        back,
        s.key === "parto" ? { fluxo: "parto", ciclo: c.id } : undefined,
        { breedingId: c.id, sowId: c.sow_id, breedingDate: c.breeding_date },
      );
    }
    for (const p of sowProtos) {
      if (p.kind === "vacina") continue; // vacinas: pelo esquema de doses, logo abaixo
      const offset = p.anchor === "parto" ? gest + p.offset_days : p.offset_days;
      if (myMeds.some((m) => names(p).has(norm(m.product_name)))) continue;
      push(
        c.id,
        c.breeding_date,
        { key: `p${p.id}`, offset, title: label(p), detail: "Protocolo do veterinário." },
        who,
        "/gestacao",
        { type: "sow_med", sowId: c.sow_id, name: label(p) },
      );
    }
    // Vacinas: uma dose por vez, na ordem do esquema (1ª, 2ª…), contando o que já foi aplicado.
    const at = (d: SeriesDose) => addDays(c.breeding_date, d.pos);
    for (const s of sowSeries) {
      const from = addDays(c.breeding_date, Math.min(0, s.doses[0]!.pos));
      const shots = distinctShots(
        (opts.sowVaccines ?? []).filter(
          (v) =>
            v.sow_id === c.sow_id &&
            v.vaccination_date >= from &&
            s.names.has(normName(v.vaccine_name)),
        ),
      );
      const nx = nextSeriesDose(s, shots, at);
      if (!nx) continue;
      const many = s.doses.length > 1;
      const after = followingDose(s, nx.index, today, at);
      push(
        c.id,
        c.breeding_date,
        {
          key: `p${nx.dose.proto.id}`,
          offset: daysBetween(c.breeding_date, nx.date),
          title: many ? `${s.name} · ${nx.label}` : label(nx.dose.proto),
          detail: many
            ? `Protocolo do veterinário · ${nx.index + 1}ª de ${s.doses.length} doses.`
            : "Protocolo do veterinário.",
        },
        who,
        "/gestacao",
        {
          type: "sow_vaccine",
          sowId: c.sow_id,
          name: s.name,
          dose: nx.label,
          next: after ? { label: after.label, date: after.date } : null,
        },
        many ? Math.max(back, 30) : back,
      );
    }
  }

  for (const l of litters) {
    if (l.status !== "maternidade") continue;
    const who = "Leitegada da " + tag(l.sow_id);
    const vacs = (opts.litterVaccines ?? []).filter(
      (v) => v.litter_id === l.id && v.vaccination_date >= l.farrowing_date,
    );
    const meds = (opts.litterMeds ?? []).filter(
      (m) => m.litter_id === l.id && m.administration_start >= l.farrowing_date,
    );
    const alive = (opts.piglets ?? []).filter((p) => p.litter_id === l.id && p.status === "ativo");
    const allIron = alive.length > 0 && alive.every((p) => p.iron_date);
    const appliedName = (set: Set<string>) =>
      vacs.some((v) => set.has(norm(v.vaccine_name))) ||
      meds.some((m) => set.has(norm(m.product_name)));
    for (const s of LITTER_STEPS) {
      if (s.key === "ferro") {
        if (litterProtos.some((p) => p.kind === "ferro")) continue;
        if (allIron || meds.some((m) => norm(m.product_name).includes("ferr"))) continue;
        push(l.id, l.farrowing_date, s, who, "/maternidade", {
          type: "litter",
          litterId: l.id,
          sowId: l.sow_id,
          kind: "ferro",
          name: "Ferro",
        });
        continue;
      }
      if (s.key === "castra") {
        // Some quando houver castração anotada na leitegada ou todos os machos identificados castrados.
        const males = alive.filter((p) => p.sex === "macho");
        if (males.length > 0 && males.every((p) => p.castration_date)) continue;
        if (meds.some((m) => norm(m.product_name).includes("castra"))) continue;
        push(l.id, l.farrowing_date, s, who, "/maternidade", {
          type: "litter",
          litterId: l.id,
          sowId: l.sow_id,
          kind: "castracao",
          name: "Castração dos machos",
        });
        continue;
      }
      if (s.key === "vac") {
        if (litterProtos.some((p) => p.kind === "vacina")) continue;
        if (vacs.some((v) => v.vaccination_date >= addDays(l.farrowing_date, 14))) continue;
        push(l.id, l.farrowing_date, s, who, "/maternidade", {
          type: "litter",
          litterId: l.id,
          sowId: l.sow_id,
          kind: "vacina",
          name: "Vacina dos leitões",
        });
        continue;
      }
      if (s.key === "desmame") {
        const wd = weaningDateFor(l.farrowing_date, opts.weaningAgeDays ?? 21);
        push(
          l.id,
          l.farrowing_date,
          { ...s, offset: daysBetween(l.farrowing_date, wd) },
          who,
          "/maternidade",
          undefined,
          60, // desmame atrasado continua aparecendo até ser feito
          { fluxo: "desmame", leitegada: l.id },
        );
        continue;
      }
      // Colostro só no dia; o resto com a janela normal.
      push(
        l.id,
        l.farrowing_date,
        s,
        who,
        "/maternidade",
        undefined,
        s.key === "colostro" ? 0 : back,
      );
    }
    for (const p of litterProtos) {
      if (p.kind === "vacina") continue; // vacinas: pelo esquema de doses, logo abaixo
      if (
        appliedName(names(p)) ||
        (p.kind === "ferro" && (allIron || meds.some((m) => norm(m.product_name).includes("ferr"))))
      )
        continue;
      push(
        l.id,
        l.farrowing_date,
        {
          key: `p${p.id}`,
          offset: p.offset_days,
          title: label(p),
          detail: `Protocolo do veterinário · ${p.offset_days}º dia de vida.`,
        },
        who,
        "/maternidade",
        {
          type: "litter",
          litterId: l.id,
          sowId: l.sow_id,
          kind: p.kind as "ferro" | "medicacao",
          name: label(p),
        },
      );
    }
    // Vacinas dos leitões: uma dose por vez, na ordem do esquema (1ª, 2ª…).
    const at = (d: SeriesDose) => addDays(l.farrowing_date, d.offset);
    for (const s of litterSeries) {
      const from = addDays(l.farrowing_date, Math.min(0, s.doses[0]!.pos));
      const shots = distinctShots(
        (opts.litterVaccines ?? []).filter(
          (v) =>
            v.litter_id === l.id &&
            v.vaccination_date >= from &&
            s.names.has(normName(v.vaccine_name)),
        ),
      );
      const nx = nextSeriesDose(s, shots, at);
      if (!nx) continue;
      const many = s.doses.length > 1;
      const after = followingDose(s, nx.index, today, at);
      const day = daysBetween(l.farrowing_date, nx.date);
      push(
        l.id,
        l.farrowing_date,
        {
          key: `p${nx.dose.proto.id}`,
          offset: day,
          title: many ? `${s.name} · ${nx.label}` : label(nx.dose.proto),
          detail: many
            ? `Protocolo do veterinário · ${nx.index + 1}ª de ${s.doses.length} doses · ${day}º dia de vida.`
            : `Protocolo do veterinário · ${day}º dia de vida.`,
        },
        who,
        "/maternidade",
        {
          type: "litter",
          litterId: l.id,
          sowId: l.sow_id,
          kind: "vacina",
          name: s.name,
          dose: nx.label,
          next: after ? { label: after.label, date: after.date } : null,
        },
        many ? Math.max(back, 30) : back,
      );
    }
  }
  // Depois do desmame: cio esperado em 3 a 7 dias. Some quando a cobertura é registrada.
  const gone = new Set(
    (opts.sows ?? [])
      .filter((s) => s.archived_at || ["descartada", "morta", "vendida"].includes(s.status))
      .map((s) => s.id),
  );
  const lastWean = new Map<string, Lit>();
  for (const l of litters) {
    if (l.status !== "desmamada" || !l.weaning_date) continue;
    const prev = lastWean.get(l.sow_id);
    if (!prev || prev.weaning_date! < l.weaning_date) lastWean.set(l.sow_id, l);
  }
  for (const [sowId, l] of lastWean) {
    if (gone.has(sowId) || (opts.sows && !opts.sows.some((s) => s.id === sowId))) continue;
    const w = l.weaning_date!;
    if (cycles.some((c) => c.sow_id === sowId && c.breeding_date >= w)) continue;
    if (litters.some((x) => x.sow_id === sowId && x.farrowing_date > w)) continue;
    push(
      `w${l.id}`,
      w,
      {
        key: "cio",
        offset: 4,
        title: "Cio pós-desmame: cobrir",
        detail: `Desmamada em ${w.split("-").reverse().join("/")}. Cio esperado de 3 a 7 dias após o desmame; registre a cobertura.`,
      },
      "Matriz " + tag(sowId),
      "/gestacao",
      undefined,
      Math.max(back, 14), // ao menos duas semanas: porca sem cobertura chama atenção
      { fluxo: "cobertura", matriz: sowId },
    );
  }
  // Leitoa nunca coberta: referência de 1ª cobertura por volta de 210 dias de vida.
  for (const s of opts.sows ?? []) {
    if (gone.has(s.id) || !s.birth_date) continue;
    if (s.category !== "leitoa" && s.category !== "em_preparacao") continue;
    if (cycles.some((c) => c.sow_id === s.id) || litters.some((l) => l.sow_id === s.id)) continue;
    push(
      `g${s.id}`,
      s.birth_date,
      {
        key: "leitoa",
        offset: GILT_FIRST_SERVICE_DAYS,
        title: "Leitoa: idade da 1ª cobertura",
        detail: `Referência: cerca de ${GILT_FIRST_SERVICE_DAYS} dias de vida e 135–150 kg, no 2º ou 3º cio${s.weight_kg ? ` (último peso: ${s.weight_kg} kg)` : ""}. O técnico define.`,
      },
      "Leitoa " + tag(s.id),
      "/gestacao",
      undefined,
      45,
      { fluxo: "cobertura", matriz: s.id },
    );
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.who.localeCompare(b.who, "pt-BR", { numeric: true }),
  );
}

/** Linha do tempo completa de um ciclo (para mostrar na ficha). */
export function cycleTimeline(breedingDate: string, gestationDays = 114) {
  const farrow = addDays(breedingDate, gestationDays);
  return [
    ...SOW_STEPS.map((s) => {
      const offset =
        s.key === "parto"
          ? gestationDays
          : s.key === "mat"
            ? gestationDays - 5
            : s.key === "vac"
              ? gestationDays - 21
              : s.key === "verm"
                ? gestationDays - 10
                : s.offset;
      return { ...s, offset, date: addDays(breedingDate, offset) };
    }),
    ...LITTER_STEPS.filter((s) => s.offset > 0).map((s) => ({
      ...s,
      date: addDays(farrow, s.offset),
    })),
  ];
}

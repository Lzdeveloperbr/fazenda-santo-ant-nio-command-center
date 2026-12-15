/**
 * Esquema de doses das vacinas (1ª dose, 2ª dose, reforço), só com o que a granja cadastrou.
 * - Um esquema = protocolos ativos de vacina do mesmo produto (ou do mesmo nome, quando não há
 *   produto), para o mesmo alvo, em ordem de dia. O intervalo entre as doses é a diferença dos
 *   dias escritos pelo veterinário; "repetir a cada" do último é o reforço.
 * - A dose aplicada fica anotada na 1ª linha da observação ("Dose: 1ª dose · próxima: 2ª dose"),
 *   sem mudar o banco.
 * Nada aqui grava registro nem inventa intervalo. Compartilhado com o bot (Deno): sem dependências.
 */
import { addDaysISO as addDays } from "./weaning-answer.ts";

export type SeriesProto = {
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
export type SeriesDose = {
  proto: SeriesProto;
  anchor: string;
  offset: number;
  /** Dia na linha do tempo: matriz conta da cobertura (parto = cobertura + gestação); leitegada, do parto. */
  pos: number;
};
export type VaccineSeries = {
  key: string;
  /** Produto (ou nome) usado no registro da aplicação. */
  name: string;
  target: string;
  validated: boolean;
  doses: SeriesDose[];
  /** "Repetir a cada" do último protocolo do esquema: reforço. */
  repeat: number | null;
  /** Nomes (normalizados) que contam como esta vacina. */
  names: Set<string>;
};

export const normName = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();

export const ordinalDose = (n: number) => `${n}ª dose`;
export const BOOSTER = "Reforço";
export const SINGLE_DOSE = "Dose única";
export const CYCLE_DOSE = "Dose do ciclo";

const cycleAnchors = new Set(["cobertura", "parto"]);
const litterAnchors = new Set(["parto", "nascimento"]);

/** Esquemas de vacina de um alvo ("matriz" ou "leitegada"). Validados mandam; sem nenhum validado, o rascunho entra marcado. */
export function vaccineSeries(
  protocols: SeriesProto[],
  target: string,
  gestationDays = 114,
): VaccineSeries[] {
  const groups = new Map<string, SeriesProto[]>();
  for (const p of protocols) {
    if (!p.active || p.kind !== "vacina" || p.target !== target) continue;
    const key = normName(p.product?.trim() || p.name);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: VaccineSeries[] = [];
  for (const [key, list] of groups) {
    const valid = list.filter((p) => p.validated_at);
    const use = valid.length ? valid : list;
    const doses = use
      .map((p) => ({
        proto: p,
        anchor: p.anchor,
        offset: p.offset_days,
        pos:
          target === "matriz" && p.anchor === "parto"
            ? gestationDays + p.offset_days
            : p.offset_days,
      }))
      .sort((a, b) => a.pos - b.pos || a.proto.name.localeCompare(b.proto.name, "pt-BR"));
    const first = doses[0]!.proto;
    out.push({
      key,
      name: first.product?.trim() || first.name.trim(),
      target,
      validated: valid.length > 0,
      doses,
      repeat: doses[doses.length - 1]!.proto.repeat_every_days ?? null,
      names: new Set(
        list
          .flatMap((p) => [p.name, p.product])
          .filter((x): x is string => !!x?.trim())
          .map(normName),
      ),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Esquema da vacina pelo nome registrado (produto ou nome do protocolo). */
export function findSeries(series: VaccineSeries[], vaccine: string) {
  const n = normName(vaccine);
  return n ? series.find((s) => s.names.has(n)) : undefined;
}

/** Contado do ciclo (matriz: cobertura/parto) ou do parto da leitegada. */
export function seriesInCycle(s: VaccineSeries) {
  const ok = s.target === "matriz" ? cycleAnchors : litterAnchors;
  return s.doses.every((d) => ok.has(d.anchor));
}

/** Nome da dose de posição `index` (0 = primeira) dentro do esquema. */
export function seriesDoseLabel(s: VaccineSeries, index: number) {
  if (index >= s.doses.length) return BOOSTER;
  if (s.doses.length > 1) return ordinalDose(index + 1);
  if (s.repeat) return index === 0 ? ordinalDose(1) : BOOSTER;
  return s.target === "matriz" && seriesInCycle(s) ? CYCLE_DOSE : SINGLE_DOSE;
}

export type Shot = { date: string; next?: string | null };

/** Uma aplicação por dia (registro repetido no mesmo dia não vira duas doses), em ordem. */
export function distinctShots<
  T extends { vaccination_date: string; next_due_date?: string | null },
>(list: T[]): Shot[] {
  const byDay = new Map<string, Shot>();
  for (const r of list) {
    const cur = byDay.get(r.vaccination_date);
    byDay.set(r.vaccination_date, {
      date: r.vaccination_date,
      next: cur?.next ?? r.next_due_date ?? null,
    });
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Data em que a dose `dose` cai pelo protocolo (base do ciclo ou do parto + dias). */
export type AnchorDate = (dose: SeriesDose) => string | null;

/**
 * Próxima dose do esquema depois das aplicações deste ciclo/leitegada:
 * - 1ª dose: no dia do protocolo;
 * - as seguintes: a data anotada na dose anterior ou, sem ela, o intervalo do protocolo depois da
 *   dose anterior, nunca antes do dia do protocolo.
 */
export function nextSeriesDose(
  s: VaccineSeries,
  shots: Shot[],
  anchorDate: AnchorDate,
): { index: number; dose: SeriesDose; date: string; label: string; gap: number | null } | null {
  const index = shots.length;
  const dose = s.doses[index];
  if (!dose) return null;
  const base = anchorDate(dose);
  if (index === 0)
    return base ? { index, dose, date: base, label: seriesDoseLabel(s, 0), gap: null } : null;
  const prev = shots[index - 1]!;
  const gap = dose.pos - s.doses[index - 1]!.pos;
  const byGap = addDays(prev.date, gap);
  const date = prev.next ?? (base && base > byGap ? base : byGap);
  return { index, dose, date, label: seriesDoseLabel(s, index), gap };
}

/** O que vem depois de aplicar a dose `index` em `applied` (para já anotar a próxima). */
export function followingDose(
  s: VaccineSeries,
  index: number,
  applied: string,
  anchorDate: AnchorDate,
): { label: string; date: string; gap: number; byAnchor: boolean } | null {
  const cur = s.doses[index];
  const nx = s.doses[index + 1];
  if (cur && nx) {
    const gap = nx.pos - cur.pos;
    const byGap = addDays(applied, gap);
    const base = anchorDate(nx);
    const byAnchor = !!base && base > byGap;
    return { label: seriesDoseLabel(s, index + 1), date: byAnchor ? base! : byGap, gap, byAnchor };
  }
  if (s.repeat && index >= s.doses.length - 1)
    return { label: BOOSTER, date: addDays(applied, s.repeat), gap: s.repeat, byAnchor: false };
  return null;
}

/** Texto curto do dia do protocolo ("21 dias antes do parto", "7º dia de vida"). */
export function anchorText(anchor: string, offset: number, target: string) {
  if (target === "leitegada" || anchor === "nascimento") return `${offset}º dia de vida`;
  const where: Record<string, string> = {
    parto: "do parto",
    cobertura: "da cobertura",
    desmame: "do desmame",
    entrada_lote: "da entrada do lote",
  };
  const w = where[anchor] ?? "";
  return offset < 0 ? `${-offset} dias antes ${w}`.trim() : `${offset} dias depois ${w}`.trim();
}

// ---- Dose anotada na observação ------------------------------------------------------------
const NOTE_RE = /^Dose: (.+?)(?: · próxima: (.+))?$/;

/** 1ª linha da observação: "Dose: 1ª dose · próxima: 2ª dose". */
export function doseNoteLine(label: string, nextLabel?: string | null) {
  return `Dose: ${label}${nextLabel ? ` · próxima: ${nextLabel}` : ""}`;
}

export function readDoseNote(
  notes: string | null | undefined,
): { label: string; next: string | null } | null {
  const first = (notes ?? "").split("\n")[0]?.trim() ?? "";
  const m = NOTE_RE.exec(first);
  if (!m) return null;
  return { label: m[1]!.trim(), next: m[2]?.trim() || null };
}

/** Observação com a dose na 1ª linha (substitui uma linha de dose que já esteja lá). */
export function withDoseNote(
  notes: string | null | undefined,
  label: string | null | undefined,
  nextLabel?: string | null,
) {
  const lines = (notes ?? "").split("\n");
  const rest = (readDoseNote(notes) ? lines.slice(1) : lines).join("\n").trim();
  if (!label?.trim()) return rest || null;
  return [doseNoteLine(label.trim(), nextLabel), rest].filter(Boolean).join("\n");
}

/** Observação sem a linha da dose (para mostrar só o que a pessoa escreveu). */
export function stripDoseNote(notes: string | null | undefined) {
  if (!readDoseNote(notes)) return notes ?? null;
  return (notes ?? "").split("\n").slice(1).join("\n").trim() || null;
}

// ---- Última aplicação de cada vacina em cada animal -----------------------------------------

/** SUISENG em qualquer grafia. SUISENG DIFF é outro produto e não conta. */
export const isSuisengName = (name: string) =>
  /^suiseng(?:\s*®)?$/.test(name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim());

/** Chave da vacina: SUISENG em qualquer grafia; o resto pelo nome normalizado. */
export const vaccineKey = (name: string) => (isSuisengName(name) ? "suiseng" : normName(name));

/** O mínimo de uma aplicação para saber o animal, a vacina e a próxima dose anotada. */
export type AppliedDose = {
  sow_id: string | null;
  litter_id: string | null;
  animal_scope: string;
  piglet_identifier?: string | null;
  target_group?: string | null;
  pen_id?: string | null;
  vaccine_name: string;
  vaccination_date: string;
  next_due_date: string | null;
};

/** Quem recebeu: matriz, leitegada, leitão identificado ou grupo/baia. */
export function animalKey(r: AppliedDose): string | null {
  if (r.animal_scope === "matriz") return r.sow_id ? `m:${r.sow_id}` : null;
  if (r.animal_scope === "leitegada") return r.litter_id ? `l:${r.litter_id}` : null;
  if (r.animal_scope === "leitao")
    return r.litter_id ? `p:${r.litter_id}:${normName(r.piglet_identifier ?? "")}` : null;
  return `g:${normName(r.target_group ?? "")}:${r.pen_id ?? ""}`;
}

/** Última aplicação de cada vacina em cada animal: a próxima dose anotada nela é a que vale. */
export function latestApplications<T extends AppliedDose>(records: T[]): T[] {
  const last = new Map<string, T>();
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

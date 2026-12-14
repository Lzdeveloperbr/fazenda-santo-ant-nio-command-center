/**
 * Mapa das leitegadas: ferro, vacinas e manejos dos leitões pelo protocolo do veterinário
 * (dias a partir do parto). Feito = aplicação registrada para a leitegada ou, no ferro,
 * a data de ferro anotada nos leitões identificados.
 */
import { norm } from "./vaccine-map";

export type LitterColumn = {
  id: string;
  /** Nome usado no registro (produto ou nome do protocolo). */
  name: string;
  /** Nome na tela: com a dose quando a vacina tem mais de uma ("Myco · 2ª dose"). */
  label: string;
  kind: string;
  offset: number;
  doseInstructions: string | null;
  validated: boolean;
  /** Posição da dose no esquema da vacina (0 = 1ª) e quantas doses ele tem. */
  rank: number;
  doses: number;
  /** Nomes que contam como esta vacina (todas as doses do mesmo produto). */
  names: string[];
};
export type LitterState = "feito" | "parcial" | "atrasada" | "hoje" | "programada";
export type LitterCell = {
  state: LitterState;
  due: string;
  doneOn: string | null;
  done: number;
  total: number;
};

type Proto = {
  id: string;
  name: string;
  product: string | null;
  kind: string;
  target: string;
  active: boolean;
  anchor: string;
  offset_days: number;
  dose_instructions: string | null;
  validated_at: string | null;
};
type Vac = { litter_id: string | null; vaccine_name: string; vaccination_date: string };
type Med = { litter_id: string | null; product_name: string; administration_start: string };
type Pig = { litter_id: string; status: string; iron_date: string | null };

const addDays = (iso: string, d: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

export function litterColumns(protocols: Proto[]): LitterColumn[] {
  const list = protocols
    .filter(
      (p) =>
        p.active && p.target === "leitegada" && (p.anchor === "parto" || p.anchor === "nascimento"),
    )
    .sort((a, b) => a.offset_days - b.offset_days || a.name.localeCompare(b.name, "pt-BR"));
  // Vacinas do mesmo produto formam um esquema: 1ª dose, 2ª dose…
  const key = (p: Proto) => `${p.kind}|${norm(p.product?.trim() || p.name)}`;
  const series = new Map<string, Proto[]>();
  for (const p of list) series.set(key(p), [...(series.get(key(p)) ?? []), p]);
  return list.map((p) => {
    const group = p.kind === "vacina" ? (series.get(key(p)) ?? [p]) : [p];
    const rank = group.indexOf(p);
    const name = p.product?.trim() || p.name;
    return {
      id: p.id,
      name,
      label: group.length > 1 ? `${name} · ${rank + 1}ª dose` : name,
      kind: p.kind,
      offset: p.offset_days,
      doseInstructions: p.dose_instructions,
      validated: !!p.validated_at,
      rank,
      doses: group.length,
      names: [
        ...new Set(group.flatMap((x) => [x.name, x.product]).filter((x): x is string => !!x)),
      ],
    };
  });
}

/** Ferro já aplicado na leitegada: produto com "ferr" no nome (ferro, Ferron…) registrado
 * depois do parto, ou todos os leitões identificados com data de ferro. */
export function ironDoneOn(
  litter: { id: string; farrowing_date: string },
  meds: Med[],
  piglets: Pig[],
): string | null {
  const m = meds
    .filter(
      (x) =>
        x.litter_id === litter.id &&
        x.administration_start >= litter.farrowing_date &&
        norm(x.product_name).includes("ferr"),
    )
    .map((x) => x.administration_start)
    .sort()
    .at(-1);
  if (m) return m;
  const alive = piglets.filter((p) => p.litter_id === litter.id && p.status === "ativo");
  if (alive.length && alive.every((p) => p.iron_date))
    return alive
      .map((p) => p.iron_date!)
      .sort()
      .at(-1)!;
  return null;
}

export function litterCell(
  col: LitterColumn,
  protoNames: Set<string>,
  litter: { id: string; farrowing_date: string },
  d: { vacs: Vac[]; meds: Med[]; piglets: Pig[] },
  today: string,
): LitterCell {
  const due = addDays(litter.farrowing_date, col.offset);
  const accept = new Set([...protoNames, ...(col.names ?? []).map(norm)]);
  // Uma aplicação por dia; a dose N do esquema está feita quando há N aplicações.
  const dates = [
    ...new Set(
      [
        ...d.vacs
          .filter((v) => v.litter_id === litter.id && accept.has(norm(v.vaccine_name)))
          .map((v) => v.vaccination_date),
        ...d.meds
          .filter((m) => m.litter_id === litter.id && accept.has(norm(m.product_name)))
          .map((m) => m.administration_start),
      ].filter((x) => x >= litter.farrowing_date),
    ),
  ].sort();
  const alive = d.piglets.filter((p) => p.litter_id === litter.id && p.status === "ativo");
  const rank = col.rank ?? 0;
  if (dates.length > rank)
    return {
      state: "feito",
      due,
      doneOn: (col.doses ?? 1) > 1 ? dates[rank]! : dates[dates.length - 1]!,
      done: alive.length,
      total: alive.length,
    };
  const ironOn = col.kind === "ferro" ? ironDoneOn(litter, d.meds, d.piglets) : null;
  if (ironOn)
    return { state: "feito", due, doneOn: ironOn, done: alive.length, total: alive.length };
  if (col.kind === "ferro" && alive.length) {
    const ironed = alive.filter((p) => p.iron_date);
    if (ironed.length === alive.length)
      return {
        state: "feito",
        due,
        doneOn: ironed
          .map((p) => p.iron_date!)
          .sort()
          .at(-1)!,
        done: ironed.length,
        total: alive.length,
      };
    if (ironed.length)
      return { state: "parcial", due, doneOn: null, done: ironed.length, total: alive.length };
  }
  const state: LitterState = due < today ? "atrasada" : due === today ? "hoje" : "programada";
  return { state, due, doneOn: null, done: 0, total: alive.length };
}

export const LITTER_LABEL: Record<LitterState, string> = {
  feito: "Feito",
  parcial: "Parcial",
  atrasada: "Atrasado",
  hoje: "Hoje",
  programada: "Programado",
};

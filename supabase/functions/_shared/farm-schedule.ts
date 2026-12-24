// Carrega os registros da granja e monta o calendário automático (manejos previstos).
// Usado pelo bot do WhatsApp (resumo do dia) e pela agenda do celular. Recebe o cliente
// do banco com a chave de serviço, então SEMPRE filtra pela granja informada.
import { autoSchedule, carryOver, isMaternityPen, type AutoItem } from "./auto-schedule.ts";
import { readAll, type PageError } from "./pages.ts";
import { recordedDoseItems, type RecordedDose } from "./recorded-doses.ts";

export type ScheduleProtocol = {
  id: string;
  name: string;
  product: string | null;
  kind: string;
  target: string;
  anchor: string;
  offset_days: number;
  active: boolean;
  validated_at: string | null;
};
export type FarmSchedule = {
  items: AutoItem[];
  protocols: ScheduleProtocol[];
  /** Número (brinco) da matriz pelo id. */
  tag: (sowId: string) => string;
};

type Result = { data: unknown[] | null; error: unknown };

/** Só o pedaço do construtor de consultas do supabase-js que esta função usa. */
type Query = PromiseLike<Result> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  is(column: string, value: null): Query;
  gte(column: string, value: string): Query;
  order(column: string, options?: { ascending?: boolean }): Query;
  limit(count: number): Query;
  range(from: number, to: number): PromiseLike<{ data: unknown; error: PageError | null }>;
  maybeSingle(): PromiseLike<{ data: unknown; error: unknown }>;
};

export async function loadFarmSchedule(
  db: { from(table: string): unknown },
  farmId: string,
  day: string,
  ahead: number,
  back: number,
): Promise<FarmSchedule> {
  const table = (name: string) => db.from(name) as Query;
  const q = <T = unknown>(p: PromiseLike<Result>) =>
    p.then((r) => {
      if (r.error) throw r.error;
      return (r.data ?? []) as T[];
    });
  /** De 1000 em 1000 (o teto do servidor), até `max` linhas, com o id desempatando a ordem. */
  const page = <T = unknown>(build: () => Query, max: number) =>
    readAll<T>((a, b) => build().order("id").range(a, b), max);
  const since = (days: number) =>
    new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const [sows, cycles, litters, protos, vacs, meds, piglets, pens, cfg] = await Promise.all([
    page(
      () =>
        table("sows")
          .select("id, ear_tag, status, archived_at, category, birth_date, weight_kg, pen_id")
          .eq("farm_id", farmId)
          .is("archived_at", null),
      5000,
    ),
    page(
      () =>
        table("breedings")
          .select("id, sow_id, breeding_date, cycle_status, pregnancy_check, heat_check")
          .eq("farm_id", farmId)
          .eq("cycle_status", "ativo"),
      5000,
    ),
    page(
      () =>
        table("litters")
          .select("id, sow_id, farrowing_date, status, weaning_date")
          .eq("farm_id", farmId)
          .gte("farrowing_date", since(400)),
      5000,
    ),
    q<ScheduleProtocol>(
      table("health_protocols")
        .select("id, name, product, kind, target, anchor, offset_days, active, validated_at")
        .eq("farm_id", farmId)
        .limit(500),
    ),
    // 400 dias: a última aplicação de cada vacina diz a próxima dose anotada (como no app).
    page<RecordedDose>(
      () =>
        table("vaccination_records")
          .select(
            "sow_id, litter_id, animal_scope, piglet_identifier, target_group, pen_id, vaccine_name, vaccination_date, next_due_date, notes",
          )
          .eq("farm_id", farmId)
          .gte("vaccination_date", since(400))
          .order("vaccination_date", { ascending: false }),
      5000,
    ),
    page(
      () =>
        table("medication_records")
          .select("sow_id, litter_id, animal_scope, product_name, administration_start")
          .eq("farm_id", farmId)
          .gte("administration_start", since(200)),
      5000,
    ),
    page(
      () =>
        table("piglet_identifications")
          .select("litter_id, status, iron_date, sex, castration_date")
          .eq("farm_id", farmId)
          .eq("status", "ativo"),
      10000,
    ),
    page(() => table("farm_pens").select("id, sector").eq("farm_id", farmId), 2000),
    table("farm_settings").select("*").eq("farm_id", farmId).maybeSingle(),
  ]);
  const tags = new Map((sows as { id: string; ear_tag: string }[]).map((x) => [x.id, x.ear_tag]));
  const tag = (id: string) => tags.get(id) ?? "?";
  const c = (cfg.data ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" ? v : undefined);
  const rows = (list: unknown[]) => list as Record<string, unknown>[];
  // O calendário automático continua olhando só os últimos 200 dias de vacinas.
  const recent = vacs.filter((v) => v.vaccination_date >= since(200));
  const auto = autoSchedule(cycles as never, litters as never, tag, day, ahead, back, {
    sows: sows as never,
    maternityPens: (pens as { id: string; sector: string }[])
      .filter(isMaternityPen)
      .map((p) => p.id),
    ...(num(c["gestation_days"]) ? { gestationDays: num(c["gestation_days"])! } : {}),
    ...(num(c["weaning_age_days"]) ? { weaningAgeDays: num(c["weaning_age_days"])! } : {}),
    protocols: protos as never,
    sowVaccines: recent.filter((v) => v.animal_scope === "matriz") as never,
    litterVaccines: recent.filter((v) => v.litter_id) as never,
    sowMeds: rows(meds).filter((m) => m["animal_scope"] === "matriz") as never,
    litterMeds: rows(meds).filter((m) => m["litter_id"]) as never,
    piglets: piglets as never,
  });
  // Próximas doses anotadas nas vacinas (2ª dose, reforço…), sem repetir o que já está acima.
  const doses = recordedDoseItems(vacs, auto, {
    day,
    ahead,
    back,
    sows: sows as never,
    litters: litters as never,
  });
  // O que ficou sem fazer passa para hoje (desmame: próxima quinta), como na tela inicial.
  const items = carryOver(
    [...auto, ...doses].sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.who.localeCompare(b.who, "pt-BR", { numeric: true }),
    ),
    day,
  );
  return { items, protocols: protos, tag };
}

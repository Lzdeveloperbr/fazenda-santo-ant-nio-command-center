import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarCheck, CalendarClock } from "lucide-react";
import { useAgenda } from "@/components/farm/useAgenda";
import {
  addDaysISO,
  breedingsQuery,
  healthProtocolsQuery,
  litterHealthQuery,
  littersQuery,
  pigletsQuery,
  sowsQuery,
  sowVaccinationsQuery,
  todayISO,
} from "@/lib/farm";
import { litterCell, litterColumns } from "@/lib/farm/litter-care";
import {
  cellForColumn,
  columnAliases,
  norm,
  sowCycle,
  vaccineColumns,
} from "@/lib/farm/vaccine-map";
import { isActiveSowStatus } from "@/lib/farm/reproduction";
import {
  buildTodayList,
  buildUpcoming,
  TODAY_GROUP_LABEL,
  UPCOMING_LABEL,
  UPCOMING_ORDER,
} from "@/lib/farm/today-list";

const UPCOMING_DAYS = 14;

/** Agenda + situação dos leitões e das porcas pelos protocolos (base dos quadros da tela inicial). */
function useCare(today: string, ahead: number) {
  const { items: agenda } = useAgenda(addDaysISO(today, -60), addDaysISO(today, ahead), today);
  const sows = useQuery(sowsQuery),
    litters = useQuery(littersQuery),
    breedings = useQuery(breedingsQuery);
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  const health = useQuery({ ...litterHealthQuery, retry: false }),
    piglets = useQuery(pigletsQuery);
  const vaccs = useQuery({ ...sowVaccinationsQuery, retry: false });
  return useMemo(() => {
    // Só protocolos validados pelo veterinário geram lembrete (igual à agenda).
    const P = (protos.data ?? []).filter((p) => !!p.validated_at);
    const tag = new Map((sows.data ?? []).map((s) => [s.id, s.ear_tag]));
    // Leitões: protocolos de leitegada nas leitegadas em maternidade.
    const lcols = litterColumns(P);
    const data = {
      vacs: health.data?.vacs ?? [],
      meds: health.data?.meds ?? [],
      piglets: piglets.data ?? [],
    };
    const litterCells = (litters.data ?? [])
      .filter((l) => l.status === "maternidade")
      .flatMap((l) =>
        lcols.map((c) => {
          const p = P.find((x) => x.id === c.id);
          const names = new Set([p?.name, p?.product].filter((x): x is string => !!x).map(norm));
          const cell = litterCell(c, names, l, data, today);
          return {
            litterId: l.id,
            sowTag: tag.get(l.sow_id) ?? "?",
            colName: c.name,
            kind: c.kind,
            offset: c.offset,
            ...cell,
          };
        }),
      );
    // Vacinas das porcas pelos protocolos de matriz.
    const R = vaccs.data ?? [];
    const scols = vaccineColumns(P, R).filter((c) => c.protocolId);
    const sowCells = (sows.data ?? [])
      .filter((s) => isActiveSowStatus(s.status))
      .flatMap((s) => {
        const cycle = sowCycle(s.id, breedings.data ?? [], litters.data ?? []);
        return scols.map((c) => ({
          sowId: s.id,
          sowTag: s.ear_tag,
          colName: c.name,
          ...cellForColumn(R, s.id, columnAliases(c, P), c, cycle, today),
        }));
      });
    return { agenda, litterCells, sowCells };
  }, [
    today,
    agenda,
    sows.data,
    litters.data,
    breedings.data,
    protos.data,
    health.data,
    piglets.data,
    vaccs.data,
  ]);
}

/** Tela inicial: o que fazer hoje (some quando não há nada). */
export function TodayCard() {
  const today = todayISO();
  const care = useCare(today, UPCOMING_DAYS);
  const list = useMemo(() => buildTodayList({ today, ...care }), [today, care]);
  const [all, setAll] = useState(false);

  if (!list.length) return null;
  const lateCount = list.filter((i) => i.daysLate > 0).length;
  const shown = all ? list : list.slice(0, 8);
  return (
    <section className="rounded-2xl border border-primary/30 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <CalendarCheck className="h-5 w-5 text-primary" />O que fazer hoje
          </h2>
          <p className="text-xs text-muted-foreground">
            {list.length} manejo(s){lateCount ? ` · ${lateCount} atrasado(s)` : ""} · pelos
            registros e protocolos
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-sm font-bold ${lateCount ? "bg-red-500/15 text-red-700 dark:text-red-300" : "bg-primary/15 text-primary"}`}
        >
          {list.length}
        </span>
      </div>
      <ul className="mt-3 divide-y">
        {shown.map((i) => (
          <li key={i.id}>
            <Link to={i.href as never} className="flex items-center gap-3 py-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${i.daysLate > 0 ? "bg-red-500" : "bg-amber-500"}`}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{i.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {TODAY_GROUP_LABEL[i.group]}
                  {i.detail ? ` · ${i.detail}` : ""} ·{" "}
                  <b
                    className={
                      i.daysLate > 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-amber-700 dark:text-amber-300"
                    }
                  >
                    {i.daysLate > 0 ? `atrasado ${i.daysLate} dia(s)` : "hoje"}
                  </b>
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      {list.length > 8 && (
        <button
          onClick={() => setAll(!all)}
          className="mt-2 w-full rounded-xl border py-2 text-sm font-semibold hover:bg-muted"
        >
          {all ? "Mostrar menos" : `Ver todos (${list.length})`}
        </button>
      )}
    </section>
  );
}

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });

/** Tela inicial: o que vem nos próximos 14 dias, por grupo (some quando não há nada). */
export function UpcomingCard() {
  const today = todayISO();
  const care = useCare(today, UPCOMING_DAYS);
  const items = useMemo(
    () => buildUpcoming({ today, days: UPCOMING_DAYS, ...care }),
    [today, care],
  );
  const [open, setOpen] = useState<string | null>(null);
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <CalendarClock className="h-5 w-5 text-primary" />
        Próximos {UPCOMING_DAYS} dias
      </h2>
      <p className="text-xs text-muted-foreground">
        Calculado sozinho pelas datas de cobertura, parto e desmame e pelos protocolos.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {UPCOMING_ORDER.map((g) => {
          const list = items.filter((i) => i.group === g);
          if (!list.length) return null;
          const shown = open === g ? list : list.slice(0, 5);
          return (
            <div key={g} className="rounded-xl border p-3">
              <p className="flex items-center justify-between text-sm font-bold">
                {UPCOMING_LABEL[g]}
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                  {list.length}
                </span>
              </p>
              <ul className="mt-2 space-y-1.5">
                {shown.map((i) => (
                  <li key={i.id}>
                    <Link to={i.href as never} className="flex items-start gap-2 text-sm">
                      <span className="w-[4.6rem] shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-center text-[11px] font-semibold capitalize">
                        {i.inDays === 1 ? "amanhã" : shortDate(i.date)}
                      </span>
                      <span className="min-w-0 flex-1 leading-snug">
                        {i.title}
                        {(i.detail || i.estimated) && (
                          <span className="block text-xs text-muted-foreground">
                            {[i.detail, i.estimated ? "data prevista" : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {list.length > 5 && (
                <button
                  onClick={() => setOpen(open === g ? null : g)}
                  className="mt-2 text-xs font-semibold text-primary"
                >
                  {open === g ? "Mostrar menos" : `Ver todos (${list.length})`}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

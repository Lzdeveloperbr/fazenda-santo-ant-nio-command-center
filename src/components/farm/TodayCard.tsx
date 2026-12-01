import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, CalendarCheck } from "lucide-react";
import { useAgenda } from "@/components/farm/useAgenda";
import { addDaysISO, todayISO } from "@/lib/farm";
import { buildTodayList, TODAY_GROUP_LABEL } from "@/lib/farm/today-list";

const COVERED = new Set([
  "cio",
  "cobertura",
  "diagnostico",
  "transferencia",
  "parto",
  "desmame",
  "protocolo",
]);

/** Tela inicial: o que fazer hoje (some quando não há nada). */
export function TodayCard() {
  const today = todayISO();
  const { items: agenda } = useAgenda(addDaysISO(today, -60), today, today);
  // Cio, diagnóstico, maternidade, parto, desmame, vacinas e ferro ficam no calendário
  // automático logo acima; aqui só o resto (tarefas, tratamentos, revisões, próximas doses).
  const list = useMemo(
    () =>
      buildTodayList({
        today,
        agenda: agenda.filter((a) => !COVERED.has(a.kind)),
        litterCells: [],
        sowCells: [],
      }),
    [today, agenda],
  );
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

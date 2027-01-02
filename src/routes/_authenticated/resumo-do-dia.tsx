import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { MessageSquare, Printer } from "lucide-react";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { Field } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMillEntries } from "@/components/farm/useMillSheet";
import {
  allSowsQuery,
  breedingsQuery,
  diagnosesQuery,
  farmQuery,
  fmtDate,
  fmtNum,
  litterEventsQuery,
  pigletDeathsQuery,
  littersQuery,
  SOW_EVENT_LABEL,
  sowEventsQuery,
  tasksQuery,
  todayISO,
} from "@/lib/farm";
import { loadFailed } from "@/lib/load-state";
import { LoadProblem } from "@/components/farm/LoadProblem";
import {
  count,
  isEmptyDay,
  summarizeRange,
  summaryMessage,
  type SummaryPeriod,
} from "@/lib/farm/daily-summary";
import { FEEDS, millTotals, SACA_KG, weekRange } from "@/lib/farm/feed-mill";
import { sendMessage } from "@/lib/share";

export const Route = createFileRoute("/_authenticated/resumo-do-dia")({
  head: () => ({
    meta: [
      { title: "Resumo do dia | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Coberturas, partos, desmames, mortes, diagnósticos e tarefas do dia ou da semana, prontos para imprimir.",
      },

      { property: "og:title", content: "Resumo do dia | Fazenda Santo Antônio" },
      {
        property: "og:description",
        content:
          "Coberturas, partos, desmames, mortes, diagnósticos e tarefas do dia ou da semana, prontos para imprimir.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResumoDoDia,
});

function Block({
  title,
  count,
  children,
}: {
  title: string;
  count: number | string;
  children?: ReactNode;
}) {
  return (
    <section className="label-card rounded-xl border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold">{title}</h2>
        <span className="text-2xl font-bold tabular-nums">{count}</span>
      </div>
      {children && <div className="mt-2 text-sm text-muted-foreground">{children}</div>}
    </section>
  );
}

function ResumoDoDia() {
  const [day, setDay] = useState(todayISO());
  const [period, setPeriod] = useState<SummaryPeriod>("dia");
  const week = period === "semana";
  // Na semana (segunda a domingo), vale a semana do dia escolhido.
  const { from, to } = week ? weekRange(day) : { from: day, to: day };
  const mill = useMillEntries();
  const sows = useQuery(allSowsQuery),
    breedings = useQuery(breedingsQuery),
    litters = useQuery(littersQuery),
    events = useQuery(litterEventsQuery);
  const sowEvents = useQuery(sowEventsQuery),
    diagnoses = useQuery(diagnosesQuery),
    tasks = useQuery(tasksQuery),
    farm = useQuery(farmQuery);
  // Mortes lançadas no geral (sem porca); sem a tabela no banco, o resumo segue só com as da porca.
  const general = useQuery(pigletDeathsQuery);
  const queries = [
    sows,
    breedings,
    litters,
    events,
    sowEvents,
    diagnoses,
    tasks,
    general,
    mill.records,
  ];
  const loading = queries.some((q) => q.isLoading);
  const s = useMemo(() => {
    const tags = new Map((sows.data ?? []).map((x) => [x.id, x.ear_tag]));
    return summarizeRange(
      from,
      to,
      {
        breedings: breedings.data ?? [],
        litters: litters.data ?? [],
        litterEvents: events.data ?? [],
        general: general.data ?? [],
        sowEvents: sowEvents.data ?? [],
        diagnoses: diagnoses.data ?? [],
        tasks: tasks.data ?? [],
      },
      (id) => tags.get(id) ?? "?",
    );
  }, [
    from,
    to,
    sows.data,
    breedings.data,
    litters.data,
    events.data,
    general.data,
    sowEvents.data,
    diagnoses.data,
    tasks.data,
  ]);
  const alive = s.farrowings.reduce((a, f) => a + f.alive, 0);
  const failed = loadFailed(...queries);
  const farmName = farm.data?.name ?? "Fazenda Santo Antônio";
  const when = week ? `${from.slice(8, 10)}/${from.slice(5, 7)} a ${fmtDate(to)}` : fmtDate(day);
  const corn = millTotals(mill.days, from, to);
  const cornText = corn.total
    ? `${fmtNum(corn.total)} kg (${fmtNum(corn.total / SACA_KG, 1)} sacas)`
    : null;
  const share = () =>
    sendMessage(
      summaryMessage({
        period,
        when,
        summary: s,
        farmName,
        eventLabel: (t) => SOW_EVENT_LABEL[t] ?? t,
        corn: cornText,
      }),
    );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print space-y-4">
        <SectionTitle kicker="Rotina" title={week ? "Resumo da semana" : "Resumo do dia"} />
        <div className="flex gap-2" role="group" aria-label="Período do resumo">
          {(["dia", "semana"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`min-h-11 rounded-full border px-5 text-sm font-semibold ${period === p ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
            >
              {p === "dia" ? "Dia" : "Semana"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={week ? "Semana do dia" : "Dia"}>
            <Input
              type="date"
              value={day}
              max={todayISO()}
              onChange={(e) => setDay(e.target.value || todayISO())}
              className="h-11 w-auto"
            />
          </Field>
          <Button className="h-11" onClick={() => window.print()}>
            <Printer className="mr-1 h-4 w-4" />
            Imprimir
          </Button>
          {/* Sem os registros carregados, a mensagem diria "nada registrado". */}
          <Button
            variant="outline"
            className="h-11"
            disabled={loading || failed}
            onClick={() => void share()}
          >
            <MessageSquare className="mr-1 h-4 w-4" />
            Enviar no WhatsApp
          </Button>
        </div>
      </div>
      {failed ? (
        // Sem os registros, o resumo diria "Nenhum manejo registrado" com tudo zerado.
        <LoadProblem queries={queries} what="os registros do resumo" />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div className="print-area space-y-4">
          <header>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              {farmName}
            </p>
            <h1 className="text-2xl font-bold">
              {week ? `Semana de ${when}` : `Resumo de ${when}`}
            </h1>
          </header>
          {isEmptyDay(s) && !cornText && (
            <Empty>Nenhum manejo registrado {week ? "nesta semana" : "neste dia"}.</Empty>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Block title="Partos" count={s.farrowings.length}>
              {s.farrowings.length > 0 && (
                <>
                  {count(alive, "nascido vivo", "nascidos vivos")} ·{" "}
                  {s.farrowings
                    .map(
                      (f) =>
                        `${f.sow} (${count(f.alive, "vivo", "vivos")}${f.dead ? `, ${count(f.dead, "morto", "mortos")}` : ""})`,
                    )
                    .join(", ")}
                </>
              )}
            </Block>
            <Block title="Coberturas / inseminações" count={s.breedings.length}>
              {s.breedings.join(", ") || null}
            </Block>
            <Block title="Desmames" count={s.weanings.length}>
              {s.weanings.length > 0 &&
                s.weanings
                  .map((w) => `${w.sow} (${count(w.weaned, "leitão", "leitões")})`)
                  .join(", ")}
            </Block>
            <Block title="Mortes de leitões" count={s.pigletDeaths} />
            <Block
              title="Diagnósticos de gestação"
              count={s.diagnoses.positive + s.diagnoses.negative}
            >
              {s.diagnoses.positive + s.diagnoses.negative > 0 &&
                `${s.diagnoses.positive} positivo(s) · ${s.diagnoses.negative} negativo(s)`}
            </Block>
            <Block title="Ocorrências com matrizes" count={s.sowEvents.length}>
              {s.sowEvents.length > 0 &&
                s.sowEvents
                  .map((e) => `${e.sow}: ${SOW_EVENT_LABEL[e.type] ?? e.type}`)
                  .join(" · ")}
            </Block>
          </div>
          {cornText && (
            <Block title="Milho usado na fábrica" count={`${fmtNum(corn.total)} kg`}>
              {FEEDS.filter((f) => corn.kg[f.key])
                .map((f) => `${f.label} ${fmtNum(corn.kg[f.key]!)} kg`)
                .join(" · ")}{" "}
              · {fmtNum(corn.total / SACA_KG, 1)} sacas
            </Block>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Block title="Tarefas concluídas" count={s.tasksDone.length}>
              {s.tasksDone.length > 0 && (
                <ul className="list-disc pl-5">
                  {s.tasksDone.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              )}
            </Block>
            <Block
              title={week ? "Tarefas em aberto até o fim da semana" : "Tarefas em aberto até o dia"}
              count={s.tasksOpen.length}
            >
              {s.tasksOpen.length > 0 && (
                <ul className="list-disc pl-5">
                  {s.tasksOpen.slice(0, 15).map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              )}
            </Block>
          </div>
        </div>
      )}
    </div>
  );
}

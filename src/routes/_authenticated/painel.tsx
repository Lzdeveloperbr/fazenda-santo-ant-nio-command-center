import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  PERIOD_LABEL,
  periodStart,
  periodStats,
  previousRange,
  type PeriodKey,
} from "@/lib/farm/period";
import { DashboardCommand } from "@/components/farm/DashboardCommand";
import { QuickPanel } from "@/components/farm/Favorites";
import { AutoSchedule } from "@/components/farm/AutoSchedule";
import { SuisengSchedule } from "@/components/farm/SuisengSchedule";
import { WeatherPanel, ThermalReference } from "@/components/farm/Ambience";
import { Button } from "@/components/ui/button";
import { LazyChart } from "@/components/farm/LazyChart";
import { StrandedLitters } from "@/components/farm/StrandedLitters";
import { PigletVaccineCard } from "@/components/farm/PigletVaccineCard";
import { WeaningThursday } from "@/components/farm/WeaningThursday";
import { SiloAlert } from "@/components/farm/SiloAlert";
import { TodayCard } from "@/components/farm/TodayCard";
import { ProtocolNudge } from "@/components/farm/ReferenceProtocol";
import { CountUp } from "@/components/farm/motion";
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  CalendarClock,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  HeartHandshake,
  HeartPulse,
  PackageCheck,
  PiggyBank,
  Skull,
  Sprout,
  Syringe,
  Wheat,
  Wind,
  FileBarChart,
} from "lucide-react";
import {
  addDaysISO,
  breedingsQuery,
  fmtDate,
  isCountedLitter,
  livePiglets,
  littersQuery,
  sowsQuery,
  tasksQuery,
  todayISO,
  litterEventsQuery,
  diagnosesQuery,
  financeQuery,
  fmtDec,
  pigletDeathsQuery,
} from "@/lib/farm";
import { deathsBetween, generalSince } from "@/lib/farm/mortality";
import { RegisterGeneralDeath } from "@/components/farm/GeneralDeaths";
import { isActiveSowStatus } from "@/lib/farm/reproduction";
import { taskDay } from "@/lib/farm/agenda";
import { usePermissions } from "@/lib/access";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { loadFailed } from "@/lib/load-state";
import { useLitterSelect } from "@/components/farm/usePendingHealth";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({
    meta: [
      { title: "Central de comando | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Visão operacional da suinocultura com dados registrados da Fazenda Santo Antônio.",
      },

      { property: "og:title", content: "Central de comando | Fazenda Santo Antônio" },
      { property: "og:description", content: "Visão operacional da suinocultura com dados registrados da Fazenda Santo Antônio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const sows = useQuery(sowsQuery);
  const breedings = useQuery(breedingsQuery);
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const tasks = useQuery(tasksQuery);
  const events = useQuery(litterEventsQuery);
  const diagnoses = useQuery(diagnosesQuery);
  const finance = useQuery(financeQuery);
  // Mortes lançadas no geral (sem porca). Sem a tabela no banco, a conta segue só com as da porca.
  const general = useQuery(pigletDeathsQuery);
  const today = todayISO();
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [customFrom, setCustomFrom] = useState(addDaysISO(today, -29));
  const [customTo, setCustomTo] = useState(today);
  const from = period === "custom" ? customFrom : periodStart(period, today, addDaysISO);
  const to = period === "custom" ? customTo : today;
  const ps = useMemo(
    () =>
      periodStats(from, to, {
        breedings: breedings.data ?? [],
        litters: (litters.data ?? []).filter(isCountedLitter),
        events: events.data ?? [],
        diagnoses: diagnoses.data ?? [],
        finance: finance.data ?? [],
        general: general.data ?? [],
      }),
    [
      from,
      to,
      breedings.data,
      litters.data,
      events.data,
      diagnoses.data,
      finance.data,
      general.data,
    ],
  );
  const prevR = previousRange(from, to);
  const pp = useMemo(
    () =>
      periodStats(prevR.from, prevR.to, {
        breedings: breedings.data ?? [],
        litters: (litters.data ?? []).filter(isCountedLitter),
        events: events.data ?? [],
        diagnoses: diagnoses.data ?? [],
        finance: finance.data ?? [],
        general: general.data ?? [],
      }),
    [
      prevR.from,
      prevR.to,
      breedings.data,
      litters.data,
      events.data,
      diagnoses.data,
      finance.data,
      general.data,
    ],
  );
  const nextWeek = addDaysISO(today, 7);
  const loading = sows.isLoading || breedings.isLoading || litters.isLoading || tasks.isLoading;

  const data = useMemo(() => {
    const sowRows = sows.data ?? [];
    const breedingRows = breedings.data ?? [];
    const litterRows = (litters.data ?? []).filter(isCountedLitter);
    const taskRows = tasks.data ?? [];
    const activeSows = sowRows.filter((sow) => isActiveSowStatus(sow.status));
    const activeIds = new Set(activeSows.map((sow) => sow.id));
    const latestBreeding = new Map<string, (typeof breedingRows)[number]>();
    for (const breeding of breedingRows) {
      if (!latestBreeding.has(breeding.sow_id)) latestBreeding.set(breeding.sow_id, breeding);
    }
    const farrowingCycles = [...latestBreeding.values()].filter(
      (cycle) =>
        activeIds.has(cycle.sow_id) &&
        cycle.pregnancy_check !== "negativo" &&
        !litterRows.some(
          (litter) =>
            litter.sow_id === cycle.sow_id && litter.farrowing_date >= cycle.breeding_date,
        ),
    );
    const dueSoon = farrowingCycles
      .filter(
        (cycle) =>
          cycle.expected_farrowing &&
          cycle.expected_farrowing >= today &&
          cycle.expected_farrowing <= nextWeek,
      )
      .sort((a, b) => (a.expected_farrowing ?? "").localeCompare(b.expected_farrowing ?? ""));
    const overdueFarrowings = farrowingCycles.filter(
      (cycle) => cycle.expected_farrowing && cycle.expected_farrowing < today,
    );
    const maternity = litterRows.filter((litter) => litter.status === "maternidade");
    const openTasks = taskRows.filter((task) => !["concluida", "cancelada"].includes(task.status));
    // Para hoje: as do dia e as que ficaram de antes (desmame fica para a quinta).
    const weanedOut = new Set(
      (litters.data ?? []).filter((l) => l.status !== "maternidade").map((l) => l.id),
    );
    const todayTasks = openTasks.filter((task) => {
      const day = taskDay(task, today, weanedOut);
      return day !== null && day <= today;
    });
    const carriedTasks = todayTasks.filter((task) => task.due_date! < today);
    // Mortes lançadas neste mês (pela data da morte): na porca + no geral, cada uma uma vez.
    const counted = new Set(litterRows.map((litter) => litter.id));
    const deathsThisMonth = deathsBetween(
      (events.data ?? []).filter((event) => counted.has(event.litter_id)),
      general.data ?? [],
      `${today.slice(0, 7)}-01`,
      today,
    ).total;
    // Mortes no geral desde o parto mais antigo da maternidade: a conta das porcas pode estar acima.
    const oldestNursing = maternity.reduce(
      (oldest, litter) => (litter.farrowing_date < oldest ? litter.farrowing_date : oldest),
      today,
    );
    const generalOpen = maternity.length ? generalSince(general.data ?? [], oldestNursing) : 0;
    const monthly = new Map<
      string,
      {
        month: string;
        bornAlive: number;
        stillborn: number;
        weaned: number;
        deaths: number;
        litters: number;
      }
    >();
    for (const litter of [...litterRows].reverse()) {
      const month = litter.farrowing_date.slice(0, 7);
      const row = monthly.get(month) ?? {
        month,
        bornAlive: 0,
        stillborn: 0,
        weaned: 0,
        deaths: 0,
        litters: 0,
      };
      row.bornAlive += litter.born_alive;
      row.stillborn += litter.stillborn;
      row.weaned += litter.weaned ?? 0;
      row.deaths += litter.deaths;
      row.litters += 1;
      monthly.set(month, row);
    }
    return {
      activeSows: activeSows.length,
      pregnant: sowRows.filter((sow) => sow.status === "gestante").length,
      dueSoon,
      overdueFarrowings,
      maternityCount: maternity.length,
      liveInMaternity: maternity.reduce((total, litter) => total + livePiglets(litter), 0),
      generalOpen,
      weaned: litterRows.reduce((total, litter) => total + (litter.weaned ?? 0), 0),
      deathsThisMonth,
      openTasks,
      todayTasks,
      carriedTasks,
      monthly: [...monthly.values()].slice(-8).map((row) => ({
        ...row,
        label: row.month.slice(5, 7) + "/" + row.month.slice(0, 4),
      })),
      sowTag: (id: string) =>
        sowRows.find((sow) => sow.id === id)?.ear_tag ?? "Matriz sem identificação",
    };
  }, [
    sows.data,
    breedings.data,
    litters.data,
    tasks.data,
    events.data,
    general.data,
    today,
    nextWeek,
  ]);

  if (loading)
    return (
      <div className="rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">
        Carregando dados registrados da granja…
      </div>
    );
  // Só bloqueia sem dados nenhum: com a cópia do aparelho, o painel continua aparecendo mesmo
  // que a atualização falhe (sinal fraco no campo).
  if (loadFailed(sows, breedings, litters, tasks, events, general))
    return (
      <LoadProblem queries={[sows, breedings, litters, tasks, events, general]} what="o painel" />
    );

  // Tarefas vencidas já aparecem em "Outras tarefas"; aqui ficam as previsões de parto.
  const alerts = [
    ...data.overdueFarrowings.map((cycle) => ({
      id: "farrow-" + cycle.id,
      title: "Revisar previsão · " + data.sowTag(cycle.sow_id),
      detail: "Previsão: " + fmtDate(cycle.expected_farrowing),
      critical: true,
      href: "/gestacao" as const,
    })),
    ...data.dueSoon.map((cycle) => ({
      id: "due-" + cycle.id,
      title: "Parto previsto · " + data.sowTag(cycle.sow_id),
      detail: fmtDate(cycle.expected_farrowing),
      critical: false,
      href: "/gestacao" as const,
    })),
  ];

  return (
    <div className="space-y-7">
      <header className="pt-1">
        <p className="eyebrow">
          {new Date().toLocaleDateString("pt-BR", {
            weekday: "long",
            day: "2-digit",
            month: "long",
          })}
        </p>
        <h1 className="mt-1.5 text-[2rem] font-semibold leading-[1.1] sm:text-[2.5rem]">
          Central da granja
        </h1>
        <p className="mt-2 text-[.95rem] leading-relaxed text-muted-foreground">
          Fazenda Santo Antônio ·{" "}
          <Link to="/matrizes" className="hover:text-foreground">
            {data.activeSows} matrizes
          </Link>{" "}
          ·{" "}
          <Link to="/gestacao" className="hover:text-foreground">
            {data.pregnant} gestantes
          </Link>{" "}
          ·{" "}
          <Link to="/maternidade" className="hover:text-foreground">
            {data.liveInMaternity} leitões
          </Link>
        </p>
      </header>

      <SiloAlert />

      <ModuleGrid />

      <section aria-label="Resumo executivo do dia" className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/25 px-4 py-3 sm:px-5">
          <div>
            <p className="eyebrow">Visão executiva</p>
            <h2 className="mt-1 text-lg font-semibold">Sua granja em um olhar</h2>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Dados dos registros
          </span>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y sm:grid-cols-4 sm:divide-y-0">
          <Link to="/matrizes" className="group p-4 transition-colors hover:bg-muted/40 sm:p-5">
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <PiggyBank className="h-4 w-4 text-primary" /> Plantel ativo
            </span>
            <span className="mt-2 block text-3xl font-semibold tracking-tight tabular-nums">{data.activeSows}</span>
            <span className="mt-1 block text-xs text-muted-foreground">matrizes cadastradas</span>
          </Link>
          <Link to="/gestacao" className="group p-4 transition-colors hover:bg-muted/40 sm:p-5">
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <HeartHandshake className="h-4 w-4 text-info" /> Gestação
            </span>
            <span className="mt-2 block text-3xl font-semibold tracking-tight tabular-nums">{data.pregnant}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{data.dueSoon.length} parto(s) previstos em 7 dias</span>
          </Link>
          <Link to="/maternidade" className="group p-4 transition-colors hover:bg-muted/40 sm:p-5">
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Baby className="h-4 w-4 text-primary" /> Maternidade
            </span>
            <span className="mt-2 block text-3xl font-semibold tracking-tight tabular-nums">{data.liveInMaternity}</span>
            <span className="mt-1 block text-xs text-muted-foreground">leitões vivos · {data.maternityCount} leitegada(s)</span>
          </Link>
          <Link to="/tarefas" className="group p-4 transition-colors hover:bg-muted/40 sm:p-5">
            <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <ClipboardList className="h-4 w-4 text-warn" /> Pendências
            </span>
            <span className={`mt-2 block text-3xl font-semibold tracking-tight tabular-nums ${data.carriedTasks.length ? "text-warn" : ""}`}>{data.todayTasks.length}</span>
            <span className="mt-1 block text-xs text-muted-foreground">para hoje · {data.openTasks.length} em aberto</span>
          </Link>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">
            {alerts.length
              ? <><span className="font-semibold text-foreground">{alerts.length} ponto(s) de atenção</span> precisam de conferência.</>
              : "Nenhum alerta de previsão de parto no momento."}
          </p>
          <Link to="/agenda" className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
            Abrir agenda <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      <AutoSchedule home />

      <TodayCard />

      <Link
        to="/programacao"
        className="panel flex min-h-16 items-center gap-3 p-4 transition-colors hover:bg-muted/40 sm:p-5"
      >
        <CalendarRange className="h-6 w-6 shrink-0 text-primary" strokeWidth={1.8} />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">Programação da semana</span>
          <span className="block text-xs text-muted-foreground">
            O que fazer em cada dia, para imprimir ou mandar no WhatsApp.
          </span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>

      <section aria-label="Pontos de atenção" className="panel p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <AlertTriangle className="h-5 w-5 text-primary" strokeWidth={1.8} />
            Pontos de atenção
          </h2>
          <span className="text-sm text-muted-foreground">{alerts.length} alerta(s)</span>
        </div>
        {alerts.length ? (
          <ul className="mt-2 divide-y divide-border">
            {alerts.slice(0, 4).map((alert) => (
              <li key={alert.id}>
                <Link to={alert.href} className="flex min-h-14 items-center gap-3 py-2.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${alert.critical ? "bg-destructive" : "bg-warn"}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{alert.title}</span>
                    <span className="block text-xs text-muted-foreground">{alert.detail}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
            Nenhuma previsão de parto vencida nem parto previsto para os próximos 7 dias.
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Previsões de parto vencidas e dos próximos 7 dias. Previsão não confirma nascimento.
        </p>
      </section>

      <StrandedLitters />

      <div className="space-y-4">
        <WeaningThursday />
        <PigletVaccineCard />
      </div>

      <section aria-label="Visão geral">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Visão geral</p>
            <h2 className="mt-1 text-2xl font-semibold">Resumo da granja</h2>
          </div>
          <p className="max-w-[10.5rem] text-right text-xs leading-snug text-muted-foreground">
            Calculado com os registros da granja
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          <Metric
            label="Matrizes no plantel"
            value={data.activeSows}
            hint="Situação ativa"
            icon={<PiggyBank />}
            tone="green"
            href="/matrizes"
          />
          <Metric
            label="Gestantes"
            value={data.pregnant}
            hint="Situação gestante no cadastro"
            icon={<HeartHandshake />}
            tone="blue"
            href="/gestacao"
          />
          <Metric
            label="Leitões na maternidade"
            value={data.liveInMaternity}
            hint={
              data.maternityCount +
              " leitegadas" +
              (data.generalOpen > 0 ? " · pela conta das porcas" : "")
            }
            icon={<Baby />}
            tone="green"
            href="/maternidade"
          />
          <Metric
            label="Partos em 7 dias"
            value={data.dueSoon.length}
            hint="Previsões cadastradas"
            icon={<CalendarClock />}
            tone="gold"
            href="/gestacao"
          />
          <Metric
            label="Mortes de leitões no mês"
            value={data.deathsThisMonth}
            hint="Na porca e no geral"
            icon={<Skull />}
            tone="red"
            href="/maternidade"
          />
          <Metric
            label="Tarefas para hoje"
            value={data.todayTasks.length}
            hint={`${data.openTasks.length} em aberto`}
            icon={<ClipboardList />}
            tone="blue"
            href="/tarefas"
          />
        </div>
      </section>

      <SuisengSchedule />

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="min-w-0">
          <WeatherPanel compact />
        </div>
        <div className="min-w-0">
          <ThermalReference compact />
        </div>
      </div>

      <Fold
        title="Mais atalhos e favoritos"
        hint="Turno, financeiro, relatórios, manual, ajuda e as telas que você fixou"
      >
        <div className="space-y-3">
          <ProtocolNudge />
          <QuickPanel />
        </div>
      </Fold>

      <Fold
        title="Números, resultados e gráficos"
        hint="Para quem quer acompanhar os indicadores. Tudo calculado dos registros."
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            <Metric
              label="Leitões desmamados"
              value={data.weaned}
              hint="Total registrado"
              icon={<Sprout />}
              tone="blue"
              href="/desmame"
            />
            <Metric
              label="Tarefas em aberto"
              value={data.openTasks.length}
              hint="Manejos pendentes"
              icon={<ClipboardList />}
              tone="blue"
              href="/tarefas"
            />
            <Metric
              label="Previsões vencidas"
              value={data.overdueFarrowings.length}
              hint="Conferir situação da matriz"
              icon={<CalendarClock />}
              tone="red"
              href="/gestacao"
            />
          </div>

          <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[.15em] text-muted-foreground">
                  Resultados do período
                </p>
                <h2 className="mt-1 text-lg font-bold">
                  {fmtDate(from)} a {fmtDate(to)}
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período">
                {(Object.keys(PERIOD_LABEL) as PeriodKey[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => setPeriod(k)}
                    aria-pressed={period === k}
                    className={`h-9 rounded-full border px-3 text-xs font-semibold transition ${period === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                  >
                    {PERIOD_LABEL[k]}
                  </button>
                ))}
              </div>
            </div>
            {period === "custom" && (
              <div className="mt-3 flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-2">
                  De{" "}
                  <input
                    type="date"
                    value={customFrom}
                    max={customTo}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="h-9 rounded-md border bg-background px-2"
                  />
                </label>
                <label className="flex items-center gap-2">
                  Até{" "}
                  <input
                    type="date"
                    value={customTo}
                    min={customFrom}
                    max={today}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="h-9 rounded-md border bg-background px-2"
                  />
                </label>
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <PStat label="Coberturas" value={ps.coberturas} prev={pp.coberturas} />
              <PStat label="Inseminações" value={ps.inseminacoes} prev={pp.inseminacoes} />
              <PStat label="Diagnósticos +" value={ps.diagPositivos} prev={pp.diagPositivos} />
              <PStat label="Diagnósticos −" value={ps.diagNegativos} prev={pp.diagNegativos} />
              <PStat
                label="Taxa de concepção"
                value={ps.taxaConcepcao == null ? "—" : fmtDec(ps.taxaConcepcao) + "%"}
                prev={pp.taxaConcepcao == null ? "—" : fmtDec(pp.taxaConcepcao) + "%"}
              />
              <PStat label="Partos" value={ps.partos} prev={pp.partos} />
              <PStat label="Nascidos vivos" value={ps.nascidosVivos} prev={pp.nascidosVivos} />
              <PStat label="Natimortos" value={ps.natimortos} prev={pp.natimortos} />
              <PStat label="Mumificados" value={ps.mumificados} prev={pp.mumificados} />
              <PStat
                label="Média vivos/parto"
                value={ps.mediaVivos == null ? "—" : fmtDec(ps.mediaVivos)}
                prev={pp.mediaVivos == null ? "—" : fmtDec(pp.mediaVivos)}
              />
              <PStat
                label="Média totais/parto"
                value={ps.mediaTotais == null ? "—" : fmtDec(ps.mediaTotais)}
                prev={pp.mediaTotais == null ? "—" : fmtDec(pp.mediaTotais)}
              />
              <PStat label="Mortes de leitões" value={ps.mortesLeitoes} prev={pp.mortesLeitoes} />
              <PStat label="Desmamados" value={ps.desmamados} prev={pp.desmamados} />
              <PStat label="Receitas pagas" value={brl(ps.receitas)} prev={brl(pp.receitas)} />
              <PStat label="Despesas pagas" value={brl(ps.despesas)} prev={brl(pp.despesas)} />
              <PStat label="Resultado (pago)" value={brl(ps.resultado)} prev={brl(pp.resultado)} />
            </div>
            <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
              Somente registros com data dentro do período. Taxa de concepção = diagnósticos
              positivos ÷ (positivos + negativos). Financeiro considera apenas lançamentos pagos;
              pendentes ficam de fora. "Anterior" é o período de mesmo tamanho logo antes (
              {fmtDate(prevR.from)} a {fmtDate(prevR.to)}).
            </p>
          </section>

          <div className="space-y-5">
            <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[.15em] text-muted-foreground">
                    Histórico produtivo
                  </p>
                  <h2 className="mt-1 text-lg font-bold">Produção por mês</h2>
                </div>
                <Wheat className="h-5 w-5 text-muted-foreground" />
              </div>
              {data.monthly.length === 0 ? (
                <EmptyChart />
              ) : (
                <LazyChart
                  className="mt-5 h-[280px]"
                  render={({ Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis }) => (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data.monthly}
                          margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                        >
                          <CartesianGrid
                            stroke="var(--border)"
                            strokeDasharray="4 5"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tickLine={false}
                            axisLine={false}
                            fontSize={11}
                            stroke="var(--muted-foreground)"
                          />
                          <YAxis
                            allowDecimals={false}
                            tickLine={false}
                            axisLine={false}
                            fontSize={11}
                            stroke="var(--muted-foreground)"
                          />
                          <Tooltip
                            contentStyle={{
                              background: "var(--card)",
                              border: "1px solid var(--border)",
                              borderRadius: 12,
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: 11, paddingTop: 12 }} />
                          <Bar
                            dataKey="bornAlive"
                            name="Nascidos vivos"
                            fill="#2F7650"
                            radius={[5, 5, 0, 0]}
                          />
                          <Bar
                            dataKey="stillborn"
                            name="Natimortos"
                            fill="#C17B55"
                            radius={[5, 5, 0, 0]}
                          />
                          <Bar
                            dataKey="weaned"
                            name="Desmamados"
                            fill="#5B8FA8"
                            radius={[5, 5, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                  )}
                />
              )}
              <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                Consolidação pela data do parto. O gráfico não preenche meses sem registros com
                estimativas.
              </p>
            </section>
            <DashboardCommand from={from} to={to} today={today} />
          </div>
        </div>
      </Fold>
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
  icon,
  tone,
  href,
}: {
  label: string;
  value: number;
  hint: string;
  icon: React.ReactNode;
  tone: "gold" | "green" | "blue" | "red";
  href: "/gestacao" | "/maternidade" | "/desmame" | "/tarefas" | "/matrizes";
}) {
  const tones = {
    gold: "text-warn",
    green: "text-primary",
    blue: "text-info",
    red: "text-destructive",
  };
  return (
    <Link
      to={href}
      className="group kpi-enter panel flex flex-col p-4 transition duration-200 hover:border-primary/35 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[.82rem] leading-snug text-muted-foreground">{label}</span>
        <span className={`shrink-0 [&_svg]:h-[18px] [&_svg]:w-[18px] [&_svg]:stroke-[1.8] ${tones[tone]}`}>
          {icon}
        </span>
      </div>
      <p className="mt-2.5 text-[2rem] font-semibold leading-none tracking-tight tabular-nums">
        <CountUp value={value} />
      </p>
      <p className="mt-2 text-xs leading-snug text-muted-foreground">{hint}</p>
    </Link>
  );
}

function EmptyChart() {
  return (
    <div className="mt-5 grid h-[280px] place-items-center rounded-xl bg-muted/40 px-6 text-center">
      <div>
        <Sprout className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-2 text-sm font-semibold">Ainda não há partos registrados</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Assim que os dados forem cadastrados, a evolução aparecerá aqui.
        </p>
      </div>
    </div>
  );
}

function brl(v: number) {
  return v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}
function PStat({
  label,
  value,
  prev,
}: {
  label: string;
  value: number | string;
  prev?: number | string;
}) {
  const f = (v: number | string) => (typeof v === "number" ? v.toLocaleString("pt-BR") : v);
  const diff = typeof value === "number" && typeof prev === "number" ? value - prev : null;
  return (
    <div className="rounded-xl border bg-background/60 p-3">
      <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-xl font-bold tabular-nums">{f(value)}</p>
      {prev !== undefined && (
        <p className="mt-0.5 text-[10px] text-muted-foreground">
          anterior: {f(prev)}
          {diff ? (
            <span className="ml-1 font-semibold">
              ({diff > 0 ? "+" : ""}
              {diff.toLocaleString("pt-BR")})
            </span>
          ) : null}
        </p>
      )}
    </div>
  );
}

/** Atalhos em grade: os quatro lançamentos do dia a dia e as telas mais usadas. */
function ModuleGrid() {
  const perms = usePermissions();
  const canWrite = !!perms?.canWrite;
  // Parto vai direto para o lançamento rápido (não exige cobertura registrada); o passo a passo
  // completo continua no menu e num link da própria tela.
  const flows = [
    { label: "Parto", aria: "Registrar parto", icon: Baby, to: "/parto", search: undefined },
    {
      label: "Cobertura",
      aria: "Registrar cobertura",
      icon: HeartHandshake,
      to: "/manejo-guiado",
      search: { fluxo: "cobertura" },
    },
    {
      label: "Desmame",
      aria: "Registrar desmame",
      icon: PackageCheck,
      to: "/manejo-guiado",
      search: { fluxo: "desmame" },
    },
  ] as const;
  const modules = [
    { to: "/vacinas", label: "Vacinas", icon: Syringe },
    { to: "/agenda", label: "Agenda", icon: CalendarClock },
    { to: "/ambiencia", label: "Clima", icon: Wind },
    { to: "/relatorios", label: "Relatórios", icon: FileBarChart },
  ] as const;
  const iconCls = "h-[22px] w-[22px]";
  return (
    <section aria-label="Atalhos" className="space-y-4">
      {canWrite && (
        <div>
          <p className="eyebrow mb-2">Registrar</p>
          <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
            {flows.map((f) => (
              <Link
                key={f.label}
                to={f.to}
                search={f.search as never}
                aria-label={f.aria}
                className="tile transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent text-primary">
                  <f.icon className={iconCls} strokeWidth={1.8} />
                </span>
                {f.label}
              </Link>
            ))}
            {/* Abre direto o lançamento de morte no geral, sem escolher a porca. */}
            <RegisterGeneralDeath
              trigger={
                <button
                  type="button"
                  aria-label="Registrar morte de leitões"
                  className="tile w-full transition-colors hover:border-destructive/40"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-destructive/10 text-destructive">
                    <Skull className={iconCls} strokeWidth={1.8} />
                  </span>
                  Morte
                </button>
              }
            />
          </div>
        </div>
      )}
      <div>
        <p className="eyebrow mb-2">Acessar</p>
        <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
          {modules.map((m) => (
            <Link
              key={m.to}
              to={m.to}
              className="tile transition-colors hover:border-primary/40 hover:bg-accent/40"
            >
              <m.icon className={`${iconCls} text-primary`} strokeWidth={1.8} />
              {m.label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Seção que abre e fecha (fechada no celular, aberta no computador), para o painel não ficar comprido. */
function Fold({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) setOpen(true);
  }, []);
  return (
    <details
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      className="group rounded-2xl border bg-card shadow-sm"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:p-5">
        <span>
          <span className="block text-base font-bold">{title}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t p-3 sm:p-4">{children}</div>
    </details>
  );
}

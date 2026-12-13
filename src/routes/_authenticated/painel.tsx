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
import { StrandedLitters } from "@/components/farm/StrandedLitters";
import { PigletVaccineCard } from "@/components/farm/PigletVaccineCard";
import { WeaningThursday } from "@/components/farm/WeaningThursday";
import { TodayCard } from "@/components/farm/TodayCard";
import { ProtocolNudge } from "@/components/farm/ReferenceProtocol";
import { CountUp } from "@/components/farm/motion";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Baby,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  HeartHandshake,
  HeartPulse,
  PackageCheck,
  PiggyBank,
  Skull,
  Sprout,
  TrendingUp,
  Wheat,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
import { usePermissions } from "@/lib/access";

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
  const litters = useQuery(littersQuery);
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
  const error = sows.error || breedings.error || litters.error || tasks.error;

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
    const openTasks = taskRows.filter((task) => task.status !== "concluida");
    const overdueTasks = openTasks.filter((task) => task.due_date && task.due_date < today);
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
      overdueTasks,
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
  if (error)
    return (
      <div className="rounded-2xl border border-destructive/30 bg-card p-6">
        <p className="font-semibold">Não foi possível carregar o painel.</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Verifique a conexão e tente novamente."}
        </p>
      </div>
    );

  const alerts = [
    ...data.overdueTasks.map((task) => ({
      id: "task-" + task.id,
      title: task.title,
      detail: "Tarefa vencida · " + fmtDate(task.due_date),
      critical: true,
      href: "/tarefas" as const,
    })),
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
    <div className="space-y-6">
      <section className="flex flex-col justify-between gap-6 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:flex-row sm:items-end sm:p-7">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">
            {upperFirst(
              new Date().toLocaleDateString("pt-BR", {
                weekday: "long",
                day: "2-digit",
                month: "long",
              }),
            )}
          </p>
          <p className="mt-4 text-xs font-bold uppercase tracking-widest text-primary">Central da granja</p>
          <h1 className="mt-2 text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">Fazenda Santo Antônio</h1>
          <p className="mt-2 text-sm text-muted-foreground">Seu manejo, suas pendências e seus resultados em um só lugar.</p>
        </div>
        <div className="grid grid-cols-3 gap-4 sm:gap-6">
          <Link to="/matrizes" className="min-h-11 rounded-lg leading-tight focus-visible:outline-offset-4">
            <span className="block font-mono text-2xl font-bold text-primary">{data.activeSows}</span>
            <span className="text-[11px] text-muted-foreground">matrizes</span>
          </Link>
          <Link to="/gestacao" className="min-h-11 rounded-lg leading-tight focus-visible:outline-offset-4">
            <span className="block font-mono text-2xl font-bold text-petrol">{data.pregnant}</span>
            <span className="text-[11px] text-muted-foreground">gestantes</span>
          </Link>
          <Link to="/maternidade" className="min-h-11 rounded-lg leading-tight focus-visible:outline-offset-4">
            <span className="block font-mono text-2xl font-bold text-olive">{data.liveInMaternity}</span>
            <span className="text-[11px] text-muted-foreground">leitões</span>
          </Link>
        </div>
      </section>

      <MainButtons />

      <SuisengSchedule />

      <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]" aria-label="Acesso e pendências">
        <div className="farm-surface p-4 sm:p-5">
          <h2 className="text-base font-bold">Acesse sem procurar no menu</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              { to: "/matrizes", label: "Encontrar matriz", detail: "Busca e ficha do animal", icon: PiggyBank },
              { to: "/agenda", label: "Abrir agenda", detail: "Tarefas e lembretes", icon: CalendarClock },
              { to: "/vacinas", label: "Mapa de vacinação", detail: "Conferir os registros", icon: HeartPulse },
              { to: "/relatorios", label: "Ver relatórios", detail: "Produção e financeiro", icon: Activity },
            ].map((item) => (
              <Link key={item.to} to={item.to} className="group flex min-h-20 items-center gap-3 rounded-xl border border-border bg-background/60 p-3 transition-colors hover:border-primary/40 hover:bg-accent">
                <item.icon className="h-5 w-5 shrink-0 text-primary" />
                <span className="min-w-0"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-1 block text-xs text-muted-foreground">{item.detail}</span></span>
              </Link>
            ))}
          </div>
        </div>
        <div className="farm-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-bold"><CalendarClock className="h-5 w-5 text-primary" />Conferir primeiro</h2>
            <Link to="/agenda" className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-primary">Agenda <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>
          {alerts.length ? (
            <ul className="divide-y divide-border">
              {alerts.slice(0, 3).map((alert) => (
                <li key={alert.id}><Link to={alert.href} className="flex min-h-16 items-center gap-3 py-3">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${alert.critical ? "bg-destructive" : "bg-warn"}`} />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{alert.title}</span><span className="block text-xs text-muted-foreground">{alert.detail}</span></span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link></li>
              ))}
            </ul>
          ) : <p className="mt-3 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Nenhuma tarefa vencida ou previsão de parto próxima encontrada. Confira os outros manejos abaixo.</p>}
          <p className="mt-2 text-xs text-muted-foreground">Tarefas vencidas e previsões de parto. Previsão não confirma nascimento.</p>
        </div>
      </section>

      <StrandedLitters />

      <div className="grid items-start gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0 space-y-4"><AutoSchedule home /><WeaningThursday /><PigletVaccineCard /></div>
        <div className="min-w-0"><WeatherPanel compact /><ThermalReference compact /></div>
      </div>

      <Fold title="Agenda e outras pendências" hint="Conferência completa dos manejos e tarefas"><TodayCard /></Fold>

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
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Metric
              label="Partos em 7 dias"
              value={data.dueSoon.length}
              hint="Previsões cadastradas"
              icon={<CalendarClock />}
              tone="gold"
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
              label="Leitões desmamados"
              value={data.weaned}
              hint="Total registrado"
              icon={<Sprout />}
              tone="blue"
              href="/desmame"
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
              label="Tarefas em aberto"
              value={data.openTasks.length}
              hint="Manejos pendentes"
              icon={<ClipboardList />}
              tone="blue"
              href="/tarefas"
            />
            <Metric
              label="Tarefas atrasadas"
              value={data.overdueTasks.length}
              hint="Exigem conferência"
              icon={<AlertTriangle />}
              tone="red"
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
            <Metric
              label="Matrizes no plantel"
              value={data.activeSows}
              hint="Situação ativa"
              icon={<TrendingUp />}
              tone="green"
              href="/matrizes"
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
                <div className="mt-5 h-[280px]">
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
                </div>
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

function HeroStat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
      <div className="flex items-center justify-between text-white/65">
        <span className="text-xs">{label}</span>
        {icon}
      </div>
      <p className="mt-3 font-mono text-3xl font-bold">
        <CountUp value={value} />
      </p>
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
    gold: "bg-warn/10 text-warn",
    green: "bg-primary/10 text-primary",
    blue: "bg-info/10 text-info",
    red: "bg-destructive/10 text-destructive",
  };
  return (
    <Link
      to={href}
      className="group kpi-enter rounded-2xl border bg-card p-4 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_18px_40px_-24px_color-mix(in_oklab,var(--primary)_45%,transparent)] sm:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold leading-5 text-muted-foreground">{label}</span>
        <span className={`rounded-xl p-2 ${tones[tone]}`}>{icon}</span>
      </div>
      <p className="mt-3 font-mono text-3xl font-bold tracking-tight">
        <CountUp value={value} />
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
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

/** "sexta-feira, 04 de dezembro" -> "Sexta-feira, 04 de dezembro" (o CSS capitalize mudava todas as palavras). */
function upperFirst(t: string) {
  return t.charAt(0).toUpperCase() + t.slice(1);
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

/** Os quatro lançamentos do dia a dia, grandes, no topo. */
function MainButtons() {
  const perms = usePermissions();
  if (!perms?.canWrite) return null;
  const items = [
    { label: "Registrar parto", detail: "Nascidos e leitegada", icon: Baby, search: { fluxo: "parto" } },
    { label: "Registrar cobertura", detail: "Cobertura ou inseminação", icon: HeartHandshake, search: { fluxo: "cobertura" } },
    { label: "Registrar desmame", detail: "Contagem e destino", icon: PackageCheck, search: { fluxo: "desmame" } },
  ] as const;
  return (
    <section aria-label="Lançamentos rápidos">
    <div className="mb-3 flex items-center gap-2"><ClipboardList className="h-4 w-4 text-primary" /><h2 className="text-base font-bold">O que você vai registrar?</h2></div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {items.map((b) => (
        <Button key={b.label} asChild variant="outline" className="group h-auto min-h-28 justify-start whitespace-normal rounded-xl bg-card p-4 text-left hover:border-primary/40">
        <Link
          to="/manejo-guiado"
          search={b.search as never}
          className="flex flex-col items-start gap-2 text-sm font-semibold"
        >
          <span className="rounded-lg bg-primary/10 p-2 text-primary"><b.icon /></span>
          <span>{b.label}<span className="mt-1 block text-xs font-normal text-muted-foreground">{b.detail}</span></span>
        </Link></Button>
      ))}
      {/* Abre direto o lançamento de morte no geral, sem escolher a porca. */}
      <RegisterGeneralDeath
        trigger={
          <Button
            variant="outline"
            className="flex h-auto min-h-28 flex-col items-start justify-start gap-2 whitespace-normal rounded-xl bg-card p-4 text-left text-sm font-semibold hover:border-destructive/40"
          >
            <span className="rounded-lg bg-destructive/10 p-2 text-destructive"><Skull /></span>
            <span>Registrar morte<span className="mt-1 block text-xs font-normal text-muted-foreground">Leitões no geral</span></span>
          </Button>
        }
      />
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

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Minus,
  RefreshCw,
  Target,
  TriangleAlert,
} from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { FormDialog } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayISO } from "@/lib/farm";
import { friendlyError } from "@/lib/errors";
import { DEFAULT_FARM_SETTINGS, farmSettingsQuery } from "@/lib/farm/farm-settings";
import {
  brDate,
  buildProductivity,
  fmtValue,
  GOALS,
  goalError,
  goalStatus,
  herdExits,
  parityProfile,
  parseGoals,
  productionMap,
  productivityPeriods,
  trend,
  type Goals,
  type PeriodId,
  type TreeNode,
  type WeekRow,
} from "@/lib/farm/productivity";
import {
  MAP_WEEKS_AHEAD,
  MAP_WEEKS_BACK,
  productivityDataQuery,
} from "@/lib/farm/productivity-data";

export const Route = createFileRoute("/_authenticated/produtividade")({
  head: () => ({
    meta: [
      { title: "Produtividade | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Árvore de produtividade da granja (desmamados por fêmea por ano e os números que explicam esse resultado), mapa de produção por semana e plantel por ordem de parto, com os lançamentos da granja.",
      },
    ],
  }),
  component: Produtividade,
});

type Tab = "arvore" | "semanas" | "plantel";
const GOALS_KEY = "fsa-metas-produtividade";

/** Metas anotadas pelo usuário, salvas neste aparelho. */
function useGoals(userId: string) {
  const key = `${GOALS_KEY}:${userId}`;
  const [goals, setGoals] = useState<Goals>({});
  useEffect(() => setGoals(parseGoals(localStorage.getItem(key))), [key]);
  const save = (g: Goals) => {
    setGoals(g);
    if (Object.keys(g).length) localStorage.setItem(key, JSON.stringify(g));
    else localStorage.removeItem(key);
  };
  return [goals, save] as const;
}

const dec1 = (v: number | null) => fmtValue(v, "dec1");
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function Produtividade() {
  const { user } = Route.useRouteContext();
  const today = todayISO();
  const periods = useMemo(() => productivityPeriods(today), [today]);
  const [periodId, setPeriodId] = useState<PeriodId>("12m");
  const period = periods.find((p) => p.id === periodId) ?? periods[0]!;
  const [tab, setTab] = useState<Tab>("arvore");
  const [goals, saveGoals] = useGoals(user.id);

  const settings = useQuery(farmSettingsQuery);
  const data = useQuery(productivityDataQuery(today));
  const cfg = settings.data ?? DEFAULT_FARM_SETTINGS;
  const gestationDays = cfg.gestation.gestationDays;
  const weaningAgeDays = cfg.weaningAgeDays;
  const ready = !!data.data && !settings.isPending;

  const result = useMemo(
    () =>
      ready
        ? buildProductivity(
            data.data!,
            { gestationDays, weaningAgeDays },
            { from: period.from, to: period.to, today },
          )
        : null,
    [ready, data.data, gestationDays, weaningAgeDays, period.from, period.to, today],
  );
  const map = useMemo(
    () =>
      ready
        ? productionMap(
            data.data!,
            { gestationDays, weaningAgeDays },
            today,
            MAP_WEEKS_BACK,
            MAP_WEEKS_AHEAD,
          )
        : null,
    [ready, data.data, gestationDays, weaningAgeDays, today],
  );
  const parity = useMemo(() => (ready ? parityProfile(data.data!) : null), [ready, data.data]);
  const exits = useMemo(
    () => (ready ? herdExits(data.data!, period.from, period.to) : null),
    [ready, data.data, period.from, period.to],
  );

  const chip = (active: boolean) =>
    `min-h-11 rounded-full border px-4 text-sm font-semibold transition ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted"}`;
  const goalCount = Object.keys(goals).length;

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle
          kicker="Relatórios e análises"
          title="Produtividade da granja"
          action={
            <FormDialog
              title="Metas da granja"
              trigger={
                <Button variant="outline" className="min-h-11">
                  <Target className="mr-2 h-4 w-4" />
                  {goalCount ? `Metas (${goalCount})` : "Definir metas"}
                </Button>
              }
            >
              {(close) => (
                <GoalsForm
                  goals={goals}
                  onSave={(g) => {
                    saveGoals(g);
                    close();
                  }}
                />
              )}
            </FormDialog>
          }
        />
        <p className="-mt-3 max-w-2xl text-sm text-muted-foreground">
          Quantos leitões cada porca desmama por ano e o que puxa esse número para cima ou para
          baixo. Tudo calculado com o que foi lançado no app.
        </p>
      </div>

      {data.error || settings.error ? (
        <div role="alert" className="panel space-y-3 p-5">
          <p className="font-semibold text-destructive">
            Não foi possível calcular a produtividade.
          </p>
          <p className="text-sm text-muted-foreground">
            {friendlyError(data.error ?? settings.error, "Confira a internet e tente de novo.")}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void data.refetch();
              void settings.refetch();
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Tentar de novo
          </Button>
        </div>
      ) : !result || !map || !parity || !exits ? (
        <div className="panel p-6 text-center text-sm text-muted-foreground" aria-live="polite">
          Buscando os lançamentos da granja…
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList className="grid h-auto w-full grid-cols-3">
            <TabsTrigger value="arvore" className="min-h-10 px-1 text-xs sm:text-sm">
              Árvore
            </TabsTrigger>
            <TabsTrigger value="semanas" className="min-h-10 px-1 text-xs sm:text-sm">
              Semana a semana
            </TabsTrigger>
            <TabsTrigger value="plantel" className="min-h-10 px-1 text-xs sm:text-sm">
              Plantel
            </TabsTrigger>
          </TabsList>

          <TabsContent value="arvore" className="mt-4 space-y-4">
            <section aria-label="Período" className="panel space-y-3 p-4">
              <div className="flex flex-wrap gap-2">
                {periods.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={p.id === periodId}
                    onClick={() => setPeriodId(p.id)}
                    className={chip(p.id === periodId)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                De <b className="text-foreground">{brDate(result.from)}</b> a{" "}
                <b className="text-foreground">{brDate(result.to)}</b>, comparado com{" "}
                {brDate(result.previous.from)} a {brDate(result.previous.to)}.
              </p>
            </section>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Mini
                label="Fêmeas em média"
                value={dec1(result.femalesAvg)}
                hint={`${result.femalesNow} ativas hoje`}
              />
              <Mini label="Coberturas" value={String(result.breedings)} />
              <Mini
                label="Partos"
                value={String(result.farrowings)}
                hint={`${result.bornAlive} nascidos vivos`}
              />
              <Mini
                label="Leitões desmamados"
                value={String(result.weanedPiglets)}
                hint={`${result.weanedLitters} ${result.weanedLitters === 1 ? "leitegada" : "leitegadas"}`}
              />
            </div>

            {result.notice && (
              <p className="flex gap-2 rounded-xl border border-info/40 bg-info/10 p-3 text-sm leading-6">
                <TriangleAlert className="mt-1 h-4 w-4 shrink-0 text-info" />
                <span>{result.notice}</span>
              </p>
            )}

            <RootCard node={result.root} goals={goals} />
            <p className="text-xs text-muted-foreground">
              Toque em um número para ver como ele é calculado.
              {goalCount === 0 && " Use “Definir metas” para marcar o que está na meta da granja."}
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              {result.root.children.map((branch) => (
                <section key={branch.id} className="panel p-2 sm:p-3">
                  <NodeRow node={branch} goals={goals} level={0} />
                </section>
              ))}
            </div>

            <section className="panel p-4">
              <h3 className="font-bold">Matrizes que saíram do plantel</h3>
              {exits.total === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Nenhum descarte ou morte de matriz lançado no período.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {exits.total} no período ({exits.culled}{" "}
                    {exits.culled === 1 ? "descarte" : "descartes"}, {exits.died}{" "}
                    {exits.died === 1 ? "morte" : "mortes"}). O que cada uma produziu na vida, em
                    média, pelos partos lançados no app:
                  </p>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <Stat label="partos" value={dec1(exits.parity)} />
                    <Stat label="nascidos vivos" value={dec1(exits.bornAlive)} />
                    <Stat label="desmamados (LPV)" value={dec1(exits.weaned)} />
                  </dl>
                </>
              )}
            </section>
          </TabsContent>

          <TabsContent value="semanas" className="mt-4 space-y-4">
            <WeeksView map={map} goals={goals} />
          </TabsContent>

          <TabsContent value="plantel" className="mt-4 space-y-4">
            <HerdView parity={parity} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- pedaços da tela

function Mini({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="panel p-3">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-2">
      <dd className="font-mono text-xl font-bold tabular-nums">{value}</dd>
      <dt className="text-xs text-muted-foreground">{label}</dt>
    </div>
  );
}

const statusTone = (s: "ok" | "off" | null) =>
  s === "ok" ? "text-ok" : s === "off" ? "text-warn" : "";

/** Meta e comparação com o período anterior, embaixo do número. */
function Badges({ node, goals, light = false }: { node: TreeNode; goals: Goals; light?: boolean }) {
  const goal = node.goal ? goals[node.goal] : undefined;
  const status = goalStatus(node.value, goal, node.better);
  const t = trend(node.value, node.previous, node.better);
  const base = light ? "bg-white/15 text-white" : "bg-muted text-muted-foreground";
  const Arrow = !t || t.tone === "same" ? Minus : t.diff > 0 ? ArrowUpRight : ArrowDownRight;
  const arrowTone =
    !t || t.tone === "same"
      ? ""
      : t.tone === "better"
        ? light
          ? "text-[#9BE3B4]"
          : "text-ok"
        : light
          ? "text-[#F6C68B]"
          : "text-warn";
  return (
    <span className="mt-1 flex flex-wrap justify-end gap-1">
      {goal !== undefined && (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[.7rem] font-semibold ${
            status === "ok"
              ? light
                ? "bg-[#9BE3B4]/20 text-[#C9F2D6]"
                : "bg-ok/15 text-ok"
              : status === "off"
                ? light
                  ? "bg-[#F6C68B]/20 text-[#FBE0BC]"
                  : "bg-warn/15 text-warn"
                : base
          }`}
        >
          {status === "ok" ? <Check className="h-3 w-3" /> : <Target className="h-3 w-3" />}
          Meta {fmtValue(goal, node.fmt)}
        </span>
      )}
      {node.previous !== null && (
        <span
          className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[.7rem] font-semibold ${base}`}
        >
          <Arrow className={`h-3 w-3 ${arrowTone}`} />
          antes {fmtValue(node.previous, node.fmt)}
        </span>
      )}
    </span>
  );
}

function RootCard({ node, goals }: { node: TreeNode; goals: Goals }) {
  const [open, setOpen] = useState(false);
  const [pfa, dpp] = node.children;
  const status = goalStatus(node.value, node.goal ? goals[node.goal] : undefined, node.better);
  return (
    <section className="overflow-hidden rounded-2xl border border-border shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="block w-full bg-gradient-to-br from-[#1F5C40] to-[#0F3524] p-5 text-left text-white"
      >
        <p className="text-[.7rem] font-bold uppercase tracking-[.16em] text-[#E3C77F]">
          {node.short} · {node.label}
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <p
            className={`font-mono text-5xl font-bold leading-none tabular-nums ${status === "ok" ? "text-[#C9F2D6]" : status === "off" ? "text-[#FBE0BC]" : ""}`}
          >
            {fmtValue(node.value, node.fmt)}
          </p>
          <Badges node={node} goals={goals} light />
        </div>
        <p className="mt-3 text-sm leading-6 text-white/80">{node.basis}</p>
        {open && <p className="mt-2 rounded-lg bg-white/10 p-2 text-xs leading-5">{node.how}</p>}
      </button>
      {pfa && dpp && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-card p-3 text-center">
          <div>
            <p className="text-xs text-muted-foreground">{pfa.label}</p>
            <p className="font-mono text-xl font-bold tabular-nums">
              {fmtValue(pfa.value, pfa.fmt)}
            </p>
          </div>
          <span className="text-xl font-bold text-muted-foreground" aria-label="vezes">
            ×
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{dpp.label}</p>
            <p className="font-mono text-xl font-bold tabular-nums">
              {fmtValue(dpp.value, dpp.fmt)}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function NodeRow({ node, goals, level }: { node: TreeNode; goals: Goals; level: number }) {
  const [open, setOpen] = useState(false);
  const status = goalStatus(node.value, node.goal ? goals[node.goal] : undefined, node.better);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="block w-full rounded-xl px-2 py-2.5 text-left transition hover:bg-muted/60"
      >
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span
              className={`block ${level === 0 ? "text-base font-bold" : "text-sm font-semibold"}`}
            >
              {node.label}
              {node.short && (
                <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 align-middle text-[.62rem] font-bold tracking-wide text-muted-foreground">
                  {node.short}
                </span>
              )}
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
              {node.basis}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span
              className={`block font-mono font-bold tabular-nums ${level === 0 ? "text-2xl" : "text-lg"} ${statusTone(status)}`}
            >
              {fmtValue(node.value, node.fmt)}
            </span>
            <Badges node={node} goals={goals} />
          </span>
        </span>
        {open && (
          <span className="mt-2 block rounded-lg bg-muted/70 p-2 text-xs leading-5">
            {node.how}
          </span>
        )}
      </button>
      {node.children.length > 0 && (
        <div className="ml-3 border-l-2 border-border pl-2 sm:ml-4 sm:pl-3">
          {node.children.map((c) => (
            <NodeRow key={c.id} node={c} goals={goals} level={level + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function GoalsForm({ goals, onSave }: { goals: Goals; onSave: (g: Goals) => void }) {
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      GOALS.map((g) => [
        g.id,
        goals[g.id] !== undefined ? String(goals[g.id]).replace(".", ",") : "",
      ]),
    ),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    for (const g of GOALS) {
      const err = goalError(g.id, text[g.id] ?? "");
      if (err) {
        toast.error(err);
        return;
      }
    }
    const out: Goals = {};
    for (const g of GOALS) {
      const t = (text[g.id] ?? "").trim().replace(",", ".");
      if (t) out[g.id] = Number(t);
    }
    onSave(out);
    toast.success("Metas salvas neste aparelho.");
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Anote o que a granja quer alcançar; deixe em branco o que não quiser acompanhar. O número
        fica verde quando está na meta e amarelo quando não está. As metas ficam salvas neste
        aparelho.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {GOALS.map((g) => (
          <label key={g.id} className="block space-y-1 text-sm">
            <span className="font-medium">{g.label}</span>
            <span className="block text-xs text-muted-foreground">
              {g.better === "up" ? "Quanto mais, melhor" : "Quanto menos, melhor"}
            </span>
            <Input
              inputMode="decimal"
              value={text[g.id] ?? ""}
              onChange={(e) => setText((t) => ({ ...t, [g.id]: e.target.value }))}
              className="h-11"
              placeholder="Sem meta"
            />
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="h-11 flex-1">
          Salvar metas
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => setText(Object.fromEntries(GOALS.map((g) => [g.id, ""])))}
        >
          Limpar tudo
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- semana a semana

function weekGoalTone(value: number, goal: number | undefined, row: WeekRow) {
  if (goal === undefined || row.kind !== "past") return "";
  return value >= goal ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn";
}

function WeeksView({ map, goals }: { map: ReturnType<typeof productionMap>; goals: Goals }) {
  const gB = goals.coberturas_semana;
  const gP = goals.partos_semana;
  const avg = map.average;
  const rows = map.rows;
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Mini
          label="Coberturas por semana"
          value={dec1(avg.breedings)}
          hint={`média de ${avg.weeks} semanas${gB ? ` · meta ${gB}` : ""}`}
        />
        <Mini
          label="Partos por semana"
          value={dec1(avg.farrowings)}
          hint={`média de ${avg.weeks} semanas${gP ? ` · meta ${gP}` : ""}`}
        />
        <Mini
          label="Desmamados por semana"
          value={dec1(avg.weanedPiglets)}
          hint={`média de ${avg.weeks} semanas`}
        />
        <Mini
          label="Mortes por semana"
          value={dec1(avg.deaths)}
          hint="leitões, na porca e no geral"
        />
      </div>

      {map.overdueFarrowings > 0 && (
        <p className="flex flex-wrap items-center gap-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
          <TriangleAlert className="h-4 w-4 shrink-0 text-warn" />
          <span>
            {map.overdueFarrowings === 1
              ? "1 parto previsto já passou da data e não foi lançado."
              : `${map.overdueFarrowings} partos previstos já passaram da data e não foram lançados.`}
          </span>
          <Link to="/gestacao" className="font-semibold text-primary underline">
            Conferir na Gestação
          </Link>
        </p>
      )}

      <section className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[340px] text-sm tabular-nums">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-semibold sm:px-3">Semana</th>
                <th className="px-1 py-2 text-right font-semibold">Cober&shy;turas</th>
                <th className="px-1 py-2 text-right font-semibold">Partos</th>
                <th className="px-1 py-2 text-right font-semibold">Desma&shy;mados</th>
                <th className="px-2 py-2 text-right font-semibold sm:px-3">Mortes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => {
                const future = r.kind === "future";
                return (
                  <tr
                    key={r.start}
                    className={
                      r.kind === "current" ? "bg-primary/10" : future ? "text-muted-foreground" : ""
                    }
                  >
                    <td className="px-2 py-2 sm:px-3">
                      <span className="font-semibold">Sem. {r.week}</span>
                      <span className="block whitespace-nowrap text-xs text-muted-foreground">
                        {r.kind === "current"
                          ? "esta semana"
                          : `${shortDate(r.start)}–${shortDate(r.end)}`}
                      </span>
                    </td>
                    <td className="px-1 py-2 text-right">
                      {future ? (
                        ""
                      ) : (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono font-semibold ${weekGoalTone(r.breedings, gB, r)}`}
                        >
                          {r.breedings}
                        </span>
                      )}
                    </td>
                    <td className="px-1 py-2 text-right">
                      {!future && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono font-semibold ${weekGoalTone(r.farrowings, gP, r)}`}
                        >
                          {r.farrowings}
                        </span>
                      )}
                      {!future && r.bornAlive > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {r.bornAlive} vivos
                        </span>
                      )}
                      {r.expectedFarrowings > 0 && (
                        <span className="block text-xs italic">
                          {future ? "" : "+"}
                          {r.expectedFarrowings}{" "}
                          {r.expectedFarrowings === 1 ? "previsto" : "previstos"}
                        </span>
                      )}
                    </td>
                    <td className="px-1 py-2 text-right">
                      {!future && (
                        <span className="font-mono font-semibold">{r.weanedPiglets}</span>
                      )}
                      {!future && r.weanedLitters > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {r.weanedLitters} {r.weanedLitters === 1 ? "leitegada" : "leitegadas"}
                        </span>
                      )}
                      {r.expectedWeanings > 0 && (
                        <span className="block text-xs italic">
                          {future ? "" : "+"}
                          {r.expectedPiglets} {r.expectedPiglets === 1 ? "previsto" : "previstos"} ·{" "}
                          {r.expectedWeanings} {r.expectedWeanings === 1 ? "porca" : "porcas"}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right font-mono sm:px-3">
                      {future ? "" : r.deaths}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs leading-5 text-muted-foreground">
        Semanas de segunda a domingo. Os números das semanas que passaram são os lançados. Em
        itálico, o previsto: partos pelas coberturas em andamento (cobertura + dias de gestação da
        granja) e desmames pelas leitegadas na maternidade, no dia de desmame da granja, com os
        leitões que estão hoje na conta de cada porca. Mortes somam as lançadas na porca e no geral.
      </p>
    </>
  );
}

// ---------------------------------------------------------------- plantel

function HerdView({ parity }: { parity: ReturnType<typeof parityProfile> }) {
  const last = parity.rows.reduce((m, r) => (r.sows > 0 || r.litters > 0 ? r.order : m), 0);
  const rows = parity.rows.slice(0, Math.max(last, 1) + 1);
  const max = Math.max(1, ...rows.map((r) => r.sows));
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Mini label="Matrizes ativas" value={String(parity.active)} />
        <Mini
          label="Ordem de parto média"
          value={dec1(parity.averageParity)}
          hint="partos lançados no app"
        />
      </div>
      <section className="panel p-4">
        <h3 className="font-bold">Plantel por ordem de parto</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          Quantas matrizes ativas estão em cada parto, contando os partos lançados no app. Porca que
          já tinha partos antes do app aparece com menos.
        </p>
        <ul className="mt-4 space-y-2.5">
          {rows.map((r) => (
            <li
              key={r.order}
              className="grid grid-cols-[5.6rem_1fr_4.8rem] items-center gap-2 text-sm"
            >
              <span className="font-medium">{r.label}</span>
              <span className="h-6 overflow-hidden rounded-md bg-muted">
                <span
                  className="block h-6 rounded-md bg-gradient-to-r from-[#1F5C40] to-[#2E7D57]"
                  style={{ width: `${(r.sows / max) * 100}%` }}
                />
              </span>
              <span className="text-right font-mono tabular-nums">
                <b>{r.sows}</b>{" "}
                <span className="text-xs text-muted-foreground">
                  {r.pct === null ? "" : `${Math.round(r.pct)}%`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel overflow-hidden">
        <h3 className="px-4 pt-4 font-bold">Nascidos vivos por ordem de parto</h3>
        <p className="px-4 text-xs leading-5 text-muted-foreground">
          Todos os partos lançados, inclusive de porcas que já saíram.
        </p>
        <table className="mt-2 w-full text-sm tabular-nums">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-semibold">Parto</th>
              <th className="px-2 py-2 text-right font-semibold">Partos lançados</th>
              <th className="px-4 py-2 text-right font-semibold">Vivos por parto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows
              .filter((r) => r.order > 0)
              .map((r) => (
                <tr key={r.order}>
                  <td className="px-4 py-2">{r.label}</td>
                  <td className="px-2 py-2 text-right font-mono">{r.litters}</td>
                  <td className="px-4 py-2 text-right font-mono font-semibold">
                    {dec1(r.bornAlive)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

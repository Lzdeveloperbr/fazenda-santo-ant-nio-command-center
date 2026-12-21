import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { HeartHandshake, Plus, Search, Smartphone } from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { loadFailed, shownNumber } from "@/lib/load-state";
import {
  QuickDiagnosis,
  QuickHeatCheck,
  QuickMaternityMove,
} from "@/components/farm/QuickCycleActions";
import { useCycleSelect, useSowSelect } from "@/components/farm/usePendingCycles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/lib/access";
import { getArea, setArea, type Area } from "@/lib/area";
import { breedingsQuery, littersQuery, pensQuery, sowsQuery, todayISO } from "@/lib/farm";
import { isMaternityPen } from "@/lib/farm/auto-schedule";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { REPRO_STAGES, reproBoard, type ReproCard, type ReproStage } from "@/lib/farm/repro-board";

export const Route = createFileRoute("/_authenticated/reproducao")({
  head: () => ({
    meta: [
      { title: "Reprodução | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Área de quem cuida da reprodução: porcas para cobrir, observar cio, diagnóstico, gestantes e as que vão para a maternidade.",
      },

      { property: "og:title", content: "Reprodução | Fazenda Santo Antônio" },
      { property: "og:description", content: "Área de quem cuida da reprodução: porcas para cobrir, observar cio, diagnóstico, gestantes e as que vão para a maternidade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reproducao,
});

function Reproducao() {
  const today = todayISO();
  const perms = usePermissions();
  const canWrite = perms ? perms.canWrite : false;
  // Com o que foi lançado sem internet: a porca já muda de etapa.
  const sows = useQuery({ ...sowsQuery, select: useSowSelect() });
  const cycles = useQuery({ ...breedingsQuery, select: useCycleSelect() });
  const litters = useQuery(littersQuery);
  const pens = useQuery({ ...pensQuery, retry: false });
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<ReproStage | "todas">("todas");

  const cards = useMemo(
    () =>
      reproBoard(sows.data ?? [], cycles.data ?? [], litters.data ?? [], today, {
        gestationDays: settings.data?.gestation.gestationDays ?? 114,
        maternityPens: (pens.data ?? []).filter(isMaternityPen).map((p) => p.id),
      }),
    [sows.data, cycles.data, litters.data, pens.data, settings.data, today],
  );
  const loading = sows.isLoading || cycles.isLoading || litters.isLoading;
  const term = q.trim().toLowerCase();
  const shown = term ? cards.filter((c) => c.tag.toLowerCase().includes(term)) : cards;
  const count = (k: ReproStage) => cards.filter((c) => c.stage === k).length;

  // Sem as porcas ou os ciclos, cada etapa diria 0 e "nenhuma porca cadastrada".
  if (loadFailed(sows, cycles, litters))
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <SectionTitle kicker="Área da reprodução" title="Reprodução" />
        <LoadProblem queries={[sows, cycles, litters]} what="as porcas da reprodução" />
        <MyArea />
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SectionTitle kicker="Área da reprodução" title="Reprodução" />
      <p className="text-sm text-muted-foreground">
        Cada porca na etapa em que está, pelo que foi registrado. Toque no botão da porca para
        lançar. Leitegadas mamando ficam com a maternidade.
      </p>

      <div className="flex flex-wrap gap-2">
        {canWrite && (
          <Link to="/manejo-guiado" search={{ fluxo: "cobertura" } as never}>
            <Button className="h-11">
              <Plus className="mr-1 h-4 w-4" />
              Registrar cobertura
            </Button>
          </Link>
        )}
        <Link to="/gestacao">
          <Button variant="outline" className="h-11">
            Gestação completa
          </Button>
        </Link>
      </div>

      {/* Resumo por etapa: toque para filtrar. */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {REPRO_STAGES.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setOpen(open === s.key ? "todas" : s.key)}
            className={`rounded-xl border p-2 text-left transition ${open === s.key ? "border-primary bg-primary/10" : "bg-card hover:bg-muted/50"}`}
          >
            <span className="block text-2xl font-bold">{shownNumber(loading, count(s.key))}</span>
            <span className="block text-[11px] leading-tight text-muted-foreground">{s.title}</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar brinco…"
          inputMode="search"
          className="h-11 pl-9"
          aria-label="Buscar brinco"
        />
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : (
        REPRO_STAGES.filter((s) => open === "todas" || open === s.key).map((s) => {
          const list = shown.filter((c) => c.stage === s.key);
          if (!list.length && (open === "todas" || term)) return null;
          return (
            <section key={s.key} className="rounded-2xl border bg-card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold">{s.title}</h2>
                <span className="rounded-full bg-primary/15 px-2 text-sm font-bold text-primary">
                  {list.length}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{s.hint}</p>
              {list.length ? (
                <ul className="mt-2 divide-y">
                  {list.map((c) => (
                    <Row key={c.sowId} c={c} canWrite={canWrite} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">Nenhuma porca nesta etapa.</p>
              )}
            </section>
          );
        })
      )}
      {!loading && cards.length === 0 && (
        <p className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
          Nenhuma porca cadastrada fora da maternidade.
        </p>
      )}

      <MyArea />
    </div>
  );
}

function Row({ c, canWrite }: { c: ReproCard; canWrite: boolean }) {
  const who = `Matriz ${c.tag}`;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link to="/matrizes/$sowId" params={{ sowId: c.sowId }} className="min-w-0 flex-1">
        <span className="font-mono text-lg font-bold">{c.tag}</span>
        {c.late && (
          <span className="ml-2 rounded-full border border-destructive/40 bg-destructive/10 px-2 text-[10px] font-semibold text-destructive">
            Atenção
          </span>
        )}
        <span className="block text-xs text-muted-foreground">{c.line}</span>
      </Link>
      {canWrite && <Action c={c} who={who} />}
    </li>
  );
}

const btn =
  "flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10";

function Action({ c, who }: { c: ReproCard; who: string }) {
  const cycle = c.cycle && { breedingId: c.cycle.breedingId, breedingDate: c.cycle.breedingDate };
  switch (c.stage) {
    case "cobrir":
      return (
        <Link
          to="/manejo-guiado"
          search={{ fluxo: "cobertura", matriz: c.sowId } as never}
          className={btn}
        >
          <HeartHandshake className="h-3.5 w-3.5" />
          Cobrir
        </Link>
      );
    case "cio":
      return cycle ? <QuickHeatCheck {...cycle} sowId={c.sowId} who={who} /> : null;
    case "diagnostico":
      return cycle ? <QuickDiagnosis {...cycle} sowId={c.sowId} who={who} /> : null;
    case "maternidade":
      return c.late ? (
        <QuickMaternityMove sowId={c.sowId} who={who} />
      ) : cycle && (c.days ?? 0) >= 112 ? (
        <Link
          to="/manejo-guiado"
          search={{ fluxo: "parto", ciclo: cycle.breedingId } as never}
          className={btn}
        >
          Pariu
        </Link>
      ) : null;
    default:
      return null;
  }
}

/** Abrir o app direto aqui neste celular (preferência do aparelho). */
function MyArea() {
  const [area, set] = useState<Area>("geral");
  useEffect(() => set(getArea()), []);
  const mine = area === "reproducao";
  return (
    <section className="rounded-2xl border border-dashed p-4">
      <p className="flex items-center gap-2 font-semibold">
        <Smartphone className="h-4 w-4" />
        Este celular é de quem cuida da reprodução?
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {mine
          ? "Sim: o app abre nesta tela e a barra de baixo mostra Reprodução, Guiado, Gestação e Matrizes."
          : "Ative para o app abrir nesta tela e a barra de baixo mostrar os atalhos da reprodução. Vale só para este aparelho."}
      </p>
      <Button
        variant={mine ? "outline" : "default"}
        className="mt-3 h-11"
        onClick={() => {
          const next: Area = mine ? "geral" : "reproducao";
          setArea(next);
          set(next);
        }}
      >
        {mine ? "Voltar ao normal (abrir na Visão geral)" : "Usar como minha tela inicial"}
      </Button>
    </section>
  );
}

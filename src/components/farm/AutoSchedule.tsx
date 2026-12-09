import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { canRecordScheduledAction } from "@/lib/farm/schedule-safety";
import {
  Check,
  CheckCheck,
  CalendarCheck2,
  ChevronRight,
  HeartHandshake,
  Baby,
  PackageCheck,
  Download,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import { downloadCsv } from "@/lib/export";
import {
  breedingsQuery,
  fmtDate,
  healthProtocolsQuery,
  litterHealthQuery,
  littersQuery,
  pensQuery,
  pigletsQuery,
  sowsQuery,
  sowMedicationsQuery,
  sowVaccinationsQuery,
  todayISO,
} from "@/lib/farm";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import {
  QuickDiagnosis,
  QuickHeatCheck,
  QuickMaternityMove,
} from "@/components/farm/QuickCycleActions";
import { BulkIron } from "@/components/farm/BulkIron";
import { groupByTitle } from "@/lib/farm/schedule-blocks";
import {
  autoSchedule,
  isMaternityPen,
  type AutoAction,
  type AutoItem,
} from "@/lib/farm/auto-schedule";

const TONE: Record<AutoItem["status"], string> = {
  atrasado: "bg-destructive/10 text-destructive border-destructive/30",
  hoje: "bg-primary/10 text-primary border-primary/30",
  proximo: "bg-muted text-muted-foreground border-border",
};
const SHORT = { cobertura: "Cobrir", parto: "Pariu", desmame: "Desmamar" } as const;
/** Cobrir aparece desde o aviso; parto e desmame só no dia ou atrasados. */
const showShortcut = (
  i: AutoItem,
): i is AutoItem & { shortcut: NonNullable<AutoItem["shortcut"]> } =>
  !!i.shortcut && (i.shortcut.fluxo === "cobertura" || i.status !== "proximo");
const LABEL: Record<AutoItem["status"], string> = {
  atrasado: "Atrasado",
  hoje: "Hoje",
  proximo: "Próximo",
};

/** Grava a aplicação com a data de hoje (um toque). */
async function markDone(a: AutoAction, today: string) {
  if (a.type === "sow_vaccine")
    return supabase.from("vaccination_records").insert({
      animal_scope: "matriz",
      sow_id: a.sowId,
      target_group: "Matriz",
      vaccine_name: a.name,
      vaccination_date: today,
      animals_planned: 1,
      animals_vaccinated: 1,
      protocol_reference: a.name,
      notes: "Marcado como feito no calendário automático.",
    });
  if (a.type === "sow_med")
    return supabase.from("medication_records").insert({
      animal_scope: "matriz",
      sow_id: a.sowId,
      product_name: a.name,
      administration_start: today,
      animals_treated: 1,
      notes: "Marcado como feito no calendário automático.",
    });
  if (a.kind === "vacina")
    return supabase.from("vaccination_records").insert({
      animal_scope: "leitegada",
      sow_id: a.sowId,
      litter_id: a.litterId,
      target_group: "Leitegada",
      vaccine_name: a.name,
      vaccination_date: today,
      protocol_reference: a.name,
      notes: "Marcado como feito no calendário automático.",
    });
  const res = await supabase.from("medication_records").insert({
    animal_scope: "leitegada",
    sow_id: a.sowId,
    litter_id: a.litterId,
    product_name: a.name,
    administration_start: today,
    notes: "Marcado como feito no calendário automático.",
  });
  if (!res.error && a.kind === "castracao")
    await supabase
      .from("piglet_identifications")
      .update({ castration_date: today })
      .eq("litter_id", a.litterId)
      .eq("status", "ativo")
      .eq("sex", "macho")
      .is("castration_date", null);
  if (!res.error && a.kind === "ferro")
    await supabase
      .from("piglet_identifications")
      .update({ iron_date: today })
      .eq("litter_id", a.litterId)
      .eq("status", "ativo")
      .is("iron_date", null);
  return res;
}

export function AutoSchedule({
  only,
  home = false,
}: {
  only?: AutoItem["href"];
  /** Tela inicial: só o que é para hoje/atrasado; desmame fica no cartão da quinta. */
  home?: boolean;
}) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const sows = useQuery(sowsQuery);
  const cycles = useQuery(breedingsQuery);
  const litters = useQuery(littersQuery);
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  const sowVacs = useQuery({ ...sowVaccinationsQuery, retry: false });
  const sowMeds = useQuery({ ...sowMedicationsQuery, retry: false });
  const health = useQuery({ ...litterHealthQuery, retry: false });
  const piglets = useQuery({ ...pigletsQuery, retry: false });
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const pens = useQuery({ ...pensQuery, retry: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [showNext, setShowNext] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const today = todayISO();
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const items = autoSchedule(cycles.data ?? [], litters.data ?? [], tag, today, 14, 7, {
    sows: sows.data ?? [],
    maternityPens: (pens.data ?? []).filter(isMaternityPen).map((p) => p.id),
    gestationDays: settings.data?.gestation.gestationDays ?? 114,
    weaningAgeDays: settings.data?.weaningAgeDays ?? 21,
    protocols: protos.data ?? [],
    sowVaccines: sowVacs.data ?? [],
    sowMeds: sowMeds.data ?? [],
    litterVaccines: health.data?.vacs ?? [],
    litterMeds: health.data?.meds ?? [],
    piglets: piglets.data ?? [],
  })
    .filter((i) => !only || i.href === only)
    .filter((i) => !home || i.shortcut?.fluxo !== "desmame");
  const due = items.filter((i) => i.status !== "proximo");
  const upcoming = items.filter((i) => i.status === "proximo");
  const canWrite = perms ? perms.canWrite : false;
  // Vacina/medicação só pode ser marcada com protocolo validado do veterinário.
  const canRecord = (i: AutoItem) => canRecordScheduledAction(i.action, protos.data ?? []);
  // Um bloco por manejo (ferro, vermífugo, levar para a maternidade...), com as porcas embaixo.
  const blocks = groupByTitle(due);
  const visibleBlocks = showAll ? blocks : blocks.slice(0, 6);

  const doneAll = async (title: string, list: AutoItem[]) => {
    if (
      !window.confirm(
        `Registrar "${title}" como feito hoje em ${list.length}: ${list.map((i) => i.who).join(", ")}?`,
      )
    )
      return;
    setBusy(`all-${title}`);
    let ok = 0;
    let fail: string | null = null;
    for (const i of list) {
      if (!i.action) continue;
      const { error } = await markDone(i.action, today);
      if (error) {
        fail = `${i.who}: ${friendlyError(error)}`;
        break;
      }
      ok++;
    }
    setBusy(null);
    if (ok) toast.success(`${title} registrado hoje em ${ok}.`);
    if (fail) toast.error(`Parou em ${fail}`);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["vaccination_records"] }),
      qc.invalidateQueries({ queryKey: ["medication_records"] }),
      qc.invalidateQueries({ queryKey: ["piglet_identifications"] }),
    ]);
  };

  const done = async (i: AutoItem) => {
    if (!i.action || !canRecord(i)) return;
    if (
      !window.confirm(
        `Confirmar que "${i.title}" realmente foi realizado hoje em ${i.who}? Não registre apenas por estar na data prevista.`,
      )
    )
      return;
    setBusy(i.id);
    const { error } = await markDone(i.action, today);
    setBusy(null);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success(`${i.title} registrado hoje · ${i.who}.`);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["vaccination_records"] }),
      qc.invalidateQueries({ queryKey: ["medication_records"] }),
      qc.invalidateQueries({ queryKey: ["piglet_identifications"] }),
    ]);
  };

  const hasButton = (i: AutoItem) =>
    canWrite &&
    ((!!i.action && canRecord(i) && i.status !== "proximo") ||
      showShortcut(i) ||
      ((!!i.diagnose || !!i.heat || !!i.move) && i.status !== "proximo"));
  const buttons = (i: AutoItem) =>
    canWrite && (
      <>
        {i.diagnose && i.status !== "proximo" && <QuickDiagnosis {...i.diagnose} who={i.who} />}
        {i.heat && i.status !== "proximo" && <QuickHeatCheck {...i.heat} who={i.who} />}
        {i.move && i.status !== "proximo" && (
          <QuickMaternityMove sowId={i.move.sowId} who={i.who} />
        )}
        {showShortcut(i) && (
          <Link
            to="/manejo-guiado"
            search={i.shortcut as never}
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10"
            aria-label={`${SHORT[i.shortcut.fluxo]}: ${i.who}`}
          >
            {i.shortcut.fluxo === "cobertura" ? (
              <HeartHandshake className="h-3.5 w-3.5" />
            ) : i.shortcut.fluxo === "parto" ? (
              <Baby className="h-3.5 w-3.5" />
            ) : (
              <PackageCheck className="h-3.5 w-3.5" />
            )}
            {SHORT[i.shortcut.fluxo]}
          </Link>
        )}
        {i.action && canRecord(i) && i.status !== "proximo" && (
          <Button
            variant="outline"
            type="button"
            onClick={() => void done(i)}
            disabled={busy === i.id}
            className="flex h-auto min-h-11 shrink-0 items-center gap-1 rounded-lg border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50"
            aria-label={`Marcar feito: ${i.title}, ${i.who}`}
          >
            <Check className="h-3.5 w-3.5" />
            Feito
          </Button>
        )}
      </>
    );

  return (
    <section className="border-y border-border py-4">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
          <CalendarCheck2 className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-bold">{home ? "Operação de hoje" : "Manejos do dia"}</h2>
          <p className="text-xs text-muted-foreground">
            {home
              ? "Coberturas, partos e protocolos da granja."
              : "Datas estimadas pelas coberturas e partos. Vacinas: protocolo validado pelo veterinário."}
          </p>
        </div>
      </div>
      {!sows.isLoading && !cycles.isLoading && !litters.isLoading && !sows.error && !cycles.error && !litters.error && (
        <div className="mt-3 grid grid-cols-3 gap-2" aria-label="Resumo dos manejos nesta janela">
          {[
            { label: "Atrasados", count: due.filter((i) => i.status === "atrasado").length, tone: "text-destructive" },
            { label: "Hoje", count: due.filter((i) => i.status === "hoje").length, tone: "text-primary" },
            { label: "Próximos 14 dias", count: upcoming.length, tone: "text-foreground" },
          ].map((x) => (
            <div key={x.label} className="rounded-lg border border-border bg-card p-2.5">
              <p className={`font-mono text-xl font-bold ${x.tone}`}>{x.count}</p>
              <p className="text-[11px] text-muted-foreground">{x.label}</p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        Janela: últimos 7 dias e próximos 14. Previsão não confirma aplicação.
      </p>
      {only !== "/gestacao" && (
        <div className="mt-3 empty:hidden">
          <BulkIron compact />
        </div>
      )}
      {blocks.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
          {home
            ? "Nenhum manejo previsto para hoje ou atrasado nesta janela."
            : "Nada atrasado nem para hoje neste setor."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visibleBlocks.map((b) => {
            // ferro já tem o "Já dei ferro em todos"
            const bulk = canWrite
              ? b.items.filter(
                  (i) =>
                    i.action &&
                    canRecord(i) &&
                    !(i.action.type === "litter" && i.action.kind === "ferro"),
                )
              : [];
            return (
              <li key={b.title} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                      {b.title}
                      <span className="rounded-full bg-muted px-2 text-xs font-semibold text-muted-foreground">
                        {b.items.length}
                      </span>
                      {b.late > 0 && (
                        <span
                          className={`rounded-full border px-2 text-[10px] font-semibold ${TONE.atrasado}`}
                        >
                          {b.late === b.items.length ? "Atrasado" : `${b.late} atrasado(s)`}
                        </span>
                      )}
                    </p>
                    {b.detail && <p className="mt-0.5 text-xs text-muted-foreground">{b.detail}</p>}
                  </div>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {(b.items.length > 4 && !open.has(b.title) ? b.items.slice(0, 3) : b.items).map(
                    (i) => (
                      <li
                        key={i.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5"
                      >
                        <Link to={i.href} className="min-h-11 min-w-0 flex-1 basis-36 py-0.5">
                          <span className="text-sm font-semibold">{i.who}</span>
                          <span
                            className={`text-xs ${i.status === "atrasado" ? "text-destructive" : "text-muted-foreground"}`}
                          >
                            {" · "}
                            {i.status === "hoje" ? "hoje" : fmtDate(i.date).slice(0, 5)}
                          </span>
                          {!b.detail && (
                            <span className="block text-xs text-muted-foreground">{i.detail}</span>
                          )}
                          {i.action && !canRecord(i) && (
                            <span className="block text-[11px] font-medium text-warn">
                              Referência · validar protocolo antes da aplicação
                            </span>
                          )}
                        </Link>
                        {hasButton(i) ? (
                          buttons(i)
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                      </li>
                    ),
                  )}
                </ul>
                {b.items.length > 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpen((o) => {
                        const n = new Set(o);
                        if (n.has(b.title)) n.delete(b.title);
                        else n.add(b.title);
                        return n;
                      })
                    }
                    className="mt-1.5 min-h-11 w-full rounded-lg py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/50"
                  >
                    {open.has(b.title) ? "Mostrar menos" : `Ver mais ${b.items.length - 3}`}
                  </button>
                )}
                {bulk.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void doneAll(b.title, bulk)}
                    disabled={busy === `all-${b.title}`}
                    className="mt-2 flex min-h-11 items-center gap-1 rounded-lg border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50"
                  >
                    <CheckCheck className="h-4 w-4" />
                    Feito em todas ({bulk.length})
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {blocks.length > 6 && (
        <Button variant="ghost" className="mt-2 w-full" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Mostrar menos" : `Ver todos (${blocks.length})`}
        </Button>
      )}
      {upcoming.length > 0 && (
        <>
          <Button
            variant="outline"
            type="button"
            onClick={() => setShowNext(!showNext)}
            aria-expanded={showNext}
            className="mt-3 h-auto w-full rounded-xl py-2.5 text-sm font-semibold text-muted-foreground hover:bg-muted/50"
          >
            {showNext ? "Esconder os próximos dias" : `Ver os próximos dias (${upcoming.length})`}
          </Button>
          {showNext && (
            <ul className="mt-2 divide-y">
              {upcoming.map((i) => (
                <li key={i.id} className="flex items-center gap-2">
                  <Link
                    to={i.href}
                    className="flex min-w-0 flex-1 items-center gap-3 py-2.5 hover:bg-muted/40"
                  >
                    <div className="w-14 shrink-0 text-center">
                      <p className="font-mono text-sm font-bold">{fmtDate(i.date).slice(0, 5)}</p>
                      <span
                        className={`mt-0.5 inline-block rounded-full border px-1.5 text-[10px] font-semibold ${TONE[i.status]}`}
                      >
                        {LABEL[i.status]}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{i.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {i.who} · {i.detail}
                      </p>
                    </div>
                    {!(showShortcut(i) && canWrite) && (
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                  </Link>
                  {showShortcut(i) && canWrite && buttons(i)}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {items.length > 0 && (
        <Button
          variant="ghost"
          className="mt-3 min-h-11 w-full"
          onClick={() => downloadCsv("Manejos previstos", ["Data estimada", "Situação", "Animal", "Manejo", "Orientação"], items.map((i) => [fmtDate(i.date), LABEL[i.status], i.who, i.title, i.detail]))}
        >
          <Download className="mr-2 h-4 w-4" /> Baixar lista de manejos
        </Button>
      )}
    </section>
  );
}

import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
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
  Syringe,
} from "lucide-react";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import { downloadCsv } from "@/lib/export";
import { fmtDate, type Piglet } from "@/lib/farm";
import { hasUnmarked, pigletMark } from "@/lib/offline/pending";
import { OUTCOME_MESSAGE, useOfflineAction, type ActionItem } from "@/components/farm/OfflineSync";
import { useFarmSchedule } from "@/components/farm/useFarmSchedule";
import { LoadProblem } from "@/components/farm/LoadProblem";
import {
  QuickDiagnosis,
  QuickHeatCheck,
  QuickMaternityMove,
} from "@/components/farm/QuickCycleActions";
import { BulkIron } from "@/components/farm/BulkIron";
import { groupByTitle } from "@/lib/farm/schedule-blocks";
import {
  CARRY_DAYS,
  carryOver,
  type AutoAction,
  type AutoItem,
  type DoseMark,
} from "@/lib/farm/auto-schedule";
import { isVaccineItem, withDoseNote, withDueDoses } from "@/lib/farm/vaccine-doses";

/** "era para 21/12": o que ficou sem fazer e passou para hoje (desmame: para a quinta). */
const wasFor = (i: AutoItem) => `era para ${fmtDate(i.carriedFrom!).slice(0, 5)}`;
const CARRIED_TONE = "bg-warn/10 text-warn border-warn/30";

const TONE: Record<AutoItem["status"], string> = {
  atrasado: "bg-destructive/10 text-destructive border-destructive/30",
  hoje: "bg-primary/10 text-primary border-primary/30",
  proximo: "bg-muted text-muted-foreground border-border",
};
const SHORT = { cobertura: "Cobrir", parto: "Pariu", desmame: "Desmamar" } as const;
/** Cobrir aparece desde o aviso; parto e desmame só no dia ou quando ficaram para trás. */
const showShortcut = (
  i: AutoItem,
): i is AutoItem & { shortcut: NonNullable<AutoItem["shortcut"]> } =>
  !!i.shortcut && (i.shortcut.fluxo === "cobertura" || i.status !== "proximo" || !!i.carriedFrom);
const LABEL: Record<AutoItem["status"], string> = {
  atrasado: "Atrasado",
  hoje: "Hoje",
  proximo: "Próximo",
};

/** Grava a aplicação com a data de hoje (um toque). */
const DONE_NOTE = "Marcado como feito no calendário automático.";
/** Próxima dose da série (2ª dose, reforço) já calculada no lembrete; nunca no mesmo dia. */
const nextOf = (a: DoseMark, today: string) =>
  a.next?.date && a.next.date > today ? a.next.date : null;
const doneNote = (a: DoseMark, today: string) =>
  withDoseNote(DONE_NOTE, a.dose, nextOf(a, today) ? a.next?.label : null);

/** O que grava ao marcar como feito: o registro e, no ferro e na castração, a data nos leitões. */
function planDone(
  a: AutoAction,
  today: string,
  label: string,
  who: string,
  piglets: Piglet[] | undefined,
): ActionItem {
  if (a.type === "sow_vaccine")
    return {
      record: {
        table: "vaccination_records",
        label,
        payload: {
          animal_scope: "matriz",
          sow_id: a.sowId,
          target_group: "Matriz",
          vaccine_name: a.name,
          vaccination_date: today,
          next_due_date: nextOf(a, today),
          animals_planned: 1,
          animals_vaccinated: 1,
          protocol_reference: a.name,
          notes: doneNote(a, today),
        },
      },
    };
  if (a.type === "sow_med")
    return {
      record: {
        table: "medication_records",
        label,
        payload: {
          animal_scope: "matriz",
          sow_id: a.sowId,
          product_name: a.name,
          administration_start: today,
          animals_treated: 1,
          notes: DONE_NOTE,
        },
      },
    };
  if (a.kind === "vacina")
    return {
      record: {
        table: "vaccination_records",
        label,
        payload: {
          animal_scope: "leitegada",
          sow_id: a.sowId,
          litter_id: a.litterId,
          target_group: "Leitegada",
          vaccine_name: a.name,
          vaccination_date: today,
          next_due_date: nextOf(a, today),
          protocol_reference: a.name,
          notes: doneNote(a, today),
        },
      },
    };
  const mark =
    a.kind === "castracao"
      ? pigletMark(a.litterId, "castration_date", today, `Castração nos leitões · ${who}`, "macho")
      : a.kind === "ferro"
        ? pigletMark(a.litterId, "iron_date", today, `Ferro nos leitões · ${who}`)
        : null;
  return {
    record: {
      table: "medication_records",
      label,
      payload: {
        animal_scope: "leitegada",
        sow_id: a.sowId,
        litter_id: a.litterId,
        product_name: a.name,
        administration_start: today,
        notes: DONE_NOTE,
      },
    },
    marks: mark && hasUnmarked(piglets, mark) ? [mark] : [],
  };
}

export function AutoSchedule({
  only,
  home = false,
}: {
  only?: AutoItem["href"];
  /** Tela inicial: só o que é para hoje; desmame fica no cartão da quinta. */
  home?: boolean;
}) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const schedule = useFarmSchedule();
  const { sows, cycles, litters, protos, piglets, today } = schedule;
  const act = useOfflineAction();
  const [busy, setBusy] = useState<string | null>(null);
  const [showNext, setShowNext] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const { base, doses } = schedule.build(14, CARRY_DAYS);
  // O que ficou sem fazer passa para hoje (desmame: para a próxima quinta), até ser registrado.
  const items = carryOver(doses ? withDueDoses(base, doses, today, 14, CARRY_DAYS) : base, today)
    // Vacina de porca abre o mapa de vacinas, mas também aparece na gestação.
    .filter((i) => !only || i.href === only || (only === "/gestacao" && i.href === "/vacinas"))
    .filter((i) => !home || i.shortcut?.fluxo !== "desmame");
  const due = items.filter((i) => i.status !== "proximo");
  const upcoming = items.filter((i) => i.status === "proximo");
  const canWrite = perms ? perms.canWrite : false;
  // Vacina/medicação só pode ser marcada com protocolo validado do veterinário.
  const canRecord = (i: AutoItem) => canRecordScheduledAction(i.action, protos.data ?? []);
  // Um bloco por manejo (ferro, vermífugo, levar para a maternidade...), com as porcas embaixo.
  const blocks = groupByTitle(due);
  const visibleBlocks = showAll ? blocks : blocks.slice(0, 6);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["vaccination_records"] }),
      qc.invalidateQueries({ queryKey: ["medication_records"] }),
      qc.invalidateQueries({ queryKey: ["piglet_identifications"] }),
    ]);
  /** Grava (ou guarda no aparelho, sem sinal) e diz o que aconteceu. */
  const record = async (items: ActionItem[], saved: string) => {
    const out = await act(items);
    setBusy(null);
    if (out.state === "erro") toast.error(out.message);
    else {
      if (out.markError)
        toast.error(`Registrado, mas não marcou os leitões: ${friendlyError(out.markError)}`);
      if (out.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
      else toast.success(saved);
    }
    await refresh();
  };

  const doneAll = async (title: string, list: AutoItem[]) => {
    if (
      !window.confirm(
        `Registrar "${title}" como feito hoje em ${list.length}: ${list.map((i) => i.who).join(", ")}?`,
      )
    )
      return;
    setBusy(`all-${title}`);
    const items = list.flatMap((i) =>
      i.action
        ? [planDone(i.action, today, `${title} · ${i.who}`, i.who, piglets.data)]
        : [],
    );
    await record(items, `${title} registrado hoje em ${items.length}.`);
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
    await record(
      [planDone(i.action, today, `${i.title} · ${i.who}`, i.who, piglets.data)],
      `${i.title} registrado hoje · ${i.who}.`,
    );
  };

  // Vacina sem protocolo validado: abre a ficha da porca com o formulário já preenchido
  // (vacina da leitegada inteira: com a leitegada marcada).
  const registerAt = (i: AutoItem) => {
    const a = i.action;
    if (!canWrite || !a || canRecord(i) || i.status === "proximo") return null;
    if (a.type === "sow_vaccine") return { sowId: a.sowId, search: { vacina: a.name } };
    if (a.type === "litter" && a.kind === "vacina")
      return { sowId: a.sowId, search: { vacina: a.name, leitegada: a.litterId } };
    return null;
  };
  const hasButton = (i: AutoItem) =>
    canWrite &&
    (!!registerAt(i) ||
      (!!i.action && canRecord(i) && i.status !== "proximo") ||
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
        {registerAt(i) && (
          <Link
            to="/matrizes/$sowId"
            params={{ sowId: registerAt(i)!.sowId }}
            search={registerAt(i)!.search as never}
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10"
            aria-label={`Registrar vacina: ${i.title}, ${i.who}`}
          >
            <Syringe className="h-3.5 w-3.5" />
            Registrar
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

  const header = (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <CalendarCheck2 className="mt-1 h-5 w-5 shrink-0 text-primary" strokeWidth={1.8} />
        <div className="min-w-0">
          <h2 className={home ? "text-xl font-semibold" : "text-base font-bold"}>
            {home ? "O que fazer hoje" : "Manejos do dia"}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {home
              ? "Vacinas e doses, coberturas, partos e protocolos da granja."
              : "Datas estimadas pelas coberturas e partos. Vacinas: protocolo validado pelo veterinário."}
          </p>
        </div>
      </div>
      {home && (
        <Link
          to="/agenda"
          className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-medium text-primary"
        >
          Agenda <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
  const sectionProps = {
    "aria-label": home ? "O que fazer hoje" : "Manejos do dia",
    className: home ? "panel p-4 sm:p-5" : "border-y border-border py-4",
  };
  // Sem os dados (carregando, ou falhou sem cópia no aparelho) não dá para dizer
  // "nenhum manejo previsto": pareceria que não há nada a fazer na granja.
  if (schedule.failed || schedule.loading)
    return (
      <section {...sectionProps}>
        {header}
        {schedule.failed ? (
          <div className="mt-3">
            <LoadProblem queries={schedule.queries} what="os manejos do dia" />
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">Carregando os manejos…</p>
        )}
      </section>
    );

  return (
    <section {...sectionProps}>
      {header}
      {sows.data && cycles.data && litters.data && (
        <div className="mt-3 grid grid-cols-3 gap-2" aria-label="Resumo dos manejos nesta janela">
          {[
            { label: "Ficaram de antes", count: due.filter((i) => i.carriedFrom).length, tone: "text-warn" },
            { label: "De hoje", count: due.filter((i) => !i.carriedFrom).length, tone: "text-primary" },
            { label: "Próximos 14 dias", count: upcoming.length, tone: "text-foreground" },
          ].map((x) => (
            <div key={x.label} className="rounded-xl bg-muted px-2 py-2.5 text-center">
              <p className={`text-2xl font-semibold leading-none tabular-nums ${x.tone}`}>{x.count}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{x.label}</p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        O que não for feito passa para o dia seguinte (desmame: para a quinta seguinte), até você
        registrar. Depois de {CARRY_DAYS} dias sem registro, sai da lista. Mostra até 14 dias à
        frente.
      </p>
      {only !== "/gestacao" && (
        <div className="mt-3 empty:hidden">
          <BulkIron compact />
        </div>
      )}
      {blocks.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
          {home ? "Nenhum manejo para hoje." : "Nada para hoje neste setor."}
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
              <li key={b.title} className="rounded-xl border border-border bg-card p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                      {b.title}
                      <span className="rounded-full bg-muted px-2 text-xs font-semibold text-muted-foreground">
                        {b.items.length}
                      </span>
                      {b.carried > 0 && (
                        <span
                          className={`rounded-full border px-2 text-[10px] font-semibold ${CARRIED_TONE}`}
                        >
                          {b.carried === b.items.length ? "De antes" : `${b.carried} de antes`}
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
                            className={`text-xs ${i.carriedFrom ? "font-medium text-warn" : "text-muted-foreground"}`}
                          >
                            {" · "}
                            {i.carriedFrom
                              ? wasFor(i)
                              : i.status === "hoje"
                                ? "hoje"
                                : fmtDate(i.date).slice(0, 5)}
                          </span>
                          {!b.detail && (
                            <span className="block text-xs text-muted-foreground">{i.detail}</span>
                          )}
                          {i.action && !canRecord(i) && (
                            <span className="block text-[11px] font-medium text-warn">
                              {isVaccineItem(i)
                                ? registerAt(i)
                                  ? "Depois de aplicar, toque em Registrar"
                                  : "Depois de aplicar, registre na tela de vacinas"
                                : "Referência · validar protocolo antes da aplicação"}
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
                        {i.who}
                        {i.carriedFrom && <b className="font-medium text-warn"> · {wasFor(i)}</b>} ·{" "}
                        {i.detail}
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
          onClick={() => downloadCsv("Manejos previstos", ["Data", "Situação", "Animal", "Manejo", "Orientação"], items.map((i) => [fmtDate(i.date), i.carriedFrom ? `${LABEL[i.status]} (${wasFor(i)})` : LABEL[i.status], i.who, i.title, i.detail]))}
        >
          <Download className="mr-2 h-4 w-4" /> Baixar lista de manejos
        </Button>
      )}
    </section>
  );
}

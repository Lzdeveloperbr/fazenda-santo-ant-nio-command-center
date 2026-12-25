import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, ChevronRight, FileText, MessageSquare, Send } from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { useAgenda } from "@/components/farm/useAgenda";
import { useFarmSchedule } from "@/components/farm/useFarmSchedule";
import { Button } from "@/components/ui/button";
import { download } from "@/lib/export";
import { profilesQuery, todayISO, weaningSchedulesQuery } from "@/lib/farm";
import { DEFAULT_FARM_SETTINGS, farmSettingsQuery } from "@/lib/farm/farm-settings";
import { holidayKind } from "@/lib/farm/holidays";
import { DEFAULT_WEANING_AGE } from "@/lib/farm/weaning-day";
import {
  buildWeekPlan,
  planCounts,
  planMessage,
  shortDate,
  weekdayName,
  weekRange,
  type PlanDay,
  type WeekMode,
} from "@/lib/farm/week-plan";
import type { WeekPlanDoc } from "@/lib/farm/week-plan-pdf";
import { loadFailed } from "@/lib/load-state";
import { shareOrDownload } from "@/lib/pdf";

export const Route = createFileRoute("/_authenticated/programacao")({
  head: () => ({
    meta: [
      { title: "Programação da semana | Fazenda Santo Antônio" },
      {
        name: "description",
        content: "O que fazer em cada dia da semana, para imprimir e marcar ou mandar no WhatsApp.",
      },
    ],
  }),
  component: Programacao,
});

const MODES: { id: WeekMode; label: string }[] = [
  { id: "7dias", label: "Próximos 7 dias" },
  { id: "proxima", label: "Semana que vem" },
];

const nowText = () => {
  const d = new Date();
  return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

const capital = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`;

function Programacao() {
  const { user } = Route.useRouteContext();
  const today = todayISO();
  const [mode, setMode] = useState<WeekMode>("7dias");
  const [withBills, setWithBills] = useState(false);
  const [busy, setBusy] = useState<"" | "pdf" | "share">("");
  const [from, to] = weekRange(today, mode);

  // As mesmas leituras da tela inicial e da agenda (já vêm na cópia sem internet).
  const schedule = useFarmSchedule();
  const agenda = useAgenda(from, to, today);
  const plans = useQuery(weaningSchedulesQuery);
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const profiles = useQuery(profilesQuery);

  const queries = [...schedule.queries, ...agenda.queries];
  const loading = schedule.loading || agenda.loading;
  const failed = schedule.failed || agenda.failed || loadFailed(plans);
  const farm = settings.data ?? DEFAULT_FARM_SETTINGS;
  const author = profiles.data?.find((p) => p.id === user.id)?.display_name?.trim() ?? "";

  // Calculado a cada tela (é leve, como na tela inicial), então o que foi anotado sem internet
  // e ainda está no aparelho já conta.
  const tag = new Map((schedule.sows.data ?? []).map((s) => [s.id, s.ear_tag]));
  const days: PlanDay[] | null =
    loading || failed
      ? null
      : buildWeekPlan({
          today,
          from,
          to,
          calendar: schedule.calendar(14),
          agenda: agenda.items,
          protocols: schedule.protos.data ?? [],
          litters: schedule.litters.data ?? [],
          weaningPlans: plans.data ?? [],
          weaningAge: farm.weaningAgeDays ?? DEFAULT_WEANING_AGE,
          sowTag: (id) => tag.get(id) ?? "?",
          withBills,
        });

  const counts = days ? planCounts(days) : [];
  const message = days ? planMessage({ farmName: farm.farmName, days }) : "";

  // O PDF fica pronto logo depois da lista: "Enviar" abre o WhatsApp na hora.
  const pdf = useRef<{ key: string; blob: Promise<Blob> } | null>(null);
  const doc = (): WeekPlanDoc => ({
    farmName: farm.farmName,
    days: days!,
    generatedAt: nowText(),
    author,
  });
  const getPdf = () => {
    if (pdf.current?.key !== message) {
      const input = doc();
      const blob = import("@/lib/farm/week-plan-pdf").then((m) => m.weekPlanPdf(input));
      blob.catch(() => {
        if (pdf.current?.blob === blob) pdf.current = null;
      });
      pdf.current = { key: message, blob };
    }
    return pdf.current.blob;
  };
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => void getPdf().catch(() => undefined), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);

  const fileName = `programacao-da-semana-${from}-a-${to}.pdf`;
  const failedPdf = () =>
    toast.error("Não foi possível gerar o PDF. Confira a internet e tente de novo.");

  const savePdf = async () => {
    if (!days) return;
    setBusy("pdf");
    try {
      download(fileName, await getPdf(), "application/pdf");
      toast.success("PDF baixado. Ele fica na pasta Downloads do aparelho.");
    } catch {
      failedPdf();
    } finally {
      setBusy("");
    }
  };
  const sharePdf = async () => {
    if (!days) return;
    setBusy("share");
    try {
      const result = await shareOrDownload(
        await getPdf(),
        fileName,
        `Programação da semana · ${shortDate(from)} a ${shortDate(to)}`,
      );
      if (result === "downloaded")
        toast.info(
          "Este aparelho não abriu o compartilhamento: o PDF foi baixado. No WhatsApp, anexe o arquivo da pasta Downloads.",
        );
    } catch {
      failedPdf();
    } finally {
      setBusy("");
    }
  };
  /** Mensagem escrita (para o grupo): janela de compartilhar do aparelho ou copiar. */
  const shareText = async () => {
    if (!message) return;
    if (navigator.share) {
      try {
        await navigator.share({ text: message });
        return;
      } catch (e) {
        if ((e as { name?: string }).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Mensagem copiada. Abra o WhatsApp e cole.");
    } catch {
      toast.error("Não foi possível copiar. Use o PDF.");
    }
  };

  const chip = (active: boolean) =>
    `min-h-11 rounded-full border px-4 text-sm font-semibold transition ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted"}`;

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle
          kicker="Dia a dia"
          title="Programação da semana"
          action={
            <Button asChild variant="outline" className="h-11">
              <Link to="/agenda">
                <CalendarDays className="mr-1 h-4 w-4" />
                Agenda
              </Link>
            </Button>
          }
        />
        <p className="-mt-3 max-w-2xl text-sm text-muted-foreground">
          O que fazer em cada dia, para imprimir e marcar no galpão ou mandar no WhatsApp. O que não
          for feito passa para o dia seguinte (desmame: para a quinta seguinte).
        </p>
      </div>

      <section aria-label="Semana e envio" className="panel space-y-4 p-4">
        <div>
          <p className="mb-2 text-sm font-bold">1. Semana</p>
          <div className="flex flex-wrap gap-2">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => setMode(m.id)}
                className={chip(mode === m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <label className="mt-3 flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={withBills}
              onChange={(e) => setWithBills(e.target.checked)}
              className="h-5 w-5 accent-[var(--color-primary)]"
            />
            Incluir contas a pagar e a receber
          </label>
        </div>
        <div>
          <p className="mb-2 text-sm font-bold">2. Imprimir ou enviar</p>
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <Button
              className="min-h-12 text-base"
              onClick={() => void savePdf()}
              disabled={!days || !!busy}
            >
              <FileText className="mr-2 h-5 w-5" />
              {busy === "pdf" ? "Gerando…" : "Baixar PDF"}
            </Button>
            <Button
              className="min-h-12 bg-[#1a7541] text-base text-white hover:bg-[#17683a]"
              onClick={() => void sharePdf()}
              disabled={!days || !!busy}
            >
              <Send className="mr-2 h-5 w-5" />
              {busy === "share" ? "Preparando…" : "Enviar PDF no WhatsApp"}
            </Button>
            <Button
              variant="outline"
              className="min-h-12 text-base"
              onClick={() => void shareText()}
              disabled={!days}
            >
              <MessageSquare className="mr-2 h-5 w-5" />
              Enviar como mensagem
            </Button>
          </div>
        </div>
      </section>

      {failed ? (
        <LoadProblem queries={[...queries, plans]} what="a programação" />
      ) : !days ? (
        <div className="panel p-6 text-center text-sm text-muted-foreground" aria-live="polite">
          Montando a programação…
        </div>
      ) : (
        <>
          {counts.length > 0 && (
            <ul aria-label="Resumo da semana" className="flex flex-wrap gap-2">
              {counts.map((c) => (
                <li key={c.id} className="rounded-full bg-primary/10 px-3 py-1.5 text-sm">
                  {c.label}: <b className="tabular-nums">{c.count}</b>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-4">
            {days.map((d) => (
              <Day key={d.date} day={d} today={today} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Day({ day: d, today }: { day: PlanDay; today: string }) {
  const headingId = `dia-${d.date}`;
  return (
    <section aria-labelledby={headingId} className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-4 py-3">
        <h3 id={headingId} className="text-base font-bold">
          {capital(weekdayName(d.date))}, {shortDate(d.date)}
        </h3>
        {d.date === today && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
            Hoje
          </span>
        )}
        {d.holiday && (
          <span className="rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-foreground">
            {capital(holidayKind(d.holiday))}: {d.holiday.name}
          </span>
        )}
      </div>
      {d.tasks.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nada programado.</p>
      ) : (
        <ul className="divide-y">
          {d.tasks.map((t) => (
            <li key={t.key} className="px-4 py-3">
              <Link
                to={t.href as never}
                className="flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline"
              >
                <span className="min-w-0 flex-1">
                  {t.title}
                  {t.since && (
                    <span className="ml-1 font-normal text-warn">
                      (era para {shortDate(t.since)})
                    </span>
                  )}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
              {t.detail && <p className="text-xs text-muted-foreground">{t.detail}</p>}
              {t.who.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {t.who.map((w) => (
                    <li
                      key={`${w.label}-${w.note ?? ""}`}
                      className={`rounded-lg border px-2.5 py-1 text-sm ${w.since ? "border-warn/40 bg-warn/10" : "bg-card"}`}
                    >
                      <span className="font-medium">{w.label}</span>
                      {(w.note || w.since) && (
                        <span
                          className={`ml-1 text-xs ${w.since ? "text-warn" : "text-muted-foreground"}`}
                        >
                          {[w.note, w.since ? `era ${shortDate(w.since)}` : ""]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, FileText, Send } from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { GeneralReportView } from "@/components/farm/GeneralReportView";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { useMillSheet } from "@/components/farm/useMillSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { download } from "@/lib/export";
import { profilesQuery, todayISO } from "@/lib/farm";
import { DEFAULT_FARM_SETTINGS, farmSettingsQuery } from "@/lib/farm/farm-settings";
import { monthRange } from "@/lib/farm/feed-mill";
import { buildMillReport, millReportFileName } from "@/lib/farm/feed-mill-report";
import { siloStatus } from "@/lib/farm/feed-mill-silo";
import {
  brDate,
  rangePresets,
  reportRangeError,
  type GeneralReport,
} from "@/lib/farm/general-report";
import { loadFailed } from "@/lib/load-state";
import { shareOrDownload } from "@/lib/pdf";

export const Route = createFileRoute("/_authenticated/fabrica-racao_/relatorio")({
  // "PDF deste mês" na folha abre já no mês que estava na tela.
  validateSearch: (s: Record<string, unknown>): { mes?: string } =>
    typeof s["mes"] === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s["mes"])
      ? { mes: s["mes"] }
      : {},
  head: () => ({
    meta: [
      { title: "Relatório do milho | Fazenda Santo Antônio" },
      {
        name: "description",
        content: "Relatório em PDF do milho usado em cada ração, com gasto estimado.",
      },
    ],
  }),
  component: RelatorioMilho,
});

const nowText = () => {
  const d = new Date();
  return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

/** Atalhos na ordem que faz mais sentido para a folha do milho (mensal, depois semanal). */
const PRESET_ORDER = ["mes", "mes-passado", "semana", "semana-passada", "7d", "ano", "ano-passado"];

function RelatorioMilho() {
  const { user } = Route.useRouteContext();
  const { mes } = Route.useSearch();
  const today = todayISO();
  const presets = useMemo(() => {
    const all = rangePresets(today);
    return PRESET_ORDER.map((id) => all.find((p) => p.id === id)!);
  }, [today]);
  const [range, setRange] = useState(() => {
    if (!mes) return { from: presets[0]!.from, to: presets[0]!.to };
    const m = monthRange(mes);
    return { from: m.from, to: m.to < today ? m.to : today };
  });
  const [busy, setBusy] = useState<"" | "pdf" | "share">("");
  const rangeError = reportRangeError(range.from, range.to);

  const { records, price, used, entries, days, waiting } = useMillSheet();
  const settings = useQuery(farmSettingsQuery);
  const profiles = useQuery(profilesQuery);
  // O preço pode faltar (o relatório avisa); os lançamentos, não.
  const loading =
    records.isPending ||
    (settings.isPending && settings.fetchStatus === "fetching") ||
    (!used && price.isFetching);
  const farmName = (settings.data ?? DEFAULT_FARM_SETTINGS).farmName;
  const author = profiles.data?.find((p) => p.id === user.id)?.display_name?.trim() ?? "";
  // Hora em que os dados chegaram (não muda a cada toque).
  const generatedAt = useMemo(
    () => nowText(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records.dataUpdatedAt, price.dataUpdatedAt],
  );

  const report = useMemo<GeneralReport | null>(() => {
    if (rangeError || loading || !records.data) return null;
    return buildMillReport({
      days,
      from: range.from,
      to: range.to,
      today,
      price: used,
      farmName,
      author,
      generatedAt,
      waiting: waiting.length,
      silo: siloStatus(entries, days, today),
    });
  }, [
    rangeError,
    loading,
    records.data,
    entries,
    days,
    range.from,
    range.to,
    today,
    used,
    farmName,
    author,
    generatedAt,
    waiting.length,
  ]);
  const ready = !!report && report.hasData;

  // O PDF fica pronto logo depois do relatório: "Enviar" abre o WhatsApp na hora.
  const pdf = useRef<{ report: GeneralReport; blob: Promise<Blob> } | null>(null);
  const getPdf = (r: GeneralReport) => {
    if (pdf.current?.report !== r) {
      const blob = import("@/lib/farm/general-report-pdf").then((m) => m.generalReportPdf(r));
      blob.catch(() => {
        if (pdf.current?.report === r) pdf.current = null;
      });
      pdf.current = { report: r, blob };
    }
    return pdf.current.blob;
  };
  useEffect(() => {
    if (!report?.hasData) return;
    const t = setTimeout(() => void getPdf(report).catch(() => undefined), 700);
    return () => clearTimeout(t);
  }, [report]);

  const failedPdf = () =>
    toast.error("Não foi possível gerar o PDF. Confira a internet e tente de novo.");
  const savePdf = async () => {
    if (!ready) return;
    setBusy("pdf");
    try {
      download(millReportFileName(report.from, report.to), await getPdf(report), "application/pdf");
      toast.success("PDF baixado. Ele fica na pasta Downloads do aparelho.");
    } catch {
      failedPdf();
    } finally {
      setBusy("");
    }
  };
  const sharePdf = async () => {
    if (!ready) return;
    setBusy("share");
    try {
      const result = await shareOrDownload(
        await getPdf(report),
        millReportFileName(report.from, report.to),
        `${report.title} · ${brDate(report.from)} a ${brDate(report.to)}`,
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

  const presetId = presets.find((p) => p.from === range.from && p.to === range.to)?.id;
  const chip = (active: boolean) =>
    `min-h-11 rounded-full border px-4 text-sm font-semibold transition ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted"}`;

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle
          kicker="Fábrica de ração"
          title="Relatório do milho"
          action={
            <Button asChild variant="outline" className="h-11">
              <Link to="/fabrica-racao">
                <ChevronLeft className="mr-1 h-4 w-4" />
                Voltar à folha
              </Link>
            </Button>
          }
        />
        <p className="-mt-3 max-w-2xl text-sm text-muted-foreground">
          Texto, gráfico e tabelas do milho usado em cada ração, com o gasto estimado. Escolha o
          período e baixe o PDF ou envie no WhatsApp.
        </p>
      </div>

      <section aria-label="Período e envio" className="panel space-y-4 p-4">
        <div>
          <p className="mb-2 text-sm font-bold">1. Período</p>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={presetId === p.id}
                onClick={() => setRange({ from: p.from, to: p.to })}
                className={chip(presetId === p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
            <label className="text-sm font-semibold">
              De
              <Input
                type="date"
                value={range.from}
                max={range.to || undefined}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                className="mt-1 h-12 text-base"
              />
            </label>
            <label className="text-sm font-semibold">
              Até
              <Input
                type="date"
                value={range.to}
                min={range.from || undefined}
                onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                className="mt-1 h-12 text-base"
              />
            </label>
          </div>
          {rangeError && (
            <p role="alert" className="mt-2 text-sm font-semibold text-destructive">
              {rangeError}
            </p>
          )}
        </div>
        <div>
          <p className="mb-2 text-sm font-bold">2. Baixar ou enviar</p>
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <Button
              className="min-h-12 text-base"
              onClick={() => void savePdf()}
              disabled={!ready || !!busy}
            >
              <FileText className="mr-2 h-5 w-5" />
              {busy === "pdf" ? "Gerando…" : "Baixar PDF"}
            </Button>
            <Button
              className="min-h-12 bg-[#1a7541] text-base text-white hover:bg-[#17683a]"
              onClick={() => void sharePdf()}
              disabled={!ready || !!busy}
            >
              <Send className="mr-2 h-5 w-5" />
              {busy === "share" ? "Preparando…" : "Enviar no WhatsApp"}
            </Button>
          </div>
        </div>
      </section>

      {rangeError ? null : loadFailed(records) ? (
        <LoadProblem queries={[records]} what="a folha da fábrica de ração" />
      ) : !report ? (
        <div className="panel p-6 text-center text-sm text-muted-foreground" aria-live="polite">
          Buscando os lançamentos de {brDate(range.from)} a {brDate(range.to)}…
        </div>
      ) : !report.hasData ? (
        <div className="panel space-y-3 p-6 text-center text-sm" aria-live="polite">
          <p>
            Nenhum milho usado ou recebido de {brDate(range.from)} a {brDate(range.to)}.
          </p>
          <Button asChild variant="outline" className="h-11">
            <Link to="/fabrica-racao">Lançar o milho</Link>
          </Button>
        </div>
      ) : (
        <GeneralReportView report={report} />
      )}
    </div>
  );
}

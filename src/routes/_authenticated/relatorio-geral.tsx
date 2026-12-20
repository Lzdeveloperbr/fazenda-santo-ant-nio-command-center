import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet, FileText, Printer, RefreshCw, Send } from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { GENERAL_REPORT_PRINT_CSS, GeneralReportView } from "@/components/farm/GeneralReportView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { profilesQuery, todayISO } from "@/lib/farm";
import { DEFAULT_FARM_SETTINGS, farmSettingsQuery } from "@/lib/farm/farm-settings";
import {
  ALL_SECTIONS,
  brDate,
  buildGeneralReport,
  rangePresets,
  REPORT_SECTIONS,
  reportRangeError,
  type GeneralReport,
  type SectionId,
} from "@/lib/farm/general-report";
import {
  generalReportDataQuery,
  generalReportFinanceQuery,
} from "@/lib/farm/general-report-data";
import { friendlyError } from "@/lib/errors";
import { reportFileName, reportToSheets } from "@/lib/farm/general-report-export";
import { buildXlsxBook, download, isExportReady } from "@/lib/export";
import { shareOrDownload } from "@/lib/pdf";

export const Route = createFileRoute("/_authenticated/relatorio-geral")({
  head: () => ({
    meta: [
      { title: "Relatório geral | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Relatório geral da granja no período escolhido: resumo, indicadores e tabelas de reprodução, partos, maternidade, desmame, sanidade, ração, plantel e financeiro, em PDF, Excel ou impressão.",
      },
    ],
  }),
  component: RelatorioGeral,
});

const nowText = () => {
  const d = new Date();
  return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

function RelatorioGeral() {
  const { user } = Route.useRouteContext();
  const today = todayISO();
  const presets = useMemo(() => rangePresets(today), [today]);
  const [range, setRange] = useState(() => ({ from: presets[0]!.from, to: presets[0]!.to }));
  const [sections, setSections] = useState<SectionId[]>(ALL_SECTIONS);
  const [busy, setBusy] = useState<"" | "pdf" | "share" | "xlsx">("");
  const rangeError = reportRangeError(range.from, range.to);

  const settings = useQuery(farmSettingsQuery);
  const profiles = useQuery(profilesQuery);
  const data = useQuery({ ...generalReportDataQuery(range.from, range.to, today), enabled: !rangeError });
  const wantFinance = sections.includes("financeiro");
  const finance = useQuery({
    ...generalReportFinanceQuery(range.from, range.to, today),
    enabled: !rangeError && wantFinance,
  });
  const loading =
    !rangeError && (data.isPending || settings.isPending || (wantFinance && finance.isPending));
  const failed = (data.error ?? settings.error ?? (wantFinance ? finance.error : null)) as
    | Error
    | null;
  const author = profiles.data?.find((p) => p.id === user.id)?.display_name?.trim() ?? "";
  // Hora em que os dados chegaram (não muda a cada clique).
  const generatedAt = useMemo(
    () => nowText(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.dataUpdatedAt, finance.dataUpdatedAt],
  );

  const report = useMemo<GeneralReport | null>(() => {
    if (rangeError || loading || failed || !data.data) return null;
    const s = settings.data ?? DEFAULT_FARM_SETTINGS;
    return buildGeneralReport(
      { ...data.data, finance: wantFinance ? (finance.data ?? []) : [] },
      {
        from: range.from,
        to: range.to,
        today,
        farmName: s.farmName,
        author,
        generatedAt,
        gestationDays: s.gestation.gestationDays,
        weaningAgeDays: s.weaningAgeDays,
        sections,
      },
    );
  }, [
    rangeError,
    loading,
    failed,
    data.data,
    finance.data,
    settings.data,
    wantFinance,
    range.from,
    range.to,
    today,
    author,
    generatedAt,
    sections,
  ]);
  const ready = isExportReady(loading, !!report, failed);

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
    if (!report) return;
    const t = setTimeout(() => void getPdf(report).catch(() => undefined), 700);
    return () => clearTimeout(t);
  }, [report]);

  const savePdf = async () => {
    if (!ready || !report) return;
    setBusy("pdf");
    try {
      download(reportFileName(report, "pdf"), await getPdf(report), "application/pdf");
      toast.success("PDF baixado. Ele fica na pasta Downloads do aparelho.");
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setBusy("");
    }
  };
  const sharePdf = async () => {
    if (!ready || !report) return;
    setBusy("share");
    try {
      const result = await shareOrDownload(
        await getPdf(report),
        reportFileName(report, "pdf"),
        `${report.title} · ${brDate(report.from)} a ${brDate(report.to)}`,
      );
      if (result === "downloaded")
        toast.info(
          "Este aparelho não abriu o compartilhamento: o PDF foi baixado. No WhatsApp, anexe o arquivo da pasta Downloads.",
        );
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setBusy("");
    }
  };
  const saveExcel = async () => {
    if (!ready || !report) return;
    setBusy("xlsx");
    try {
      const book = await buildXlsxBook(reportToSheets(report));
      download(
        reportFileName(report, "xlsx"),
        book as BlobPart,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
    } catch {
      toast.error("Não foi possível gerar a planilha. Tente novamente.");
    } finally {
      setBusy("");
    }
  };

  const presetId = presets.find((p) => p.from === range.from && p.to === range.to)?.id;
  const toggle = (id: SectionId) =>
    setSections((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : ALL_SECTIONS.filter((x) => x === id || cur.includes(x)),
    );
  const chip = (active: boolean) =>
    `min-h-11 rounded-full border px-4 text-sm font-semibold transition ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted"}`;

  return (
    <div className="space-y-5">
      <style>{GENERAL_REPORT_PRINT_CSS}</style>
      <div className="no-print">
        <SectionTitle
          kicker="Relatórios"
          title="Relatório geral"
          action={
            <Link to="/relatorios" className="text-sm font-semibold text-primary underline">
              Central de relatórios
            </Link>
          }
        />
        <p className="-mt-3 max-w-2xl text-sm text-muted-foreground">
          Tudo o que foi lançado na granja num documento só, com texto, indicadores e tabelas.
          Escolha de qual dia até qual dia e baixe o PDF ou envie no WhatsApp.
        </p>
      </div>

      <section aria-label="Período e conteúdo" className="no-print panel space-y-4 p-4">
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
          {rangeError ? (
            <p role="alert" className="mt-2 text-sm font-semibold text-destructive">
              {rangeError}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Relatório de <b className="text-foreground">{brDate(range.from)}</b> a{" "}
              <b className="text-foreground">{brDate(range.to)}</b>, comparado com o período
              anterior de mesmo tamanho.
            </p>
          )}
        </div>

        <details className="rounded-xl border border-border p-3">
          <summary className="cursor-pointer text-sm font-bold">
            2. O que entra no relatório{" "}
            <span className="font-normal text-muted-foreground">
              ({sections.length === ALL_SECTIONS.length ? "tudo marcado" : `${sections.length} de ${ALL_SECTIONS.length} áreas`})
            </span>
          </summary>
          <div className="mt-3 grid gap-1 sm:grid-cols-2">
            {REPORT_SECTIONS.map((s) => (
              <label key={s.id} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-muted">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={sections.includes(s.id)}
                  onChange={() => toggle(s.id)}
                />
                {s.label}
              </label>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setSections(ALL_SECTIONS)}>
              Marcar tudo
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSections([])}>
              Desmarcar tudo
            </Button>
          </div>
        </details>

        <div>
          <p className="mb-2 text-sm font-bold">3. Baixar ou enviar</p>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Button
              className="col-span-2 min-h-12 text-base"
              onClick={() => void savePdf()}
              disabled={!ready || !!busy}
            >
              <FileText className="mr-2 h-5 w-5" />
              {busy === "pdf" ? "Gerando…" : "Baixar PDF"}
            </Button>
            <Button
              className="col-span-2 min-h-12 bg-[#1a7541] text-base text-white hover:bg-[#17683a]"
              onClick={() => void sharePdf()}
              disabled={!ready || !!busy}
            >
              <Send className="mr-2 h-5 w-5" />
              {busy === "share" ? "Preparando…" : "Enviar no WhatsApp"}
            </Button>
            <Button variant="outline" className="min-h-12" onClick={() => void saveExcel()} disabled={!ready || !!busy}>
              <FileSpreadsheet className="mr-2 h-5 w-5" />
              {busy === "xlsx" ? "Gerando…" : "Excel"}
            </Button>
            <Button variant="outline" className="min-h-12" onClick={() => window.print()} disabled={!ready || !!busy}>
              <Printer className="mr-2 h-5 w-5" />
              Imprimir
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            O PDF sai em folha A4, com letra grande, cabeçalho, número de página e linhas para
            assinatura. Só entra o que foi lançado no sistema.
          </p>
        </div>
      </section>

      {rangeError ? null : failed ? (
        <div role="alert" className="no-print panel space-y-3 p-5">
          <p className="font-semibold text-destructive">Não foi possível montar o relatório.</p>
          <p className="text-sm text-muted-foreground">
            {friendlyError(failed).replace(/\.$/, "")}. Nenhum arquivo foi gerado, para não sair
            um relatório incompleto.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void data.refetch();
              void settings.refetch();
              if (wantFinance) void finance.refetch();
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Tentar de novo
          </Button>
        </div>
      ) : !report ? (
        <div className="no-print panel p-6 text-center text-sm text-muted-foreground" aria-live="polite">
          Buscando os lançamentos de {brDate(range.from)} a {brDate(range.to)}…
        </div>
      ) : (
        <GeneralReportView report={report} />
      )}
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Factory, FileSpreadsheet, FileText, Printer, Download, Network } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { readAllOrEmpty } from "@/lib/pages";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { LogoMark } from "@/components/farm/Logo";
import { selectCls } from "@/components/farm/FormDialog";
import { PeriodFilter, usePeriod } from "@/components/farm/PeriodFilter";
import { Button } from "@/components/ui/button";
import { allSowsQuery, fetchGeneralDeaths, fmtDate, todayISO } from "@/lib/farm";
import { farmSettingsQuery, DEFAULT_FARM_SETTINGS } from "@/lib/farm/farm-settings";
import { REPORTS, type ReportData } from "@/lib/farm/reports";
import { usePermissions } from "@/lib/access";
import { toast } from "sonner";
import { download, downloadCsv, downloadXlsx, isExportReady, slug } from "@/lib/export";
import { tablePdf } from "@/lib/pdf";
import { friendlyError } from "@/lib/errors";

export const Route = createFileRoute("/_authenticated/relatorios")({
  head: () => ({
    meta: [
      { title: "Central de relatórios | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Relatórios de rebanho, reprodução, maternidade, sanidade, estoque, financeiro, instalações, indicadores e auditoria em PDF, Excel e CSV.",
      },

      { property: "og:title", content: "Central de relatórios | Fazenda Santo Antônio" },
      { property: "og:description", content: "Relatórios de rebanho, reprodução, maternidade, sanidade, estoque, financeiro, instalações, indicadores e auditoria em PDF, Excel e CSV." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Relatorios,
});

const TABLES: Record<
  Exclude<keyof ReportData, "gestation" | "today" | "sows">,
  [string, string]
> = {
  breedings: ["breedings", "*"],
  diagnoses: ["pregnancy_diagnoses", "*"],
  litters: ["litters", "*"],
  litterEvents: ["litter_events", "*"],
  // Mortes no geral: monitoramento sanitário (Mortalidade · Maternidade), lido por fetchGeneralDeaths.
  pigletDeaths: ["monitoring_records", "*"],
  sowEvents: ["sow_events", "*"],
  piglets: ["piglet_identifications", "*"],
  pens: ["farm_pens", "*"],
  penRecords: ["pen_records", "*"],
  batches: ["production_batches", "*"],
  batchEvents: ["batch_events", "*"],
  batchWeights: ["batch_weights", "*"],
  batchFeed: ["batch_feed_movements", "*"],
  vaccinations: ["vaccination_records", "*"],
  medications: ["medication_records", "*"],
  stockItems: ["stock_items", "*"],
  feeds: ["feed_products", "*"],
  feedMovements: ["feed_movements", "*"],
  medLots: ["farm_medication_lots", "*"],
  meds: ["farm_medications", "id,name"],
  finance: ["finance_entries", "*"],
  audit: ["audit_logs", "*"],
  profiles: ["profiles", "id,display_name"],
};

function tableQuery(key: keyof typeof TABLES, enabled: boolean) {
  const [table, cols] = TABLES[key];
  return {
    queryKey: ["report", table],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      if (key === "pigletDeaths") return (await fetchGeneralDeaths()) as unknown[];
      // De 1000 em 1000 (o teto do servidor): a planilha não pode sair cortada sem aviso.
      return readAllOrEmpty<unknown>(
        (a, b) => {
          const q = supabase.from(table as never).select(cols);
          return (key === "audit" ? q.order("occurred_at", { ascending: false }) : q)
            .order("id")
            .range(a, b);
        },
        key === "audit" ? 5000 : undefined,
      );
    },
  };
}

function Relatorios() {
  const { user } = Route.useRouteContext();
  const perms = usePermissions();
  const available = REPORTS.filter((r) => !r.restricted || perms?.canViewAudit);
  const [id, setId] = useState(available[0]?.id ?? "matrizes");
  const report = available.find((r) => r.id === id) ?? available[0]!;
  const p = usePeriod("30d");
  const [sowId, setSowId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [userId, setUserId] = useState("");
  const [exporting, setExporting] = useState(false);
  const sows = useQuery(allSowsQuery);
  const settings = useQuery(farmSettingsQuery);
  const keys = Object.keys(TABLES) as (keyof typeof TABLES)[];
  // Uma consulta por tabela (cache compartilhado entre relatórios).
  const queries = useQueries({
    queries: keys.map((k) => tableQuery(k, k === "audit" ? !!perms?.canViewAudit : true)),
  });
  const results = keys.map((k, i) => [k, queries[i]!] as const);
  const loading = sows.isLoading || results.some(([, r]) => r.isLoading);
  const failed = (sows.error || results.find(([, r]) => r.isError)?.[1].error) as Error | undefined;

  const table = useMemo(() => {
    if (loading) return null;
    const data = {
      sows: sows.data ?? [],
      gestation: (settings.data ?? DEFAULT_FARM_SETTINGS).gestation,
      today: todayISO(),
    } as unknown as ReportData;
    for (const [k, r] of results) (data as unknown as Record<string, unknown>)[k] = r.data ?? [];
    return report.build(data, { from: p.period.from, to: p.period.to, sowId, batchId, userId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    loading,
    report,
    p.period.from,
    p.period.to,
    sowId,
    batchId,
    userId,
    sows.data,
    settings.data,
    ...results.map(([, r]) => r.data),
  ]);

  const batches = (results.find(([k]) => k === "batches")?.[1].data ?? []) as {
    id: string;
    name: string;
  }[];
  const profiles = (results.find(([k]) => k === "profiles")?.[1].data ?? []) as {
    id: string;
    display_name: string;
  }[];
  const myName = profiles.find((x) => x.id === user.id)?.display_name ?? "";
  const me = myName || user.email || "";
  const farmName = (settings.data ?? DEFAULT_FARM_SETTINGS).farmName;
  const periodText = report.uses.includes("period")
    ? `Período: ${fmtDate(p.period.from)} a ${fmtDate(p.period.to)}`
    : "Posição atual";
  const fileTitle = `${report.title}${report.uses.includes("period") ? ` ${p.period.from} a ${p.period.to}` : ""}`;
  const groups = Array.from(new Set(available.map((r) => r.group)));
  const ready = isExportReady(loading, !!table, failed) && !exporting;
  // PDF de verdade (arquivo), com letra grande: não depende da impressão do celular.
  const exportPdf = async () => {
    if (!ready || !table) return;
    setExporting(true);
    try {
      const filters = [
        sowId ? `Matriz ${sows.data?.find((x) => x.id === sowId)?.ear_tag ?? ""}` : "",
        batchId ? `Lote ${batches.find((b) => b.id === batchId)?.name ?? ""}` : "",
        userId ? `Usuário ${profiles.find((u) => u.id === userId)?.display_name ?? ""}` : "",
      ].filter(Boolean);
      const blob = await tablePdf({
        farmName,
        title: report.title,
        lines: [[periodText, ...filters].join(" · ")],
        header: table.header,
        rows: table.rows,
        note: table.note,
        footer: `Gerado em ${new Date().toLocaleString("pt-BR")}${myName ? ` por ${myName}` : ""} · Somente dados registrados no sistema`,
      });
      download(`${slug(fileTitle)}.pdf`, blob, "application/pdf");
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setExporting(false);
    }
  };
  const exportExcel = async () => {
    if (!ready || !table) return;
    setExporting(true);
    try { await downloadXlsx(fileTitle, table.header, table.rows); }
    catch { toast.error("Não foi possível gerar a planilha. Tente novamente."); }
    finally { setExporting(false); }
  };

  return (
    <div className="report-center space-y-5">
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } body * { visibility: hidden !important; } .report-print, .report-print * { visibility: visible !important; } .report-print { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; border: 0 !important; box-shadow: none !important; padding: 0 !important; } .report-print .overflow-x-auto { overflow: visible !important; } .report-print table { font-size: 12.5px !important; color: #111 !important; } .report-print th { color: #111 !important; font-weight: 700 !important; } .report-print td { white-space: normal !important; padding-top: 5px !important; padding-bottom: 5px !important; } .report-print tr { break-inside: avoid; } .report-print h2 { font-size: 20px !important; } .report-print .print-only { display: flex !important; } .no-print { display: none !important; } }`}</style>
      <div className="no-print space-y-3">
        <SectionTitle kicker="Gestão" title="Central de relatórios" />
        <Link
          to="/relatorio-geral"
          className="panel flex min-h-16 items-center gap-3 border-primary/40 p-4 transition hover:bg-muted/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <FileText className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-bold">Relatório geral da semana (PDF)</span>
            <span className="block text-sm text-muted-foreground">
              Tudo da granja num documento só, com texto e tabelas. Escolha de qual dia até qual
              dia e envie no WhatsApp.
            </span>
          </span>
        </Link>
        <Link
          to="/fabrica-racao/relatorio"
          className="panel flex min-h-16 items-center gap-3 p-4 transition hover:bg-muted/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-primary">
            <Factory className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-bold">Milho da fábrica de ração (PDF)</span>
            <span className="block text-sm text-muted-foreground">
              Quanto cada ração levou, semana a semana, a folha dia a dia e o gasto estimado.
            </span>
          </span>
        </Link>
        <Link
          to="/produtividade"
          className="panel flex min-h-16 items-center gap-3 p-4 transition hover:bg-muted/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-primary">
            <Network className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-bold">Produtividade da granja (DFA)</span>
            <span className="block text-sm text-muted-foreground">
              Desmamados por porca por ano e o que puxa esse número, com metas, semana a semana e
              plantel por ordem de parto.
            </span>
          </span>
        </Link>
      </div>
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <div className="no-print lg:hidden">
          <label htmlFor="mobile-report" className="mb-1.5 block text-sm font-semibold">Escolha o relatório</label>
          <select id="mobile-report" value={report.id} onChange={(e) => setId(e.target.value)} className={`${selectCls} min-h-11 w-full`}>
            {groups.map((g) => <optgroup key={g} label={g}>{available.filter((r) => r.group === g).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>)}
          </select>
        </div>
        <nav aria-label="Relatórios" className="no-print hidden space-y-4 lg:block">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-[.65rem] font-bold uppercase tracking-wider text-muted-foreground">
                {g}
              </p>
              <ul className="space-y-0.5">
                {available
                  .filter((r) => r.group === g)
                  .map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setId(r.id)}
                        aria-current={r.id === report.id}
                        className={`min-h-11 w-full rounded-lg px-3 py-2 text-left text-sm ${r.id === report.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                      >
                        {r.title}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">
          <div className="no-print panel space-y-3 p-4">
            {report.uses.includes("period") && <PeriodFilter {...p} />}
            <div className="flex flex-wrap gap-2">
              {report.uses.includes("sow") && (
                <select
                  aria-label="Matriz"
                  value={sowId}
                  onChange={(e) => setSowId(e.target.value)}
                  className={`${selectCls} max-w-xs`}
                >
                  <option value="">Todas as matrizes</option>
                  {(sows.data ?? []).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.ear_tag}
                      {x.name ? ` · ${x.name}` : ""}
                    </option>
                  ))}
                </select>
              )}
              {report.uses.includes("batch") && (
                <select
                  aria-label="Lote"
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className={`${selectCls} max-w-xs`}
                >
                  <option value="">Todos os lotes</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              )}
              {report.uses.includes("user") && (
                <select
                  aria-label="Funcionário"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  className={`${selectCls} max-w-xs`}
                >
                  <option value="">Todos os usuários</option>
                  {profiles.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Button className="min-h-11" onClick={() => void exportPdf()} disabled={!ready}>
                <FileText className="mr-2 h-4 w-4" />
                {exporting ? "Gerando…" : "PDF"}
              </Button>
              <Button
                variant="outline"
                onClick={() => void exportExcel()}
                disabled={!ready}
                className="min-h-11"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4" />
                {exporting ? "Gerando…" : "Excel"}
              </Button>
              <Button
                variant="outline"
                onClick={() => table && downloadCsv(fileTitle, table.header, table.rows)}
                disabled={!ready}
                className="min-h-11"
              >
                <Download className="mr-2 h-4 w-4" />
                CSV
              </Button>
              <Button className="min-h-11" variant="outline" onClick={() => window.print()} disabled={!ready}>
                <Printer className="mr-2 h-4 w-4" />
                Imprimir
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              PDF: baixa o arquivo pronto, com letra grande (colunas sem nenhum registro ficam de
              fora e o PDF avisa quais). Imprimir: abre a impressão do aparelho.
            </p>
          </div>

          <section className="report-print panel p-4">
            <header className="mb-4 flex items-center gap-3 border-b border-border pb-3">
              <LogoMark className="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  {farmName}
                </p>
                <h2 className="text-lg font-bold">{report.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {periodText}
                  {sowId ? ` · Matriz ${sows.data?.find((x) => x.id === sowId)?.ear_tag}` : ""}
                  {batchId ? ` · Lote ${batches.find((b) => b.id === batchId)?.name}` : ""}
                </p>
              </div>
              <p className="text-right text-[.65rem] text-muted-foreground">
                Gerado em {new Date().toLocaleString("pt-BR")}
                <br />
                por {me}
              </p>
            </header>
            {failed ? (
              <Empty>Não foi possível carregar os dados: {friendlyError(failed)}</Empty>
            ) : !table ? (
              <p className="text-sm text-muted-foreground">Carregando registros…</p>
            ) : (
              <>
                {table.note && <p className="mb-3 text-xs text-muted-foreground">{table.note}</p>}
                {table.rows.length === 0 ? (
                  <Empty>Nenhum registro para estes filtros.</Empty>
                ) : (
                  <div
                    className="overflow-x-auto"
                    role="region"
                    aria-label={`Tabela: ${report.title}`}
                    tabIndex={0}
                  >
                    <table className="w-full text-xs">
                      <thead className="bg-muted/40 text-left text-muted-foreground">
                        <tr>
                          {table.header.map((h) => (
                            <th key={h} className="px-2 py-1.5 font-medium">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.rows.map((r, i) => (
                          <tr key={i} className="border-t border-border/60">
                            {r.map((c, j) => (
                              <td key={j} className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                                {c === null || c === undefined || c === ""
                                  ? "—"
                                  : typeof c === "number"
                                    ? c.toLocaleString("pt-BR")
                                    : c}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="mt-3 text-[.65rem] text-muted-foreground">
                  {table.rows.length} linha(s). Somente dados registrados no sistema; “—” indica
                  ausência de registro.
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

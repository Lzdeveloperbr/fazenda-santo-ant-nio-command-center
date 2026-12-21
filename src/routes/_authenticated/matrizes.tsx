import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  Upload,
  Search,
  ArrowUpDown,
  Download,
  RotateCcw,
  FileText,
  Pencil,
  ClipboardPlus,
  Trash2,
  MoreHorizontal,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { loadFailed } from "@/lib/load-state";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { SowFormDialog } from "@/components/farm/SowForm";
import {
  allSowsQuery,
  breedingsQuery,
  littersQuery,
  SOW_STATUS,
  isCountedLitter,
  SOW_EVENT_LABEL,
  fmtDate,
  todayISO,
  type Sow,
  type Breeding,
  type Litter,
} from "@/lib/farm";
import { isActiveSowStatus } from "@/lib/farm/reproduction";
import { livePiglets } from "@/lib/farm/litter-status";
import { sowLine } from "@/lib/farm/sow-line";
import { daysBetween } from "@/lib/farm/gestation";
import { AdvancedFilters } from "@/components/farm/SowFilters";
import { EMPTY_FILTER, matchesFilter, type SowFilter } from "@/lib/farm/sow-filters";
import { SectionTitle, Empty } from "@/components/farm/Kpi";
import { FormDialog, SubmitRow, Field, selectCls } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/errors";
import { parseMoneyBR } from "@/lib/numbers";
import { useSendBeforeBreeding, WAITING_SOW } from "@/components/farm/usePendingCycles";
import { useLitterSelect } from "@/components/farm/usePendingHealth";

export const Route = createFileRoute("/_authenticated/matrizes")({
  head: () => ({
    meta: [
      { title: "Matrizes e reprodução | Fazenda Santo Antônio" },
      {
        name: "description",
        content: "Cadastro, coberturas, gestação, saídas e histórico individual das matrizes.",
      },
      { property: "og:title", content: "Matrizes e reprodução | Fazenda Santo Antônio" },
      {
        property: "og:description",
        content: "Controle reprodutivo e histórico individual das matrizes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Matrizes,
});

type SortKey = "ear_tag" | "status" | "parity" | "expected";
type Row = { s: Sow; lastB: Breeding | undefined; lastL: Litter | undefined; parity: number };

function Matrizes() {
  const isDetail = useRouterState({ select: (state) => state.location.pathname !== "/matrizes" });
  const qc = useQueryClient();
  const allSows = useQuery(allSowsQuery);
  const breedings = useQuery(breedingsQuery);
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const [filter, setFilter] = useState<SowFilter>(EMPTY_FILTER);
  const { q, status } = filter;
  const setQ = (v: string) => setFilter((f) => ({ ...f, q: v }));
  const setStatus = (v: string) => setFilter((f) => ({ ...f, status: v }));
  const [sort, setSort] = useState<{ k: SortKey; asc: boolean }>({ k: "ear_tag", asc: true });
  const refresh = () => qc.invalidateQueries();

  const rows = useMemo(() => {
    const B = breedings.data ?? [],
      L = (litters.data ?? []).filter(isCountedLitter);
    const source = (allSows.data ?? []).filter((s) =>
      status === "arquivadas" ? !!s.archived_at : !s.archived_at,
    );
    return source
      .map((s) => {
        const lastB = B.find((b) => b.sow_id === s.id);
        const sowL = L.filter((l) => l.sow_id === s.id);
        return { s, lastB, lastL: sowL[0], parity: sowL.length };
      })
      .filter((r) =>
        matchesFilter({ ...r, expected: r.lastB?.expected_farrowing ?? null }, filter, todayISO()),
      )
      .sort((a, b) => {
        const v = (r: Row) =>
          sort.k === "ear_tag"
            ? r.s.ear_tag
            : sort.k === "status"
              ? r.s.status
              : sort.k === "parity"
                ? r.parity
                : (r.lastB?.expected_farrowing ?? "9");
        const x = v(a),
          y = v(b);
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.asc ? 1 : -1);
      });
  }, [allSows.data, breedings.data, litters.data, filter, status, sort]);

  const statusChips = useMemo(() => {
    const live = (allSows.data ?? []).filter((x) => !x.archived_at);
    const count = (k: string) => live.filter((x) => x.status === k).length;
    const archived = (allSows.data ?? []).length - live.length;
    return [
      { key: "todas", label: "Todas", count: live.length },
      ...Object.entries(SOW_STATUS).map(([k, v]) => ({
        key: k,
        label: v.label === "Morte registrada" ? "Mortas" : v.label + "s",
        count: count(k),
      })),
      { key: "arquivadas", label: "Arquivadas", count: archived },
    ].filter((c) => c.key === "todas" || c.count > 0 || c.key === status);
  }, [allSows.data, status]);

  if (isDetail) return <Outlet />;

  function exportCsv() {
    const head = [
      "Brinco",
      "Nome",
      "Situação",
      "Última cobertura",
      "Diagnóstico",
      "Parto estimado",
      "Último parto",
      "Partos",
    ];
    const lines = rows.map((r) => [
      r.s.ear_tag,
      r.s.name ?? "",
      SOW_STATUS[r.s.status]?.label ?? r.s.status,
      r.lastB?.breeding_date ?? "",
      r.lastB?.pregnancy_check ?? "",
      r.lastB?.expected_farrowing ?? "",
      r.lastL?.farrowing_date ?? "",
      r.parity,
    ]);
    const csv = [head, ...lines]
      .map((l) =>
        l
          .map((c) => {
            const value = String(c);
            const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
            return '"' + safe.replace(/"/g, '""') + '"';
          })
          .join(";"),
      )
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
    a.download = "matrizes.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const th = (k: SortKey, label: string) => (
    <th className="px-3 py-2 text-left font-normal">
      <button
        className="label-tech inline-flex items-center gap-1 hover:text-foreground"
        onClick={() => setSort({ k, asc: sort.k === k ? !sort.asc : true })}
      >
        {label}
        <ArrowUpDown className="h-3 w-3" />
      </button>
    </th>
  );

  // Sem as porcas (ou sem coberturas/partos para a situação), a lista diria "nenhuma matriz".
  if (loadFailed(allSows, breedings, litters))
    return (
      <div className="space-y-5">
        <SectionTitle
          kicker="Rebanho reprodutivo"
          title="Matrizes"
          action={<NewSow onDone={refresh} />}
        />
        <LoadProblem queries={[allSows, breedings, litters]} what="as matrizes" />
      </div>
    );

  return (
    <div className="space-y-5">
      <SectionTitle
        kicker="Rebanho reprodutivo"
        title="Matrizes"
        action={<NewSow onDone={refresh} />}
      />
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar brinco ou nome"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-11 pl-9"
          />
        </div>
        <Button variant="outline" className="h-11" onClick={exportCsv} disabled={!rows.length}>
          <Download className="mr-2 h-4 w-4" />
          CSV
        </Button>
      </div>
      <div
        role="group"
        aria-label="Filtrar por situação"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {statusChips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={status === c.key}
            onClick={() => setStatus(c.key)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition ${status === c.key ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
          >
            {c.label} <span className="opacity-90">{c.count}</span>
          </button>
        ))}
      </div>
      <AdvancedFilters
        filter={filter}
        onChange={setFilter}
        breeds={[
          ...new Set(
            (allSows.data ?? []).map((x) => x.breed?.trim()).filter((b): b is string => !!b),
          ),
        ].sort()}
      />

      {allSows.isLoading ? (
        <p className="label-tech animate-pulse-soft">Carregando…</p>
      ) : rows.length === 0 ? (
        <Empty>
          {allSows.data?.length
            ? "Nenhuma matriz com esses filtros."
            : "Nenhuma matriz cadastrada. Toque em “Nova matriz” para começar."}
        </Empty>
      ) : (
        <>
          <div className="space-y-2 md:hidden">
            {rows.map((r) => (
              <SowCard key={r.s.id} r={r} onDone={refresh} />
            ))}
          </div>
          <div className="panel hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="border-b">
                <tr>
                  {th("ear_tag", "Brinco")}
                  <th className="label-tech px-3 py-2 text-left font-normal">Nome</th>
                  {th("status", "Situação")}
                  <th className="label-tech px-3 py-2 text-left font-normal">Últ. cobertura</th>
                  <th className="label-tech px-3 py-2 text-left font-normal">Diagnóstico</th>
                  {th("expected", "Parto est.")}
                  <th className="label-tech px-3 py-2 text-left font-normal">Últ. parto</th>
                  {th("parity", "Partos")}
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.s.id} className="transition-colors hover:bg-accent/50">
                    <td className="px-3 py-2.5 font-mono">{r.s.ear_tag}</td>
                    <td className="px-3 py-2.5">{r.s.name ?? "—"}</td>
                    <td className={`px-3 py-2.5 ${SOW_STATUS[r.s.status]?.tone}`}>
                      {SOW_STATUS[r.s.status]?.label ?? r.s.status}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">
                      {fmtDate(r.lastB?.breeding_date)}
                    </td>
                    <td className="px-3 py-2.5 text-xs">{r.lastB?.pregnancy_check ?? "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-xs">
                      {fmtDate(r.lastB?.expected_farrowing)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">
                      {fmtDate(r.lastL?.farrowing_date)}
                    </td>
                    <td className="px-3 py-2.5 font-mono">{r.parity}</td>
                    <td className="px-3 py-2.5">
                      <SowActions s={r.s} lastB={r.lastB} onDone={refresh} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function SowCard({ r, onDone }: { r: Row; onDone: () => void }) {
  const [more, setMore] = useState(false);
  const st = SOW_STATUS[r.s.status];
  const live = r.lastL && r.lastL.status === "maternidade" ? livePiglets(r.lastL) : null;
  const line = sowLine(r.s.status, r.lastB, r.lastL, live, r.parity, todayISO());
  // Diagnóstico como botão principal só a partir do dia 21; antes, fica em "...".
  const pendingDiag =
    r.s.status === "coberta" &&
    r.lastB?.pregnancy_check === "pendente" &&
    daysBetween(r.lastB.breeding_date, todayISO()) >= 21;
  return (
    <div className="panel px-3 py-2.5">
      <div className="flex items-center gap-2">
        <Link
          to="/matrizes/$sowId"
          params={{ sowId: r.s.id }}
          className="flex min-w-0 flex-1 items-center gap-3 py-1"
        >
          <span className="min-w-[3.25rem] font-mono text-xl font-bold">{r.s.ear_tag}</span>
          <span className="min-w-0">
            <span className={`text-sm font-semibold ${st?.tone ?? ""}`}>
              {st?.label ?? r.s.status}
            </span>
            {r.s.name && <span className="text-sm text-muted-foreground"> · {r.s.name}</span>}
            <span className="line-clamp-2 block text-xs text-muted-foreground">{line}</span>
          </span>
        </Link>
        {r.s.status === "vazia" && <NewBreeding sow={r.s} onDone={onDone} />}
        {pendingDiag && <PregCheck sow={r.s} breedingId={r.lastB!.id} onDone={onDone} />}
        {r.s.status === "gestante" && (
          <a href={`/parto?matriz=${encodeURIComponent(r.s.ear_tag)}`}>
            <Button size="sm">Parto</Button>
          </a>
        )}
        {r.s.status === "lactante" && (
          <Link to="/maternidade">
            <Button size="sm" variant="outline">
              Leitões
            </Button>
          </Link>
        )}
        <button
          type="button"
          onClick={() => setMore(!more)}
          aria-expanded={more}
          aria-label={`Mais ações da matriz ${r.s.ear_tag}`}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-muted-foreground hover:bg-muted"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>
      {more && (
        <div className="mt-2 border-t pt-3">
          <SowActions s={r.s} lastB={r.lastB} onDone={onDone} />
        </div>
      )}
    </div>
  );
}

function SowActions({
  s,
  lastB,
  onDone,
}: {
  s: Sow;
  lastB: Breeding | undefined;
  onDone: () => void;
}) {
  const active = isActiveSowStatus(s.status);
  return (
    <div className="flex flex-wrap gap-2">
      <Link to="/matrizes/$sowId" params={{ sowId: s.id }}>
        <Button size="sm" variant="outline">
          <FileText className="mr-1 h-3.5 w-3.5" />
          Ficha
        </Button>
      </Link>
      {active && <NewBreeding sow={s} onDone={onDone} />}
      {active && lastB && lastB.pregnancy_check === "pendente" && (
        <PregCheck sow={s} breedingId={lastB.id} onDone={onDone} />
      )}
      {active && (
        <a href={`/parto?matriz=${encodeURIComponent(s.ear_tag)}`}>
          <Button size="sm">Parto</Button>
        </a>
      )}
      {active && <SowEventDialog sow={s} onDone={onDone} />}
      {(s.status === "descartada" || s.status === "transferida") && (
        <ReactivateSow sow={s} onDone={onDone} />
      )}
      <EditSow sow={s} onDone={onDone} />
      <DeleteSow sow={s} onDone={onDone} />
    </div>
  );
}

function EditSow({ sow, onDone }: { sow: Sow; onDone: () => void }) {
  return (
    <SowFormDialog
      sow={sow}
      onDone={onDone}
      trigger={
        <Button size="sm" variant="ghost">
          <Pencil className="mr-1 h-3.5 w-3.5" />
          Editar
        </Button>
      }
    />
  );
}

const sowHistoryTables = [
  "breedings",
  "gestation_events",
  "health_records",
  "inventory_checks",
  "litters",
  "medication_records",
  "pregnancy_diagnoses",
  "sow_events",
  "tasks",
  "vaccination_records",
] as const;

function DeleteSow({ sow, onDone }: { sow: Sow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const perms = usePermissions();

  async function removeSow() {
    if (busy) return;
    setBusy(true);
    try {
      const db = supabase as any;
      const checks = await Promise.all(
        sowHistoryTables.map(async (table) => {
          const { count, error } = await db
            .from(table)
            .select("id", { count: "exact", head: true })
            .eq("sow_id", sow.id);
          return { table, count: count ?? 0, error };
        }),
      );
      const failed = checks.find((item) => item.error);
      if (failed) {
        toast.error(
          "Não foi possível verificar todo o histórico. A exclusão foi cancelada por segurança.",
        );
        return;
      }
      const linked = checks.filter((item) => item.count > 0);
      if (linked.length) {
        const total = linked.reduce((sum, item) => sum + item.count, 0);
        toast.error(
          `Esta matriz possui ${total} registro(s) vinculado(s). Use “Evento / saída” para descartá-la e preservar o histórico.`,
        );
        return;
      }
      if (
        !window.confirm(`Excluir definitivamente a matriz ${sow.ear_tag}?

Esta ação só será permitida porque não existem registros de reprodução, parto, saúde ou manejo vinculados. Não será possível desfazer.`)
      )
        return;
      const { error } = await db.from("sows").delete().eq("id", sow.id);
      if (error) {
        toast.error(friendlyError(error, "Não foi possível excluir a matriz."));
        return;
      }
      toast.success(`Matriz ${sow.ear_tag} excluída.`);
      onDone();
    } catch (error) {
      toast.error(friendlyError(error, "Falha ao verificar a matriz."));
    } finally {
      setBusy(false);
    }
  }

  if (!perms?.canDelete) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
      disabled={busy}
      onClick={removeSow}
    >
      <Trash2 className="mr-1 h-3.5 w-3.5" />
      {busy ? "Verificando…" : "Excluir"}
    </Button>
  );
}

function SowEventDialog({ sow, onDone }: { sow: Sow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [eventType, setEventType] = useState("retorno_cio");
  return (
    <FormDialog
      title={`Evento da matriz · ${sow.ear_tag}`}
      trigger={
        <Button size="sm" variant="outline">
          <ClipboardPlus className="mr-1 h-3.5 w-3.5" />
          Evento / saída
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const notes = String(f.get("notes") || "").trim();
            if (
              ["descarte", "morte", "transferencia"].includes(eventType) &&
              !confirm(
                `Confirmar ${SOW_EVENT_LABEL[eventType]?.toLowerCase()} da matriz ${sow.ear_tag}? O evento ficará no histórico e não poderá ser apagado.`,
              )
            )
              return;
            const destination = String(f.get("destination") || "").trim() || null;
            // "1.500,00" ou "1.500" = mil e quinhentos reais (jeito brasileiro).
            const saleValue = parseMoneyBR(String(f.get("sale_value") ?? ""));
            if (saleValue !== null && !(saleValue >= 0)) {
              toast.error("Valor de venda inválido. Digite só o número, por exemplo 1.500,00.");
              return;
            }
            const date = String(f.get("date"));
            setBusy(true);
            const { error } = await supabase.from("sow_events").insert({
              sow_id: sow.id,
              event_type: eventType,
              event_date: date,
              notes: notes || null,
              ...(eventType === "descarte" ? { destination, sale_value: saleValue } : {}),
            });
            let financeError: string | null = null;
            if (!error && eventType === "descarte" && saleValue && f.get("to_finance") === "on") {
              const r = await supabase.from("finance_entries").insert({
                entry_type: "receita",
                category: "Venda de descarte",
                amount: saleValue,
                entry_date: date,
                status: String(f.get("received")) === "sim" ? "pago" : "pendente",
                paid_at: String(f.get("received")) === "sim" ? date : null,
                description: `Descarte da matriz ${sow.ear_tag}`,
                counterpart: destination,
                cost_center: "reproducao",
              });
              financeError = r.error ? friendlyError(r.error) : null;
            }
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            if (financeError)
              toast.error(`Descarte registrado, mas a receita não foi lançada: ${financeError}`);
            else toast.success("Evento registrado no histórico");
            onDone();
            close();
          }}
        >
          <Field label="Tipo de evento">
            <select
              name="type"
              className={selectCls}
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
            >
              {["retorno_cio", "descarte", "morte", "transferencia", "observacao"].map((type) => (
                <option key={type} value={type}>
                  {SOW_EVENT_LABEL[type]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data">
            <Input
              name="date"
              type="date"
              defaultValue={todayISO()}
              max={todayISO()}
              required
              className="h-11"
            />
          </Field>
          <Field
            label={
              eventType === "transferencia"
                ? "Destino e detalhes"
                : eventType === "morte"
                  ? "Causa ou circunstância"
                  : "Motivo / observação"
            }
          >
            <Textarea name="notes" rows={3} required={eventType !== "retorno_cio"} />
          </Field>
          {eventType === "descarte" && (
            <div className="space-y-3 rounded-xl border border-border/70 p-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Destino">
                  <select name="destination" className={selectCls} defaultValue="">
                    <option value="">Não informado</option>
                    {["Frigorífico", "Venda a terceiros", "Abate na propriedade", "Outro"].map(
                      (d) => (
                        <option key={d}>{d}</option>
                      ),
                    )}
                  </select>
                </Field>
                <Field label="Valor de venda (R$)">
                  <Input
                    name="sale_value"
                    inputMode="decimal"
                    placeholder="Se vendida"
                    className="h-11"
                  />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="to_finance" defaultChecked className="h-4 w-4" />
                Lançar o valor como receita no financeiro
              </label>
              <Field label="Valor já recebido?">
                <select name="received" className={selectCls} defaultValue="nao">
                  <option value="nao">Não, a receber</option>
                  <option value="sim">Sim, recebido nesta data</option>
                </select>
              </Field>
            </div>
          )}
          {eventType === "retorno_cio" && (
            <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">
              A matriz ficará vazia e a cobertura mais recente será marcada como diagnóstico
              negativo.
            </p>
          )}
          <SubmitRow busy={busy} label="Registrar no histórico" />
        </form>
      )}
    </FormDialog>
  );
}

function ReactivateSow({ sow, onDone }: { sow: Sow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  async function reactivate() {
    if (!confirm(`Confirmar o retorno da matriz ${sow.ear_tag} ao plantel como vazia?`)) return;
    setBusy(true);
    const { error } = await supabase.from("sow_events").insert({
      sow_id: sow.id,
      event_type: "reativacao",
      event_date: todayISO(),
      notes: "Retorno ao plantel registrado na ficha da matriz.",
    });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success("Matriz reintegrada ao plantel");
    onDone();
  }
  return (
    <Button size="sm" variant="outline" disabled={busy} onClick={reactivate}>
      <RotateCcw className="mr-1 h-3.5 w-3.5" />
      {sow.status === "transferida" ? "Registrar retorno" : "Reativar"}
    </Button>
  );
}

function NewSow({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link to="/importar-matrizes">
        <Button variant="outline" className="h-10">
          <Upload className="mr-1 h-4 w-4" />
          Importar planilha
        </Button>
      </Link>
      <SowFormDialog
        onDone={onDone}
        trigger={
          <Button className="h-10">
            <Plus className="mr-1 h-4 w-4" />
            Nova matriz
          </Button>
        }
      />
    </div>
  );
}

function NewBreeding({ sow, onDone }: { sow: Sow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const sendFirst = useSendBeforeBreeding();
  return (
    <FormDialog
      title={`Cobertura · ${sow.ear_tag}`}
      trigger={
        <Button size="sm" variant="outline">
          Cobertura
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            if (!(await sendFirst(sow.id))) {
              setBusy(false);
              toast.error(WAITING_SOW);
              return;
            }
            const { error } = await supabase.from("breedings").insert({
              sow_id: sow.id,
              breeding_date: String(f.get("date")),
              boar: String(f.get("boar") || "") || null,
            });
            if (!error) await supabase.from("sows").update({ status: "coberta" }).eq("id", sow.id);
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            toast.success("Cobertura registrada · parto estimado em 114 dias");
            onDone();
            close();
          }}
        >
          <Field label="Data da cobertura">
            <Input
              name="date"
              type="date"
              required
              defaultValue={todayISO()}
              max={todayISO()}
              className="h-11"
            />
          </Field>
          <Field label="Reprodutor / sêmen">
            <Input name="boar" className="h-11" />
          </Field>
          <SubmitRow busy={busy} />
        </form>
      )}
    </FormDialog>
  );
}

function PregCheck({
  sow,
  breedingId,
  onDone,
}: {
  sow: Sow;
  breedingId: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function set(result: "positivo" | "negativo") {
    setBusy(true);
    const { error } = await supabase
      .from("breedings")
      .update({ pregnancy_check: result })
      .eq("id", breedingId);
    if (!error)
      await supabase
        .from("sows")
        .update({ status: result === "positivo" ? "gestante" : "vazia" })
        .eq("id", sow.id);
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return false;
    }
    toast.success(`Diagnóstico ${result}`);
    onDone();
    return true;
  }
  return (
    <FormDialog
      title={`Diagnóstico · ${sow.ear_tag}`}
      trigger={
        <Button size="sm" variant="outline">
          Diagnóstico
        </Button>
      }
    >
      {(close) => (
        <div className="grid grid-cols-2 gap-3">
          <Button
            disabled={busy}
            className="h-12"
            onClick={async () => {
              if (await set("positivo")) close();
            }}
          >
            Positivo
          </Button>
          <Button
            disabled={busy}
            className="h-12"
            variant="outline"
            onClick={async () => {
              if (await set("negativo")) close();
            }}
          >
            Negativo
          </Button>
        </div>
      )}
    </FormDialog>
  );
}

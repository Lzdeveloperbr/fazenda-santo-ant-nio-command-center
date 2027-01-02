import { createFileRoute, Link } from "@tanstack/react-router";
import { type UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Copy, FileText, Pencil, Plus, RefreshCw } from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { MillSilo } from "@/components/farm/MillSilo";
import { useMillSheet, useSaveMill } from "@/components/farm/useMillSheet";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, fmtNum, todayISO } from "@/lib/farm";
import type { CornQuote } from "@/lib/farm/corn-price";
import {
  cornCost,
  FEEDS,
  lastDayWithCorn,
  MAX_KG,
  millRecord,
  millTotals,
  monthRange,
  monthWeeks,
  SACA_KG,
  shiftMonth,
  weekRange,
  type FeedKey,
  type MillDay,
  type MillKg,
} from "@/lib/farm/feed-mill";
import type { MillPrice } from "@/lib/farm/feed-mill-report";
import { addDays } from "@/lib/farm/gestation";
import { friendlyError } from "@/lib/errors";
import { loadFailed } from "@/lib/load-state";
import { brMoney, parseMoneyBR } from "@/lib/numbers";

export const Route = createFileRoute("/_authenticated/fabrica-racao")({
  head: () => ({
    meta: [
      { title: "Fábrica de ração | Fazenda Santo Antônio" },
      {
        name: "description",
        content: "Milho usado em cada ração, preço do dia e gasto da semana e do mês.",
      },
      { property: "og:title", content: "Fábrica de ração | Fazenda Santo Antônio" },
      { property: "og:description", content: "Controle do milho usado na fábrica de ração." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FabricaRacao,
});

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" })
    .replace(".", "");
const monthName = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const reais = (n: number) => `R$ ${brMoney(n)}`;

/** De onde vem o preço usado nas contas. */
const priceFrom = (p: MillPrice) =>
  p.source === "granja"
    ? `preço da granja, informado em ${ddmm(p.date)}`
    : `preço CEPEA de ${ddmm(p.date)}`;

function FabricaRacao() {
  const { records, price, used, entries, days, paid, waiting } = useMillSheet();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [editing, setEditing] = useState<string | null>(null);

  const title = (
    <SectionTitle
      kicker="Fábrica de ração"
      title="Milho usado na ração"
      action={
        <>
          <Button className="h-11" disabled={records.isLoading} onClick={() => setEditing(today)}>
            <Plus className="mr-1 h-4 w-4" />
            Lançar o milho
          </Button>
          <Button asChild variant="outline" className="h-11">
            <Link to="/fabrica-racao/relatorio">
              <FileText className="mr-1 h-4 w-4" />
              Relatório em PDF
            </Link>
          </Button>
        </>
      }
    />
  );

  // Sem os lançamentos, a folha mostraria zero em tudo.
  if (loadFailed(records))
    return (
      <div className="space-y-5">
        <SectionTitle kicker="Fábrica de ração" title="Milho usado na ração" />
        <LoadProblem queries={[records]} what="a folha da fábrica de ração" />
      </div>
    );

  const week = weekRange(today);
  const thisMonth = monthRange(today.slice(0, 7));

  return (
    <div className="space-y-5">
      {title}

      {waiting.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {waiting.map((o) => (
            <li key={o.id}>
              {o.status === "erro" ? "⚠️" : "⏳"} {o.label} ·{" "}
              {o.status === "erro" ? `recusado: ${friendlyError(o.error)}` : "aguardando internet"}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <SpendCard
          label={`Esta semana (${ddmm(week.from)} a ${ddmm(week.to)})`}
          kg={records.isLoading ? null : millTotals(days, week.from, week.to).total}
          price={used}
        />
        <SpendCard
          label="Este mês"
          kg={records.isLoading ? null : millTotals(days, thisMonth.from, thisMonth.to).total}
          price={used}
        />
      </div>

      <MillSilo
        entries={entries}
        days={days}
        today={today}
        price={used?.value ?? null}
        loading={records.isLoading}
      />

      <PriceCard price={price} paid={paid} used={used} today={today} />

      <MonthSheet
        month={month}
        today={today}
        days={days}
        price={used}
        loading={records.isLoading}
        onMonth={setMonth}
        onDay={setEditing}
      />

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto"
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Milho usado no dia</DialogTitle>
          </DialogHeader>
          {editing !== null && (
            <DayForm
              date={editing}
              today={today}
              days={days}
              onDate={setEditing}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SpendCard({
  label,
  kg,
  price,
}: {
  label: string;
  kg: number | null;
  price: MillPrice | null;
}) {
  return (
    <div className="panel p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      {kg === 0 ? (
        // "R$ 0,00" pareceria que não se gastou nada; é que ainda não foi anotado.
        <p className="mt-2 text-base font-semibold text-muted-foreground">Nada anotado ainda</p>
      ) : (
        <>
          <p className="mt-1 text-3xl font-bold tabular-nums">
            {kg === null ? "…" : price ? `≈ ${reais(cornCost(kg, price.value))}` : "sem preço"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground tabular-nums">
            {kg === null ? "…" : `${fmtNum(kg)} kg · ${fmtNum(kg / SACA_KG, 1)} sacas`}
          </p>
        </>
      )}
    </div>
  );
}

function PriceCard({
  price,
  paid,
  used,
  today,
}: {
  price: UseQueryResult<CornQuote>;
  paid: { price: number; date: string } | null;
  used: MillPrice | null;
  today: string;
}) {
  const saveMill = useSaveMill();
  const [busy, setBusy] = useState(false);
  const auto = price.data;

  return (
    <section className="panel space-y-3 p-4" aria-label="Preço do milho">
      <div>
        <p className="eyebrow">Preço do milho · saca de 60 kg</p>
        {used ? (
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-3xl font-bold tabular-nums">{reais(used.value)}</span>
            <span className="text-sm text-muted-foreground">
              {reais(used.value / SACA_KG)} por kg
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm">
            {price.isFetching ? "Buscando o preço…" : "Não consegui buscar o preço agora."}
          </p>
        )}
        {paid && (
          <p className="mt-1 text-xs text-muted-foreground">
            É o preço que a granja paga, informado em {fmtDate(paid.date)}.
          </p>
        )}
        {auto && (
          <p className="mt-1 text-xs text-muted-foreground">
            {paid ? `Mercado: ${reais(auto.price)} · ` : ""}
            Fonte: {auto.source}, de {fmtDate(auto.date)} (atualiza sozinho).{" "}
            <a className="underline" href={auto.url} target="_blank" rel="noreferrer">
              Ver
            </a>
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {!auto && !paid && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={price.isFetching}
            onClick={() => void price.refetch()}
          >
            <RefreshCw className="mr-1 h-4 w-4" />
            Tentar de novo
          </Button>
        )}
        <FormDialog
          title="Preço que a granja paga"
          trigger={
            <Button type="button" variant="outline" className="h-11">
              <Pencil className="mr-1 h-4 w-4" />
              {paid ? "Mudar o nosso preço" : "Usar o nosso preço"}
            </Button>
          }
        >
          {(close) => (
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const raw = String(new FormData(e.currentTarget).get("price") ?? "");
                const value = parseMoneyBR(raw);
                if (value !== null && !(value > 0 && value <= 1000)) {
                  toast.error("Digite o preço da saca em reais, ex.: 65,50.");
                  return;
                }
                setBusy(true);
                const ok = await saveMill(
                  millRecord({ date: today, at: new Date().toISOString(), price: value }),
                  "Preço do milho",
                  value === null ? "Voltou ao preço do dia." : `Preço salvo: ${reais(value)}.`,
                );
                setBusy(false);
                if (ok) close();
              }}
            >
              <Field label="Preço da saca de 60 kg (R$)">
                <Input
                  name="price"
                  inputMode="decimal"
                  autoFocus
                  defaultValue={paid ? brMoney(paid.price) : ""}
                  placeholder="ex.: 65,50"
                  className="h-12 text-lg"
                />
              </Field>
              <p className="text-xs text-muted-foreground">
                Deixe vazio e salve para voltar ao preço do dia.
              </p>
              <SubmitRow busy={busy} />
            </form>
          )}
        </FormDialog>
      </div>
    </section>
  );
}

function MonthSheet({
  month,
  today,
  days,
  price,
  loading,
  onMonth,
  onDay,
}: {
  month: string;
  today: string;
  days: Map<string, MillDay>;
  price: MillPrice | null;
  loading: boolean;
  onMonth: (month: string) => void;
  onDay: (date: string) => void;
}) {
  const { from, to } = monthRange(month);
  const total = millTotals(days, from, to);
  const dates: string[] = [];
  for (let d = from; d <= to && d <= today; d = addDays(d, 1)) dates.push(d);
  const notes = dates.filter((d) => days.get(d)?.obs);
  const cost = (kg: number) => (price && kg ? `≈ ${reais(cornCost(kg, price.value))}` : "—");
  const cell = (kg: number | undefined) => (kg ? fmtNum(kg) : "—");

  return (
    <section className="space-y-4" aria-label="Folha do mês">
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          aria-label="Mês anterior"
          onClick={() => onMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>
        <h3 className="text-center font-bold first-letter:uppercase">{monthName(month)}</h3>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          aria-label="Próximo mês"
          disabled={month >= today.slice(0, 7)}
          onClick={() => onMonth(shiftMonth(month, 1))}
        >
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando a folha…</p>
      ) : (
        <>
          <div className="panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">Milho usado em cada ração</h4>
              {total.total > 0 && (
                <Link
                  to="/fabrica-racao/relatorio"
                  search={{ mes: month }}
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary underline"
                >
                  <FileText className="h-4 w-4" />
                  PDF deste mês
                </Link>
              )}
            </div>
            {total.total === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nada lançado neste mês.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border text-sm tabular-nums">
                {FEEDS.filter((f) => total.kg[f.key]).map((f) => (
                  <li key={f.key} className="grid grid-cols-[1fr_auto_auto] gap-3 py-2">
                    <span>{f.label}</span>
                    <span>{fmtNum(total.kg[f.key]!)} kg</span>
                    <span className="min-w-[7rem] text-right text-muted-foreground">
                      {cost(total.kg[f.key]!)}
                    </span>
                  </li>
                ))}
                <li className="grid grid-cols-[1fr_auto_auto] gap-3 py-2 font-bold">
                  <span>Total do mês</span>
                  <span>{fmtNum(total.total)} kg</span>
                  <span className="min-w-[7rem] text-right">{cost(total.total)}</span>
                </li>
              </ul>
            )}
          </div>

          {total.total > 0 && (
            <div className="panel p-4">
              <h4 className="font-semibold">Por semana (segunda a domingo)</h4>
              <ul className="mt-2 divide-y divide-border text-sm tabular-nums">
                {monthWeeks(month)
                  .filter((w) => w.from <= today)
                  .map((w) => {
                    const kg = millTotals(days, w.from, w.to).total;
                    return (
                      <li key={w.from} className="grid grid-cols-[1fr_auto_auto] gap-3 py-2">
                        <span>
                          {ddmm(w.from)} a {ddmm(w.to)}
                        </span>
                        <span>{fmtNum(kg)} kg</span>
                        <span className="min-w-[7rem] text-right text-muted-foreground">
                          {cost(kg)}
                        </span>
                      </li>
                    );
                  })}
              </ul>
              {price && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Valores estimados com o {priceFrom(price)}.
                </p>
              )}
            </div>
          )}

          <div className="panel overflow-hidden">
            <p className="px-4 pt-4 text-sm font-semibold">
              Folha do mês (kg de milho)
              <span className="block text-xs font-normal text-muted-foreground">
                Toque no dia para lançar ou corrigir. Arraste para o lado para ver todas as rações.
              </span>
            </p>
            <div
              className="mt-2 overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label="Folha do mês: quilos de milho por dia e por ração"
            >
              <table className="w-full min-w-[44rem] text-right text-sm tabular-nums">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <th scope="col" className="sticky left-0 bg-card px-3 py-2 text-left">
                      Dia
                    </th>
                    {FEEDS.map((f) => (
                      <th key={f.key} scope="col" className="px-2 py-2 font-semibold">
                        {f.short}
                      </th>
                    ))}
                    <th scope="col" className="px-3 py-2">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {dates.map((d) => {
                    const day = days.get(d);
                    return (
                      <tr key={d} className="border-b border-border/60">
                        <th scope="row" className="sticky left-0 bg-card p-0 text-left">
                          <button
                            type="button"
                            className="flex h-11 w-full items-center gap-1 whitespace-nowrap px-3 font-semibold text-primary"
                            onClick={() => onDay(d)}
                          >
                            <span className="sr-only">Lançar o dia </span>
                            {d.slice(8, 10)}
                            <span className="text-xs font-normal text-muted-foreground">
                              {weekday(d)}
                              {day?.obs ? " •" : ""}
                            </span>
                          </button>
                        </th>
                        {FEEDS.map((f) => (
                          <td key={f.key} className="px-2">
                            {cell(day?.kg[f.key])}
                          </td>
                        ))}
                        <td className="px-3 font-semibold">{cell(day?.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-bold">
                    <th scope="row" className="sticky left-0 bg-card px-3 py-3 text-left">
                      Total
                    </th>
                    {FEEDS.map((f) => (
                      <td key={f.key} className="px-2">
                        {cell(total.kg[f.key])}
                      </td>
                    ))}
                    <td className="px-3">{cell(total.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {notes.length > 0 && (
            <div className="panel p-4 text-sm">
              <h4 className="font-semibold">Observações</h4>
              <ul className="mt-2 space-y-1">
                {notes.map((d) => (
                  <li key={d}>
                    <span className="font-semibold">{ddmm(d)}:</span> {days.get(d)!.obs}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Texto do campo: 320.5 → "320,5". */
const asTyped = (kg: number | undefined) => (kg ? String(kg).replace(".", ",") : "");

function DayForm({
  date,
  today,
  days,
  onDate,
  onClose,
}: {
  date: string;
  today: string;
  days: Map<string, MillDay>;
  onDate: (date: string) => void;
  onClose: () => void;
}) {
  const saveMill = useSaveMill();
  const day = days.get(date);
  // Só o que a pessoa mexeu é gravado: assim nada que outro celular lançou é apagado.
  const [typed, setTyped] = useState<Partial<Record<FeedKey, string>>>({});
  const [obs, setObs] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  // Dia ainda vazio: dá para começar pelos quilos do último dia anotado e só ajustar.
  const previous = !day?.total && !Object.keys(typed).length ? lastDayWithCorn(days, date) : null;
  const copy = (from: MillDay) => {
    setTyped(
      Object.fromEntries(
        FEEDS.filter((f) => from.kg[f.key]).map((f) => [f.key, asTyped(from.kg[f.key])]),
      ),
    );
    setCopied(from.date);
  };

  async function save(next: boolean) {
    const kg: MillKg = {};
    for (const f of FEEDS) {
      const raw = typed[f.key];
      if (raw === undefined) continue;
      const value = parseMoneyBR(raw) ?? 0;
      if (!(value >= 0 && value <= MAX_KG)) {
        toast.error(`Confira os quilos de ${f.label}: só números, ex.: 320.`);
        return;
      }
      if (value !== (day?.kg[f.key] ?? 0)) kg[f.key] = value;
    }
    const note = obs !== null && obs.trim() !== (day?.obs ?? "") ? obs.trim() : undefined;
    if (!date || date > today) {
      toast.error("Escolha um dia até hoje.");
      return;
    }
    if (Object.keys(kg).length || note !== undefined) {
      setBusy(true);
      const ok = await saveMill(
        millRecord({
          date,
          at: new Date().toISOString(),
          kg,
          ...(note === undefined ? {} : { obs: note }),
        }),
        `Milho da fábrica · ${ddmm(date)}`,
        `Milho de ${ddmm(date)} salvo.`,
      );
      setBusy(false);
      if (!ok) return;
    } else if (!next) toast.info("Nada mudou.");
    if (next) {
      setTyped({});
      setCopied("");
      setObs(null);
      onDate(addDays(date, 1));
    } else onClose();
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <Field label="Dia">
        <Input
          type="date"
          value={date}
          max={today}
          required
          className="h-12 text-lg"
          onChange={(e) => {
            if (!e.target.value) return;
            // A cópia era para o outro dia; o que a pessoa digitou continua.
            if (copied) {
              setTyped({});
              setCopied("");
            }
            onDate(e.target.value);
          }}
        />
      </Field>
      {previous && (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          onClick={() => copy(previous)}
        >
          <Copy className="mr-1 h-4 w-4" />
          Repetir o dia {ddmm(previous.date)} ({fmtNum(previous.total)} kg)
        </Button>
      )}
      {copied && (
        <p role="status" className="text-sm font-semibold text-primary">
          Copiado do dia {ddmm(copied)}. Confira os quilos e salve.
        </p>
      )}
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Quilos de milho em cada ração</legend>
        <div className="grid grid-cols-2 gap-3">
          {FEEDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <Input
                inputMode="decimal"
                placeholder="0"
                autoComplete="off"
                className="h-12 text-lg tabular-nums"
                value={typed[f.key] ?? asTyped(day?.kg[f.key])}
                onChange={(e) => setTyped((t) => ({ ...t, [f.key]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
      </fieldset>
      <Field label="Observação">
        <Textarea
          value={obs ?? day?.obs ?? ""}
          maxLength={300}
          onChange={(e) => setObs(e.target.value)}
        />
      </Field>
      <SubmitRow busy={busy} />
      {date < today && (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          disabled={busy}
          onClick={() => void save(true)}
        >
          Salvar e ir para o dia {ddmm(addDays(date, 1))}
        </Button>
      )}
    </form>
  );
}

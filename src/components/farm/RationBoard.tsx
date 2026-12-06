/**
 * Tabela de ração depois do desmame (aba "Tabela de desmame" em Marcação e desmame).
 * Cada leitegada mostra só a ração de hoje e a próxima troca; a tabela completa fica recolhida.
 * Leitegada ainda na maternidade mostra o desmame PREVISTO, sem tabela: nenhuma data inventada.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate, livePiglets, todayISO, type Litter } from "@/lib/farm";
import { daysBetween } from "@/lib/farm/gestation";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { holidayKind, holidayOn } from "@/lib/farm/holidays";
import { rationBoard, type RationCard, type RationStep } from "@/lib/farm/ration-plan";
import { DEFAULT_WEANING_AGE } from "@/lib/farm/weaning-day";
import { friendlyError } from "@/lib/errors";
import { Empty } from "@/components/farm/Kpi";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type RationPlanRow = {
  id: string;
  litter_id: string;
  weaning_date: string;
  notes: string | null;
};

type Card = RationCard<Litter>;

const short = (iso: string) => fmtDate(iso).slice(0, 5);

function inDays(n: number) {
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  return `daqui a ${n} dias`;
}

function piglets(l: Litter) {
  if (l.status === "maternidade") return `${livePiglets(l)} leitões`;
  return l.weaned ? `${l.weaned} desmamados` : "desmamada";
}

export function RationBoard({
  litters,
  plans,
  tag,
  onDone,
}: {
  litters: Litter[];
  plans: RationPlanRow[];
  tag: (sowId: string) => string;
  onDone: () => void;
}) {
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const minAge = settings.data?.weaningAgeDays ?? DEFAULT_WEANING_AGE;
  const today = todayISO();
  const board = rationBoard(litters, plans, today, minAge);
  const planBy = new Map(plans.map((p) => [p.litter_id, p]));
  const [printing, setPrinting] = useState<{ card: Card; n: number } | null>(null);

  // Abre a impressão depois que a folha da leitegada escolhida foi montada.
  useEffect(() => {
    if (!printing) return;
    const t = window.setTimeout(() => window.print(), 80);
    return () => window.clearTimeout(t);
  }, [printing]);

  const props = (c: Card) => ({
    card: c,
    tag: tag(c.litter.sow_id),
    plan: planBy.get(c.litter.id),
    today,
    onDone,
    onPrint: () => setPrinting({ card: c, n: Date.now() }),
  });
  const total = board.running.length + board.upcoming.length + board.last.length;

  return (
    <section className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Informe só a data do desmame: as trocas de ração são calculadas pela etiqueta da granja
        (seis datas e depois a ração final).
      </p>
      {total === 0 && <Empty>Cadastre uma leitegada na maternidade primeiro.</Empty>}

      {board.running.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold">Trocando de ração ({board.running.length})</h3>
          {board.running.map((c) => (
            <RationItem key={c.litter.id} {...props(c)} />
          ))}
        </div>
      )}

      {board.upcoming.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold">
            Ainda na maternidade ou com desmame marcado ({board.upcoming.length})
          </h3>
          {board.upcoming.map((c) => (
            <RationItem key={c.litter.id} {...props(c)} />
          ))}
        </div>
      )}

      {board.last.length > 0 && (
        <details className="panel group p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold">
            Na Ração 6 ou na final ({board.last.length})
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Depois da Ração 6 a troca para a ração final não tem data fixa na tabela.
          </p>
          <ul className="mt-2 divide-y text-sm">
            {board.last.map((c) => (
              <li key={c.litter.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <b>Matriz {tag(c.litter.sow_id)}</b>
                  <span className="block text-xs text-muted-foreground">
                    Desmame {fmtDate(c.date)} · {c.now?.current?.name} desde{" "}
                    {c.now?.current?.date ? short(c.now.current.date) : "—"}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Imprimir a tabela da matriz ${tag(c.litter.sow_id)}`}
                  onClick={() => setPrinting({ card: c, n: Date.now() })}
                >
                  <Printer className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {printing &&
        typeof document !== "undefined" &&
        createPortal(
          <PrintSheet
            card={printing.card}
            tag={tag(printing.card.litter.sow_id)}
            notes={planBy.get(printing.card.litter.id)?.notes ?? null}
          />,
          document.body,
        )}
    </section>
  );
}

function RationItem({
  card: c,
  tag,
  plan,
  today,
  onDone,
  onPrint,
}: {
  card: Card;
  tag: string;
  plan: RationPlanRow | undefined;
  today: string;
  onDone: () => void;
  onPrint: () => void;
}) {
  const l = c.litter;
  const age = daysBetween(l.farrowing_date, today);
  const holiday = c.kind === "previsto" && c.date ? holidayOn(c.date) : null;
  return (
    <article className="panel space-y-3 p-4">
      <div className="min-w-0">
        <p className="font-bold">Matriz {tag}</p>
        <p className="text-xs text-muted-foreground">
          {piglets(l)} · parto {fmtDate(l.farrowing_date)}
          {l.status === "maternidade" ? ` · ${age} dias de vida` : ""}
        </p>
      </div>

      {c.kind === "previsto" && c.date && (
        <p
          className={`rounded-lg p-3 text-sm ${c.lateSince ? "border border-warn/40 bg-warn/10" : "bg-muted/60"}`}
        >
          Desmame previsto: <b>quinta {short(c.date)}</b> ({inDays(daysBetween(today, c.date))}
          ). A tabela de ração começa no dia do desmame.
          {c.lateSince && (
            <span className="mt-1 block text-xs font-semibold">
              Já tinha idade na quinta {short(c.lateSince)} e ainda não foi desmamada.
            </span>
          )}
          {holiday && (
            <span className="mt-1 block text-xs text-muted-foreground">
              Essa quinta é {holidayKind(holiday)}: {holiday.name}.
            </span>
          )}
        </p>
      )}
      {c.kind === "marcado" && plan && l.weaning_date && plan.weaning_date !== l.weaning_date && (
        <p className="rounded-lg border border-warn/40 bg-warn/10 p-2 text-xs">
          O desmame anotado na maternidade foi em {fmtDate(l.weaning_date)}, mas a tabela usa{" "}
          {fmtDate(plan.weaning_date)}. Se estiver errado, toque em Alterar data.
        </p>
      )}
      {c.kind === "sem_data" && (
        <p className="rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">
          Desmamada, mas sem a data do desmame anotada. Defina a data para montar a tabela.
        </p>
      )}
      {c.kind === "marcado" && c.now && <NowBox c={c} />}

      {c.timeline && <Timeline steps={c.timeline} current={c.now?.current ?? null} />}

      <div className="flex flex-wrap gap-2">
        <PlanDialog litter={l} plan={plan} defaultDate={c.date} tag={tag} onDone={onDone} />
        {c.timeline && (
          <Button size="sm" variant="outline" onClick={onPrint}>
            <Printer className="mr-1 h-4 w-4" />
            Imprimir
          </Button>
        )}
      </div>
    </article>
  );
}

function NowBox({ c }: { c: Card }) {
  const n = c.now!;
  if (!n.current) {
    // Desmame marcado para frente.
    return (
      <p className="rounded-lg bg-muted/60 p-3 text-sm">
        Desmame marcado: <b>{fmtDate(c.date)}</b> ({inDays(-n.elapsed)}). A Ração 1 começa nesse
        dia.
      </p>
    );
  }
  return (
    <div
      className={`rounded-lg p-3 ${n.changeToday ? "border border-primary bg-primary/15" : "bg-primary/10"}`}
    >
      <p className="text-xs font-bold uppercase tracking-wide text-primary">
        {n.changeToday ? "Trocar hoje" : "Ração de hoje"}
      </p>
      <p className="text-lg font-bold">{n.current.name}</p>
      <p className="text-sm text-muted-foreground">
        {n.next && n.daysToNext !== null && n.next.date ? (
          <>
            Próxima: <b className="text-foreground">{n.next.name}</b> em {short(n.next.date)} (
            {inDays(n.daysToNext)})
          </>
        ) : (
          "Próxima: ração final, sem data fixa."
        )}
      </p>
      <p className="text-xs text-muted-foreground">
        Desmame em {fmtDate(c.date)} · {n.elapsed} {n.elapsed === 1 ? "dia" : "dias"} depois do
        desmame
      </p>
    </div>
  );
}

function Timeline({ steps, current }: { steps: RationStep[]; current: RationStep | null }) {
  return (
    <details className="group rounded-lg border">
      <summary className="flex cursor-pointer list-none items-center justify-between p-3 text-sm font-semibold">
        Ver as {steps.length} rações
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <ol className="divide-y border-t text-sm">
        {steps.map((s) => (
          <li
            key={s.name}
            className={`flex items-center justify-between gap-2 px-3 py-2 ${s === current ? "bg-primary/10 font-bold" : ""}`}
          >
            <span>{s.name}</span>
            <span className="tabular-nums text-muted-foreground">
              {s.date ? fmtDate(s.date) : "depois da Ração 6"}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function PlanDialog({
  litter,
  plan,
  defaultDate,
  tag,
  onDone,
}: {
  litter: Litter;
  plan: RationPlanRow | undefined;
  defaultDate: string | null;
  tag: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const hasDate = !!(plan || litter.weaning_date);
  return (
    <FormDialog
      title={`Data do desmame · Matriz ${tag}`}
      trigger={
        <Button size="sm" variant={hasDate ? "outline" : "default"}>
          <CalendarDays className="mr-1 h-4 w-4" />
          {hasDate ? "Alterar data" : "Definir desmame"}
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const data = {
              litter_id: litter.id,
              weaning_date: String(f.get("date")),
              ration_1_name: "Ração 1",
              ration_1_days: 15,
              ration_2_name: "Ração 2",
              ration_2_days: 31,
              ration_3_name: "Ração 3",
              ration_3_days: 15,
              ration_4_name: "Ração 4",
              ration_4_days: 15,
              ration_5_name: "Ração 5",
              ration_5_days: 16,
              ration_6_name: "Ração 6",
              ration_6_days: 0,
              ration_7_name: "Ração 7 — FINAL",
              ration_7_days: 0,
              notes: String(f.get("notes") || "") || null,
            };
            setBusy(true);
            const { error } = plan
              ? await supabase.from("weaning_feed_schedules").update(data).eq("id", plan.id)
              : await supabase.from("weaning_feed_schedules").insert(data);
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            toast.success("Data do desmame salva; trocas de ração calculadas");
            onDone();
            close();
          }}
        >
          <p className="text-sm text-muted-foreground">
            Só a data é necessária. As trocas são calculadas pela sequência da etiqueta da granja.
            {litter.weaning_date &&
              " Isto muda só a tabela de ração; o desmame anotado na maternidade continua igual."}
          </p>
          <Field label="Data do desmame (começa a Ração 1)">
            <Input
              name="date"
              type="date"
              defaultValue={plan?.weaning_date ?? litter.weaning_date ?? defaultDate ?? ""}
              min={litter.farrowing_date}
              required
            />
          </Field>
          <Field label="Observações">
            <Textarea name="notes" defaultValue={plan?.notes ?? ""} />
          </Field>
          <SubmitRow busy={busy} label="Salvar e calcular as trocas" />
        </form>
      )}
    </FormDialog>
  );
}

/** Folha A4 de uma leitegada. Só aparece na impressão (o resto da tela fica escondido). */
function PrintSheet({ card, tag, notes }: { card: Card; tag: string; notes: string | null }) {
  const l = card.litter;
  return (
    <div id="racao-print" className="print-area">
      <style>{`
        #racao-print { display: none; }
        @media print {
          @page { size: A4 portrait; margin: 14mm; }
          body > *:not(#racao-print) { display: none !important; }
          #racao-print { display: block !important; color: #000; background: #fff; font-family: system-ui, sans-serif; }
          #racao-print, #racao-print * { color: #000 !important; visibility: visible !important; }
          #racao-print table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          #racao-print th, #racao-print td { border: 1px solid #000; padding: 8px 10px; text-align: left; font-size: 14px; }
        }
      `}</style>
      <h1 style={{ textAlign: "center", fontSize: 22, fontWeight: 700 }}>FAZENDA SANTO ANTÔNIO</h1>
      <h2 style={{ textAlign: "center", fontSize: 18, fontWeight: 700 }}>
        CONTROLE DE RAÇÃO — DESMAME
      </h2>
      <table>
        <tbody>
          <tr>
            <th>Matriz</th>
            <td>{tag}</td>
            <th>Parto</th>
            <td>{fmtDate(l.farrowing_date)}</td>
          </tr>
          <tr>
            <th>Desmame</th>
            <td>{fmtDate(card.date)}</td>
            <th>Leitões</th>
            <td>{piglets(l)}</td>
          </tr>
        </tbody>
      </table>
      <table>
        <thead>
          <tr>
            <th>Ração</th>
            <th>Começa em</th>
          </tr>
        </thead>
        <tbody>
          {(card.timeline ?? []).map((s) => (
            <tr key={s.name}>
              <td>{s.name}</td>
              <td>{s.date ? fmtDate(s.date) : "Depois da Ração 6 (sem data fixa)"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {notes && <p style={{ marginTop: 12, fontSize: 14 }}>Observações: {notes}</p>}
      <p style={{ marginTop: 12, fontSize: 12 }}>
        Datas calculadas pela sequência de referência da granja a partir da data do desmame.
      </p>
    </div>
  );
}

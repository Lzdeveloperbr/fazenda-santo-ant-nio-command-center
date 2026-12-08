import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ChevronDown, Copy, Skull, Trash2 } from "lucide-react";
import { Field, FormDialog, SubmitRow, selectCls } from "@/components/farm/FormDialog";
import { OUTCOME_MESSAGE, useOfflineSave, usePendingQueue } from "@/components/farm/OfflineSync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/lib/access";
import { friendlyError, isMissingSchema } from "@/lib/errors";
import {
  addDaysISO,
  deathsClient,
  fmtDate,
  litterEventsQuery,
  littersQuery,
  pigletDeathsQuery,
  profilesQuery,
  todayISO,
} from "@/lib/farm";
import { MORTALITY_CAUSES } from "@/lib/farm/maternity";
import { deathsBetween, generalDeathError } from "@/lib/farm/mortality";

/** Mensagem para colar no chat do Lovable quando a tabela nova ainda não existe no banco. */
export const DEATHS_MIGRATION_PROMPT =
  "Aplique a migration drizzle/migrations/0036_mortes_no_geral.sql (ela cria a tabela nova piglet_deaths e atualiza as funções do desmame e do bot do WhatsApp; não altere nem apague nada que já existe).";

function copy(text: string) {
  void navigator.clipboard.writeText(text).then(
    () => toast.success("Mensagem copiada."),
    () => toast.error("Não deu para copiar. Segure o dedo na mensagem e copie."),
  );
}

/** Aviso com a mensagem pronta para atualizar o banco. */
export function DeathsMigrationNotice() {
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <p className="font-semibold">Falta atualizar o banco de dados para lançar morte no geral.</p>
      <p>No Lovable, cole esta mensagem no chat:</p>
      <p className="whitespace-pre-wrap rounded bg-background p-2 text-xs">
        {DEATHS_MIGRATION_PROMPT}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => copy(DEATHS_MIGRATION_PROMPT)}
      >
        <Copy className="mr-1 h-4 w-4" />
        Copiar mensagem
      </Button>
    </div>
  );
}

const ddmm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

/**
 * "Registrar morte": quantos leitões morreram, o dia e o motivo, sem escolher porca.
 * Funciona sem internet (fica no aparelho e é enviado depois).
 */
export function RegisterGeneralDeath({ trigger }: { trigger?: ReactNode }) {
  const save = useOfflineSave();
  const perms = usePermissions();
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  if (perms && !perms.canWrite) return null;
  return (
    <FormDialog
      title="Morte de leitão"
      trigger={
        trigger ?? (
          <Button variant="destructive" className="h-12 w-full text-base">
            <Skull className="mr-2 h-5 w-5" />
            Registrar morte
          </Button>
        )
      }
    >
      {(close) =>
        missing ? (
          <DeathsMigrationNotice />
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const today = todayISO();
              const row = {
                quantity: Number(f.get("quantity")),
                death_date: String(f.get("date") ?? ""),
                cause: String(f.get("cause") ?? "").trim() || null,
                notes: String(f.get("notes") ?? "").trim() || null,
              };
              const err = generalDeathError({ ...row, date: row.death_date }, today);
              if (err) {
                toast.error(err);
                return;
              }
              setBusy(true);
              const out = await save(
                "piglet_deaths",
                row,
                `${row.quantity} morte(s) de leitão no geral · ${ddmm(row.death_date)}`,
              );
              setBusy(false);
              if (out.state === "erro") {
                if (isMissingSchema({ message: out.message })) setMissing(true);
                else toast.error(friendlyError(out));
                return;
              }
              if (out.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
              else
                toast.success(
                  `${row.quantity} ${row.quantity === 1 ? "morte lançada" : "mortes lançadas"} no geral.`,
                );
              close();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantos morreram">
                <Input
                  name="quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={200}
                  step={1}
                  defaultValue={1}
                  required
                  autoFocus
                  className="h-14 text-2xl"
                />
              </Field>
              <Field label="Dia">
                <Input
                  name="date"
                  type="date"
                  defaultValue={todayISO()}
                  max={todayISO()}
                  required
                  className="h-14"
                />
              </Field>
            </div>
            <Field label="Motivo (opcional)">
              <select name="cause" className={selectCls} defaultValue="">
                <option value="">Não informado</option>
                {MORTALITY_CAUSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Observação (opcional)">
              <Input name="notes" maxLength={500} className="h-11" />
            </Field>
            <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">
              Não precisa escolher a porca. A morte entra no total da granja. No desmame, conte os
              leitões de cada porca e lance quantos saíram de verdade.
            </p>
            <SubmitRow busy={busy} label="Registrar morte" />
          </form>
        )
      }
    </FormDialog>
  );
}

/** Maternidade: mortes de hoje, da semana e do mês, botão de lançar e os últimos lançamentos. */
export function GeneralDeathsPanel() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const general = useQuery(pigletDeathsQuery);
  const events = useQuery(litterEventsQuery);
  const litters = useQuery(littersQuery);
  const profiles = useQuery(profilesQuery);
  const pending = usePendingQueue("piglet_deaths");
  const [open, setOpen] = useState(false);
  const missing = general.isError && isMissingSchema(general.error as { message?: unknown });
  const today = todayISO();
  const rows = general.data ?? [];
  // Cadastros arquivados (leitegada errada/duplicada) ficam fora da conta, como na ficha de mortalidade.
  const cancelled = new Set(
    (litters.data ?? []).filter((l) => l.status === "cancelada").map((l) => l.id),
  );
  const ev = (events.data ?? []).filter((e) => !cancelled.has(e.litter_id));
  const count = (from: string) => deathsBetween(ev, rows, from, today).total;
  const nameOf = (id: string | null) =>
    (id && profiles.data?.find((p) => p.id === id)?.display_name) || null;

  async function remove(id: string, label: string) {
    if (!confirm(`Apagar o lançamento "${label}"? Use só para corrigir um lançamento errado.`))
      return;
    const { data, error } = await deathsClient
      .from("piglet_deaths")
      .delete()
      .eq("id", id)
      .select("id");
    if (error || !data?.length) {
      toast.error(error ? friendlyError(error) : "Seu perfil não pode apagar lançamentos.");
      return;
    }
    toast.success("Lançamento apagado.");
    await qc.invalidateQueries({ queryKey: ["piglet_deaths"] });
  }

  return (
    <section className="panel space-y-3 p-4" aria-label="Mortes de leitões">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Skull className="h-5 w-5 text-destructive" />
            Mortes de leitões
          </h2>
          <p className="text-xs text-muted-foreground">Lance no geral, sem escolher a porca.</p>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ["Hoje", count(today)],
            ["7 dias", count(addDaysISO(today, -6))],
            ["Este mês", count(`${today.slice(0, 7)}-01`)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-muted/50 p-2">
            <dt className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted-foreground">
              {k}
            </dt>
            <dd className="font-mono text-2xl font-bold text-destructive">{v}</dd>
          </div>
        ))}
      </dl>
      {missing ? <DeathsMigrationNotice /> : <RegisterGeneralDeath />}
      {pending.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {pending.map((o) => (
            <li key={o.id}>
              {o.status === "erro" ? "⚠️" : "⏳"} {o.label} ·{" "}
              {o.status === "erro" ? `recusado: ${friendlyError(o.error)}` : "aguardando internet"}
            </li>
          ))}
        </ul>
      )}
      {general.isError && !missing && (
        <p className="rounded-lg bg-amber-500/10 p-2 text-sm">
          {friendlyError(general.error, "Não deu para carregar as mortes lançadas no geral.")}
        </p>
      )}
      {rows.length > 0 && (
        <div>
          <button
            type="button"
            className="flex w-full items-center justify-between py-1 text-sm font-semibold"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            Últimos lançamentos no geral
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <ul className="mt-1 divide-y rounded-xl border">
              {rows.slice(0, 15).map((r) => {
                const label = `${r.quantity} em ${fmtDate(r.death_date)}`;
                const who = nameOf(r.created_by);
                return (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p>
                        <span className="font-mono text-xs text-muted-foreground">
                          {fmtDate(r.death_date)}
                        </span>{" "}
                        · <b>{r.quantity}</b> {r.quantity === 1 ? "leitão" : "leitões"}
                        {r.cause ? ` · ${r.cause}` : ""}
                      </p>
                      {(r.notes || who) && (
                        <p className="truncate text-xs text-muted-foreground">
                          {[r.notes, who && `Lançado por ${who}`].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    {perms?.canDelete && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Apagar ${label}`}
                        onClick={() => void remove(r.id, label)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      <p className="text-[0.7rem] leading-5 text-muted-foreground">
        As mortes lançadas no geral não saem da conta de cada porca. No desmame, lance quantos
        leitões saíram: a diferença fica como perda daquela leitegada.
      </p>
    </section>
  );
}

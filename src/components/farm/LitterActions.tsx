import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  changedLitters,
  COUNT_CHANGED,
  pensQuery,
  activePigletsQuery,
  closeWeaningTask,
  recordWeaningGap,
  todayISO,
  type Litter,
} from "@/lib/farm";
import {
  usePigletSelect,
  useSendBeforeWeaning,
  WAITING_LITTER,
} from "@/components/farm/usePendingHealth";
import { litterEventError } from "@/lib/farm/reproduction";
import { FormDialog, SubmitRow, Field, selectCls } from "@/components/farm/FormDialog";
import { MORTALITY_CAUSES, weaningSexError } from "@/lib/farm/maternity";
import { OUTCOME_MESSAGE, useOfflineSave } from "@/components/farm/OfflineSync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/errors";

/** Botões de manejo da leitegada (morte, adoção, transferência, pesagem, observação, desmame). */
export const ACTIONS = [
  // A morte do dia a dia é lançada no geral (sem porca); aqui fica a morte ligada a esta porca.
  { type: "morte", label: "Morte nesta porca", qty: true, value: false, confirm: true },
  {
    type: "transferencia_entrada",
    label: "Adoção (recebeu)",
    qty: true,
    value: false,
    confirm: true,
  },
  {
    type: "transferencia_saida",
    label: "Deu leitões",
    qty: true,
    value: false,
    confirm: true,
  },
  { type: "pesagem", label: "Pesagem média", qty: false, value: true, confirm: false },
  { type: "desmame", label: "Desmame", qty: true, value: false, confirm: true },
  { type: "observacao", label: "Observação", qty: false, value: false, confirm: false },
] as const;

export function EventAction({
  a,
  l,
  tag,
  live,
  onDone,
}: {
  a: (typeof ACTIONS)[number];
  l: Litter;
  tag: string;
  live: number;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const saveOffline = useOfflineSave();
  const qc = useQueryClient();
  const sendBeforeWeaning = useSendBeforeWeaning();
  return (
    <FormDialog
      title={`${a.label} · ${tag}`}
      trigger={
        <Button size="sm" variant={a.type === "morte" ? "destructive" : "outline"} className="h-10">
          {a.label}
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const qty = Number(f.get("qty") || 0);
            const value = a.value ? Number(f.get("value")) : null;
            // Peso do leitão morto ou peso médio do desmame (aceita vírgula); texto inválido é barrado.
            const kgRaw = String(f.get("weight_kg") ?? "").trim();
            const weightKg = kgRaw === "" ? null : Number(kgRaw.replace(",", "."));
            const ruleError = litterEventError({
              eventType: a.type,
              quantity: qty,
              live,
              value,
              weightKg,
            });
            if (ruleError) {
              toast.error(ruleError);
              return;
            }
            const lost =
              a.type === "desmame" && qty < live
                ? ` A conta da porca tinha ${live}: ${live - qty} ${live - qty === 1 ? "fica" : "ficam"} como perda desta leitegada.`
                : "";
            if (
              a.confirm &&
              !confirm(`Confirmar "${a.label}": ${qty} leitão(ões) na matriz ${tag}?${lost}`)
            )
              return;
            const opt = (k: string) => {
              const v = String(f.get(k) ?? "").trim();
              return v === "" ? null : v;
            };
            const num = (k: string) => {
              const v = opt(k);
              return v === null ? null : Number(v.replace(",", "."));
            };
            const details =
              a.type === "morte"
                ? {
                    cause: opt("cause"),
                    weight_kg: num("weight_kg"),
                    responsible: opt("responsible"),
                    piglet_id: opt("piglet_id"),
                  }
                : a.type === "desmame"
                  ? {
                      males: num("males"),
                      females: num("females"),
                      weight_kg: num("weight_kg"),
                      destination: opt("destination"),
                      destination_pen_id: opt("destination_pen_id"),
                      responsible: opt("responsible"),
                    }
                  : a.qty
                    ? { responsible: opt("responsible") }
                    : {};
            if (a.type === "morte" && !details.cause) {
              toast.error("Informe o motivo observado.");
              return;
            }
            if (a.type === "desmame") {
              const sexErr = weaningSexError(qty, num("males"), num("females"));
              if (sexErr) {
                toast.error(sexErr);
                return;
              }
            }
            const row: Record<string, unknown> & { event_type: string; litter_id: string } = {
              litter_id: l.id,
              event_type: a.type,
              quantity: qty,
              value,
              note: String(f.get("note") || "") || null,
              event_date: String(f.get("date")),
              ...details,
            };
            setBusy(true);
            if (a.type === "desmame") {
              // Desmame encerra a leitegada e muda a matriz: exige confirmação do servidor na hora.
              if (!navigator.onLine) {
                setBusy(false);
                toast.error("O desmame precisa de conexão com a internet para ser confirmado.");
                return;
              }
              if (!(await sendBeforeWeaning([l.id], [l.sow_id]))) {
                setBusy(false);
                toast.error(WAITING_LITTER);
                return;
              }
              let changed;
              try {
                changed = await changedLitters(qc, [{ id: l.id, live }]);
              } catch (err) {
                setBusy(false);
                toast.error(friendlyError(err));
                return;
              }
              if (changed.length) {
                setBusy(false);
                toast.error(`${COUNT_CHANGED} Abra o desmame de novo e confira.`);
                close();
                return;
              }
              // Saíram menos que a conta: lança antes a diferença na leitegada ("Faltaram no
              // desmame"), para o desmame fechar a conta.
              const gapError = await recordWeaningGap({
                litterId: l.id,
                registered: live,
                weaned: qty,
                date: String(f.get("date")),
                responsible: opt("responsible"),
              });
              if (gapError) {
                setBusy(false);
                toast.error(friendlyError(gapError));
                return;
              }
              const { error } = await supabase.from("litter_events").insert(row as never);
              if (!error)
                await supabase
                  .from("sows")
                  .update({ status: "vazia" })
                  .eq("id", l.sow_id)
                  .eq("status", "lactante");
              setBusy(false);
              if (error) {
                toast.error(
                  qty < live
                    ? `${friendlyError(error)} A diferença (${live - qty}) já ficou lançada; abra o desmame de novo.`
                    : friendlyError(error),
                );
                if (qty < live) onDone();
                return;
              }
              await closeWeaningTask(l.id);
              void qc.invalidateQueries({ queryKey: ["tasks"] });
              toast.success("Desmame salvo no servidor.");
              onDone();
              close();
              return;
            }
            const outcome = await saveOffline(
              "litter_events",
              row,
              `${a.label} · ${tag} · ${String(f.get("date")).split("-").reverse().join("/")}`,
            );
            setBusy(false);
            if (outcome.state === "erro") {
              toast.error(friendlyError(outcome));
              return;
            }
            if (outcome.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
            else toast.success(OUTCOME_MESSAGE.salvo);
            onDone();
            close();
          }}
        >
          <Field label="Data">
            <Input
              name="date"
              type="date"
              defaultValue={todayISO()}
              min={l.farrowing_date}
              max={todayISO()}
              required
              className="h-11"
            />
          </Field>
          {a.qty && (
            <Field label={a.type === "desmame" ? "Leitões que saíram" : "Quantidade de leitões"}>
              <Input
                name="qty"
                type="number"
                min={1}
                max={a.type === "desmame" ? live : undefined}
                step={1}
                inputMode="numeric"
                defaultValue={a.type === "desmame" ? live : undefined}
                required
                className="h-11"
              />
            </Field>
          )}
          {a.type === "transferencia_entrada" && (
            <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">
              Leitões que vieram de fora ou de porca sem leitegada no sistema. Se vieram de outra
              porca da maternidade, use "Receber de outra porca": ela tira de lá e põe aqui juntas.
            </p>
          )}
          {a.type === "desmame" && (
            <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">
              O desmame encerra a leitegada. Conte os leitões que estão saindo: a conta da porca tem{" "}
              {live}. Se saírem menos (mortes lançadas no geral), a diferença fica lançada nesta
              leitegada como "Faltaram no desmame" e não é contada de novo no total de mortes.
            </p>
          )}
          {a.type === "morte" && <MortalityFields litterId={l.id} />}
          {a.type === "desmame" && <WeaningFields />}
          {a.qty && a.type !== "morte" && a.type !== "desmame" && (
            <Field label="Responsável">
              <Input name="responsible" className="h-11" />
            </Field>
          )}
          {a.value && (
            <Field label="Peso médio (kg)">
              <Input
                name="value"
                type="number"
                step="0.01"
                min={0.01}
                inputMode="decimal"
                required
                className="h-11"
              />
            </Field>
          )}
          <Field label="Observação">
            <Textarea name="note" rows={2} required={a.type === "observacao"} />
          </Field>
          <SubmitRow busy={busy} label="Confirmar" />
        </form>
      )}
    </FormDialog>
  );
}

function MortalityFields({ litterId }: { litterId: string }) {
  const piglets = useQuery({ ...activePigletsQuery, select: usePigletSelect() });
  const alive = (piglets.data ?? []).filter(
    (p) => p.litter_id === litterId && (p.status ?? "ativo") === "ativo",
  );
  return (
    <>
      <Field label="Motivo observado *">
        <select name="cause" className={selectCls} required defaultValue="">
          <option value="" disabled>
            Selecione…
          </option>
          {MORTALITY_CAUSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Field>
      <p className="-mt-2 text-xs text-muted-foreground">
        É o que a equipe observou, não um diagnóstico. Suspeita de doença deve ser avaliada pelo
        veterinário.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Peso (kg)">
          <Input name="weight_kg" inputMode="decimal" placeholder="Se pesado" className="h-11" />
        </Field>
        <Field label="Responsável">
          <Input name="responsible" className="h-11" />
        </Field>
      </div>
      {alive.length > 0 && (
        <Field label="Leitão identificado (opcional)">
          <select name="piglet_id" className={selectCls} defaultValue="">
            <option value="">Não identificado</option>
            {alive.map((p) => (
              <option key={p.id} value={p.id}>
                Nº {p.piglet_number} · marca {p.australian_number}
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  );
}

function WeaningFields() {
  const pens = useQuery(pensQuery);
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Machos">
          <Input name="males" type="number" min={0} inputMode="numeric" className="h-11" />
        </Field>
        <Field label="Fêmeas">
          <Input name="females" type="number" min={0} inputMode="numeric" className="h-11" />
        </Field>
        <Field label="Peso médio (kg)">
          <Input name="weight_kg" inputMode="decimal" className="h-11" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Destino">
          <select name="destination" className={selectCls} defaultValue="">
            <option value="">Não informado</option>
            {["Creche da granja", "Venda", "Outra granja", "Outro"].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Baia de destino">
          <select name="destination_pen_id" className={selectCls} defaultValue="">
            <option value="">Não informada</option>
            {(pens.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.sector}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Responsável">
        <Input name="responsible" className="h-11" />
      </Field>
    </>
  );
}

export function AdoptionAction({
  l,
  tag,
  live,
  others,
  onDone,
}: {
  l: Litter;
  tag: string;
  live: number;
  others: { id: string; label: string }[];
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  if (others.length === 0 || live <= 0) return null;
  return (
    <FormDialog
      title={`Adoção para outra matriz · ${tag}`}
      trigger={
        <Button size="sm" variant="outline" className="h-10">
          Adoção entre matrizes
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const qty = Number(f.get("qty") || 0);
            if (!Number.isInteger(qty) || qty < 1 || qty > live) {
              toast.error(`Informe de 1 a ${live} leitões.`);
              return;
            }
            setBusy(true);
            const { error } = await supabase.rpc("transfer_piglets", {
              p_from: l.id,
              p_to: String(f.get("to")),
              p_quantity: qty,
              p_date: String(f.get("date")),
              p_reason: String(f.get("reason") || ""),
              p_responsible: String(f.get("responsible") || ""),
            });
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            toast.success("Adoção registrada nas duas leitegadas.");
            onDone();
            close();
          }}
        >
          <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">
            Registra a saída desta leitegada e a entrada na receptora numa única operação: se uma
            falhar, nenhuma é gravada.
          </p>
          <Field label="Matriz receptora *">
            <select name="to" className={selectCls} required defaultValue="">
              <option value="" disabled>
                Selecione…
              </option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Quantidade (máx. ${live})`}>
              <Input name="qty" type="number" min={1} max={live} required className="h-11" />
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
          </div>
          <Field label="Motivo">
            <Input name="reason" placeholder="Ex.: equalização de leitegada" className="h-11" />
          </Field>
          <Field label="Responsável">
            <Input name="responsible" className="h-11" />
          </Field>
          <SubmitRow busy={busy} label="Registrar adoção" />
        </form>
      )}
    </FormDialog>
  );
}

/** Receber leitões de outra porca (adoção para esta leitegada), numa única operação. */
export function AdoptFromAction({
  l,
  tag,
  donors,
  onDone,
}: {
  l: Litter;
  tag: string;
  donors: { id: string; label: string; live: number }[];
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState("");
  const max = donors.find((d) => d.id === from)?.live ?? 0;
  if (!donors.length) return null;
  return (
    <FormDialog
      title={`Receber leitões de outra porca · ${tag}`}
      trigger={
        <Button size="sm" variant="outline" className="h-10">
          Receber de outra porca
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const qty = Number(f.get("qty") || 0);
            if (!from) {
              toast.error("Escolha de qual porca vieram os leitões.");
              return;
            }
            if (!Number.isInteger(qty) || qty < 1 || qty > max) {
              toast.error(`Informe de 1 a ${max} leitões.`);
              return;
            }
            setBusy(true);
            const { error } = await supabase.rpc("transfer_piglets", {
              p_from: from,
              p_to: l.id,
              p_quantity: qty,
              p_date: String(f.get("date")),
              p_reason: String(f.get("reason") || ""),
              p_responsible: String(f.get("responsible") || ""),
            });
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            toast.success(`Adoção registrada: ${qty} leitão(ões) para a ${tag}.`);
            onDone();
            close();
          }}
        >
          <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">
            Tira os leitões da leitegada de origem e coloca nesta, numa única operação.
          </p>
          <Field label="Vieram da porca *">
            <select
              className={selectCls}
              required
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            >
              <option value="" disabled>
                Selecione…
              </option>
              {donors.map((d) => (
                <option key={d.id} value={d.id} disabled={d.live < 1}>
                  {d.label} ({d.live} vivos)
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={max ? `Quantidade (máx. ${max})` : "Quantidade"}>
              <Input
                name="qty"
                type="number"
                min={1}
                max={max || undefined}
                required
                inputMode="numeric"
                className="h-11"
              />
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
          </div>
          <Field label="Motivo">
            <Input name="reason" placeholder="Ex.: equalização de leitegada" className="h-11" />
          </Field>
          <Field label="Responsável">
            <Input name="responsible" className="h-11" />
          </Field>
          <SubmitRow busy={busy} label="Registrar adoção" />
        </form>
      )}
    </FormDialog>
  );
}

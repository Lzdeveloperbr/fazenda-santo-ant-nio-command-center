import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PackageCheck } from "lucide-react";
import { Field, FormDialog, SubmitRow, selectCls } from "@/components/farm/FormDialog";
import { useOfflineSave } from "@/components/farm/OfflineSync";
import { useSendBeforeWeaning, WAITING_LITTER } from "@/components/farm/usePendingHealth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import {
  changedLitters,
  closeWeaningTask,
  COUNT_CHANGED,
  fmtDate,
  livePiglets,
  pensQuery,
  recordWeaningGap,
  todayISO,
} from "@/lib/farm";
import { nextWeekday } from "@/lib/farm/weaning-day";

type Lit = { id: string; sow_id: string; farrowing_date: string; status: string } & Parameters<
  typeof livePiglets
>[0];

/**
 * "Desmamar todas": registra o desmame das porcas da quinta de uma vez. Cada desmame é um
 * evento da leitegada (o banco fecha a leitegada), com o número de leitões que saiu de cada
 * porca (vem a conta da porca; corrige quando morreu leitão lançado no geral: a diferença entra
 * antes como "Faltaram no desmame"). Peso e sexo por leitegada ficam para quem quiser lançar um
 * a um.
 */
export function BulkWeaning({
  litters,
  tag,
  title = "Desmamar as porcas da quinta",
  button = "Desmamar todas",
  intro,
}: {
  title?: string;
  button?: string;
  intro?: string;
  litters: { litter: Lit; age: number }[];
  tag: (sowId: string) => string;
}) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const pens = useQuery({ ...pensQuery, retry: false });
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [counts, setCounts] = useState<Record<string, string>>({});
  const saveOffline = useOfflineSave();
  const sendBeforeWeaning = useSendBeforeWeaning();
  if (!perms?.canWrite || !litters.length) return null;
  const chosen = litters.filter((x) => !skip.has(x.litter.id) && livePiglets(x.litter) > 0);
  // Quantos saíram de cada porca: vazio = a conta da porca.
  const outOf = (l: Lit) => {
    const v = (counts[l.id] ?? "").trim();
    return v === "" ? livePiglets(l) : Number(v);
  };

  async function save(f: FormData, close: () => void) {
    const date = String(f.get("date") ?? "");
    const bad = chosen.find((x) => date < x.litter.farrowing_date);
    if (!date || date > todayISO() || bad) {
      toast.error(bad ? `A data é antes do parto da ${tag(bad.litter.sow_id)}.` : "Data inválida.");
      return;
    }
    if (!chosen.length) {
      toast.error("Marque pelo menos uma porca.");
      return;
    }
    const wrong = chosen.find(({ litter }) => {
      const n = outOf(litter);
      return !Number.isInteger(n) || n < 1 || n > livePiglets(litter);
    });
    if (wrong) {
      toast.error(
        `Na ${tag(wrong.litter.sow_id)}: de 1 a ${livePiglets(wrong.litter)} leitões (a conta da porca).`,
      );
      return;
    }
    if (!navigator.onLine) {
      toast.error("O desmame precisa de internet para ser confirmado.");
      return;
    }
    const opt = (k: string) => String(f.get(k) ?? "").trim() || null;
    setBusy(true);
    const done: string[] = [];
    const statusLater: string[] = [];
    const statusFailed: string[] = [];
    let fail: string | null = null;
    const ready = await sendBeforeWeaning(
      chosen.map((x) => x.litter.id),
      chosen.map((x) => x.litter.sow_id),
    );
    if (!ready) {
      setBusy(false);
      toast.error(WAITING_LITTER);
      return;
    }
    try {
      const changed = await changedLitters(
        qc,
        chosen.map((x) => ({ id: x.litter.id, live: livePiglets(x.litter) })),
      );
      if (changed.length) {
        const who = chosen.filter((x) => changed.some((c) => c.id === x.litter.id));
        setBusy(false);
        toast.error(`${COUNT_CHANGED} Confira ${who.map((x) => tag(x.litter.sow_id)).join(", ")}.`);
        return;
      }
    } catch (e) {
      setBusy(false);
      toast.error(friendlyError(e));
      return;
    }
    // No histórico, "de quinta" só quando a data é mesmo uma quinta.
    const kind = nextWeekday(date) === date ? "Desmame de quinta" : "Desmame";
    // Uma por vez: se uma falhar, as anteriores ficam gravadas e a tela diz qual parou.
    for (const { litter } of chosen) {
      const n = outOf(litter);
      const live = livePiglets(litter);
      // Saíram menos que a conta: a diferença entra antes na leitegada ("Faltaram no desmame").
      const gapError = await recordWeaningGap({
        litterId: litter.id,
        registered: live,
        weaned: n,
        date,
        responsible: opt("responsible"),
      });
      if (gapError) {
        fail = `${tag(litter.sow_id)}: ${friendlyError(gapError)}`;
        break;
      }
      const { error } = await supabase.from("litter_events").insert({
        litter_id: litter.id,
        event_type: "desmame",
        quantity: n,
        event_date: date,
        destination: opt("destination"),
        destination_pen_id: opt("destination_pen_id"),
        responsible: opt("responsible"),
        note:
          n < live
            ? `${kind} (lançamento em lote). Conta da porca: ${live}; saíram ${n}.`
            : `${kind} (lançamento em lote).`,
      } as never);
      if (error) {
        fail = `${tag(litter.sow_id)}: ${friendlyError(error)}${n < live ? ` A diferença (${live - n}) já ficou lançada; desmame essa porca de novo.` : ""}`;
        break;
      }
      // A porca fica vazia só se ainda estiver lactante (não desfaz cobertura já registrada).
      // Se a internet cair aqui, o ajuste fica guardado no aparelho e vai sozinho depois.
      const st = await saveOffline(
        "sows",
        { status: "vazia" },
        `Matriz ${tag(litter.sow_id)} vazia após o desmame`,
        "update",
        litter.sow_id,
        { refresh: false, onlyIf: { status: "lactante" } },
      );
      if (st.state === "na_fila") statusLater.push(tag(litter.sow_id));
      else if (st.state === "erro") statusFailed.push(`${tag(litter.sow_id)} (${st.message})`);
      await closeWeaningTask(litter.id);
      done.push(tag(litter.sow_id));
    }
    setBusy(false);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["litters"] }),
      qc.invalidateQueries({ queryKey: ["litter_events"] }),
      qc.invalidateQueries({ queryKey: ["sows"] }),
      qc.invalidateQueries({ queryKey: ["tasks"] }),
    ]);
    if (done.length) toast.success(`Desmame salvo: ${done.join(", ")}.`);
    if (statusLater.length)
      toast.warning(
        `A situação de ${statusLater.join(", ")} passa para "vazia" sozinha quando a internet melhorar.`,
      );
    if (statusFailed.length)
      toast.error(
        `Desmame salvo, mas a situação não mudou para "vazia": ${statusFailed.join("; ")}.`,
      );
    if (fail) {
      toast.error(`Parou em ${fail}`);
      return;
    }
    setSkip(new Set());
    setCounts({});
    close();
  }

  const total = chosen.reduce((a, x) => a + (outOf(x.litter) || 0), 0);
  return (
    <FormDialog
      title={title}
      trigger={
        <Button className="mt-3 h-11 w-full">
          <PackageCheck className="mr-2 h-4 w-4" />
          {button} ({litters.length})
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save(new FormData(e.currentTarget), close);
          }}
        >
          <p className="text-sm text-muted-foreground">
            {intro ??
              "Confira quantos leitões saíram de cada porca: já vem a conta da porca; diminua se morreu leitão lançado no geral. Desmarque quem não saiu hoje. A porca fica vazia. Peso e machos/fêmeas podem ser lançados na ficha de cada porca."}
          </p>
          <Field label="Data do desmame">
            <Input
              name="date"
              type="date"
              defaultValue={todayISO()}
              max={todayISO()}
              required
              className="h-11"
            />
          </Field>
          <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
            {litters.map(({ litter, age }) => {
              const live = livePiglets(litter);
              const on = live > 0 && !skip.has(litter.id);
              return (
                <li key={litter.id} className="flex items-center gap-2 px-3 py-2">
                  <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0"
                      disabled={live <= 0}
                      checked={on}
                      onChange={(e) => {
                        const n = new Set(skip);
                        if (e.target.checked) n.delete(litter.id);
                        else n.add(litter.id);
                        setSkip(n);
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block font-mono font-bold">{tag(litter.sow_id)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {live} na conta · {age} dias · parto {fmtDate(litter.farrowing_date)}
                      </span>
                    </span>
                  </label>
                  <label className="flex shrink-0 flex-col items-center text-[0.68rem] text-muted-foreground">
                    Saíram
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={live || undefined}
                      step={1}
                      disabled={!on}
                      value={counts[litter.id] ?? (live > 0 ? String(live) : "")}
                      onChange={(e) => setCounts({ ...counts, [litter.id]: e.target.value })}
                      aria-label={`Leitões que saíram da ${tag(litter.sow_id)}`}
                      className="h-10 w-16 text-center text-base"
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Destino">
              <select name="destination" className={selectCls} defaultValue="Creche da granja">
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
          <SubmitRow busy={busy} label={`Desmamar ${chosen.length} porca(s) · ${total} leitões`} />
        </form>
      )}
    </FormDialog>
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PackageCheck } from "lucide-react";
import { Field, FormDialog, SubmitRow, selectCls } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import { fmtDate, livePiglets, pensQuery, todayISO } from "@/lib/farm";

type Lit = { id: string; sow_id: string; farrowing_date: string; status: string } & Parameters<
  typeof livePiglets
>[0];

/**
 * "Desmamar todas": registra o desmame das porcas da quinta de uma vez. Cada desmame é um
 * evento da leitegada (o banco fecha a leitegada), com todos os leitões vivos, como no
 * desmame individual. Peso e sexo por leitegada ficam para quem quiser lançar um a um.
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
  if (!perms?.canWrite || !litters.length) return null;
  const chosen = litters.filter((x) => !skip.has(x.litter.id) && livePiglets(x.litter) > 0);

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
    if (!navigator.onLine) {
      toast.error("O desmame precisa de internet para ser confirmado.");
      return;
    }
    const opt = (k: string) => String(f.get(k) ?? "").trim() || null;
    setBusy(true);
    const done: string[] = [];
    let fail: string | null = null;
    // Uma por vez: se uma falhar, as anteriores ficam gravadas e a tela diz qual parou.
    for (const { litter } of chosen) {
      const { error } = await supabase.from("litter_events").insert({
        litter_id: litter.id,
        event_type: "desmame",
        quantity: livePiglets(litter),
        event_date: date,
        destination: opt("destination"),
        destination_pen_id: opt("destination_pen_id"),
        responsible: opt("responsible"),
        note: "Desmame de quinta (lançamento em lote).",
      } as never);
      if (error) {
        fail = `${tag(litter.sow_id)}: ${friendlyError(error)}`;
        break;
      }
      await supabase
        .from("sows")
        .update({ status: "vazia" })
        .eq("id", litter.sow_id)
        .eq("status", "lactante"); // não desfaz cobertura já registrada
      done.push(tag(litter.sow_id));
    }
    setBusy(false);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["litters"] }),
      qc.invalidateQueries({ queryKey: ["litter_events"] }),
      qc.invalidateQueries({ queryKey: ["sows"] }),
    ]);
    if (done.length) toast.success(`Desmame salvo: ${done.join(", ")}.`);
    if (fail) {
      toast.error(`Parou em ${fail}`);
      return;
    }
    setSkip(new Set());
    close();
  }

  const total = chosen.reduce((a, x) => a + livePiglets(x.litter), 0);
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
              "Registra o desmame com todos os leitões vivos de cada leitegada e libera a porca (vazia). Desmarque quem não saiu hoje. Peso e machos/fêmeas podem ser lançados na ficha de cada porca."}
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
              return (
                <li key={litter.id}>
                  <label className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      disabled={live <= 0}
                      checked={live > 0 && !skip.has(litter.id)}
                      onChange={(e) => {
                        const n = new Set(skip);
                        if (e.target.checked) n.delete(litter.id);
                        else n.add(litter.id);
                        setSkip(n);
                      }}
                    />
                    <span className="font-mono font-bold">{tag(litter.sow_id)}</span>
                    <span className="text-muted-foreground">
                      {live} leitões · {age} dias · parto {fmtDate(litter.farrowing_date)}
                    </span>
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

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Syringe } from "lucide-react";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import {
  fmtDate,
  litterHealthQuery,
  littersQuery,
  livePiglets,
  activePigletsQuery,
  sowsQuery,
  todayISO,
} from "@/lib/farm";
import { ironDoneOn } from "@/lib/farm/litter-care";
import { hasUnmarked, pigletMark } from "@/lib/offline/pending";
import { OUTCOME_MESSAGE, useOfflineAction } from "@/components/farm/OfflineSync";
import {
  useLitterHealthSelect,
  useLitterSelect,
  usePigletSelect,
} from "@/components/farm/usePendingHealth";

/** "Já dei ferro em todos": registra o ferro de uma vez em todas as leitegadas que faltam. */
export function BulkIron({ compact }: { compact?: boolean }) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const sows = useQuery(sowsQuery);
  // Com o que está só no aparelho: ferro já dado sem internet não aparece de novo.
  const health = useQuery({ ...litterHealthQuery, select: useLitterHealthSelect(), retry: false });
  const piglets = useQuery({ ...activePigletsQuery, select: usePigletSelect(), retry: false });
  const act = useOfflineAction();
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  if (perms && !perms.canWrite) return null;
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const pending = (litters.data ?? []).filter(
    (l) =>
      l.status === "maternidade" && !ironDoneOn(l, health.data?.meds ?? [], piglets.data ?? []),
  );
  if (!pending.length) return null;
  const chosen = pending.filter((l) => !skip.has(l.id));

  async function save(product: string, date: string, close: () => void) {
    const bad = chosen.find((l) => date < l.farrowing_date);
    if (!date || date > todayISO() || bad) {
      toast.error(bad ? `A data é antes do parto da ${tag(bad.sow_id)}.` : "Data inválida.");
      return;
    }
    if (!chosen.length) {
      toast.error("Marque pelo menos uma leitegada.");
      return;
    }
    setBusy(true);
    const out = await act(
      chosen.map((l) => {
        const mark = pigletMark(l.id, "iron_date", date, `Ferro nos leitões · ${tag(l.sow_id)}`);
        return {
          record: {
            table: "medication_records",
            label: `Ferro · leitegada da ${tag(l.sow_id)}`,
            payload: {
              animal_scope: "leitegada",
              sow_id: l.sow_id,
              litter_id: l.id,
              product_name: product,
              administration_start: date,
              animals_treated: livePiglets(l),
              notes: "Ferro em todos os leitões (lançamento em lote).",
            },
          },
          marks: hasUnmarked(piglets.data, mark) ? [mark] : [],
        };
      }),
    );
    setBusy(false);
    if (out.state === "erro") {
      toast.error(out.message);
      return;
    }
    if (out.markError)
      toast.error(`Registrado, mas não marcou os leitões: ${friendlyError(out.markError)}`);
    if (out.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
    else toast.success(`Ferro registrado em ${chosen.length} leitegada(s).`);
    setSkip(new Set());
    close();
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["vaccination_records"] }),
      qc.invalidateQueries({ queryKey: ["medication_records"] }),
      qc.invalidateQueries({ queryKey: ["piglet_identifications"] }),
    ]);
  }

  return (
    <FormDialog
      title="Já dei ferro nos leitões"
      trigger={
        <Button size="sm" variant={compact ? "outline" : "default"} className="h-10">
          <Syringe className="mr-1 h-4 w-4" />
          Já dei ferro em todos ({pending.length})
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save(
              String(f.get("product") ?? "").trim() || "Ferro",
              String(f.get("date")),
              close,
            );
          }}
        >
          <p className="text-sm text-muted-foreground">
            Registra o ferro em todas as leitegadas da maternidade que ainda não têm. Desmarque
            alguma se não recebeu.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Produto">
              <Input name="product" defaultValue="Ferron" className="h-11" />
            </Field>
            <Field label="Data em que deu">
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
          <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
            {pending.map((l) => (
              <li key={l.id}>
                <label className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={!skip.has(l.id)}
                    onChange={(e) => {
                      const n = new Set(skip);
                      if (e.target.checked) n.delete(l.id);
                      else n.add(l.id);
                      setSkip(n);
                    }}
                  />
                  <span className="font-mono font-bold">{tag(l.sow_id)}</span>
                  <span className="text-muted-foreground">
                    {livePiglets(l)} leitões · parto {fmtDate(l.farrowing_date)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <SubmitRow busy={busy} label={`Registrar ferro em ${chosen.length} leitegada(s)`} />
        </form>
      )}
    </FormDialog>
  );
}

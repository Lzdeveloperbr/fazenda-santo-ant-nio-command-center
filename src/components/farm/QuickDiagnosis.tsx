import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Stethoscope } from "lucide-react";
import { Field, FormDialog, SubmitRow, selectCls } from "@/components/farm/FormDialog";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/errors";
import { fmtDate, todayISO } from "@/lib/farm";

const RESULTS = [
  ["positivo", "Prenha (positivo)"],
  ["negativo", "Vazia (negativo)"],
  ["inconclusivo", "Inconclusivo"],
] as const;
const METHODS = [
  ["ultrassom", "Ultrassonografia"],
  ["retorno_cio", "Não voltou ao cio (observação)"],
  ["veterinario", "Avaliação veterinária"],
  ["outro", "Outro método"],
] as const;

/** Diagnóstico de gestação direto do calendário (mesmo registro da tela de Gestação). */
export function QuickDiagnosis({
  breedingId,
  sowId,
  breedingDate,
  who,
}: {
  breedingId: string;
  sowId: string;
  breedingDate: string;
  who: string;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(typeof RESULTS)[number][0]>("positivo");
  return (
    <FormDialog
      title={`Diagnóstico · ${who}`}
      trigger={
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10"
          aria-label={`Registrar diagnóstico: ${who}`}
        >
          <Stethoscope className="h-3.5 w-3.5" />
          Diagnóstico
        </button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const date = String(f.get("date"));
            if (!date || date < breedingDate || date > todayISO()) {
              toast.error("Data inválida (antes da cobertura ou no futuro).");
              return;
            }
            setBusy(true);
            const { error } = await supabase.from("pregnancy_diagnoses").insert({
              breeding_id: breedingId,
              sow_id: sowId,
              diagnosis_date: date,
              result,
              method: String(f.get("method")),
              responsible: String(f.get("responsible") || "").trim() || null,
            });
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            toast.success(`Diagnóstico registrado · ${who}.`);
            await Promise.all([
              qc.invalidateQueries({ queryKey: ["breedings"] }),
              qc.invalidateQueries({ queryKey: ["sows"] }),
              qc.invalidateQueries({ queryKey: ["pregnancy_diagnoses"] }),
            ]);
            close();
          }}
        >
          <p className="text-sm text-muted-foreground">
            Cobertura em {fmtDate(breedingDate)}. Positivo confirma a gestação; negativo encerra o
            ciclo sem apagar a cobertura; inconclusivo deixa pendente.
          </p>
          <div className="grid gap-2" role="radiogroup" aria-label="Resultado">
            {RESULTS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={result === k}
                onClick={() => setResult(k)}
                className={`h-11 rounded-xl border text-sm font-semibold ${
                  result === k
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-muted/60"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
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
            <Field label="Como foi visto">
              <select name="method" className={selectCls} defaultValue="ultrassom">
                {METHODS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Responsável">
            <Input name="responsible" className="h-11" />
          </Field>
          <SubmitRow busy={busy} label="Salvar diagnóstico" />
        </form>
      )}
    </FormDialog>
  );
}

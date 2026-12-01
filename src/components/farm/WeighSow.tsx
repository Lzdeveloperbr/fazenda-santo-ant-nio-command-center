import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Scale } from "lucide-react";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { useOfflineBatch } from "@/components/farm/OfflineSync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtDate, todayISO, type Sow } from "@/lib/farm";

/** Pesar a porca (funciona sem internet: entra na fila e envia depois). */
export function WeighSow({ sow, compact }: { sow: Sow; compact?: boolean }) {
  const saveBatch = useOfflineBatch();
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>, close: () => void) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const kg = Number(String(fd.get("kg")).replace(",", "."));
    const date = String(fd.get("date"));
    if (!(kg > 20 && kg < 500)) {
      toast.error("Peso entre 20 e 500 kg.");
      return;
    }
    if (!date || date > todayISO()) {
      toast.error("Data inválida.");
      return;
    }
    setBusy(true);
    const out = await saveBatch([
      {
        kind: "upsert",
        table: "sow_weighings",
        onConflict: "sow_id,weighed_on",
        payload: { sow_id: sow.id, weighed_on: date, weight_kg: kg },
        label: `Peso da ${sow.ear_tag}: ${kg} kg`,
      },
    ]);
    setBusy(false);
    if (out.state === "erro") {
      toast.error(out.message);
      return;
    }
    toast.success(
      out.state === "salvo"
        ? `Peso da ${sow.ear_tag} atualizado.`
        : "Sem internet: guardado no aparelho. Vai ser enviado sozinho quando a internet voltar.",
    );
    close();
  }
  return (
    <FormDialog
      title={`Pesar matriz ${sow.ear_tag}`}
      trigger={
        <Button variant="outline" size="sm" className={compact ? "" : "w-full"}>
          <Scale className="mr-1 h-4 w-4" />
          Pesar
        </Button>
      }
    >
      {(close) => (
        <form className="space-y-3" onSubmit={(e) => void save(e, close)}>
          {sow.weight_kg && (
            <p className="text-sm text-muted-foreground">
              Último peso: {String(sow.weight_kg).replace(".", ",")} kg
              {sow.weight_date ? ` em ${fmtDate(sow.weight_date)}` : ""}. O anterior fica no
              histórico de alterações.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Peso (kg) *">
              <Input name="kg" inputMode="decimal" required autoFocus className="h-12 text-lg" />
            </Field>
            <Field label="Data">
              <Input
                name="date"
                type="date"
                defaultValue={todayISO()}
                max={todayISO()}
                className="h-12"
              />
            </Field>
          </div>
          <SubmitRow busy={busy} label="Salvar peso" />
        </form>
      )}
    </FormDialog>
  );
}

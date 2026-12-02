import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, CalendarCheck2, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import {
  breedingsQuery,
  fmtDate,
  healthProtocolsQuery,
  litterHealthQuery,
  littersQuery,
  pigletsQuery,
  sowsQuery,
  sowVaccinationsQuery,
  todayISO,
} from "@/lib/farm";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { BulkIron } from "@/components/farm/BulkIron";
import { autoSchedule, type AutoAction, type AutoItem } from "@/lib/farm/auto-schedule";

const TONE: Record<AutoItem["status"], string> = {
  atrasado: "bg-destructive/10 text-destructive border-destructive/30",
  hoje: "bg-primary/10 text-primary border-primary/30",
  proximo: "bg-muted text-muted-foreground border-border",
};
const LABEL: Record<AutoItem["status"], string> = {
  atrasado: "Atrasado",
  hoje: "Hoje",
  proximo: "Próximo",
};

/** Grava a aplicação com a data de hoje (um toque). */
async function markDone(a: AutoAction, today: string) {
  if (a.type === "sow_vaccine")
    return supabase.from("vaccination_records").insert({
      animal_scope: "matriz",
      sow_id: a.sowId,
      target_group: "Matriz",
      vaccine_name: a.name,
      vaccination_date: today,
      animals_planned: 1,
      animals_vaccinated: 1,
      protocol_reference: a.name,
      notes: "Marcado como feito no calendário automático.",
    });
  if (a.kind === "vacina")
    return supabase.from("vaccination_records").insert({
      animal_scope: "leitegada",
      sow_id: a.sowId,
      litter_id: a.litterId,
      target_group: "Leitegada",
      vaccine_name: a.name,
      vaccination_date: today,
      protocol_reference: a.name,
      notes: "Marcado como feito no calendário automático.",
    });
  const res = await supabase.from("medication_records").insert({
    animal_scope: "leitegada",
    sow_id: a.sowId,
    litter_id: a.litterId,
    product_name: a.name,
    administration_start: today,
    notes: "Marcado como feito no calendário automático.",
  });
  if (!res.error && a.kind === "ferro")
    await supabase
      .from("piglet_identifications")
      .update({ iron_date: today })
      .eq("litter_id", a.litterId)
      .eq("status", "ativo")
      .is("iron_date", null);
  return res;
}

export function AutoSchedule({ only }: { only?: AutoItem["href"] }) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const sows = useQuery(sowsQuery);
  const cycles = useQuery(breedingsQuery);
  const litters = useQuery(littersQuery);
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  const sowVacs = useQuery({ ...sowVaccinationsQuery, retry: false });
  const health = useQuery({ ...litterHealthQuery, retry: false });
  const piglets = useQuery({ ...pigletsQuery, retry: false });
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const [busy, setBusy] = useState<string | null>(null);
  const today = todayISO();
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const items = autoSchedule(cycles.data ?? [], litters.data ?? [], tag, today, 14, 7, {
    gestationDays: settings.data?.gestation.gestationDays ?? 114,
    weaningAgeDays: settings.data?.weaningAgeDays ?? 21,
    protocols: protos.data ?? [],
    sowVaccines: sowVacs.data ?? [],
    litterVaccines: health.data?.vacs ?? [],
    litterMeds: health.data?.meds ?? [],
    piglets: piglets.data ?? [],
  }).filter((i) => !only || i.href === only);
  const canWrite = perms ? perms.canWrite : false;

  const done = async (i: AutoItem) => {
    if (!i.action) return;
    setBusy(i.id);
    const { error } = await markDone(i.action, today);
    setBusy(null);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success(`${i.title} registrado hoje · ${i.who}.`);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["vaccination_records"] }),
      qc.invalidateQueries({ queryKey: ["medication_records"] }),
      qc.invalidateQueries({ queryKey: ["piglet_identifications"] }),
    ]);
  };

  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <CalendarCheck2 className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-bold">Próximos manejos (automático)</h2>
          <p className="text-xs text-muted-foreground">
            Calculado pela data da cobertura e do parto. Vacinas seguem o protocolo validado pelo
            veterinário; sem protocolo, datas de referência. Toque em <b>Feito</b> e pronto.
          </p>
        </div>
      </div>
      {only !== "/gestacao" && (
        <div className="mt-3 empty:hidden">
          <BulkIron compact />
        </div>
      )}
      {items.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
          Nenhum manejo nos próximos 14 dias. Registre uma cobertura ou um parto e as datas aparecem
          aqui sozinhas.
        </p>
      ) : (
        <ul className="mt-4 divide-y">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-2">
              <Link
                to={i.href}
                className="flex min-w-0 flex-1 items-center gap-3 py-3 hover:bg-muted/40"
              >
                <div className="w-16 shrink-0 text-center">
                  <p className="font-mono text-sm font-bold">{fmtDate(i.date).slice(0, 5)}</p>
                  <span
                    className={`mt-1 inline-block rounded-full border px-2 text-[10px] font-semibold ${TONE[i.status]}`}
                  >
                    {LABEL[i.status]}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{i.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {i.who} · {i.detail}
                  </p>
                </div>
                {!(i.action && i.status !== "proximo" && canWrite) && (
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
              </Link>
              {i.action && i.status !== "proximo" && canWrite && (
                <button
                  type="button"
                  onClick={() => void done(i)}
                  disabled={busy === i.id}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50"
                  aria-label={`Marcar feito: ${i.title}, ${i.who}`}
                >
                  <Check className="h-3.5 w-3.5" />
                  Feito
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

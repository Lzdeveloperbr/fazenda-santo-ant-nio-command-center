import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCheck, Settings2, Syringe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import {
  fmtDate,
  litterHealthQuery,
  littersQuery,
  livePiglets,
  sowsQuery,
  todayISO,
} from "@/lib/farm";
import {
  DEFAULT_PIGLET_VACCINE,
  getPigletVaccineConfig,
  pigletVaccineList,
  setPigletVaccineConfig,
  type PigletVaccineConfig,
} from "@/lib/farm/piglet-vaccine";

/**
 * Tela inicial: porcas com leitões de 7 a 10 dias (ou a faixa escolhida) que ainda não
 * tomaram a vacina. "Vacinei" grava a vacina na leitegada com a data de hoje.
 * Não indica produto nem dose: o nome é o que a granja usa, conforme o veterinário.
 */
export function PigletVaccineCard() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const canWrite = perms ? perms.canWrite : false;
  const litters = useQuery(littersQuery);
  const sows = useQuery(sowsQuery);
  const health = useQuery({ ...litterHealthQuery, retry: false });
  const [cfg, setCfg] = useState<PigletVaccineConfig>(DEFAULT_PIGLET_VACCINE);
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  useEffect(() => setCfg(getPigletVaccineConfig()), []);

  const today = todayISO();
  const rows = pigletVaccineList(
    litters.data ?? [],
    health.data?.vacs ?? [],
    livePiglets,
    today,
    cfg,
  );
  const due = rows.filter((r) => r.status !== "proxima");
  const next = rows.filter((r) => r.status === "proxima");
  if (!rows.length && !edit) return null;
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";

  async function vaccinate(list: typeof rows) {
    setBusy(list.length > 1 ? "todas" : list[0]!.litter.id);
    const done: string[] = [];
    let fail: string | null = null;
    for (const { litter } of list) {
      const n = livePiglets(litter);
      const { error } = await supabase.from("vaccination_records").insert({
        animal_scope: "leitegada",
        sow_id: litter.sow_id,
        litter_id: litter.id,
        target_group: "Leitegada",
        vaccine_name: cfg.name,
        vaccination_date: today,
        animals_planned: n,
        animals_vaccinated: n,
        protocol_reference: cfg.name,
        notes: `Leitões com ${cfg.from} a ${cfg.to} dias · marcado na tela inicial.`,
      });
      if (error) {
        fail = `${tag(litter.sow_id)}: ${friendlyError(error)}`;
        break;
      }
      done.push(tag(litter.sow_id));
    }
    setBusy(null);
    await qc.invalidateQueries({ queryKey: ["vaccination_records"] });
    if (done.length) toast.success(`Vacina registrada: ${done.join(", ")}.`);
    if (fail) toast.error(`Parou em ${fail}`);
  }

  const total = due.reduce((t, r) => t + livePiglets(r.litter), 0);
  return (
    <section className="rounded-2xl border border-sky-500/50 bg-sky-500/10 p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold">
          <Syringe className="h-5 w-5 text-sky-600" />
          Vacinar os leitões ({cfg.from} a {cfg.to} dias)
        </h2>
        <button
          type="button"
          onClick={() => setEdit(!edit)}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Ajustar vacina e idade"
        >
          <Settings2 className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {due.length
          ? `${due.length} porca(s) · ${total} leitões. Toque em Vacinei quando terminar.`
          : "Nenhuma leitegada na idade hoje."}{" "}
        Vacina: <b>{cfg.name}</b>
      </p>

      {edit && (
        <Config cfg={cfg} onSave={(c) => (setPigletVaccineConfig(c), setCfg(c), setEdit(false))} />
      )}

      {due.length > 0 && (
        <ul className="mt-2 divide-y divide-sky-500/20">
          {due.map((r) => (
            <li key={r.litter.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="font-mono text-lg font-bold">{tag(r.litter.sow_id)}</span>
                {r.status === "atrasada" && (
                  <span className="ml-2 rounded-full border border-destructive/40 bg-destructive/10 px-2 text-[10px] font-semibold text-destructive">
                    Atrasada
                  </span>
                )}
                <span className="block text-xs text-muted-foreground">
                  {livePiglets(r.litter)} leitões · {r.age} dias de vida · parto{" "}
                  {fmtDate(r.litter.farrowing_date)}
                </span>
              </span>
              {canWrite && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void vaccinate([r])}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50"
                  aria-label={`Vacinei os leitões da ${tag(r.litter.sow_id)}`}
                >
                  <Check className="h-3.5 w-3.5" />
                  Vacinei
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && due.length > 1 && (
        <Button
          className="mt-2 h-11 w-full"
          disabled={!!busy}
          onClick={() => {
            if (window.confirm(`Registrar "${cfg.name}" hoje nas ${due.length} leitegadas?`))
              void vaccinate(due);
          }}
        >
          <CheckCheck className="mr-2 h-4 w-4" />
          Vacinei todas ({due.length})
        </Button>
      )}
      {next.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Próximas:{" "}
          {next.map((r) => `${tag(r.litter.sow_id)} (${fmtDate(r.day).slice(0, 5)})`).join(", ")}
        </p>
      )}
    </section>
  );
}

function Config({
  cfg,
  onSave,
}: {
  cfg: PigletVaccineConfig;
  onSave: (c: PigletVaccineConfig) => void;
}) {
  const [name, setName] = useState(cfg.name);
  const [from, setFrom] = useState(String(cfg.from));
  const [to, setTo] = useState(String(cfg.to));
  return (
    <form
      className="mt-3 space-y-2 rounded-xl border bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = Number(from),
          t = Number(to);
        if (!name.trim() || !Number.isInteger(f) || !Number.isInteger(t) || f < 0 || t < f) {
          toast.error("Confira o nome e as idades (a primeira menor ou igual à segunda).");
          return;
        }
        onSave({ name: name.trim(), from: f, to: t });
      }}
    >
      <label className="block text-xs font-semibold">
        Nome da vacina (como o veterinário orientou)
        <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-10" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-semibold">
          De (dias)
          <Input
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            inputMode="numeric"
            className="mt-1 h-10"
          />
        </label>
        <label className="block text-xs font-semibold">
          Até (dias)
          <Input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            inputMode="numeric"
            className="mt-1 h-10"
          />
        </label>
      </div>
      <p className="text-[11px] text-muted-foreground">Vale para este aparelho.</p>
      <Button type="submit" className="h-10 w-full">
        Salvar
      </Button>
    </form>
  );
}

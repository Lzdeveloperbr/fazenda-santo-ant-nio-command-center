import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCheck, Settings2, Syringe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePermissions } from "@/lib/access";
import {
  fmtDate,
  healthProtocolsQuery,
  litterHealthQuery,
  littersQuery,
  livePiglets,
  sowsQuery,
  todayISO,
} from "@/lib/farm";
import { addDays } from "@/lib/farm/gestation";
import {
  DEFAULT_PIGLET_VACCINE,
  getPigletVaccineConfig,
  pigletVaccineList,
  setPigletVaccineConfig,
  type PigletVaccineConfig,
} from "@/lib/farm/piglet-vaccine";
import { canRecordScheduledAction } from "@/lib/farm/schedule-safety";
import { doseNotes, useDosePlanner } from "@/components/farm/NextDose";
import { OUTCOME_MESSAGE, useOfflineAction } from "@/components/farm/OfflineSync";
import { useLitterHealthSelect, useLitterSelect } from "@/components/farm/usePendingHealth";

/**
 * Tela inicial: porcas com leitões de 7 a 10 dias (ou a faixa escolhida) que ainda não
 * tomaram a vacina. "Vacinei" grava a vacina na leitegada com a data de hoje.
 * Não indica produto nem dose: o nome é o que a granja usa, conforme o veterinário.
 * Só deixa marcar se houver protocolo de vacina de leitegada validado com o mesmo nome;
 * sem ele, a lista é só lembrete (a data prevista não vira registro de vacina).
 */
export function PigletVaccineCard() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const canWrite = perms ? perms.canWrite : false;
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const sows = useQuery(sowsQuery);
  // Com o que está só no aparelho: vacina dada sem internet sai da lista.
  const health = useQuery({ ...litterHealthQuery, select: useLitterHealthSelect(), retry: false });
  const act = useOfflineAction();
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  const doses = useDosePlanner();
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
  const validated = (protos.data ?? []).filter(
    (p) => p.active && p.validated_at && p.target === "leitegada" && p.kind === "vacina",
  );
  const allowed = canRecordScheduledAction(
    { type: "litter", litterId: "", sowId: "", kind: "vacina", name: cfg.name },
    protos.data ?? [],
  );
  const canMark = canWrite && allowed;
  const due = rows.filter((r) => r.status !== "proxima");
  const next = rows.filter((r) => r.status === "proxima");
  if (!rows.length && !edit) return null;
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";

  async function vaccinate(list: typeof rows) {
    const first = list[0];
    if (!allowed || !first) return;
    setBusy(list.length > 1 ? "todas" : first.litter.id);
    const items = list.map(({ litter, age }) => {
      const n = livePiglets(litter);
      // 2ª dose / reforço pelo protocolo (ou pelo intervalo já usado), como nos outros registros.
      const plan = doses.plan({
        target: "leitegada",
        sowId: litter.sow_id,
        litterId: litter.id,
        vaccine: cfg.name,
        applied: today,
      });
      const next = plan.next?.date && plan.next.date > today ? plan.next.date : null;
      return {
        record: {
          table: "vaccination_records" as const,
          label: `Vacina ${cfg.name} · leitegada da ${tag(litter.sow_id)}`,
          payload: {
            animal_scope: "leitegada",
            sow_id: litter.sow_id,
            litter_id: litter.id,
            target_group: "Leitegada",
            vaccine_name: cfg.name,
            vaccination_date: today,
            next_due_date: next,
            animals_planned: n,
            animals_vaccinated: n,
            protocol_reference: cfg.name,
            notes: doseNotes(
              `Leitões com ${age} dias · marcado na tela inicial.`,
              plan,
              next,
            ),
          },
        },
      };
    });
    const out = await act(items);
    setBusy(null);
    if (out.state === "erro") toast.error(out.message);
    else if (out.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
    else toast.success(`Vacina registrada: ${list.map((r) => tag(r.litter.sow_id)).join(", ")}.`);
    await qc.invalidateQueries({ queryKey: ["vaccination_records"] });
  }

  const total = due.reduce((t, r) => t + livePiglets(r.litter), 0);
  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Syringe className="h-5 w-5 text-primary" strokeWidth={1.8} />
          {allowed ? "Vacinar os leitões" : "Conferir vacinação"} ({cfg.from} a {cfg.to} dias)
        </h2>
        <Button variant="ghost" size="icon"
          type="button"
          onClick={() => setEdit(!edit)}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Ajustar vacina e idade"
        >
          <Settings2 className="h-4 w-4" />
        </Button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {due.length
          ? `${due.length} porca(s) · ${total} leitões.${canMark ? " Toque em Vacinei depois de aplicar." : ""}`
          : "Nenhuma leitegada na idade hoje."}{" "}
        Vacina: <b>{cfg.name}</b>
      </p>

      {edit && (
        <Config
          cfg={cfg}
          options={validated.map((p) => p.name)}
          onSave={(c) => (setPigletVaccineConfig(c), setCfg(c), setEdit(false))}
        />
      )}

      {canWrite && !allowed && due.length > 0 && (
        <p className="mt-2 rounded-lg border border-warn/40 bg-warn/10 p-2 text-xs">
          Lembrete pela idade dos leitões. Para marcar aqui, a vacina precisa de um protocolo
          validado pelo veterinário com este mesmo nome em{" "}
          <Link to="/sanidade" className="font-semibold underline">
            Protocolos sanitários
          </Link>
          .
        </p>
      )}

      {due.length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {due.map((r) => (
            <li key={r.litter.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="font-mono text-lg font-bold">{tag(r.litter.sow_id)}</span>
                {r.status === "atrasada" && (
                  <span className="ml-2 rounded-full border border-warn/30 bg-warn/10 px-2 text-[10px] font-semibold text-warn">
                    era até {fmtDate(addDays(r.litter.farrowing_date, cfg.to)).slice(0, 5)}
                  </span>
                )}
                <span className="block text-xs text-muted-foreground">
                  {livePiglets(r.litter)} leitões · {r.age} dias de vida · parto{" "}
                  {fmtDate(r.litter.farrowing_date)}
                </span>
              </span>
              {canMark && (
                <Button variant="outline"
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Confirmar que "${cfg.name}" foi aplicada hoje nos leitões da ${tag(r.litter.sow_id)}? Não registre só por estar na data.`,
                      )
                    )
                      void vaccinate([r]);
                  }}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50"
                  aria-label={`Vacinei os leitões da ${tag(r.litter.sow_id)}`}
                >
                  <Check className="h-3.5 w-3.5" />
                  Vacinei
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canMark && due.length > 1 && (
        <Button
          className="mt-2 h-11 w-full"
          disabled={!!busy}
          onClick={() => {
            if (
              window.confirm(
                `Confirmar que "${cfg.name}" foi aplicada hoje nas ${due.length} leitegadas (${due.map((r) => tag(r.litter.sow_id)).join(", ")})?`,
              )
            )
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
  options,
  onSave,
}: {
  cfg: PigletVaccineConfig;
  options: string[];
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
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <span className="w-full text-[11px] text-muted-foreground">
            Protocolos validados de vacina dos leitões:
          </span>
          {options.map((o) => (
            <Button variant="outline" size="sm"
              key={o}
              type="button"
              onClick={() => setName(o)}
              className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted"
            >
              {o}
            </Button>
          ))}
        </div>
      )}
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

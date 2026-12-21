import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { breedingsQuery, fmtDate, healthProtocolsQuery, littersQuery, todayISO } from "@/lib/farm";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { addDays, daysBetween } from "@/lib/farm/gestation";
import { doseRecordsQuery, recentDoseRecords } from "@/lib/farm/vaccine-doses-data";
import { useVaccineSelect } from "@/components/farm/usePendingHealth";
import { loadFailed } from "@/lib/load-state";
import {
  doseCycleFor,
  normName,
  planDose,
  vaccineKey,
  withDoseNote,
  type DoseCycle,
  type DosePlan,
  type DoseTarget,
} from "@/lib/farm/vaccine-doses";

/** Quem recebe a vacina. */
export type DoseSubject = {
  target: DoseTarget;
  sowId?: string | null;
  litterId?: string | null;
  /** Leitão identificado (registro individual). */
  piglet?: string | null;
  /** Grupo/lote (registro de grupo). */
  group?: string | null;
};

/** Conta da dose com os dados já carregados da granja (protocolos, ciclos e vacinas registradas). */
export function useDosePlanner() {
  const today = todayISO();
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  const breedings = useQuery(breedingsQuery);
  const litters = useQuery(littersQuery);
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const records = useQuery({
    ...doseRecordsQuery,
    select: useVaccineSelect(recentDoseRecords),
    retry: 1,
  });
  const gest = settings.data?.gestation.gestationDays ?? 114;
  // Sem as vacinas já registradas (sem internet e sem cópia), a conta não sabe qual dose é.
  const failed = loadFailed(breedings, litters, records);
  const loading = !failed && (breedings.isPending || litters.isPending || records.isPending);

  const plan = useCallback(
    (s: DoseSubject & { vaccine: string; applied: string; chosen?: string | null }): DosePlan => {
      const recs = records.data ?? [];
      const key = vaccineKey(s.vaccine);
      const mine = recs.filter((r) => {
        if (vaccineKey(r.vaccine_name) !== key) return false;
        if (s.target === "matriz") return r.animal_scope === "matriz" && r.sow_id === s.sowId;
        if (s.target === "leitegada")
          return s.piglet
            ? r.animal_scope === "leitao" &&
                r.litter_id === s.litterId &&
                normName(r.piglet_identifier ?? "") === normName(s.piglet)
            : r.animal_scope === "leitegada" && r.litter_id === s.litterId;
        return (
          r.animal_scope === "grupo" && normName(r.target_group ?? "") === normName(s.group ?? "")
        );
      });
      const litter = s.litterId ? (litters.data ?? []).find((l) => l.id === s.litterId) : null;
      const cycle: DoseCycle | null =
        s.target === "matriz" && s.sowId
          ? doseCycleFor(s.sowId, breedings.data ?? [], litters.data ?? [], gest)
          : litter
            ? { start: litter.farrowing_date, cover: null, farrowing: litter.farrowing_date }
            : null;
      const scope = s.target === "leitegada" ? (s.piglet ? "leitao" : "leitegada") : s.target;
      return planDose({
        target: s.target,
        vaccine: s.vaccine,
        applied: s.applied,
        prior: mine.map((r) => ({
          date: r.vaccination_date,
          next: r.next_due_date,
          notes: r.notes ?? null,
        })),
        cycle,
        protocols: protos.data ?? [],
        gestationDays: gest,
        history: recs.filter((r) => r.animal_scope === scope),
        chosen: s.chosen ?? null,
      });
    },
    [records.data, litters.data, breedings.data, protos.data, gest],
  );
  // Nomes já usados (protocolos de vacina e registros), para sugerir no campo da vacina.
  const names = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of protos.data ?? [])
      if (p.kind === "vacina" && p.active) {
        const n = (p.product || p.name).trim();
        if (n && !seen.has(normName(n))) seen.set(normName(n), n);
      }
    for (const r of records.data ?? []) {
      const n = r.vaccine_name.trim();
      if (n && !seen.has(normName(n))) seen.set(normName(n), n);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [protos.data, records.data]);
  return { plan, loading, failed, names };
}

/** Observação gravada com a dose na 1ª linha ("Dose: 1ª dose · próxima: 2ª dose"). */
export function doseNotes(
  notes: string | null | undefined,
  plan: Pick<DosePlan, "label" | "next">,
  nextDate: string | null,
) {
  return withDoseNote(notes, plan.label, nextDate ? (plan.next?.label ?? "Próxima dose") : null);
}

/** "segunda-feira" para a data (meio-dia, para não mudar de dia pelo fuso). */
const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long" });

const chip = (on: boolean) =>
  `min-h-10 rounded-full border px-3 text-sm font-semibold transition ${
    on
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-foreground hover:bg-muted"
  }`;

/**
 * "Qual dose é esta?" e a data da próxima dose, já preenchida pela conta (a pessoa pode mudar).
 * O campo de data vai no formulário com o nome `name`.
 */
export function NextDoseFields({
  plan,
  applied,
  onChoose,
  onDate,
  name = "next_due_date",
  loading = false,
  failed = false,
}: {
  plan: DosePlan;
  applied: string;
  onChoose: (label: string) => void;
  /** Avisa a data escolhida (para quem controla o formulário). */
  onDate?: (date: string) => void;
  name?: string;
  loading?: boolean;
  /** As vacinas já registradas não carregaram: a dose sugerida pode estar errada. */
  failed?: boolean;
}) {
  const auto = plan.next?.date ?? "";
  const [date, setDate] = useState(auto);
  const [days, setDays] = useState("");
  useEffect(() => {
    setDate(auto);
    setDays("");
  }, [auto, plan.label]);
  useEffect(() => onDate?.(date), [date, onDate]);
  const min = applied ? addDays(applied, 1) : undefined;
  const gap = date && applied ? daysBetween(applied, date) : null;
  return (
    <fieldset className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3">
      <legend className="sr-only">Dose e próxima dose</legend>
      {failed && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-warn/10 p-2 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
          Sem internet, não deu para conferir as vacinas já registradas deste animal. Confira qual
          dose é esta e a data da próxima antes de salvar.
        </p>
      )}
      <div>
        <p className="text-xs font-bold">Qual dose é esta?</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Dose aplicada">
          {plan.options.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={o === plan.label}
              onClick={() => onChoose(o)}
              className={chip(o === plan.label)}
            >
              {o}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="block text-xs font-bold">
          <span className="flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5 text-primary" />
            {plan.next ? `Próxima: ${plan.next.label}` : "Próxima dose"}
            {loading && <span className="font-normal text-muted-foreground"> · calculando…</span>}
          </span>
          <Input
            type="date"
            name={name}
            value={date}
            min={min}
            onChange={(e) => {
              setDate(e.target.value);
              setDays("");
            }}
            className="mt-1 h-11"
            aria-describedby="next-dose-basis"
          />
        </label>
        <label className="block w-24 text-xs font-semibold text-muted-foreground">
          ou em dias
          <Input
            inputMode="numeric"
            value={days}
            placeholder={gap && gap > 0 ? String(gap) : "—"}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, 3);
              setDays(v);
              if (v && Number(v) > 0 && applied) setDate(addDays(applied, Number(v)));
            }}
            className="mt-1 h-11"
            aria-label="Próxima dose daqui a quantos dias"
          />
        </label>
      </div>
      <p id="next-dose-basis" className="text-xs leading-relaxed text-muted-foreground">
        {date && gap !== null && gap > 0 ? (
          <b className="text-foreground">
            {weekday(date)}, {fmtDate(date)}.{" "}
          </b>
        ) : null}
        {date && date !== auto && auto
          ? `Você mudou a data (a conta dava ${fmtDate(auto)}).`
          : plan.basis}
      </p>
      {plan.warn && (
        <p className="flex items-start gap-1.5 rounded-lg bg-warn/10 p-2 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />
          {plan.warn}
        </p>
      )}
    </fieldset>
  );
}

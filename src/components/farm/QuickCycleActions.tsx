import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, MoveRight, Stethoscope } from "lucide-react";
import { Field, FormDialog, SubmitRow, selectCls } from "@/components/farm/FormDialog";
import { Input } from "@/components/ui/input";
import { OUTCOME_MESSAGE, useOfflineSave } from "@/components/farm/OfflineSync";
import { useSowSelect } from "@/components/farm/usePendingCycles";
import { fmtDate, pensQuery, sowsQuery, todayISO } from "@/lib/farm";
import { isMaternityPen } from "@/lib/farm/auto-schedule";
import type { SaveOutcome } from "@/lib/offline/queue";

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

/** Aviso do que aconteceu; devolve false se foi recusado (o formulário fica aberto). */
function told(out: SaveOutcome, saved: string) {
  if (out.state === "erro") toast.error(out.message);
  else if (out.state === "na_fila") toast.warning(OUTCOME_MESSAGE.na_fila);
  else toast.success(saved);
  return out.state !== "erro";
}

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
  const save = useOfflineSave();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<(typeof RESULTS)[number][0]>("positivo");
  return (
    <FormDialog
      title={`Diagnóstico · ${who}`}
      trigger={
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 min-h-10 px-3 py-2 text-sm font-bold text-primary hover:bg-primary/10"
          aria-label={`Registrar diagnóstico: ${who}`}
        >
          <Stethoscope className="h-4 w-4" />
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
            const out = await save(
              "pregnancy_diagnoses",
              {
                breeding_id: breedingId,
                sow_id: sowId,
                diagnosis_date: date,
                result,
                method: String(f.get("method")),
                responsible: String(f.get("responsible") || "").trim() || null,
              },
              `Diagnóstico · ${who}`,
              "insert",
              undefined,
              { refresh: false },
            );
            setBusy(false);
            if (!told(out, `Diagnóstico registrado · ${who}.`)) return;
            close();
            await Promise.all([
              qc.invalidateQueries({ queryKey: ["breedings"] }),
              qc.invalidateQueries({ queryKey: ["sows"] }),
              qc.invalidateQueries({ queryKey: ["pregnancy_diagnoses"] }),
            ]);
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

/** Observação do retorno ao cio (dia 18 a 21) direto do calendário, igual à tela de Gestação. */
export function QuickHeatCheck({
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
  const save = useOfflineSave();
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const today = todayISO();
  const day = Math.round(
    (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${breedingDate}T12:00:00Z`).getTime()) /
      86_400_000,
  );
  async function act(back: boolean, close: () => void) {
    setBusy(true);
    const out = back
      ? await save(
          "sow_events",
          {
            sow_id: sowId,
            event_type: "retorno_cio",
            event_date: today,
            notes: `Retorno ao cio ${day} dias após cobertura. ${notes}`.trim(),
          },
          `Retorno ao cio · ${who}`,
          "insert",
          undefined,
          { refresh: false },
        )
      : await save(
          "breedings",
          { heat_check: "nao_apresentou", heat_check_date: today, heat_notes: notes || null },
          `Não voltou ao cio · ${who}`,
          "update",
          breedingId,
          // Um envio atrasado não pode desfazer um retorno registrado depois.
          { refresh: false, onlyIf: { heat_check: "pendente", cycle_status: "ativo" } },
        );
    setBusy(false);
    const done = back
      ? `${who}: retorno ao cio registrado; ciclo encerrado, histórico preservado.`
      : `${who}: não voltou ao cio, provável gestante. Diagnóstico pendente.`;
    if (!told(out, done)) return;
    close();
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["breedings"] }),
      qc.invalidateQueries({ queryKey: ["sows"] }),
      qc.invalidateQueries({ queryKey: ["sow_events"] }),
    ]);
  }
  return (
    <FormDialog
      title={`Retorno ao cio · ${who}`}
      trigger={
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 min-h-10 px-3 py-2 text-sm font-bold text-primary hover:bg-primary/10"
          aria-label={`Observar cio: ${who}`}
        >
          <Eye className="h-4 w-4" />
          Cio?
        </button>
      }
    >
      {(close) => (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Cobertura em {fmtDate(breedingDate)} ({day} dias). Fez o teste do lombo com o cachaço
            por perto?
          </p>
          <Input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="O que viu (opcional)"
            className="h-11"
          />
          <div className="grid gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(false, close)}
              className="h-12 rounded-xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              Não voltou ao cio (provável prenha)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(true, close)}
              className="h-12 rounded-xl border border-destructive/50 text-sm font-bold text-destructive disabled:opacity-50"
            >
              Voltou ao cio (encerra o ciclo)
            </button>
          </div>
        </div>
      )}
    </FormDialog>
  );
}

/** Levar a porca para uma baia da maternidade (muda a baia da ficha; fica no histórico). */
export function QuickMaternityMove({ sowId, who }: { sowId: string; who: string }) {
  const qc = useQueryClient();
  const save = useOfflineSave();
  const pens = useQuery({ ...pensQuery, retry: false });
  // Com as trocas de baia ainda não enviadas (a lotação conta certo sem internet).
  const sows = useQuery({ ...sowsQuery, select: useSowSelect() });
  const [busy, setBusy] = useState(false);
  const all = pens.data ?? [];
  const mat = all.filter(isMaternityPen);
  const list = mat.length ? mat : all;
  const used = (penId: string) =>
    (sows.data ?? []).filter(
      (s) => s.pen_id === penId && !["morta", "descartada", "transferida"].includes(s.status),
    ).length;
  return (
    <FormDialog
      title={`Levar para a maternidade · ${who}`}
      trigger={
        <button
          type="button"
          className="flex shrink-0 items-center gap-1 rounded-lg border border-primary/40 min-h-10 px-3 py-2 text-sm font-bold text-primary hover:bg-primary/10"
          aria-label={`Levar para a maternidade: ${who}`}
        >
          <MoveRight className="h-4 w-4" />
          Levar
        </button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const pen = String(new FormData(e.currentTarget).get("pen") ?? "");
            if (!pen) {
              toast.error("Escolha a baia.");
              return;
            }
            setBusy(true);
            const code = all.find((p) => p.id === pen)?.code ?? "";
            const from = sows.data?.find((s) => s.id === sowId)?.pen_id ?? null;
            const out = await save(
              "sows",
              { pen_id: pen },
              `${who} na baia ${code}`,
              "update",
              sowId,
              // Só se ela ainda estiver onde estava quando foi lançado.
              { refresh: false, onlyIf: { pen_id: from } },
            );
            setBusy(false);
            if (!told(out, `${who} na baia ${code}.`)) return;
            close();
            await qc.invalidateQueries({ queryKey: ["sows"] });
          }}
        >
          {!all.length ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma baia cadastrada. Cadastre as baias em Baias para usar este atalho.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Lave a porca e a baia antes. A mudança fica no histórico da ficha.
                {!mat.length && ' Nenhum setor com o nome "Maternidade": mostrando todas as baias.'}
              </p>
              <Field label="Baia">
                <select name="pen" className={selectCls} defaultValue="" required>
                  <option value="">Escolha…</option>
                  {list.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.sector} · {used(p.id)}/{p.capacity}
                    </option>
                  ))}
                </select>
              </Field>
              <SubmitRow busy={busy} label="Levar" />
            </>
          )}
        </form>
      )}
    </FormDialog>
  );
}

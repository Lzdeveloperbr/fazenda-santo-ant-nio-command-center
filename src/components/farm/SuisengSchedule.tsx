import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CalendarDays, Syringe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { breedingsQuery, fmtDate, littersQuery, sowVaccinationsOf, sowVaccinationsQuery, sowsQuery, todayISO } from "@/lib/farm";
import { useVaccineSelect } from "@/components/farm/usePendingHealth";
import { useCycleSelect } from "@/components/farm/usePendingCycles";
import { SUISENG_MANUFACTURER, SUISENG_SOURCE, suisengSchedule } from "@/lib/farm/suiseng";

const LABEL = { atrasada: "Conferir atraso", hoje: "Prevista hoje", proxima: "Próximos 14 dias", programada: "Programada", registrada: "Aplicações registradas" };

export function SuisengSchedule() {
  const sows = useQuery(sowsQuery);
  const cycles = useQuery({ ...breedingsQuery, select: useCycleSelect() });
  const records = useQuery({ ...sowVaccinationsQuery, select: useVaccineSelect(sowVaccinationsOf) });
  const litters = useQuery(littersQuery);
  const [all, setAll] = useState(false);
  const reads = [sows, cycles, records, litters];
  // Só avisa quando não há o que mostrar: com a cópia do aparelho, uma atualização que falha
  // (sem sinal) não esconde o cronograma.
  const unavailable = reads.some(
    (q) => q.data === undefined && (q.isError || q.fetchStatus === "paused"),
  );
  const loading = !unavailable && reads.some((q) => q.isPending);
  const rows = suisengSchedule(sows.data ?? [], cycles.data ?? [], records.data ?? [], litters.data ?? [], todayISO());
  const pending = rows.filter((r) => r.next);
  const visible = all ? rows : pending.filter((r) => r.status !== "programada");
  const retry = () => { void sows.refetch(); void cycles.refetch(); void records.refetch(); void litters.refetch(); };

  // Sem data de cobertura não há cronograma pelo parto: a conta vem da própria dose aplicada.
  if (!loading && !unavailable && !rows.length)
    return <section aria-label="Cronograma SUISENG" className="panel flex items-start gap-3 p-4 sm:p-5">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Syringe className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="eyebrow">Vacinação pré-parto</p>
        <h2 className="mt-0.5 text-base font-semibold">SUISENG</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Sem data de cobertura, o app conta pela própria vacina: registre a 1ª dose e a 2ª já fica marcada para 21 dias depois (bula; confirme com o veterinário). A data aparece em “O que fazer hoje”.</p>
        <Link to="/vacinas" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Registrar vacina<ArrowRight className="h-4 w-4" /></Link>
      </div>
    </section>;

  return <section aria-label="Cronograma SUISENG" className="overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-sm">
    <div className="flex items-start gap-3 border-b border-border bg-primary/5 p-4 sm:p-5">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><Syringe className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1"><p className="text-[11px] font-bold uppercase tracking-widest text-primary">Vacinação pré-parto</p><h2 className="mt-1 text-lg font-bold">SUISENG · porcas para vacinar</h2><p className="mt-1 text-xs text-muted-foreground">Cronograma calculado pelas previsões de parto e aplicações registradas.</p></div>
    </div>
    <div className="space-y-4 p-4 sm:p-5">
      <div className="grid gap-2 sm:grid-cols-3" aria-label="Esquema de referência SUISENG">
        {[{ label: "Esquema inicial · 1ª dose", when: "42 dias antes do parto" }, { label: "Esquema inicial · 2ª dose", when: "21 dias antes do parto" }, { label: "Gestações seguintes · reforço", when: "21 dias antes do parto" }].map((s) => <div key={s.label} className="rounded-xl border border-border bg-muted/30 p-3"><p className="text-xs text-muted-foreground">{s.label}</p><p className="mt-1 text-sm font-semibold">{s.when}</p></div>)}
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-warn/10 p-3 text-xs leading-relaxed text-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" /><span>Você informou que as porcas nunca receberam SUISENG: o planejamento começa pelo esquema inicial de duas doses. Confirme com o veterinário e a bula brasileira vigente, especialmente para porcas próximas do parto. Datas não confirmam aplicação.</span></p>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Carregando cronograma SUISENG…</p> : unavailable ? <div role="alert"><p className="text-sm text-destructive">Não foi possível conferir o cronograma. A lista pode estar incompleta.</p><Button variant="outline" className="mt-2 min-h-11" onClick={retry}>Tentar novamente</Button></div> : <>
        <div className="grid grid-cols-3 gap-2" aria-label="Resumo SUISENG">
          {[{ key: "atrasada", label: "A conferir", tone: "text-destructive" }, { key: "hoje", label: "Hoje", tone: "text-primary" }, { key: "proxima", label: "Em 14 dias", tone: "text-foreground" }].map((s) => <div key={s.key} className="rounded-xl bg-muted/40 p-3"><p className={`font-mono text-2xl font-bold ${s.tone}`}>{pending.filter((r) => r.status === s.key).length}</p><p className="text-xs text-muted-foreground">{s.label}</p></div>)}
        </div>
        <p className="text-xs text-muted-foreground">Contagem de porcas, não de doses. Atrasos permanecem visíveis enquanto o ciclo estiver ativo e o parto não tiver ocorrido.</p>
        {!visible.length ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{pending.length ? `Nenhuma porca nesta janela. Próxima previsão: ${fmtDate(pending[0]?.next?.date ?? null)}. Abra o cronograma completo abaixo.` : "Nenhuma pendência SUISENG calculável. Confira as coberturas e previsões de parto; isso não significa que todo o plantel está vacinado."}</p> : <ul className="divide-y divide-border">
          {visible.map((r) => <li key={r.sowId} className="py-4">
            <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><Link to="/matrizes/$sowId" params={{ sowId: r.sowId }} className="inline-flex min-h-11 items-center gap-2 text-base font-bold text-primary">Porca {r.tag}<ArrowRight className="h-4 w-4" /></Link><p className="text-xs text-muted-foreground">Parto previsto: {fmtDate(r.farrowing)}</p></div><span className={`shrink-0 rounded-full border px-2 py-1 text-[11px] font-semibold ${r.status === "atrasada" ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-primary/20 bg-primary/5 text-primary"}`}>{LABEL[r.status]}</span></div>
            <ol className="mt-3 space-y-2">{r.steps.map((step) => <li key={step.label} className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><div className="min-w-0"><p className="font-semibold">{step.label}</p><p className="text-xs text-muted-foreground">{step.applied ? `Aplicação registrada: ${fmtDate(step.applied)}` : `Previsão: ${fmtDate(step.date)}`}</p></div></li>)}</ol>
            {r.history === "conferir" && <p className="mt-2 text-xs font-medium text-warn">Esquema inicial: duas doses. Série anterior não comprovada nos registros; confirmar o plano com o veterinário.</p>}
            {r.review && <p className="mt-2 text-xs font-semibold text-destructive">Datas fora da referência ou intervalo incompatível com o parto: revisar com o veterinário, não aplicar automaticamente.</p>}
          </li>)}
        </ul>}
        {rows.length > 0 && <Button variant="outline" className="min-h-11 w-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Mostrar apenas pendências próximas" : `Ver cronograma completo (${rows.length} porcas)`}</Button>}
      </>}
      <Link to="/vacinas" className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground">Abrir mapa para registrar aplicação<ArrowRight className="h-4 w-4" /></Link>
      <p className="text-xs leading-relaxed text-muted-foreground">Registre somente após a aplicação real, com lote, data e responsável. Uma dose não encerra automaticamente o esquema inicial. <a href={SUISENG_SOURCE} target="_blank" rel="noreferrer" className="underline">Referência da bula</a> · <a href={SUISENG_MANUFACTURER} target="_blank" rel="noreferrer" className="underline">HIPRA</a>.</p>
    </div>
  </section>;
}
import { AutoSchedule } from "@/components/farm/AutoSchedule";
import { WeatherPanel, ThermalReference } from "@/components/farm/Ambience";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { LazyChart } from "@/components/farm/LazyChart";
import { ClipboardList, History, Stethoscope, AlertTriangle, AlertCircle, Info, CheckCircle2, ChevronDown, Search } from "lucide-react";
import { litterAlerts, daysSince, type LitterAlert } from "@/lib/farm/litter-alerts";
import { supabase } from "@/integrations/supabase/client";
import { sowsQuery, littersQuery, litterEventsQuery, pensQuery, pigletsQuery, profilesQuery, pigletDeathsQuery, livePiglets, fmtDate, fmtNum, todayISO, LITTER_EVENT_LABEL, type Litter, type LitterEvent } from "@/lib/farm";
import { recordAuthor } from "@/lib/farm/sow-profile";
import { litterEventError } from "@/lib/farm/reproduction";
import { SectionTitle, Empty } from "@/components/farm/Kpi";
import { FormDialog, SubmitRow, Field, selectCls } from "@/components/farm/FormDialog";
import { MORTALITY_CAUSES, weaningSexError } from "@/lib/farm/maternity";
import { OUTCOME_MESSAGE, useOfflineSave } from "@/components/farm/OfflineSync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/errors";
import { ACTIONS, AdoptionAction, EventAction } from "@/components/farm/LitterActions";
import { GeneralDeathsPanel } from "@/components/farm/GeneralDeaths";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { loadFailed, shownNumber } from "@/lib/load-state";
import { generalSince, litterMortalityPct, missingAtWeaning, weaningGapByLitter } from "@/lib/farm/mortality";
import { useLitterSelect } from "@/components/farm/usePendingHealth";
import { usePendingQueue } from "@/components/farm/OfflineSync";

export const Route = createFileRoute("/_authenticated/maternidade")({
  head: () => ({
    meta: [
      { title: "Maternidade e leitões | Fazenda Santo Antônio" },
      { name: "description", content: "Partos, leitões, adoções, mortalidade, pesagens, histórico e desmame." },
      { property: "og:title", content: "Maternidade e leitões | Fazenda Santo Antônio" },
      { property: "og:description", content: "Controle completo das leitegadas e dos eventos da maternidade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Maternidade,
});

function Maternidade() {
  const qc = useQueryClient();
  const sows = useQuery(sowsQuery);
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const events = useQuery(litterEventsQuery);
  const general = useQuery(pigletDeathsQuery);
  const [q, setQ] = useState("");
  const active = (litters.data ?? []).filter((l) => l.status === "maternidade");
  const recentWeaned = (litters.data ?? []).filter((l) => l.status === "desmamada").sort((a, b) => (b.weaning_date ?? "").localeCompare(a.weaning_date ?? "")).slice(0, 6);
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const total = active.reduce((a, l) => a + livePiglets(l), 0);
  // Mortes lançadas no geral desde o parto mais antigo: a conta das porcas pode estar acima do real.
  const oldest = active.reduce((m, l) => (l.farrowing_date < m ? l.farrowing_date : m), todayISO());
  const generalOpen = active.length ? generalSince(general.data ?? [], oldest) : 0;
  // Leitões que faltaram no desmame (lançados pelo próprio desmame), por leitegada.
  const gaps = weaningGapByLitter(events.data ?? []);
  const refresh = () => qc.invalidateQueries();
  const ageGroups = useMemo(() => {
    const groups = [{ faixa: "0–7 dias", total: 0 }, { faixa: "8–14 dias", total: 0 }, { faixa: "15–21 dias", total: 0 }, { faixa: "22+ dias", total: 0 }];
    for (const l of active) {
      const age = daysSince(l.farrowing_date);
      const index = age <= 7 ? 0 : age <= 14 ? 1 : age <= 21 ? 2 : 3;
      groups[index]!.total += livePiglets(l);
    }
    return groups;
  }, [active]);

  const shownLitters = q.trim() ? active.filter((l) => tag(l.sow_id).toLowerCase().includes(q.trim().toLowerCase())) : active;

  // Sem as leitegadas, a tela diria "nenhuma leitegada" e 0 leitões. A morte no geral continua
  // disponível: sem internet ela fica guardada e é enviada quando o sinal voltar.
  if (loadFailed(litters, sows, events))
    return <div className="space-y-6"><SectionTitle kicker="Central da maternidade" title="Leitegadas ativas" /><LoadProblem queries={[litters, sows, events]} what="as leitegadas" /><GeneralDeathsPanel /></div>;

  return (
    <div className="space-y-6">
      <SectionTitle kicker="Central da maternidade" title="Leitegadas ativas" action={<Link to="/farmacia-ai"><Button variant="outline" size="sm"><Stethoscope className="mr-2 h-4 w-4" />Tratamentos</Button></Link>} />
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Leitegadas" v={shownNumber(litters.isLoading, active.length)} />
        <Stat label="Leitões" v={shownNumber(litters.isLoading, total)} tone="text-ok-glow" hint={generalOpen > 0 ? "pela conta de cada porca" : undefined} />
      </div>
      <GeneralDeathsPanel />

      {/* As leitegadas vêm primeiro: é aqui que se lança morte, desmame e adoção no dia a dia. */}
      {litters.isLoading ? <p className="label-tech animate-pulse-soft">Carregando…</p> : active.length === 0 ? (
        <Empty>Nenhuma leitegada na maternidade. Registre um parto em <Link to="/parto" className="text-info underline">Registrar parto</Link>.</Empty>
      ) : (
        <section className="space-y-3">
          {active.length > 4 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} inputMode="search" placeholder="Achar porca pelo número" aria-label="Achar porca pelo número" className="h-11 pl-9" />
            </div>
          )}
          {shownLitters.length === 0 ? <Empty>Nenhuma porca na maternidade com o número “{q.trim()}”.</Empty> : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shownLitters.map((l, i) => <LitterCard key={l.id} l={l} tag={tag(l.sow_id)} others={active.filter((o) => o.id !== l.id).map((o) => ({ id: o.id, label: tag(o.sow_id) }))} events={(events.data ?? []).filter((event) => event.litter_id === l.id)} delay={i * 40} onDone={refresh} />)}</div>
          )}
        </section>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1.3fr_1fr]"><AutoSchedule only="/maternidade" /><div className="min-w-0"><WeatherPanel compact /><ThermalReference compact /></div></div>

      {!litters.isLoading && active.length > 0 && (
        <details className="group panel">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:p-5">
            <span><span className="block text-base font-bold">Números da maternidade</span><span className="block text-xs text-muted-foreground">Leitões por idade, resumo das leitegadas e pontos de atenção de cada uma.</span></span>
            <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-4 border-t p-3 sm:p-4">
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="panel p-4 sm:p-5 lg:col-span-2">
                <SectionTitle kicker="Distribuição etária" title="Leitões por idade" />
                <p className="mb-2 text-xs text-muted-foreground">Leitões pela conta de cada porca, por faixa de dias desde o parto.</p>
                <LazyChart className="h-56" render={({ Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis }) => <ResponsiveContainer width="100%" height="100%"><BarChart data={ageGroups} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 5" /><XAxis dataKey="faixa" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} /><Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12 }} /><Bar dataKey="total" name="Leitões" fill="var(--ok)" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer>} />
              </section>
              <section className="panel overflow-hidden lg:col-span-3">
                <div className="flex items-center gap-2 border-b border-border px-4 py-4"><ClipboardList className="h-4 w-4 text-muted-foreground" /><div><h2 className="text-sm font-semibold">Resumo das leitegadas</h2><p className="text-xs text-muted-foreground">Conferência rápida da maternidade</p></div></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[570px] text-sm"><thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-3 font-medium">Matriz</th><th className="px-3 py-3 font-medium">Parto</th><th className="px-3 py-3 font-medium">Dias</th><th className="px-3 py-3 font-medium">Nascidos vivos</th><th className="px-3 py-3 font-medium">Mortes na porca</th><th className="px-3 py-3 font-medium">Leitões</th></tr></thead><tbody className="divide-y divide-border">{active.map((l) => { const days = daysSince(l.farrowing_date); return <tr key={l.id}><td className="px-4 py-3 font-mono font-semibold">{tag(l.sow_id)}</td><td className="px-3 py-3 font-mono text-xs">{fmtDate(l.farrowing_date)}</td><td className="px-3 py-3 font-mono">{days}</td><td className="px-3 py-3 font-mono">{l.born_alive}</td><td className="px-3 py-3 font-mono">{l.deaths}</td><td className="px-3 py-3 font-mono font-semibold">{livePiglets(l)}</td></tr>; })}</tbody></table></div>
              </section>
            </div>
            <Diagnosis active={active} tag={tag} />
          </div>
        </details>
      )}

      {recentWeaned.length > 0 && <section><p className="label-tech mb-3">Desmamadas recentemente</p><div className="panel divide-y">{recentWeaned.map((l) => <div key={l.id} className="flex justify-between gap-3 px-4 py-3 text-sm"><span className="font-mono">{tag(l.sow_id)}</span><span className="text-right text-muted-foreground">{l.weaned ?? 0} desmamados · {fmtDate(l.weaning_date)}{missingAtWeaning(l, gaps.get(l.id)) > 0 ? ` · ${missingAtWeaning(l, gaps.get(l.id))} a menos que a conta da porca` : ""}</span></div>)}</div></section>}
    </div>
  );
}

function Stat({ label, v, tone = "", hint }: { label: string; v: number | string; tone?: string; hint?: string | undefined }) {
  return <div className="panel p-3"><p className="label-tech !text-[0.6rem]">{label}</p><p className={`mt-1 font-mono text-2xl ${tone}`}>{v}</p>{hint && <p className="text-[0.68rem] leading-4 text-muted-foreground">{hint}</p>}</div>;
}

// No cartão fica à vista o que se usa todo dia; o resto abre em "Mais ações".
// A morte do dia a dia é lançada no geral (painel acima); "Morte nesta porca" continua em "Mais ações".
const MAIN = ACTIONS.filter((a) => a.type === "desmame");
const OTHER = ACTIONS.filter((a) => a.type !== "desmame");

function LitterCard({ l, tag, others, events, delay, onDone }: { l: Litter; tag: string; others: { id: string; label: string }[]; events: LitterEvent[]; delay: number; onDone: () => void }) {
  const [more, setMore] = useState(false);
  const live = livePiglets(l);
  // Já contado acima, mas ainda só no aparelho.
  const waiting = usePendingQueue("litter_events").filter((o) => o.status === "pendente" && o.payload["litter_id"] === l.id).map((o) => o.payload as unknown as LitterEvent);
  const days = daysSince(l.farrowing_date);
  return (
    <div className="panel animate-rise p-4" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-start justify-between"><div><p className="label-tech">Matriz</p><p className="font-mono text-xl">{tag}</p></div><div className="text-right"><p className="font-mono text-3xl text-ok-glow">{live}</p><p className="text-xs text-muted-foreground">{live === 1 ? "leitão" : "leitões"}</p>{waiting.length > 0 && <p className="text-xs font-semibold text-warn">⏳ aguardando internet</p>}</div></div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="img" aria-label={`${live} ${live === 1 ? "leitão vivo" : "leitões vivos"}${l.deaths ? `, ${l.deaths} ${l.deaths === 1 ? "morto" : "mortos"}` : ""}`}>{Array.from({ length: live }).map((_, i) => <span key={i} className="h-3 w-3 rounded-full bg-ok/80" />)}{Array.from({ length: l.deaths }).map((_, i) => <span key={"d" + i} className="h-3 w-3 rounded-full border border-destructive/60" />)}</div>
      <dl className="mt-3 grid grid-cols-4 gap-2 border-t pt-3 font-mono text-xs"><div><dt className="font-sans text-muted-foreground">Nasc. vivos</dt><dd>{l.born_alive}</dd></div><div><dt className="font-sans text-muted-foreground">Mortes na porca</dt><dd>{l.deaths}</dd></div><div><dt className="font-sans text-muted-foreground">Adoção</dt><dd>{l.transfers_in - l.transfers_out >= 0 ? "+" : ""}{l.transfers_in - l.transfers_out}</dd></div><div><dt className="font-sans text-muted-foreground">Peso</dt><dd>{l.avg_weight ? `${fmtNum(l.avg_weight)} kg` : "—"}</dd></div></dl>
      <p className="mt-2 font-mono text-[0.7rem] text-muted-foreground">Parto {fmtDate(l.farrowing_date)} · {days} {days === 1 ? "dia" : "dias"} de vida</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{litterAlerts(l, live).map((al) => <span key={al.id} className={`rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold ${LEVEL[al.level].chip}`}>{al.title}</span>)}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">{MAIN.map((a) => <EventAction key={a.type} a={a} l={l} tag={tag} live={live} onDone={onDone} />)}<AdoptionAction l={l} tag={tag} live={live} others={others} onDone={onDone} /><Button type="button" size="sm" variant="ghost" className="h-10 text-muted-foreground" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Menos ações" : "Mais ações"}<ChevronDown className={`ml-1 h-4 w-4 transition-transform ${more ? "rotate-180" : ""}`} /></Button></div>
      {more && <div className="mt-2 grid grid-cols-2 gap-2 border-t pt-3">{OTHER.map((a) => <EventAction key={a.type} a={a} l={l} tag={tag} live={live} onDone={onDone} />)}<LitterHistory tag={tag} events={events} waiting={waiting} /><ArchiveLitter l={l} tag={tag} onDone={onDone} /></div>}
    </div>
  );
}

function AuthorLine({ text }: { text: string | null }) {
  return text ? <p className="mt-1 text-xs text-muted-foreground">{text}</p> : null;
}

function LitterHistory({ tag, events, waiting }: { tag: string; events: LitterEvent[]; waiting: LitterEvent[] }) {
  const profiles = useQuery(profilesQuery);
  const nameOf = (id: string) => profiles.data?.find((p) => p.id === id)?.display_name ?? null;
  return <FormDialog title={`Histórico da leitegada · ${tag}`} trigger={<Button size="sm" variant="outline" className="h-10"><History className="mr-2 h-4 w-4" />Histórico</Button>}>{() => events.length + waiting.length === 0 ? <Empty>Nenhum evento lançado nesta leitegada.</Empty> : <ul className="divide-y">{[...waiting, ...events].map((event) => <li key={event.id} className="py-3">{waiting.includes(event) && <p className="mb-1 text-xs font-semibold text-warn">⏳ aguardando internet</p>}<div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{LITTER_EVENT_LABEL[event.event_type] ?? event.event_type}</strong><span className="font-mono text-xs text-muted-foreground">{fmtDate(event.event_date)}</span></div><p className="mt-1 text-sm">{event.quantity > 0 ? `${event.quantity} leitão(ões)` : ""}{event.value ? ` · ${fmtNum(event.value)} kg` : ""}</p>{event.note && <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{event.note}</p>}<AuthorLine text={recordAuthor(event, nameOf)} /></li>)}</ul>}</FormDialog>;
}

function ArchiveLitter({ l, tag, onDone }: { l: Litter; tag: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <FormDialog title={`Arquivar cadastro · ${tag}`} trigger={<Button size="sm" variant="outline" className="col-span-2 h-10">Arquivar cadastro incorreto</Button>}>
      {(close) => <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        const reason = String(new FormData(e.currentTarget).get("reason") || "").trim();
        if (reason.length < 8) { toast.error("Descreva o motivo do arquivamento."); return; }
        if (!confirm(`Arquivar o cadastro da matriz ${tag}? A leitegada e todos os eventos serão preservados no histórico, mas sairão dos indicadores operacionais. Esta ação não altera a situação da matriz.`)) return;
        setBusy(true);
        const archiveNote = `[ARQUIVADO EM ${todayISO()}] Motivo: ${reason}`;
        const farrowingNotes = [l.farrowing_notes?.trim(), archiveNote].filter(Boolean).join("\n\n");
        const { error } = await supabase.from("litters").update({
          status: "cancelada",
          farrowing_notes: farrowingNotes,
        }).eq("id", l.id).eq("status", "maternidade").select("id").single();
        setBusy(false);
        if (error) { toast.error(friendlyError(error)); return; }
        toast.success("Cadastro arquivado. Dados e histórico preservados.");
        onDone();
        close();
      }}>
        <p className="rounded-lg bg-muted p-3 text-xs leading-5 text-muted-foreground">Use somente para cadastros incorretos ou duplicados. Nenhum dado ou evento será apagado. A situação da matriz não será alterada automaticamente.</p>
        <Field label="Motivo do arquivamento"><Textarea name="reason" rows={3} maxLength={500} required placeholder="Ex.: cadastro duplicado; parto correto registrado em outra ficha."/></Field>
        <SubmitRow busy={busy} label="Arquivar sem excluir"/>
      </form>}
    </FormDialog>
  );
}

const LEVEL: Record<LitterAlert["level"], { label: string; chip: string; icon: typeof Info; text: string }> = {
  alerta: { label: "Alerta", chip: "border-destructive/30 bg-destructive/10 text-destructive", icon: AlertTriangle, text: "text-destructive" },
  atencao: { label: "Atenção", chip: "border-warn/40 bg-warn/10 text-warn", icon: AlertCircle, text: "text-warn" },
  info: { label: "Informação", chip: "border-info/30 bg-info/10 text-info", icon: Info, text: "text-info" },
  ok: { label: "Em dia", chip: "border-ok/30 bg-ok/10 text-ok", icon: CheckCircle2, text: "text-ok" },
};

function Diagnosis({ active, tag }: { active: Litter[]; tag: (id: string) => string }) {
  const ranked = useMemo(() => active.map((l) => ({ l, live: livePiglets(l), alerts: litterAlerts(l, livePiglets(l)) })).sort((a, b) => b.alerts.filter((x) => x.level === "alerta").length - a.alerts.filter((x) => x.level === "alerta").length || b.alerts.filter((x) => x.level === "atencao").length - a.alerts.filter((x) => x.level === "atencao").length), [active]);
  const [sel, setSel] = useState(ranked[0]?.l.id);
  const cur = ranked.find((r) => r.l.id === sel) ?? ranked[0];
  if (!cur) return null;
  const { l, live, alerts } = cur;
  const mortality = litterMortalityPct(l);
  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3"><span className="rounded-lg bg-accent p-2 text-primary"><Stethoscope className="h-5 w-5" /></span><div><p className="label-tech">Diagnóstico da leitegada</p><h2 className="text-lg font-bold">Porca {tag(l.sow_id)} e leitegada</h2></div></div>
        <label className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">Leitegada</span><select value={l.id} onChange={(e) => setSel(e.target.value)} className="h-10 rounded-lg border border-input bg-card px-3 font-mono text-sm">{ranked.map((r) => <option key={r.l.id} value={r.l.id}>{tag(r.l.sow_id)} · {r.alerts.filter((x) => x.level === "alerta" || x.level === "atencao").length} ponto(s)</option>)}</select></label>
      </div>
      <div className="grid gap-0">
        <div className="p-4 sm:p-5">
          <dl className="grid grid-cols-4 gap-2 rounded-xl bg-muted/50 p-3 text-center">
            <Mini k="Dias" v={daysSince(l.farrowing_date)} /><Mini k="Leitões" v={live} /><Mini k="Mortes" v={l.deaths} /><Mini k="Mortal." v={mortality === null ? "—" : `${Math.round(mortality)}%`} />
          </dl>
          <p className="label-tech mb-2 mt-5">Pontos indicados no desenho</p>
          <ol className="space-y-2">{alerts.map((al, i) => { const L = LEVEL[al.level]; return <li key={al.id} className={`flex gap-3 rounded-xl border p-3 ${L.chip.split(" ").slice(0, 2).join(" ")}`}><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-card font-mono text-xs font-bold">{i + 1}</span><div className="min-w-0"><p className={`flex items-center gap-1.5 text-sm font-bold ${L.text}`}><L.icon className="h-4 w-4" />{al.title}</p><p className="mt-0.5 text-xs leading-5 text-foreground/80">{al.detail}</p></div></li>; })}</ol>
          <p className="mt-4 text-[0.7rem] leading-5 text-muted-foreground">Leitura automática dos números lançados nesta leitegada (as mortes lançadas no geral não entram aqui). Não é um diagnóstico veterinário.</p>
        </div>
      </div>
    </section>
  );
}
function Mini({ k, v }: { k: string; v: number | string }) { return <div><dt className="text-[0.62rem] uppercase tracking-wider text-muted-foreground">{k}</dt><dd className="font-mono text-lg font-bold">{v}</dd></div>; }

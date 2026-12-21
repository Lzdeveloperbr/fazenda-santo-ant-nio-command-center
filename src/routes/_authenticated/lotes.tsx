import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Users, Archive, Search, Activity, Filter } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SectionTitle, Empty } from "@/components/farm/Kpi";
import { batchEventsQuery, productionBatchesQuery, todayISO } from "@/lib/farm";
import { FormDialog, SubmitRow, Field, selectCls } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { friendlyError } from "@/lib/errors";
import { loadFailed } from "@/lib/load-state";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { OUTCOME_MESSAGE, useOfflineSave, usePendingQueue } from "@/components/farm/OfflineSync";
import { pendingRows } from "@/lib/offline/pending";

const db = supabase as any;
const PHASES: Record<string,string> = { creche:"Creche", crescimento:"Crescimento", terminacao:"Terminação", reprodutores:"Reprodutores", quarentena:"Quarentena" };
const EVENT: Record<string,string> = { morte:"Mortalidade", entrada:"Entrada", saida:"Saída / transferência" };

export const Route = createFileRoute("/_authenticated/lotes")({
  head: () => ({ meta: [
    { title: "Lotes por fase | Fazenda Santo Antônio" },
    { name: "description", content: "Creche, crescimento, terminação, movimentações e saldo de animais por lote." },
    { property: "og:title", content: "Lotes por fase | Fazenda Santo Antônio" },
    { property: "og:description", content: "Controle da produção e das movimentações por fase." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Lotes,
});

function Lotes() {
  const qc = useQueryClient();
  const q = useQuery(productionBatchesQuery); const events = useQuery(batchEventsQuery);
  // Movimentações feitas sem internet: o servidor ainda não contou.
  const queued = usePendingQueue("batch_events");
  const waiting = (pendingRows(queued) as any[]).filter((p) => !events.data?.some((e) => e.id === p.id)).reverse();
  const waitingOf = (id: string) => waiting.filter((e) => e.batch_id === id).reduce((n, e) => n + (e.event_type === "entrada" ? e.quantity : -e.quantity), 0);
  const moves: any[] = [...waiting.map((e) => ({ ...e, waiting: true })), ...(events.data ?? [])];
  const [search, setSearch] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("todas");
  const [statusFilter, setStatusFilter] = useState("todos");
  const refresh = () => { qc.invalidateQueries({ queryKey: ["production_batches"] }); qc.invalidateQueries({ queryKey: ["batch_events"] }); };
  const rows = (q.data ?? []).filter((b: any) => [b.name,b.pen,b.origin].join(" ").toLowerCase().includes(search.toLowerCase()) && (phaseFilter==="todas"||b.phase===phaseFilter) && (statusFilter==="todos"||b.status===statusFilter));
  const active = rows.filter((b: any) => b.status === "ativo");
  const heads = active.reduce((n: number,b: any) => n + b.current_headcount,0);

  // Sem os lotes (internet fraca e sem cópia), a tela diria "Nenhum lote cadastrado. Crie o
  // primeiro" e levaria a cadastrar de novo; sem o botão de novo lote até os dados chegarem.
  if (loadFailed(q, events)) return <div className="space-y-6">
    <SectionTitle kicker="Produção por fase" title="Lotes e instalações" />
    <LoadProblem queries={[q, events]} what="os lotes" />
  </div>;

  return <div className="space-y-6">
    <SectionTitle kicker="Produção por fase" title="Lotes e instalações" action={<NewBatch onDone={refresh} />} />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      <div className="farm-surface p-4"><p className="label-tech">Lotes ativos</p><p className="mt-2 font-mono text-3xl">{q.isLoading ? "…" : active.length}</p></div>
      <div className="farm-surface p-4"><p className="label-tech">Animais alojados</p><p className="mt-2 font-mono text-3xl">{q.isLoading ? "…" : heads}</p></div>
      <div className="farm-surface col-span-2 p-4 md:col-span-1"><p className="label-tech">Fases acompanhadas</p><p className="mt-2 text-sm font-semibold">Creche · Crescimento · Terminação</p></div>
    </div>
    <div className="grid gap-2 sm:grid-cols-[1fr_190px_150px]"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar lote, baia ou origem" className="h-11 pl-9"/></div><select aria-label="Filtrar por fase" value={phaseFilter} onChange={e=>setPhaseFilter(e.target.value)} className={selectCls}><option value="todas">Todas as fases</option>{Object.entries(PHASES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="Filtrar por situação" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className={selectCls}><option value="todos">Todos os status</option><option value="ativo">Ativos</option><option value="encerrado">Encerrados</option></select></div>
    {q.isLoading ? <p className="label-tech">Carregando lotes…</p> : rows.length === 0 ? <Empty>Nenhum lote cadastrado. Crie o primeiro lote para começar o acompanhamento por fase.</Empty> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((b: any)=><article key={b.id} className="farm-surface p-4">
        <div className="flex items-start justify-between gap-2"><div><p className="label-tech">{PHASES[b.phase] ?? b.phase}</p><h3 className="mt-1 text-lg font-semibold">{b.name}</h3></div><span className={`rounded-full px-2.5 py-1 text-xs ${b.status === "ativo" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{b.status === "ativo" ? "Ativo" : "Encerrado"}</span></div>
        <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-background/60 p-3"><p className="text-xs text-muted-foreground">Animais atuais</p><p className="mt-1 font-mono text-2xl">{b.current_headcount}</p>{waitingOf(b.id) !== 0 && <p className="text-xs font-semibold text-warn">⏳ {waitingOf(b.id) > 0 ? "+" : "−"}{Math.abs(waitingOf(b.id))} aguardando internet</p>}</div><div className="rounded-xl bg-background/60 p-3"><p className="text-xs text-muted-foreground">Entrada</p><p className="mt-2 text-sm font-semibold">{new Date(b.entry_date+"T12:00:00").toLocaleDateString("pt-BR")}</p></div></div>
        <p className="mt-3 text-xs text-muted-foreground">{b.pen ? "Baia: "+b.pen : "Baia não informada"}{b.origin ? " · Origem: "+b.origin : ""}</p>
        {b.notes && <p className="mt-2 text-xs text-muted-foreground">{b.notes}</p>}
        {moves.filter((e)=>e.batch_id===b.id).slice(0,3).map((e)=><p key={e.id} className="mt-1 text-[0.68rem] text-muted-foreground">{e.waiting ? "⏳ " : ""}{e.event_type==="morte"?"Mortalidade":e.event_type==="entrada"?"Entrada":"Saída"}: {e.quantity} · {new Date(e.event_date+"T12:00:00").toLocaleDateString("pt-BR")}</p>)}
        {b.status === "ativo" && <div className="mt-4 flex flex-wrap gap-2"><AdjustHeads batch={b} waiting={waitingOf(b.id)} onDone={refresh}/><Button size="sm" variant="outline" onClick={async()=>{if(b.current_headcount>0){toast.error("Este lote ainda tem "+b.current_headcount+" animais. Registre a saída ou transferência antes de encerrá-lo.");return;}if(!confirm("Encerrar este lote sem animais restantes?"))return;const {error}=await db.from("production_batches").update({status:"encerrado"}).eq("id",b.id);if(error)toast.error(friendlyError(error));else{toast.success("Lote encerrado");refresh();}}}><Archive className="mr-1 h-3.5 w-3.5"/>Encerrar</Button></div>}
      </article>)}</div>}
    <section className="space-y-3"><div className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary"/><h2 className="font-semibold">Movimentações recentes dos lotes</h2></div>{moves.length?<div className="farm-surface divide-y divide-border/70">{moves.slice(0,20).map((e)=><div key={e.id} className="flex items-center justify-between gap-3 p-3"><div className="min-w-0"><p className="text-sm font-medium">{((q.data??[]).find((b:any)=>b.id===e.batch_id)?.name)||"Lote"}</p><p className="text-xs text-muted-foreground">{EVENT[e.event_type] ?? e.event_type} · {new Date(e.event_date+"T12:00:00").toLocaleDateString("pt-BR")}{e.waiting && <span className="font-semibold text-warn"> · ⏳ aguardando internet</span>}</p>{e.notes&&<p className="truncate text-xs text-muted-foreground">{e.notes}</p>}</div><b className="shrink-0 font-mono text-sm">{e.event_type==="entrada"?"+":"−"}{e.quantity}</b></div>)}</div>:events.isLoading?<p className="label-tech">Carregando movimentações…</p>:<Empty>Nenhuma movimentação registrada.</Empty>}</section>
  </div>;
}

function NewBatch({onDone}:{onDone:()=>void}) {
 const [busy,setBusy]=useState(false);
 return <FormDialog title="Cadastrar lote" trigger={<Button className="h-10"><Plus className="mr-1 h-4 w-4"/>Novo lote</Button>}>{close=><form className="space-y-4" onSubmit={async e=>{e.preventDefault();setBusy(true);const f=new FormData(e.currentTarget);const n=Number(f.get("heads"));const {error}=await db.from("production_batches").insert({name:String(f.get("name")),phase:String(f.get("phase")),entry_date:String(f.get("date")),initial_headcount:n,current_headcount:n,pen:String(f.get("pen")||"")||null,origin:String(f.get("origin")||"")||null,notes:String(f.get("notes")||"")||null});setBusy(false);if(error)return void toast.error(friendlyError(error));toast.success("Lote cadastrado");onDone();close();}}>
 <Field label="Identificação do lote"><Input name="name" required className="h-11" placeholder="Ex.: Lote 01 - Novembro"/></Field>
 <Field label="Fase"><select name="phase" className={selectCls}><option value="creche">Creche</option><option value="crescimento">Crescimento</option><option value="terminacao">Terminação</option><option value="reprodutores">Reprodutores</option><option value="quarentena">Quarentena</option></select></Field>
 <div className="grid grid-cols-2 gap-3"><Field label="Data de entrada"><Input name="date" type="date" required defaultValue={todayISO()} max={todayISO()} className="h-11"/></Field><Field label="Quantidade inicial"><Input name="heads" type="number" min="0" required className="h-11"/></Field></div>
 <div className="grid grid-cols-2 gap-3"><Field label="Baia / instalação"><Input name="pen" className="h-11"/></Field><Field label="Origem"><Input name="origin" className="h-11"/></Field></div>
 <Field label="Observações"><Input name="notes" className="h-11"/></Field><SubmitRow busy={busy} label="Salvar lote"/>
 </form>}</FormDialog>;
}

function AdjustHeads({batch,waiting,onDone}:{batch:any;waiting:number;onDone:()=>void}) {
 const [busy,setBusy]=useState(false);
 const save=useOfflineSave();
 // Saldo já contando o que está guardado no aparelho, para não sair mais do que há.
 const available=batch.current_headcount+waiting;
 return <FormDialog title={`Registrar movimentação · ${batch.name}`} trigger={<Button size="sm" variant="outline"><Users className="mr-1 h-3.5 w-3.5"/>Movimentar lote</Button>}>{close=><form className="space-y-4" onSubmit={async e=>{e.preventDefault();setBusy(true);const f=new FormData(e.currentTarget);const type=String(f.get("type"));const quantity=Number(f.get("quantity"));if((type==="morte"||type==="saida")&&quantity>available){setBusy(false);return void toast.error("Quantidade maior que o saldo atual do lote.");}const out=await save("batch_events",{batch_id:batch.id,event_type:type,quantity,event_date:String(f.get("date")),notes:String(f.get("notes")||"")||null},`${EVENT[type]} de ${quantity} · ${batch.name}`,"insert",undefined,{refresh:false});setBusy(false);if(out.state==="erro")return void toast.error(out.message);if(out.state==="na_fila")toast.warning(OUTCOME_MESSAGE.na_fila);else toast.success("Movimentação registrada no histórico");close();onDone();}}>
 <p className="text-sm text-muted-foreground">Saldo atual: <strong className="text-foreground">{available} animais</strong>{waiting !== 0 && " (contando o que aguarda internet)"}</p>
 <Field label="Tipo de movimentação"><select name="type" className={selectCls}><option value="morte">Mortalidade</option><option value="entrada">Entrada de animais</option><option value="saida">Saída / transferência</option></select></Field>
 <Field label="Quantidade"><Input name="quantity" type="number" min="1" required className="h-11"/></Field>
 <Field label="Data"><Input name="date" type="date" defaultValue={todayISO()} min={batch.entry_date||undefined} max={todayISO()} required className="h-11"/></Field>
 <Field label="Observação"><Input name="notes" className="h-11"/></Field>
 <p className="text-xs text-muted-foreground">O saldo será atualizado automaticamente pelo registro de movimentação. O histórico não poderá ser apagado pela tela de estoque.</p>
 <SubmitRow busy={busy} label="Registrar movimentação"/>
 </form>}</FormDialog>;
}

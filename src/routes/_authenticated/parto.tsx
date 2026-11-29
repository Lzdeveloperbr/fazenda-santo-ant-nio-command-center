import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Baby, CheckCircle2, Skull } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allSowsQuery,
  fmtDate,
  littersQuery,
  livePiglets,
  todayISO,
  type Litter,
} from "@/lib/farm";
import {
  deadAfter,
  litterPayload,
  simpleFarrowingErrors,
  type SimpleFarrowing,
} from "@/lib/farm/simple-farrowing";
import { friendlyError, isMissingSchema } from "@/lib/errors";
import { usePermissions } from "@/lib/access";

export const Route = createFileRoute("/_authenticated/parto")({
  head: () => ({
    meta: [
      { title: "Registrar parto | Fazenda Santo Antônio" },
      {
        name: "description",
        content: "Dia do parto, nascidos vivos, natimortos, mumificados e mortes, em uma tela.",
      },
    ],
  }),
  component: Parto,
});

const EMPTY: SimpleFarrowing = {
  tag: "",
  date: "",
  alive: "",
  still: "",
  mummified: "",
  deadAfter: "",
};

function Parto() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const today = todayISO();
  const sows = useQuery(allSowsQuery),
    litters = useQuery(littersQuery);
  const [f, setF] = useState<SimpleFarrowing>(() => ({
    ...EMPTY,
    date: today,
    tag:
      (typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("matriz")) ||
      "",
  }));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof SimpleFarrowing) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const tag = new Map((sows.data ?? []).map((s) => [s.id, s.ear_tag]));
  const recent = (litters.data ?? []).slice(0, 15);
  const n = (v: string) => (v.trim() === "" ? 0 : Number(v) || 0);

  async function save(e: FormEvent) {
    e.preventDefault();
    const err = simpleFarrowingErrors(f, today);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      const wanted = f.tag.trim().toLowerCase();
      let sow = (sows.data ?? []).find((s) => s.ear_tag.trim().toLowerCase() === wanted);
      if (!sow) {
        if (
          !window.confirm(
            `A matriz ${f.tag.trim()} não está cadastrada. Cadastrar agora com esse número?`,
          )
        )
          return;
        const ins = await supabase
          .from("sows")
          .insert({ ear_tag: f.tag.trim() })
          .select("*")
          .single();
        if (ins.error) {
          toast.error(friendlyError(ins.error));
          return;
        }
        sow = ins.data;
      }
      // Fecha a cobertura em aberto, se o banco já tiver ciclos (sem isso, segue sem vínculo).
      const br = await supabase
        .from("breedings")
        .select("id")
        .eq("sow_id", sow.id)
        .eq("cycle_status", "ativo")
        .order("breeding_date", { ascending: false })
        .limit(1);
      const breedingId = !br.error && br.data?.[0] ? br.data[0].id : null;
      let lit = await supabase
        .from("litters")
        .insert(litterPayload(f, sow.id, breedingId))
        .select("id")
        .single();
      // Banco sem vínculo de ciclo: grava o parto mesmo assim, sem a cobertura.
      if (lit.error && breedingId && isMissingSchema(lit.error))
        lit = await supabase
          .from("litters")
          .insert(litterPayload(f, sow.id, null))
          .select("id")
          .single();
      if (lit.error) {
        toast.error(
          isMissingSchema(lit.error) && n(f.mummified) > 0
            ? "O banco ainda não guarda mumificados. Deixe Mumificados vazio (ou peça a atualização do banco) e salve de novo."
            : friendlyError(lit.error),
        );
        return;
      }
      const dead = deadAfter(f);
      if (dead > 0) {
        const ev = await supabase.from("litter_events").insert({
          litter_id: lit.data.id,
          event_type: "morte",
          quantity: dead,
          event_date: f.date,
          note: "Morte após o parto",
        });
        if (ev.error) toast.error(`Parto salvo, mas as mortes não: ${friendlyError(ev.error)}`);
      }
      await supabase.from("sows").update({ status: "lactante" }).eq("id", sow.id);
      setDone(
        `Parto da ${sow.ear_tag} salvo: ${n(f.alive)} vivos, ${n(f.still)} natimortos${n(f.mummified) ? `, ${n(f.mummified)} mumificados` : ""}${dead ? `, ${dead} morreram depois` : ""}.`,
      );
      setF({ ...EMPTY, date: today });
      void qc.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  if (perms && !perms.canWrite) return <Empty>Seu perfil é somente leitura.</Empty>;
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <SectionTitle kicker="Maternidade" title="Registrar parto" />
      {done && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/10 p-4 text-sm"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
          <p>{done}</p>
        </div>
      )}
      <form onSubmit={(e) => void save(e)} className="panel space-y-4 p-4 sm:p-6">
        <datalist id="matrizes">
          {(sows.data ?? [])
            .filter((s) => !s.archived_at)
            .map((s) => (
              <option key={s.id} value={s.ear_tag} />
            ))}
        </datalist>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Número da matriz *">
            <Input
              list="matrizes"
              value={f.tag}
              onChange={set("tag")}
              required
              className="h-14 text-xl"
              placeholder="A0131"
              autoComplete="off"
            />
          </Field>
          <Field label="Dia do parto *">
            <Input
              type="date"
              value={f.date}
              max={today}
              onChange={set("date")}
              required
              className="h-14"
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nascidos vivos *">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={40}
              value={f.alive}
              onChange={set("alive")}
              className="h-14 text-2xl font-bold"
            />
          </Field>
          <Field label="Natimortos">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={40}
              value={f.still}
              onChange={set("still")}
              className="h-14 text-2xl"
              placeholder="0"
            />
          </Field>
          <Field label="Mumificados">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={40}
              value={f.mummified}
              onChange={set("mummified")}
              className="h-14 text-2xl"
              placeholder="0"
            />
          </Field>
          <Field label="Morreram depois">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={40}
              value={f.deadAfter}
              onChange={set("deadAfter")}
              className="h-14 text-2xl"
              placeholder="0"
            />
          </Field>
        </div>
        <p className="rounded-lg bg-muted/60 p-3 text-sm">
          Total nascidos: <b>{n(f.alive) + n(f.still) + n(f.mummified)}</b> · Ficam vivos:{" "}
          <b>{Math.max(0, n(f.alive) - n(f.deadAfter))}</b>
        </p>
        <Button type="submit" disabled={busy} className="h-14 w-full text-lg">
          <Baby className="mr-2 h-5 w-5" />
          {busy ? "Salvando…" : "Salvar parto"}
        </Button>
      </form>

      <section className="space-y-3">
        <h2 className="font-bold">Últimos partos</h2>
        {litters.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : !recent.length ? (
          <Empty>Nenhum parto registrado ainda.</Empty>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {recent.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-mono font-bold">{tag.get(l.sow_id) ?? "?"}</span>{" "}
                    <span className="text-sm text-muted-foreground">
                      · {fmtDate(l.farrowing_date)}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {l.born_alive} vivos · {l.stillborn} natimortos
                    {l.mummified ? ` · ${l.mummified} mumificados` : ""} · {l.deaths} mortes ·{" "}
                    <b className="text-foreground">{livePiglets(l)} vivos agora</b>
                  </p>
                </div>
                {l.status === "maternidade" && livePiglets(l) > 0 && (
                  <AddDeath litter={l} sowTag={tag.get(l.sow_id) ?? ""} />
                )}
              </li>
            ))}
          </ul>
        )}
        <Link to="/maternidade" className="block text-center text-sm font-semibold text-primary">
          Ver a maternidade completa
        </Link>
      </section>
    </div>
  );
}

function AddDeath({ litter, sowTag }: { litter: Litter; sowTag: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const live = livePiglets(litter);
  async function save(e: FormEvent<HTMLFormElement>, close: () => void) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const q = Number(fd.get("q"));
    const date = String(fd.get("date"));
    if (!Number.isInteger(q) || q < 1 || q > live) {
      toast.error(`Informe de 1 a ${live}.`);
      return;
    }
    if (!date || date > todayISO() || date < litter.farrowing_date) {
      toast.error("Data entre o parto e hoje.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("litter_events").insert({
      litter_id: litter.id,
      event_type: "morte",
      quantity: q,
      event_date: date,
      note: String(fd.get("cause") ?? "").trim() || null,
    });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success(`${q} morte(s) registrada(s) na leitegada da ${sowTag}.`);
    void qc.invalidateQueries({ queryKey: ["litters"] });
    void qc.invalidateQueries({ queryKey: ["litter_events"] });
    close();
  }
  return (
    <FormDialog
      title={`Morte de leitão · ${sowTag}`}
      trigger={
        <Button size="sm" variant="outline">
          <Skull className="mr-1 h-4 w-4" />
          Morte
        </Button>
      }
    >
      {(close) => (
        <form className="space-y-3" onSubmit={(e) => void save(e, close)}>
          <p className="text-sm text-muted-foreground">{live} leitões vivos nesta leitegada.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantos morreram">
              <Input
                name="q"
                type="number"
                inputMode="numeric"
                min={1}
                max={live}
                defaultValue={1}
                required
                autoFocus
                className="h-14 text-2xl"
              />
            </Field>
            <Field label="Dia">
              <Input
                name="date"
                type="date"
                defaultValue={todayISO()}
                min={litter.farrowing_date}
                max={todayISO()}
                className="h-14"
              />
            </Field>
          </div>
          <Field label="Causa (opcional)">
            <Input name="cause" placeholder="Esmagamento, fraco, diarreia…" />
          </Field>
          <SubmitRow busy={busy} label="Registrar morte" />
        </form>
      )}
    </FormDialog>
  );
}

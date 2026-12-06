import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Baby, CheckCircle2, Skull } from "lucide-react";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allSowsQuery,
  breedingsQuery,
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
  sowFarrowingCheck,
  type SimpleFarrowing,
  type SowFarrowingCheck,
} from "@/lib/farm/simple-farrowing";
import { useOfflineBatch, usePendingQueue, type BatchOp } from "@/components/farm/OfflineSync";
import { usePermissions } from "@/lib/access";

export const Route = createFileRoute("/_authenticated/parto")({
  head: () => ({
    meta: [
      { title: "Registrar parto | Fazenda Santo Antônio" },
      {
        name: "description",
        content: "Dia do parto, nascidos vivos, natimortos, mumificados e mortes, em uma tela.",
      },

      { property: "og:title", content: "Registrar parto | Fazenda Santo Antônio" },
      {
        property: "og:description",
        content: "Dia do parto, nascidos vivos, natimortos, mumificados e mortes, em uma tela.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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
  const perms = usePermissions();
  const today = todayISO();
  const sows = useQuery(allSowsQuery),
    litters = useQuery(littersQuery),
    breedings = useQuery(breedingsQuery);
  const saveBatch = useOfflineBatch();
  const pendingLitters = usePendingQueue("litters");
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
  // Confere a matriz enquanto digita: parto em dobro, número trocado ou porca nova.
  const check = sowFarrowingCheck(
    f.tag,
    f.date || today,
    sows.data ?? [],
    breedings.data ?? [],
    litters.data ?? [],
  );

  async function save(e: FormEvent) {
    e.preventDefault();
    const err = simpleFarrowingErrors(f, today);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      if (
        check.kind === "pariu" &&
        !window.confirm(
          `A ${check.tag} já tem parto em ${fmtDate(check.last)}. Salvar outro parto para ela mesmo assim?`,
        )
      )
        return;
      if (
        check.kind === "gestante" &&
        check.unusual &&
        !window.confirm(
          `A ${check.tag} está no dia ${check.day} da gestação (coberta em ${fmtDate(check.breedingDate)}). O número está certo? Salvar mesmo assim?`,
        )
      )
        return;
      const wanted = f.tag.trim().toLowerCase();
      const existing = (sows.data ?? []).find(
        (s) => !s.archived_at && s.ear_tag.trim().toLowerCase() === wanted,
      );
      if (
        !existing &&
        !window.confirm(
          `A matriz ${f.tag.trim()} não está cadastrada. Cadastrar agora com esse número?`,
        )
      )
        return;
      const sowId = existing?.id ?? crypto.randomUUID();
      const tagLabel = existing?.ear_tag ?? f.tag.trim();
      // Cobertura em aberto (pela cópia local): só quando o banco já tem ciclos.
      const br = existing
        ? (breedings.data ?? [])
            .filter((b) => b.sow_id === sowId && b.cycle_status === "ativo")
            .sort((a, b) => b.breeding_date.localeCompare(a.breeding_date))[0]
        : undefined;
      const litterId = crypto.randomUUID();
      const dead = deadAfter(f);
      const ops: BatchOp[] = [
        ...(existing
          ? []
          : [
              {
                kind: "insert" as const,
                table: "sows" as const,
                payload: { id: sowId, ear_tag: tagLabel },
                label: `Cadastro da matriz ${tagLabel}`,
              },
            ]),
        {
          kind: "insert",
          table: "litters",
          payload: { id: litterId, ...litterPayload(f, sowId, br?.id ?? null) },
          label: `Parto da ${tagLabel} em ${fmtDate(f.date)}`,
        },
        ...(dead > 0
          ? [
              {
                kind: "insert" as const,
                table: "litter_events" as const,
                payload: {
                  litter_id: litterId,
                  event_type: "morte",
                  quantity: dead,
                  event_date: f.date,
                  note: "Morte após o parto",
                },
                label: `${dead} morte(s) após o parto da ${tagLabel}`,
              },
            ]
          : []),
        {
          kind: "update",
          table: "sows",
          id: sowId,
          payload: { status: "lactante" },
          label: `Matriz ${tagLabel} lactante`,
        },
      ];
      const out = await saveBatch(ops);
      if (out.state === "erro") {
        toast.error(out.message);
        return;
      }
      const resumo = `${n(f.alive)} vivos, ${n(f.still)} natimortos${n(f.mummified) ? `, ${n(f.mummified)} mumificados` : ""}${dead ? `, ${dead} morreram depois` : ""}`;
      setDone(
        out.state === "salvo"
          ? `Parto da ${tagLabel} salvo: ${resumo}.`
          : `Sem internet: parto da ${tagLabel} (${resumo}) guardado no aparelho. Vai ser enviado sozinho quando a internet voltar.`,
      );
      setF({ ...EMPTY, date: today });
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
              placeholder="Ex.: 112"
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
        <SowHint check={check} />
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
        {pendingLitters.length > 0 && (
          <ul className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            {pendingLitters.map((o) => (
              <li key={o.id}>
                {o.status === "erro" ? "⚠️" : "⏳"} {o.label} ·{" "}
                {o.status === "erro"
                  ? `recusado: ${o.error}`
                  : "guardado no aparelho, aguardando internet"}
              </li>
            ))}
          </ul>
        )}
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
                    {l.born_alive} {l.born_alive === 1 ? "vivo" : "vivos"} · {l.stillborn}{" "}
                    {l.stillborn === 1 ? "natimorto" : "natimortos"}
                    {l.mummified ? ` · ${l.mummified} mumificados` : ""} · {l.deaths}{" "}
                    {l.deaths === 1 ? "morte" : "mortes"}
                    {/* Depois do desmame os leitões saíram da porca: mostra o desmame, não "0 vivos". */}
                    {l.status === "maternidade" ? (
                      <>
                        {" · "}
                        <b className="text-foreground">{livePiglets(l)} vivos agora</b>
                      </>
                    ) : l.weaning_date ? (
                      <>
                        {" · "}
                        <b className="text-foreground">
                          {l.weaned != null ? `${l.weaned} desmamados` : "Desmamada"} em{" "}
                          {fmtDate(l.weaning_date)}
                        </b>
                      </>
                    ) : null}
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
  const saveBatch = useOfflineBatch();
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
    const out = await saveBatch([
      {
        kind: "insert",
        table: "litter_events",
        payload: {
          litter_id: litter.id,
          event_type: "morte",
          quantity: q,
          event_date: date,
          note: String(fd.get("cause") ?? "").trim() || null,
        },
        label: `${q} morte(s) na leitegada da ${sowTag}`,
      },
    ]);
    setBusy(false);
    if (out.state === "erro") {
      toast.error(out.message);
      return;
    }
    toast.success(
      out.state === "salvo"
        ? `${q} morte(s) registrada(s) na leitegada da ${sowTag}.`
        : "Sem internet: guardado no aparelho. Vai ser enviado sozinho quando a internet voltar.",
    );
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

/** Linha de conferência da matriz digitada (fica vazia enquanto não há número). */
function SowHint({ check }: { check: SowFarrowingCheck }) {
  if (check.kind === "vazio") return null;
  const warn = "rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm";
  const info = "rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground";
  if (check.kind === "pariu")
    return (
      <p role="alert" className={warn}>
        <b>Atenção:</b> a {check.tag} já tem parto em {fmtDate(check.last)}
        {check.days > 0 ? ` (há ${check.days} ${check.days === 1 ? "dia" : "dias"})` : ""}. Confira
        o número antes de salvar.
      </p>
    );
  if (check.kind === "nova")
    return (
      <p className={warn}>
        A {check.tag} não está cadastrada. Ao salvar, ela é cadastrada com esse número.
      </p>
    );
  if (check.kind === "sem_cobertura")
    return (
      <p className={info}>
        A {check.tag} não tem cobertura em aberto anotada. O parto é salvo assim mesmo.
      </p>
    );
  return (
    <p className={check.unusual ? warn : info}>
      Matriz <b className="text-foreground">{check.tag}</b> · dia {check.day} da gestação (coberta
      em {fmtDate(check.breedingDate)}).
      {check.unusual ? " Dia fora do normal para parto: confira o número." : ""}
    </p>
  );
}

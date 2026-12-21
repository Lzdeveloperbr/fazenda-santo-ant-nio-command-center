import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ClipboardPlus,
  FileSignature,
  PackagePlus,
  Printer,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, medicationsQuery, todayISO } from "@/lib/farm";
import {
  groupOf,
  MED_GROUPS,
  missingFromCatalog,
  PHOTO_CATALOG,
  ROUTE_LABEL,
} from "@/lib/farm/med-catalog";
import { friendlyError } from "@/lib/errors";
import { blockedLoad } from "@/lib/load-state";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { usePermissions } from "@/lib/access";
import type { Database } from "@/integrations/supabase/types";

type Med = Database["public"]["Tables"]["farm_medications"]["Row"];

export const Route = createFileRoute("/_authenticated/farmacia-tabela")({
  head: () => ({
    meta: [
      { title: "Tabela da farmácia | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Medicamentos da granja: para que servem, via, receita, carência e dose orientada pelo veterinário.",
      },

      { property: "og:title", content: "Tabela da farmácia | Fazenda Santo Antônio" },
      { property: "og:description", content: "Medicamentos da granja: para que servem, via, receita, carência e dose orientada pelo veterinário." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FarmaciaTabela,
});

const PRACTICES = [
  "Agulha usada vai direto para a caixa de descarte; nunca fica solta na bandeja junto com os remédios.",
  "Limpe a tampa de borracha do frasco com álcool antes de cada uso e anote no frasco a data em que foi aberto.",
  "Guarde os antibióticos separados, numa caixa só deles: fica mais fácil controlar receita e carência.",
  "Confira validade e temperatura na caixa; mantenha longe do sol e da sujeira.",
  "Todo animal que recebe antibiótico ou anti-inflamatório tem prazo (carência) antes do abate: registre o dia da aplicação.",
  "Desinfetante (Biofor) é para instalações, nunca para o animal e nunca perto da ração.",
];

function FarmaciaTabela() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const meds = useQuery(medicationsQuery);
  const [busy, setBusy] = useState(false);
  const list = meds.data ?? [];
  // Sem a lista carregada, não dá para saber o que falta (oferecer tudo duplicaria cadastros).
  const missing = meds.data ? missingFromCatalog(list.map((m) => m.name)) : [];

  async function addCatalog() {
    if (!missing.length) return;
    if (
      !window.confirm(
        `Adicionar ${missing.length} produto(s) identificados nas fotos à farmácia? Nada que já existe é alterado.`,
      )
    )
      return;
    setBusy(true);
    const { error } = await supabase.from("farm_medications").insert(
      missing.map((m) => ({
        name: m.name,
        manufacturer: m.manufacturer,
        active_ingredient: m.active_ingredient,
        therapeutic_class: m.therapeutic_class,
        indications: m.indications,
        administration_routes: m.administration_routes,
        package_volume: m.package_volume,
        requires_veterinary_prescription: m.requires_veterinary_prescription,
        warnings: m.warnings,
        notes: m.notes,
      })),
    );
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success(
      `${missing.length} produto(s) adicionados. Agora o veterinário preenche a dose de cada um.`,
    );
    void qc.invalidateQueries({ queryKey: ["farm_medications"] });
  }

  const groups = MED_GROUPS.map((g) => ({
    g,
    items: list.filter((m) => groupOf(m.therapeutic_class) === g),
  })).filter((x) => x.items.length);
  const withDose = list.filter((m) => m.vet_dose).length;

  return (
    <div className="space-y-5">
      <div className="no-print">
        <SectionTitle
          kicker="Saúde do rebanho"
          title="Tabela da farmácia"
          action={
            <>
              <Link to="/farmacia-ai">
                <Button variant="outline" size="sm">
                  Estoque e lotes
                </Button>
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                disabled={!list.length}
              >
                <Printer className="mr-1 h-4 w-4" />
                Imprimir
              </Button>
            </>
          }
        />
      </div>

      <div className="no-print rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm leading-6">
        <p className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="h-4 w-4" />O sistema não indica dose.
        </p>
        <p className="text-muted-foreground">
          A dose depende do peso, da categoria do animal e da concentração de cada produto. Ela vem
          da <b>bula</b> e do <b>médico-veterinário</b>, que a registra aqui com o nome dele.
          Antibiótico e ocitocina só com receita.
        </p>
      </div>

      {perms?.canWrite && missing.length > 0 && (
        <div className="no-print panel space-y-3 p-4">
          <p className="flex items-start gap-2 text-sm">
            <PackagePlus className="h-5 w-5 shrink-0 text-primary" />
            <span>
              <b>{missing.length} produto(s) das fotos</b> ainda não estão cadastrados:{" "}
              {missing
                .slice(0, 6)
                .map((m) => m.name)
                .join(", ")}
              {missing.length > 6 ? "…" : ""}.
            </span>
          </p>
          <Button className="w-full sm:w-auto" disabled={busy} onClick={() => void addCatalog()}>
            {busy ? "Adicionando…" : `Adicionar ${missing.length} produto(s)`}
          </Button>
        </div>
      )}

      {blockedLoad(meds) ? (
        <LoadProblem queries={[meds]} what="a farmácia da granja" />
      ) : meds.data === undefined ? (
        meds.isError ? (
          <Empty>{friendlyError(meds.error)}</Empty>
        ) : (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        )
      ) : !list.length ? (
        <Empty>
          Nenhum medicamento cadastrado ainda.
          {PHOTO_CATALOG.length && perms?.canWrite
            ? " Use o botão acima para adicionar os produtos das fotos."
            : ""}
        </Empty>
      ) : (
        <div className="print-area space-y-6">
          <header className="space-y-1">
            <h1 className="text-xl font-bold">Farmácia da granja — Fazenda Santo Antônio</h1>
            <p className="text-sm text-muted-foreground">
              {list.length} produto(s) · dose registrada pelo veterinário em {withDose} · gerado em{" "}
              {fmtDate(todayISO())}
            </p>
          </header>
          {groups.map(({ g, items }) => (
            <section key={g} className="space-y-2">
              <h2 className="border-b pb-1 text-sm font-bold uppercase tracking-wider text-primary">
                {g}
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {items.map((m) => (
                  <MedCard key={m.id} m={m} canDose={!!perms?.canManageHealth} />
                ))}
              </ul>
            </section>
          ))}
          <section className="space-y-2">
            <h2 className="border-b pb-1 text-sm font-bold uppercase tracking-wider text-primary">
              Boas práticas da farmácia
            </h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {PRACTICES.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
          <p className="text-xs text-muted-foreground">
            Informação geral de uso. Não substitui a bula nem a prescrição do médico-veterinário.
          </p>
        </div>
      )}
    </div>
  );
}

function MedCard({ m, canDose }: { m: Med; canDose: boolean }) {
  return (
    <li className="label-card panel space-y-2 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-base font-bold">{m.name}</p>
          <p className="text-xs text-muted-foreground">
            {[m.manufacturer, m.package_volume].filter(Boolean).join(" · ") || "—"}
          </p>
        </div>
        {m.requires_veterinary_prescription ? (
          <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-xs font-bold text-red-700 dark:text-red-300">
            Com receita
          </span>
        ) : (
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
            Sem receita
          </span>
        )}
      </div>
      <dl className="grid gap-1.5">
        <Row k="Princípio ativo" v={m.active_ingredient} />
        <Row k="Para que serve" v={m.indications} />
        <Row
          k="Via"
          v={(m.administration_routes ?? []).map((r) => ROUTE_LABEL[r] ?? r).join(", ") || null}
        />
        <Row
          k="Carência para abate"
          v={m.meat_withdrawal_days != null ? `${m.meat_withdrawal_days} dia(s)` : "Ver bula"}
        />
      </dl>
      <div
        className={`rounded-lg border p-2.5 ${m.vet_dose ? "border-primary/30 bg-primary/5" : "border-dashed"}`}
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Dose orientada pelo veterinário
        </p>
        {m.vet_dose ? (
          <>
            <p className="mt-1 whitespace-pre-line font-semibold">{m.vet_dose}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {m.vet_dose_by_name ?? "Veterinário"}
              {m.vet_dose_at ? ` · ${fmtDate(m.vet_dose_at.slice(0, 10))}` : ""}
            </p>
          </>
        ) : (
          <p className="mt-1 text-muted-foreground">
            A preencher pelo veterinário (conforme bula). ____________________
          </p>
        )}
        {canDose && (
          <div className="no-print mt-2">
            <DoseDialog m={m} />
          </div>
        )}
      </div>
      {m.warnings && (
        <p className="flex gap-1.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {m.warnings}
        </p>
      )}
      {m.notes && <p className="text-xs text-muted-foreground">{m.notes}</p>}
    </li>
  );
}

function Row({ k, v }: { k: string; v: string | null }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd>{v || "—"}</dd>
    </div>
  );
}

function DoseDialog({ m }: { m: Med }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>, close: () => void) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const dose = String(fd.get("dose") ?? "").trim();
    const days = String(fd.get("days") ?? "").trim();
    if (dose && dose.length < 2) {
      toast.error("Escreva a dose.");
      return;
    }
    const d = days === "" ? null : Number(days);
    if (d !== null && (!Number.isInteger(d) || d < 0 || d > 365)) {
      toast.error("Carência em dias inteiros (0 a 365).");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("farm_medications")
      .update({ vet_dose: dose || null, meat_withdrawal_days: d })
      .eq("id", m.id);
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success("Dose registrada com o seu nome.");
    void qc.invalidateQueries({ queryKey: ["farm_medications"] });
    close();
  }
  return (
    <FormDialog
      title={`Dose · ${m.name}`}
      trigger={
        <Button size="sm" variant="outline">
          {m.vet_dose ? (
            <FileSignature className="mr-1 h-4 w-4" />
          ) : (
            <ClipboardPlus className="mr-1 h-4 w-4" />
          )}
          {m.vet_dose ? "Alterar dose" : "Registrar dose"}
        </Button>
      }
    >
      {(close) => (
        <form className="space-y-3" onSubmit={(e) => void save(e, close)}>
          <p className="text-sm text-muted-foreground">
            Registre a dose conforme a bula e a sua prescrição: quantidade (mL por kg ou por
            animal), categoria, via, intervalo e duração. Fica gravada com o seu nome e a data.
          </p>
          <Field label="Dose e modo de uso">
            <Textarea
              name="dose"
              rows={4}
              defaultValue={m.vet_dose ?? ""}
              placeholder="Quantidade por kg ou por animal, categoria (leitão, porca, cachaço), via, intervalo e quantos dias"
            />
          </Field>
          <Field label="Carência para abate (dias)">
            <Input
              name="days"
              type="number"
              min={0}
              max={365}
              inputMode="numeric"
              defaultValue={m.meat_withdrawal_days ?? ""}
            />
          </Field>
          <SubmitRow busy={busy} label="Salvar" />
        </form>
      )}
    </FormDialog>
  );
}

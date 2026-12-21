import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Printer, Search } from "lucide-react";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { Field, selectCls } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allSowsQuery,
  breedingsQuery,
  fmtDate,
  littersQuery,
  SOW_STATUS,
  sowVaccinationsOf,
  sowVaccinationsQuery,
  todayISO,
} from "@/lib/farm";
import { isActiveSowStatus } from "@/lib/farm/reproduction";
import { buildSowCard, type SowCard } from "@/lib/farm/sow-card";
import { loadFailed } from "@/lib/load-state";
import { LoadProblem } from "@/components/farm/LoadProblem";
import { useVaccineSelect } from "@/components/farm/usePendingHealth";

export const Route = createFileRoute("/_authenticated/cartoes-matriz")({
  head: () => ({
    meta: [
      { title: "Cartão da porca (gaiola) | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Cartões impressos para a gaiola: identificação, coberturas, partos, vacinas e QR Code da ficha.",
      },

      { property: "og:title", content: "Cartão da porca (gaiola) | Fazenda Santo Antônio" },
      { property: "og:description", content: "Cartões impressos para a gaiola: identificação, coberturas, partos, vacinas e QR Code da ficha." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CartoesMatriz,
});

function CartoesMatriz() {
  const today = todayISO();
  const sows = useQuery(allSowsQuery),
    breedings = useQuery(breedingsQuery),
    litters = useQuery(littersQuery);
  const vaccs = useQuery({
    ...sowVaccinationsQuery,
    select: useVaccineSelect(sowVaccinationsOf),
    retry: false,
  });
  const only =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("matriz");
  const [status, setStatus] = useState("ativas");
  const [q, setQ] = useState("");
  const loading = sows.isLoading || breedings.isLoading || litters.isLoading;

  const cards: SowCard[] = useMemo(() => {
    const data = {
      breedings: breedings.data ?? [],
      litters: litters.data ?? [],
      vaccinations: vaccs.data ?? [],
    };
    return (sows.data ?? [])
      .filter((s) => !s.archived_at && isActiveSowStatus(s.status))
      .filter((s) => (only ? s.id === only : status === "ativas" || s.status === status))
      .filter((s) => !q || `${s.ear_tag} ${s.name ?? ""}`.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => a.ear_tag.localeCompare(b.ear_tag, "pt-BR", { numeric: true }))
      .slice(0, 120)
      .map((s) => buildSowCard(s, data, today));
  }, [sows.data, breedings.data, litters.data, vaccs.data, status, q, only, today]);

  return (
    <div className="space-y-5">
      <div className="no-print space-y-4">
        <SectionTitle
          kicker="Rebanho"
          title="Cartão da porca (gaiola)"
          action={
            <Button size="sm" onClick={() => window.print()} disabled={!cards.length}>
              <Printer className="mr-1 h-4 w-4" />
              Imprimir {cards.length}
            </Button>
          }
        />
        <p className="max-w-2xl text-sm text-muted-foreground">
          Ficha para pendurar na gaiola com o que está registrado no sistema. O que faltar fica em
          branco para anotar à caneta. O QR Code abre a ficha completa no celular.
        </p>
        {!only && (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Quais porcas">
              <select
                className={selectCls}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="ativas">Todas as ativas</option>
                {["gestante", "lactante", "coberta", "vazia"].map((k) => (
                  <option key={k} value={k}>
                    {SOW_STATUS[k]?.label ?? k}
                  </option>
                ))}
              </select>
            </Field>
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Brinco ou nome"
                className="h-10 pl-9"
              />
            </div>
          </div>
        )}
      </div>
      {loadFailed(sows, breedings, litters, vaccs) ? (
        <LoadProblem queries={[sows, breedings, litters, vaccs]} what="as fichas das porcas" />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : !cards.length ? (
        <Empty>Nenhuma porca ativa com esse filtro.</Empty>
      ) : (
        <div className="print-area grid gap-4 md:grid-cols-2 print:grid-cols-2 print:gap-3">
          {cards.map((c) => (
            <Card key={c.id} c={c} />
          ))}
        </div>
      )}
    </div>
  );
}

function Card({ c }: { c: SowCard }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    void QRCode.toString(`${window.location.origin}/matrizes/${c.id}`, {
      type: "svg",
      margin: 0,
      errorCorrectionLevel: "M",
    }).then(setSvg, () => setSvg(""));
  }, [c.id]);
  const blank = "________";
  const rows = Array.from({ length: 4 }, (_, i) => c.litters[i] ?? null);
  return (
    <article className="label-card space-y-2 rounded-xl border-2 border-foreground/20 bg-white p-4 text-[13px] leading-snug text-black">
      <header className="flex items-start justify-between gap-3 border-b border-black/20 pb-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-black/60">
            Fazenda Santo Antônio · Matriz
          </p>
          <p className="font-mono text-3xl font-black leading-none">{c.tag}</p>
          <p className="mt-1">
            {[c.name, c.breed].filter(Boolean).join(" · ") || "Raça: " + blank}
          </p>
          <p>
            Idade: {c.age ?? blank} · Partos: <b>{c.parity}</b> ·{" "}
            {SOW_STATUS[c.status]?.label ?? c.status}
          </p>
        </div>
        {/* SVG gerado localmente pela biblioteca a partir do endereço da ficha. */}
        {svg && (
          <div
            className="w-20 shrink-0 [&>svg]:h-auto [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        )}
      </header>
      <section>
        <p className="text-[10px] font-bold uppercase tracking-widest text-black/60">
          Cobertura atual
        </p>
        {c.breeding ? (
          <p>
            Data: <b>{fmtDate(c.breeding.date)}</b> · Reprodutor: {c.breeding.boar || blank} ·{" "}
            <b>Parto previsto: {c.breeding.expected ? fmtDate(c.breeding.expected) : blank}</b>
          </p>
        ) : (
          <p>
            Data: {blank} · Reprodutor: {blank} · Parto previsto: {blank}
          </p>
        )}
      </section>
      <section>
        <p className="text-[10px] font-bold uppercase tracking-widest text-black/60">
          Últimos partos
        </p>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-black/30 text-left">
              <th className="py-0.5">Data</th>
              <th>Vivos</th>
              <th>Natim.</th>
              <th>Mumif.</th>
              <th>Desm.</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => (
              <tr key={i} className="border-b border-black/10">
                <td className="py-1">{l ? fmtDate(l.date) : ""}</td>
                <td>{l?.alive ?? ""}</td>
                <td>{l?.still ?? ""}</td>
                <td>{l?.mummified ?? ""}</td>
                <td>{l ? (l.weaned ?? "") : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <p className="text-[10px] font-bold uppercase tracking-widest text-black/60">
          Vacinas (última dose)
        </p>
        {c.vaccines.length ? (
          <p>{c.vaccines.map((v) => `${v.name}: ${fmtDate(v.last)}`).join(" · ")}</p>
        ) : (
          <p>
            {blank} · {blank}
          </p>
        )}
      </section>
      <p className="text-[10px] text-black/70">
        Impresso em {fmtDate(todayISO())}. Confira no sistema antes de
        decidir manejo.
      </p>
    </article>
  );
}

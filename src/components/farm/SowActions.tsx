import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Baby, HeartHandshake, PiggyBank, Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/lib/access";
import { fmtDate, littersQuery, livePiglets, sowsQuery, todayISO, type Sow } from "@/lib/farm";
import { daysBetween } from "@/lib/farm/gestation";
import { WeighSow } from "@/components/farm/WeighSow";
import {
  ACTIONS,
  AdoptFromAction,
  AdoptionAction,
  EventAction,
} from "@/components/farm/LitterActions";
import { useLitterSelect } from "@/components/farm/usePendingHealth";

function Group({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border p-3">
      <p className="mb-2 flex items-center gap-2 text-sm font-bold">
        {icon}
        {title}
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 [&_button]:h-10 [&_button]:w-full [&_button]:whitespace-normal [&_button]:text-xs">
        {children}
      </div>
    </div>
  );
}

/** Ficha da matriz: botões para lançar tudo dela num lugar só. */
export function SowActions({ sow, health }: { sow: Sow; health?: ReactNode }) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const sows = useQuery(sowsQuery);
  if (perms && !perms.canWrite) return null;
  if (sow.archived_at) return null;
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const active = (litters.data ?? []).filter((l) => l.status === "maternidade");
  const mine = active.find((l) => l.sow_id === sow.id) ?? null;
  const others = active.filter((l) => l.id !== mine?.id);
  const refresh = () => void qc.invalidateQueries();
  const live = mine ? livePiglets(mine) : 0;

  return (
    <section className="no-print panel space-y-3 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold">Lançar para a {sow.ear_tag}</h2>
        <p className="text-xs text-muted-foreground">
          Tudo da porca num lugar só. O que você lançar aqui atualiza a ficha, o calendário e os
          indicadores.
        </p>
      </div>

      <Group icon={<HeartHandshake className="h-4 w-4 text-primary" />} title="Reprodução">
        <Link to="/manejo-guiado" search={{ fluxo: "cobertura", matriz: sow.id } as never}>
          <Button size="sm" variant="outline" className="h-10 w-full">
            Cobertura / inseminação
          </Button>
        </Link>
        {!mine && (
          <Link to="/parto" search={{ matriz: sow.ear_tag } as never}>
            <Button size="sm" className="h-10 w-full">
              Registrar parto
            </Button>
          </Link>
        )}
      </Group>

      {mine ? (
        <Group
          icon={<Baby className="h-4 w-4 text-primary" />}
          title={`Leitegada: ${live} ${live === 1 ? "leitão" : "leitões"} · parto ${fmtDate(mine.farrowing_date)} (${daysBetween(mine.farrowing_date, todayISO())} dias)`}
        >
          <AdoptFromAction
            l={mine}
            tag={sow.ear_tag}
            donors={others.map((o) => ({ id: o.id, label: tag(o.sow_id), live: livePiglets(o) }))}
            onDone={refresh}
          />
          <AdoptionAction
            l={mine}
            tag={sow.ear_tag}
            live={live}
            others={others.map((o) => ({ id: o.id, label: tag(o.sow_id) }))}
            onDone={refresh}
          />
          {ACTIONS.map((a) => (
            <EventAction
              key={a.type}
              a={a}
              l={mine}
              tag={sow.ear_tag}
              live={live}
              onDone={refresh}
            />
          ))}
        </Group>
      ) : (
        <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
          Sem leitegada na maternidade. Depois do parto aparecem aqui: morte de leitão, adoção,
          pesagem e desmame.
        </p>
      )}

      <Group icon={<PiggyBank className="h-4 w-4 text-primary" />} title="Saúde e peso">
        <WeighSow sow={sow} />
        {health}
      </Group>
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Scale className="h-3 w-3" /> Adoção entre porcas grava a saída e a entrada juntas.
      </p>
    </section>
  );
}

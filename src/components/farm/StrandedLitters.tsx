import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { BulkWeaning } from "@/components/farm/BulkWeaning";
import {
  breedingsQuery,
  fmtDate,
  littersQuery,
  livePiglets,
  sowsQuery,
  todayISO,
} from "@/lib/farm";
import { daysBetween } from "@/lib/farm/gestation";
import { strandedLitters } from "@/lib/farm/repro-board";
import { useLitterSelect } from "@/components/farm/usePendingHealth";

/**
 * Porca que já voltou para a reprodução mas a leitegada continua "na maternidade":
 * mostra quais são e tira os leitões dela de uma vez (registro de desmame).
 */
export function StrandedLitters() {
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const sows = useQuery(sowsQuery);
  const cycles = useQuery(breedingsQuery);
  const list = strandedLitters(litters.data ?? [], sows.data ?? [], cycles.data ?? []).filter(
    (l) => livePiglets(l) > 0,
  );
  if (!list.length) return null;
  const today = todayISO();
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  return (
    <section className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4">
      <h2 className="flex items-center gap-2 font-bold">
        <AlertTriangle className="h-5 w-5 text-amber-600" />
        Porcas que já saíram da maternidade com leitões ainda nela ({list.length})
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        A porca voltou para a reprodução (vazia, coberta ou gestante), mas os leitões continuam
        contados com ela. Registre o desmame para tirar os leitões.
      </p>
      <ul className="mt-2 space-y-0.5 text-sm">
        {list.map((l) => (
          <li key={l.id}>
            <b className="font-mono">{tag(l.sow_id)}</b> · {livePiglets(l)} leitões · parto{" "}
            {fmtDate(l.farrowing_date)} ({daysBetween(l.farrowing_date, today)} dias)
          </li>
        ))}
      </ul>
      <BulkWeaning
        litters={list.map((l) => ({ litter: l, age: daysBetween(l.farrowing_date, today) }))}
        tag={tag}
        title="Tirar os leitões dessas porcas"
        button="Tirar os leitões (desmamar)"
        intro="Registra o desmame de cada leitegada com quantos leitões saíram (já vem a conta da porca; diminua se morreu leitão lançado no geral). A cobertura ou a gestação da porca não muda. Ajuste a data se o desmame foi antes de hoje."
      />
    </section>
  );
}

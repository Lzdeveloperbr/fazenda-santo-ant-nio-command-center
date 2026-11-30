import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck2, ChevronRight } from "lucide-react";
import { breedingsQuery, fmtDate, littersQuery, sowsQuery, todayISO } from "@/lib/farm";
import { autoSchedule, type AutoItem } from "@/lib/farm/auto-schedule";

const TONE: Record<AutoItem["status"], string> = {
  atrasado: "bg-destructive/10 text-destructive border-destructive/30",
  hoje: "bg-primary/10 text-primary border-primary/30",
  proximo: "bg-muted text-muted-foreground border-border",
};
const LABEL: Record<AutoItem["status"], string> = { atrasado: "Atrasado", hoje: "Hoje", proximo: "Próximo" };

export function AutoSchedule({ only }: { only?: AutoItem["href"] }) {
  const sows = useQuery(sowsQuery);
  const cycles = useQuery(breedingsQuery);
  const litters = useQuery(littersQuery);
  const today = todayISO();
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const items = autoSchedule(cycles.data ?? [], litters.data ?? [], tag, today).filter(
    (i) => !only || i.href === only,
  );
  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <CalendarCheck2 className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-bold">Próximos manejos (automático)</h2>
          <p className="text-xs text-muted-foreground">
            Calculado pela data da cobertura e do parto. Você não precisa preencher nada. Datas
            de referência — siga o veterinário se ele indicar outra.
          </p>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
          Nenhum manejo nos próximos 14 dias. Registre uma cobertura ou um parto e as datas
          aparecem aqui sozinhas.
        </p>
      ) : (
        <ul className="mt-4 divide-y">
          {items.map((i) => (
            <li key={i.id}>
              <Link to={i.href} className="flex items-center gap-3 py-3 hover:bg-muted/40">
                <div className="w-16 shrink-0 text-center">
                  <p className="font-mono text-sm font-bold">{fmtDate(i.date).slice(0, 5)}</p>
                  <span className={`mt-1 inline-block rounded-full border px-2 text-[10px] font-semibold ${TONE[i.status]}`}>
                    {LABEL[i.status]}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{i.title}</p>
                  <p className="text-xs text-muted-foreground">{i.who} · {i.detail}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

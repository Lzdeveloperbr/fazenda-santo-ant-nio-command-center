import { useQuery } from "@tanstack/react-query";
import { MessageSquare, ShoppingBasket } from "lucide-react";
import { useFarmSchedule } from "@/components/farm/useFarmSchedule";
import { Button } from "@/components/ui/button";
import { fmtDec } from "@/lib/farm";
import { careNeeds, comingFarrowings, needsMessage, needText } from "@/lib/farm/care-needs";
import { CARRY_DAYS } from "@/lib/farm/auto-schedule";
import { DEFAULT_FARM_SETTINGS, farmSettingsQuery } from "@/lib/farm/farm-settings";
import { sendMessage } from "@/lib/share";

const AHEAD = 30;
/** O mesmo limite de atraso da lista de doses logo abaixo. */
const LATE = 90;

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Quanto de vacina, ferro e remédio vai precisar nos próximos 30 dias. */
export function CareNeeds() {
  const schedule = useFarmSchedule();
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const { today, cycles, litters } = schedule;
  // Sem os dados, a lista de doses abaixo já mostra o aviso: aqui não aparece nada.
  if (schedule.loading || schedule.failed) return null;

  const { base, doses } = schedule.build(AHEAD, CARRY_DAYS);
  const needs = careNeeds({
    today,
    ahead: AHEAD,
    back: LATE,
    doses: doses ?? [],
    calendar: base,
    litters: litters.data ?? [],
  });
  const coming = comingFarrowings(cycles.data ?? [], litters.data ?? [], today, AHEAD);
  if (!needs.length && !coming.count) return null;
  const farmName = (settings.data ?? DEFAULT_FARM_SETTINGS).farmName;

  return (
    <section className="panel mb-4 space-y-3 p-4" aria-label="Para comprar">
      <p className="eyebrow flex items-center gap-2">
        <ShoppingBasket className="h-4 w-4" />
        Para comprar · próximos {AHEAD} dias
      </p>
      {needs.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {needs.map((n) => (
            <li key={n.name} className="flex items-baseline justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="font-semibold">{n.name}</span>
                <span className="block text-muted-foreground">{needText(n)}</span>
              </span>
              <span
                className={`shrink-0 text-xs font-semibold ${n.first < today ? "text-destructive" : "text-muted-foreground"}`}
              >
                {n.first < today
                  ? "atrasada"
                  : n.first === today
                    ? "hoje"
                    : `a partir de ${ddmm(n.first)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {coming.count > 0 && (
        <p className="text-sm text-muted-foreground">
          {needs.length ? "Fora da conta: " : ""}
          {coming.count} {coming.count === 1 ? "parto previsto" : "partos previstos"} (os leitões
          deles vão precisar de ferro e vacina
          {coming.average ? `; média da granja: ${fmtDec(coming.average)} vivos por parto` : ""}).
        </p>
      )}
      {needs.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => void sendMessage(needsMessage(needs, coming, AHEAD, farmName))}
        >
          <MessageSquare className="mr-2 h-4 w-4" />
          Enviar lista no WhatsApp
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Conta a próxima dose de cada animal (a seguinte entra quando essa for anotada). Confirme
        produto e quantidade com o veterinário.
      </p>
    </section>
  );
}

// Converte os manejos previstos (calendário automático) em eventos da agenda do celular.
// São lembretes calculados pelas datas registradas: nunca viram registro sozinhos.
import type { AutoItem } from "./auto-schedule.ts";
import { holidayKind, holidayOn } from "./holidays.ts";
import type { IcsEvent } from "./ics.ts";
import { canRecordScheduledAction } from "./schedule-safety.ts";

type Protocol = Parameters<typeof canRecordScheduledAction>[1][number];

export function scheduleToEvents(
  items: AutoItem[],
  protocols: Protocol[],
  appUrl: string | null,
): IcsEvent[] {
  return items.map((i) => {
    const reference = !!i.action && !canRecordScheduledAction(i.action, protocols);
    const holiday = holidayOn(i.date);
    const description = [
      i.detail,
      i.carriedFrom
        ? `Era para ${i.carriedFrom.split("-").reverse().join("/")} e ainda não foi registrado.`
        : null,
      reference
        ? "Data de referência: confirme o protocolo com o veterinário antes de aplicar."
        : null,
      holiday ? `Atenção: ${holidayKind(holiday)} (${holiday.name}).` : null,
      "Lembrete calculado pelas datas registradas no app. Registre no app só o que foi feito.",
    ]
      .filter((x): x is string => !!x)
      .join("\n");
    return {
      uid: `${i.id}@agenda.fazenda-santo-antonio`,
      date: i.date,
      summary: `${i.title} · ${i.who}`,
      description,
      ...(appUrl ? { url: `${appUrl}${i.href}` } : {}),
    };
  });
}

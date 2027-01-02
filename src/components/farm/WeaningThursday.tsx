import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, ChevronRight, MessageSquare } from "lucide-react";
import {
  addDaysISO,
  farmQuery,
  fmtDate,
  littersQuery,
  livePiglets,
  sowsQuery,
  todayISO,
} from "@/lib/farm";
import { Button } from "@/components/ui/button";
import { sendMessage } from "@/lib/share";
import { farmSettingsQuery } from "@/lib/farm/farm-settings";
import { BulkWeaning } from "@/components/farm/BulkWeaning";
import {
  DEFAULT_WEANING_AGE,
  nextWeekday,
  weaningDateFor,
  weaningList,
  weaningMessage,
} from "@/lib/farm/weaning-day";
import { holidayKind, holidayOn } from "@/lib/farm/holidays";
import { useLitterSelect } from "@/components/farm/usePendingHealth";

/** Tela inicial: porcas que vão desmamar na quinta-feira (dia de desmame da granja). */
export function WeaningThursday() {
  const today = todayISO();
  const litters = useQuery({ ...littersQuery, select: useLitterSelect() });
  const sows = useQuery(sowsQuery);
  const farm = useQuery(farmQuery);
  const settings = useQuery({ ...farmSettingsQuery, retry: false });
  const minAge = settings.data?.weaningAgeDays ?? DEFAULT_WEANING_AGE;
  const all = litters.data ?? [];
  if (!all.some((l) => l.status === "maternidade")) return null;
  const day = nextWeekday(today);
  const list = weaningList(all, day, minAge);
  const nextDay = addDaysISO(day, 7);
  const nextList = weaningList(all, nextDay, minAge).filter(
    (n) => !list.some((i) => i.litter.id === n.litter.id),
  );
  const nextCount = nextList.length;
  const tag = (id: string) => sows.data?.find((s) => s.id === id)?.ear_tag ?? "?";
  const piglets = list.reduce((a, i) => a + livePiglets(i.litter), 0);
  const isToday = day === today;
  // Leitegadas da maternidade que ficaram fora desta quinta (mais novas que a idade mínima).
  const younger = all
    .filter((l) => l.status === "maternidade" && !list.some((i) => i.litter.id === l.id))
    .map((l) => ({
      l,
      age: Math.round((Date.parse(day) - Date.parse(l.farrowing_date)) / 86_400_000),
    }))
    .sort((a, b) => b.age - a.age);
  const nursing = list.length + younger.length;
  const holiday = holidayOn(day);
  const nextHoliday = holidayOn(nextDay);
  const nextLabel = `Quinta seguinte (${fmtDate(nextDay).slice(0, 5)}${nextHoliday ? `, ${nextHoliday.name}` : ""})`;
  // Para a equipe saber quais porcas desmamar (números, como na granja).
  const share = () =>
    sendMessage(
      weaningMessage({
        title: `${isToday ? "Desmame de hoje (quinta)" : "Desmame de quinta"}, ${fmtDate(day).slice(0, 5)}`,
        farmName: farm.data?.name ?? "Fazenda Santo Antônio",
        sows: list.map((i) => ({
          tag: tag(i.litter.sow_id),
          piglets: livePiglets(i.litter),
          age: i.age,
        })),
        holiday: holiday?.name,
        next: { label: nextLabel, tags: nextList.map((n) => tag(n.litter.sow_id)) },
      }),
    );

  return (
    <section className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <CalendarDays className="h-5 w-5 text-primary" />
            {isToday
              ? "Desmame de hoje (quinta)"
              : `Desmame de quinta-feira, ${fmtDate(day).slice(0, 5)}`}
          </h2>
          <p className="text-xs text-muted-foreground">
            Leitegadas com {minAge} dias ou mais na quinta. As mais novas, e as que não forem
            desmamadas, ficam para a quinta seguinte.
          </p>
        </div>
        <span className="rounded-full bg-primary/15 px-2.5 py-1 text-sm font-bold text-primary">
          {list.length}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Na maternidade agora: <b className="text-foreground">{nursing} leitegada(s)</b>. Saem nesta
        quinta as que terão {minAge} dias ou mais.{" "}
        <Link to="/configuracoes" search={{ aba: "parametros" } as never} className="underline">
          Mudar idade mínima
        </Link>
      </p>
      {holiday && (
        <p
          role="note"
          className="mt-2 flex items-start gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <b>
              Esta quinta é {holidayKind(holiday)}: {holiday.name}.
            </b>{" "}
            Combinem se o desmame continua nesse dia ou muda de data.
          </span>
        </p>
      )}
      {list.length ? (
        <>
          <ul className="mt-3 divide-y">
            {list.map(({ litter, age }) => (
              <li key={litter.id}>
                <Link
                  to="/matrizes/$sowId"
                  params={{ sowId: litter.sow_id }}
                  className="flex items-center gap-3 py-2.5"
                >
                  <span className="min-w-[4.5rem] font-mono text-lg font-bold">
                    {tag(litter.sow_id)}
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <b>{livePiglets(litter)} leitões</b>
                    <span className="block text-xs text-muted-foreground">
                      {age} dias na quinta · parto {fmtDate(litter.farrowing_date)}
                      {weaningDateFor(litter.farrowing_date, minAge) < day && (
                        <b className="font-medium text-warn">
                          {" "}
                          · era para{" "}
                          {fmtDate(weaningDateFor(litter.farrowing_date, minAge)).slice(0, 5)}
                        </b>
                      )}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
            Total: <b>{list.length} porca(s)</b> e <b>{piglets} leitões</b> para desmamar.
            {nextCount > 0 && (
              <span className="block text-xs text-muted-foreground">
                {nextLabel}: {nextList.map((n) => tag(n.litter.sow_id)).join(", ")}.
              </span>
            )}
          </p>
          {isToday && <BulkWeaning litters={list} tag={tag} />}
          {/* Sem a lista das porcas, os números sairiam como "?". */}
          <Button
            type="button"
            variant="outline"
            className="mt-2 h-11 w-full"
            disabled={!sows.data}
            onClick={() => void share()}
          >
            <MessageSquare className="mr-1 h-4 w-4" />
            Mandar a lista no WhatsApp
          </Button>
          {younger.length > 0 && <YoungerList younger={younger} tag={tag} minAge={minAge} />}
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">
          Nenhuma porca com idade de desmame nesta quinta.
          {nextCount > 0 && (
            <span className="mt-1 block">
              {nextLabel}:{" "}
              <b className="text-foreground">
                {nextList.map((n) => tag(n.litter.sow_id)).join(", ")}
              </b>
            </span>
          )}
        </p>
      )}
      {!list.length && younger.length > 0 && (
        <YoungerList younger={younger} tag={tag} minAge={minAge} />
      )}
    </section>
  );
}

function YoungerList({
  younger,
  tag,
  minAge,
}: {
  younger: { l: { id: string; sow_id: string; farrowing_date: string }; age: number }[];
  tag: (id: string) => string;
  minAge: number;
}) {
  return (
    <details className="mt-2 rounded-xl border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">
        Ficam para depois: {younger.length} (menos de {minAge} dias na quinta)
      </summary>
      <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
        {younger.map(({ l, age }) => (
          <li key={l.id}>
            <b className="font-mono text-foreground">{tag(l.sow_id)}</b> · {age} dias na quinta ·
            parto {fmtDate(l.farrowing_date)}
          </li>
        ))}
      </ul>
    </details>
  );
}

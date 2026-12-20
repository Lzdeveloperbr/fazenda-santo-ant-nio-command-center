import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CalendarClock, ChevronRight, History, Syringe } from "lucide-react";
import { fmtDate } from "@/lib/farm";
import { addDays } from "@/lib/farm/gestation";
import { readDoseNote, type DueDose } from "@/lib/farm/vaccine-doses";
import { useFarmSchedule } from "@/components/farm/useFarmSchedule";
import { LoadProblem } from "@/components/farm/LoadProblem";

/** Doses atrasadas há mais que isso saem da lista (confira no histórico do animal). */
const LATE_LIMIT = 90;
const AHEAD = 60;

const GROUPS: { status: DueDose["status"]; title: string; tone: string; dot: string }[] = [
  { status: "atrasada", title: "Atrasadas", tone: "text-destructive", dot: "bg-destructive" },
  { status: "hoje", title: "Hoje", tone: "text-primary", dot: "bg-primary" },
  { status: "proxima", title: "Próximos 7 dias", tone: "text-warn", dot: "bg-warn" },
  { status: "programada", title: "Depois", tone: "text-foreground", dot: "bg-muted-foreground" },
];

const SOURCE: Record<DueDose["source"], string> = {
  protocolo: "Protocolo",
  referencia: "Referência",
  suiseng: "Bula SUISENG",
  anotada: "Data anotada",
};

const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");

/** De onde veio a data, sem repetir a origem ("Data anotada · Data anotada na…"). */
const sourceLine = (d: DueDose) => {
  const basis = d.basis.replace(/^Referência:\s*/i, "");
  const source = SOURCE[d.source];
  return basis.toLowerCase().startsWith(source.toLowerCase()) ? basis : `${source} · ${basis}`;
};

/**
 * Dose de matriz abre a ficha dela. Se é de hoje ou está atrasada, o formulário de vacina
 * já abre preenchido (mesmo atalho do "Registrar" da tela inicial; salvar confirma a aplicação).
 * Vacina da leitegada inteira (hoje ou atrasada) abre a ficha da mãe com a leitegada marcada.
 * O resto segue para a tela onde é registrado.
 */
const linkFor = (d: DueDose) => {
  const now = d.status === "hoje" || d.status === "atrasada";
  if (d.target === "matriz" && d.sowId)
    return {
      to: "/matrizes/$sowId",
      params: { sowId: d.sowId },
      search: (now ? { vacina: d.vaccine } : {}) as never,
    } as const;
  const a = d.action;
  if (now && a?.type === "litter" && a.kind === "vacina")
    return {
      to: "/matrizes/$sowId",
      params: { sowId: a.sowId },
      search: { vacina: d.vaccine, leitegada: a.litterId } as never,
    } as const;
  return { to: d.href } as const;
};

/** Vacinas organizadas por dose: atrasadas, hoje, próximos 7 dias e depois, e as últimas aplicadas. */
export function DoseBoard() {
  const schedule = useFarmSchedule();
  const { today, doseRecs } = schedule;
  const { doses } = schedule.build(AHEAD, LATE_LIMIT);
  const [open, setOpen] = useState<Set<DueDose["status"]>>(
    new Set(["atrasada", "hoje", "proxima"]),
  );
  const list = (doses ?? []).filter(
    (d) => d.daysLate <= LATE_LIMIT && d.date <= addDays(today, AHEAD),
  );
  const tagOf = useMemo(() => {
    const m = new Map((schedule.sows.data ?? []).map((s) => [s.id, s.ear_tag]));
    return (id: string | null) => (id ? (m.get(id) ?? "?") : "?");
  }, [schedule.sows.data]);
  const recent = useMemo(
    () =>
      [...(doseRecs.data ?? [])]
        .sort((a, b) => b.vaccination_date.localeCompare(a.vaccination_date))
        .slice(0, 12),
    [doseRecs.data],
  );

  // Com a cópia do aparelho, as doses aparecem mesmo se a atualização falhar; sem cópia e sem
  // as vacinas já registradas, a lista diria "nenhuma dose" ou pediria doses já aplicadas.
  if (schedule.failed) return <LoadProblem queries={schedule.queries} what="as vacinas" />;
  if (schedule.loading || !doses)
    return <p className="panel p-5 text-sm text-muted-foreground">Carregando as doses…</p>;

  return (
    <div className="space-y-5">
      <section className="panel p-4 sm:p-5" aria-label="Próximas doses">
        <div className="flex items-start gap-2.5">
          <CalendarClock className="mt-1 h-5 w-5 shrink-0 text-primary" strokeWidth={1.8} />
          <div>
            <h2 className="text-xl font-semibold">Próximas doses</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              1ª dose, 2ª dose e reforço de cada animal, pela data anotada, pelo protocolo do
              veterinário ou pela bula do SUISENG. Uma linha por animal e vacina.
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {GROUPS.map((g) => (
            <div key={g.status} className="rounded-xl bg-muted px-1.5 py-2.5 text-center">
              <p className={`text-2xl font-semibold leading-none tabular-nums ${g.tone}`}>
                {list.filter((d) => d.status === g.status).length}
              </p>
              <p className="mt-1 text-[11px] leading-tight text-muted-foreground">{g.title}</p>
            </div>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="mt-4 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
            Nenhuma dose prevista. Ao registrar uma vacina, a data da próxima dose aparece aqui.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {GROUPS.map((g) => {
              const items = list.filter((d) => d.status === g.status);
              if (!items.length) return null;
              const isOpen = open.has(g.status);
              return (
                <div key={g.status} className="rounded-xl border border-border">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpen((o) => {
                        const n = new Set(o);
                        if (n.has(g.status)) n.delete(g.status);
                        else n.add(g.status);
                        return n;
                      })
                    }
                    className="flex min-h-12 w-full items-center justify-between gap-2 px-3 text-left"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span className={`h-2 w-2 rounded-full ${g.dot}`} />
                      {g.title}
                      <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">
                        {items.length}
                      </span>
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-90" : ""}`}
                    />
                  </button>
                  {isOpen && (
                    <ul className="divide-y divide-border border-t border-border">
                      {items.map((d) => (
                        <li key={d.id}>
                          <Link
                            {...linkFor(d)}
                            className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/60"
                          >
                            <span className="w-12 shrink-0 text-center leading-tight">
                              <span className={`block text-sm font-semibold ${g.tone}`}>
                                {fmtDate(d.date).slice(0, 5)}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
                                {d.status === "atrasada" ? `${d.daysLate}d atrás` : weekday(d.date)}
                              </span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-semibold">
                                {d.who}
                                {d.label && (
                                  <span className="ml-1.5 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                                    {d.label}
                                  </span>
                                )}
                              </span>
                              <span className="block text-xs text-foreground/80">{d.vaccine}</span>
                              <span className="block text-[11px] leading-snug text-muted-foreground">
                                {sourceLine(d)}
                              </span>
                              {d.review && (
                                <span className="mt-0.5 block text-[11px] font-medium text-warn">
                                  Conferir as datas com o veterinário
                                </span>
                              )}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Data prevista não confirma aplicação. Doses atrasadas há mais de {LATE_LIMIT} dias e
          previstas para depois de {AHEAD} dias não aparecem aqui.
        </p>
      </section>

      <section className="panel p-4 sm:p-5" aria-label="Vacinas aplicadas recentemente">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <History className="h-5 w-5 text-primary" strokeWidth={1.8} />
          Aplicadas recentemente
        </h2>
        {recent.length === 0 ? (
          <p className="mt-3 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
            Nenhuma vacina registrada ainda.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {recent.map((r) => {
              const note = readDoseNote(r.notes);
              const litter = r.litter_id
                ? schedule.litters.data?.find((l) => l.id === r.litter_id)
                : undefined;
              const who =
                r.animal_scope === "matriz"
                  ? `Matriz ${tagOf(r.sow_id)}`
                  : r.animal_scope === "leitao"
                    ? `Leitão ${r.piglet_identifier ?? ""} (da ${tagOf(litter?.sow_id ?? r.sow_id)})`
                    : r.animal_scope === "leitegada"
                      ? `Leitegada da ${tagOf(litter?.sow_id ?? r.sow_id)}`
                      : r.target_group || "Grupo";
              return (
                <li key={r.id} className="flex items-start gap-3 py-2.5">
                  <Syringe className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {who}
                      {note && (
                        <span className="ml-1.5 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                          {note.label}
                        </span>
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {r.vaccine_name} · aplicada em {fmtDate(r.vaccination_date)}
                      {r.next_due_date
                        ? ` · ${note?.next ?? "próxima"} em ${fmtDate(r.next_due_date)}`
                        : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

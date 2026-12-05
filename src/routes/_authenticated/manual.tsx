import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  ChevronRight,
  Lightbulb,
  Printer,
  Search,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { SectionTitle } from "@/components/farm/Kpi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CHAPTERS,
  MANUAL_GROUPS,
  searchManual,
  type Block,
  type Chapter,
} from "@/lib/manual/content";
import { FIGURES } from "@/lib/manual/figures";

export const Route = createFileRoute("/_authenticated/manual")({
  head: () => ({
    meta: [
      { title: "Manual da granja | Fazenda Santo Antônio" },
      {
        name: "description",
        content:
          "Manual prático: rotina, cachaço, coleta e preparo de sêmen, cio, inseminação, gestação, parto, leitões, doenças, remédios e lucro.",
      },

      { property: "og:title", content: "Manual da granja | Fazenda Santo Antônio" },
      { property: "og:description", content: "Manual prático: rotina, cachaço, coleta e preparo de sêmen, cio, inseminação, gestação, parto, leitões, doenças, remédios e lucro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Manual,
});

function readChapter(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("c");
}

function Manual() {
  const [cid, setCid] = useState<string | null>(readChapter);
  const [q, setQ] = useState("");
  useEffect(() => {
    const onPop = () => setCid(readChapter());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const open = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("c", id);
    else url.searchParams.delete("c");
    window.history.pushState(null, "", url);
    setCid(id);
    window.scrollTo({ top: 0 });
  };
  const chapter = CHAPTERS.find((c) => c.id === cid) ?? null;
  const found = useMemo(() => searchManual(q), [q]);

  if (chapter) return <ChapterView c={chapter} open={open} />;

  return (
    <div className="space-y-5">
      <SectionTitle kicker="Dia a dia" title="Manual da granja" />
      <p className="max-w-2xl text-sm text-muted-foreground">
        O que a equipe precisa saber, em passos simples: do cachaço e da inseminação até o parto, os
        leitões, as doenças e o lucro. Funciona sem internet. Números são referências gerais: o
        técnico, o veterinário e o fabricante definem o procedimento da granja.
      </p>
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar: cio, sêmen, parto, diarreia, ferro…"
          className="h-11 pl-9"
          aria-label="Buscar no manual"
        />
      </div>
      {!found.length && (
        <p className="text-sm text-muted-foreground">Nada encontrado. Tente outra palavra.</p>
      )}
      {MANUAL_GROUPS.map((g) => {
        const list = found.filter((c) => c.group === g);
        if (!list.length) return null;
        return (
          <section key={g} className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              {g}
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => open(c.id)}
                  className="flex items-center gap-3 rounded-xl border bg-card p-3 text-left transition hover:border-primary/50 hover:bg-accent/40"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-sm font-bold text-primary">
                    {CHAPTERS.indexOf(c) + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-tight">{c.title}</span>
                    <span className="block text-xs text-muted-foreground">{c.summary}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ChapterView({ c, open }: { c: Chapter; open: (id: string | null) => void }) {
  const i = CHAPTERS.indexOf(c);
  const prev = CHAPTERS[i - 1],
    next = CHAPTERS[i + 1];
  return (
    <article className="print-area mx-auto max-w-3xl space-y-5">
      <div className="no-print flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => open(null)}>
          <ArrowLeft className="mr-1 h-4 w-4" />
          Capítulos
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer className="mr-1 h-4 w-4" />
          Imprimir
        </Button>
      </div>
      <header>
        <p className="text-xs font-bold uppercase tracking-widest text-primary">
          {c.group} · Capítulo {i + 1}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{c.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{c.summary}</p>
      </header>
      {c.sections.map((s) => (
        <section key={s.h} className="space-y-3 [&>p]:clear-none after:block after:clear-both">
          <h2 className="border-b pb-1 text-lg font-semibold">{s.h}</h2>
          {s.blocks.map((b, k) => (
            <BlockView key={k} b={b} />
          ))}
        </section>
      ))}
      <nav className="no-print grid gap-2 border-t pt-4 sm:grid-cols-2">
        {prev ? (
          <Button
            variant="outline"
            className="h-auto justify-start py-2"
            onClick={() => open(prev.id)}
          >
            <ArrowLeft className="mr-2 h-4 w-4 shrink-0" />
            <span className="truncate">{prev.title}</span>
          </Button>
        ) : (
          <span />
        )}
        {next && (
          <Button className="h-auto justify-end py-2" onClick={() => open(next.id)}>
            <span className="truncate">{next.title}</span>
            <ArrowRight className="ml-2 h-4 w-4 shrink-0" />
          </Button>
        )}
      </nav>
    </article>
  );
}

const CALLOUT = {
  tip: { cls: "border-emerald-500/40 bg-emerald-500/10", Icon: Lightbulb },
  warn: { cls: "border-amber-500/50 bg-amber-500/10", Icon: AlertTriangle },
  vet: { cls: "border-sky-500/40 bg-sky-500/10", Icon: Stethoscope },
  no: { cls: "border-red-500/40 bg-red-500/10", Icon: XCircle },
} as const;

function BlockView({ b }: { b: Block }) {
  switch (b.t) {
    case "p":
      return <p className="leading-relaxed">{b.text}</p>;
    case "list":
      return (
        <ul className="list-disc space-y-1 pl-5">
          {b.items.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol className="space-y-2">
          {b.items.map((x, n) => (
            <li key={x} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                {n + 1}
              </span>
              <span className="pt-0.5">{x}</span>
            </li>
          ))}
        </ol>
      );
    case "table":
      return (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                {b.head.map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r) => (
                <tr key={r.join("|")} className="border-t align-top">
                  {r.map((cell, k) => (
                    <td key={k} className={k === 0 ? "px-3 py-2 font-medium" : "px-3 py-2"}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "fig": {
      const f = FIGURES[b.id];
      if (!f) return null;
      if (b.arg)
        return (
          <div
            className="float-left mr-3 h-12 w-12 overflow-hidden rounded-lg"
            dangerouslySetInnerHTML={{ __html: f(b.arg) }}
          />
        );
      return (
        <figure className="rounded-xl border bg-white p-3 text-black">
          {/* Desenho SVG fixo do próprio app (sem dados do usuário). */}
          <div className="mx-auto max-w-xl" dangerouslySetInnerHTML={{ __html: f(b.arg) }} />
          {b.caption && (
            <figcaption className="mt-2 text-center text-xs text-black/60">{b.caption}</figcaption>
          )}
        </figure>
      );
    }
    case "link":
      return (
        <Link
          to={b.to}
          className="no-print inline-flex items-center gap-2 rounded-lg border border-primary/40 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/10"
        >
          <BookOpenCheck className="h-4 w-4" />
          {b.label}
          <ChevronRight className="h-4 w-4" />
        </Link>
      );
    default: {
      const { cls, Icon } = CALLOUT[b.t];
      return (
        <div className={`rounded-xl border p-3 ${cls}`}>
          <p className="flex items-center gap-2 font-semibold">
            <Icon className="h-4 w-4 shrink-0" />
            {b.title}
          </p>
          {b.text && <p className="mt-1 text-sm leading-relaxed">{b.text}</p>}
          {b.items && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {b.items.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
        </div>
      );
    }
  }
}

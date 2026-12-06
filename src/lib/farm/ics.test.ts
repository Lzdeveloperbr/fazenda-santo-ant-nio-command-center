import { describe, expect, it } from "vitest";
import { buildIcs, icsEscape, icsFold } from "../../../supabase/functions/_shared/ics.ts";
import { scheduleToEvents } from "../../../supabase/functions/_shared/farm-calendar.ts";
import type { AutoItem } from "./auto-schedule";

const bytes = (s: string) => new TextEncoder().encode(s).length;
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("agenda do celular (iCalendar)", () => {
  it("escapa ponto e vírgula, vírgula, barra e quebra de linha", () => {
    const B = String.fromCharCode(92); // barra invertida, escrita por código para não haver dúvida
    expect(icsEscape(`a;b,c${B}d\ne`)).toBe(`a${B};b${B},c${B}${B}d${B}ne`);
    expect([...icsEscape(";")].map((c) => c.charCodeAt(0))).toEqual([92, 59]);
    expect(icsEscape("x\r\ny")).toBe(`x${B}ny`);
  });

  it("quebra linhas longas em até 75 bytes sem cortar acentos", () => {
    const line = `SUMMARY:${"Vacinação ção ã é ".repeat(12)}🐷 fim`;
    const folded = icsFold(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(bytes(p)).toBeLessThanOrEqual(75);
    for (const p of parts.slice(1)) expect(p.startsWith(" ")).toBe(true);
    expect(unfold(folded)).toBe(line);
    expect(icsFold("curta")).toBe("curta");
  });

  it("monta eventos de dia inteiro, sem repetir e ignorando datas ruins", () => {
    const ics = buildIcs({
      name: "Manejos · Granja",
      now: new Date("2026-12-06T14:05:09.123Z"),
      events: [
        {
          uid: "a@x",
          date: "2026-12-31",
          summary: "Desmame · Leitegada da 131",
          url: "https://app.test/maternidade",
        },
        { uid: "a@x", date: "2026-12-31", summary: "repetido" },
        { uid: "b@x", date: "31/12/2026", summary: "data ruim" },
        { uid: "c@x", date: "2026-12-10", summary: "Parto, previsto", url: "javascript:alert(1)" },
      ],
    });
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.split("\r\n").every((l) => !l.includes("\n"))).toBe(true);
    const text = unfold(ics);
    expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(text).toContain("X-WR-CALNAME:Manejos · Granja");
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(text).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101");
    expect(text).toContain("DTSTAMP:20261206T140509Z");
    expect(text).toContain("URL:https://app.test/maternidade");
    expect(text).not.toContain("javascript:");
    expect(text).toContain("SUMMARY:Parto\\, previsto");
    expect(text).not.toContain("repetido");
    expect(text).not.toContain("data ruim");
    expect(text.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
  });

  it("lembrete de vacina sem protocolo validado avisa que é referência; feriado avisa", () => {
    const base: AutoItem = {
      id: "lit1-vacina",
      date: "2026-06-04",
      title: "Vacina dos leitões",
      detail: "7 a 10 dias de vida",
      who: "Leitegada da 131",
      href: "/maternidade",
      status: "proximo",
      action: { type: "litter", litterId: "lit1", sowId: "s1", kind: "vacina", name: "Circovírus" },
    };
    const [semProtocolo] = scheduleToEvents([base], [], "https://app.test");
    expect(semProtocolo!.uid).toBe("lit1-vacina@agenda.fazenda-santo-antonio");
    expect(semProtocolo!.summary).toBe("Vacina dos leitões · Leitegada da 131");
    expect(semProtocolo!.url).toBe("https://app.test/maternidade");
    expect(semProtocolo!.description).toContain("Data de referência");
    expect(semProtocolo!.description).toContain("ponto facultativo (Corpus Christi)");

    const validado = {
      active: true,
      validated_at: "2026-01-01",
      name: "Circovírus",
      product: null,
      target: "leitegada",
      kind: "vacina",
    };
    const [comProtocolo] = scheduleToEvents([{ ...base, date: "2026-06-05" }], [validado], null);
    expect(comProtocolo!.description).not.toContain("Data de referência");
    expect(comProtocolo!.description).not.toContain("feriado");
    expect(comProtocolo!.url).toBeUndefined();
  });
});

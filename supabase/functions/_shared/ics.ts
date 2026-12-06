// Calendário no formato iCalendar (RFC 5545), para assinar no Google Agenda ou no iPhone.
// Eventos de dia inteiro: lembretes, não registros.

export type IcsEvent = {
  /** Identificador estável: o mesmo manejo mantém o mesmo evento a cada atualização. */
  uid: string;
  /** AAAA-MM-DD */
  date: string;
  summary: string;
  description?: string;
  url?: string;
};

const BACKSLASH = String.fromCharCode(92);

/** Escapa texto: barra invertida, ponto e vírgula, vírgula e quebras de linha. */
export function icsEscape(text: string): string {
  return text.replace(/\r\n|\r|\n|[\\;,]/g, (ch) =>
    ch === "\r\n" || ch === "\r" || ch === "\n" ? `${BACKSLASH}n` : BACKSLASH + ch,
  );
}

const encoder = new TextEncoder();

/** Quebra linhas acima de 75 bytes (UTF-8) sem cortar letras acentuadas nem emojis. */
export function icsFold(line: string): string {
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > 75) {
      parts.push(current);
      current = ` ${ch}`;
      size = 1 + n;
    } else {
      current += ch;
      size += n;
    }
  }
  parts.push(current);
  return parts.join("\r\n");
}

const compact = (date: string) => date.replaceAll("-", "");
const nextDay = (date: string) => {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
const stamp = (d: Date) =>
  d
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/[-:]/g, "");

export function buildIcs(opts: {
  name: string;
  description?: string;
  events: IcsEvent[];
  now: Date;
  refreshHours?: number;
}): string {
  const refresh = Math.max(1, Math.round(opts.refreshHours ?? 6));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fazenda Santo Antonio//Agenda da granja//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(opts.name)}`,
    "X-WR-TIMEZONE:America/Sao_Paulo",
    ...(opts.description ? [`X-WR-CALDESC:${icsEscape(opts.description)}`] : []),
    `REFRESH-INTERVAL;VALUE=DURATION:PT${refresh}H`,
    `X-PUBLISHED-TTL:PT${refresh}H`,
  ];
  const seen = new Set<string>();
  for (const e of opts.events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || seen.has(e.uid)) continue;
    seen.add(e.uid);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${icsEscape(e.uid)}`,
      `DTSTAMP:${stamp(opts.now)}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`,
      `SUMMARY:${icsEscape(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${icsEscape(e.description)}`] : []),
      ...(e.url && /^https?:\/\/[^\s"<>]+$/.test(e.url) ? [`URL:${e.url}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

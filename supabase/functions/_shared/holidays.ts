// Feriados nacionais do Brasil, calculados aqui mesmo (sem internet e sem chave).
// Fixos: Lei 662/1949, Lei 6.802/1980 (Aparecida) e Lei 14.759/2023 (Consciência Negra,
// nacional desde 2024). Móveis pela Páscoa: Sexta-feira Santa (feriado), Carnaval e
// Corpus Christi (pontos facultativos nacionais; em muitas cidades são feriado).
// Feriados estaduais e municipais não entram: cada granja confere os da sua cidade.

export type Holiday = { date: string; name: string; optional: boolean };

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const shift = (date: string, days: number) => {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
};

/** Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

const cache = new Map<number, Holiday[]>();

/** Feriados nacionais do ano, em ordem de data. */
export function brazilHolidays(year: number): Holiday[] {
  const hit = cache.get(year);
  if (hit) return hit;
  const easter = easterSunday(year);
  const list: Holiday[] = [
    { date: iso(year, 1, 1), name: "Confraternização Universal", optional: false },
    { date: shift(easter, -48), name: "Carnaval", optional: true },
    { date: shift(easter, -47), name: "Carnaval", optional: true },
    { date: shift(easter, -2), name: "Sexta-feira Santa", optional: false },
    { date: iso(year, 4, 21), name: "Tiradentes", optional: false },
    { date: iso(year, 5, 1), name: "Dia do Trabalho", optional: false },
    { date: shift(easter, 60), name: "Corpus Christi", optional: true },
    { date: iso(year, 9, 7), name: "Independência do Brasil", optional: false },
    { date: iso(year, 10, 12), name: "Nossa Senhora Aparecida", optional: false },
    { date: iso(year, 11, 2), name: "Finados", optional: false },
    { date: iso(year, 11, 15), name: "Proclamação da República", optional: false },
    ...(year >= 2024
      ? [{ date: iso(year, 11, 20), name: "Consciência Negra", optional: false }]
      : []),
    { date: iso(year, 12, 25), name: "Natal", optional: false },
  ].sort((x, y) => x.date.localeCompare(y.date));
  cache.set(year, list);
  return list;
}

/** Feriado nacional na data (AAAA-MM-DD), se houver. */
export function holidayOn(date: string): Holiday | null {
  const year = Number(date.slice(0, 4));
  if (!Number.isInteger(year)) return null;
  return brazilHolidays(year).find((h) => h.date === date) ?? null;
}

/** Feriados entre duas datas (inclusive). */
export function holidaysBetween(from: string, to: string): Holiday[] {
  const out: Holiday[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    out.push(...brazilHolidays(y).filter((h) => h.date >= from && h.date <= to));
  }
  return out;
}

/** "feriado" ou "ponto facultativo", para mostrar junto do nome. */
export const holidayKind = (h: Holiday) => (h.optional ? "ponto facultativo" : "feriado");

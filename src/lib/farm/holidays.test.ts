import { describe, expect, it } from "vitest";
import { brazilHolidays, easterSunday, holidayKind, holidayOn, holidaysBetween } from "./holidays";

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

describe("feriados nacionais", () => {
  it("Páscoa nos anos conhecidos", () => {
    expect(easterSunday(2000)).toBe("2000-04-23");
    expect(easterSunday(2019)).toBe("2019-04-21");
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2025)).toBe("2025-04-20");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
  });

  it("datas móveis de 2026 e 2027", () => {
    const y26 = brazilHolidays(2026);
    expect(y26.filter((h) => h.name === "Carnaval").map((h) => h.date)).toEqual([
      "2026-02-16",
      "2026-02-17",
    ]);
    expect(holidayOn("2026-04-03")?.name).toBe("Sexta-feira Santa");
    expect(holidayOn("2026-06-04")).toEqual({
      date: "2026-06-04",
      name: "Corpus Christi",
      optional: true,
    });
    expect(holidayOn("2027-05-27")?.name).toBe("Corpus Christi");
  });

  it("Corpus Christi cai sempre numa quinta (dia de desmame)", () => {
    for (let y = 2024; y <= 2040; y++) {
      const cc = brazilHolidays(y).find((h) => h.name === "Corpus Christi")!;
      expect(weekday(cc.date)).toBe(4);
    }
  });

  it("fixos, Consciência Negra a partir de 2024 e ordem por data", () => {
    expect(holidayOn("2026-11-20")?.name).toBe("Consciência Negra");
    expect(holidayOn("2023-11-20")).toBeNull();
    expect(holidayOn("2026-12-25")?.name).toBe("Natal");
    expect(holidayOn("2026-12-24")).toBeNull();
    expect(holidayOn("data ruim")).toBeNull();
    const dates = brazilHolidays(2026).map((h) => h.date);
    expect(dates).toEqual([...dates].sort());
    expect(brazilHolidays(2026)).toHaveLength(13);
  });

  it("intervalo atravessando o ano e tipo do dia", () => {
    expect(holidaysBetween("2026-12-20", "2027-01-05").map((h) => h.name)).toEqual([
      "Natal",
      "Confraternização Universal",
    ]);
    expect(holidayKind(holidayOn("2026-06-04")!)).toBe("ponto facultativo");
    expect(holidayKind(holidayOn("2026-09-07")!)).toBe("feriado");
  });
});

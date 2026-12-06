import { describe, it, expect } from "vitest";
import { curtainReview, internalThermalCheck, upcomingWeather, localWeatherTime, FARM_WEATHER_LOCATION, THERMAL_REFERENCE, type WeatherHour } from "./ambience";
const h: WeatherHour = { time: "2026-12-06T15:00:00Z", temperature: 30, humidity: 60, windKmh: 10, rainMm: 0, symbol: "clearsky_day" };
describe("ambiência da maternidade", () => {
  it("localização regional é Poloni/SP, não uma cidade de exemplo", () => {
    expect(FARM_WEATHER_LOCATION.label).toBe("Poloni, SP");
    expect(FARM_WEATHER_LOCATION.latitude).toBe(-20.7853);
    expect(FARM_WEATHER_LOCATION.longitude).toBe(-49.8236);
  });
  it("referência da porca é máximo 24°C", () => {
    expect(THERMAL_REFERENCE.sowMax).toBe(24);
    expect(internalThermalCheck(24, null).sow).toBe("belowMax");
    expect(internalThermalCheck(25, null).sow).toBe("hot");
  });
  it("referência mínima dos recém-nascidos é 32°C", () => {
    expect(THERMAL_REFERENCE.newbornMin).toBe(32);
    expect(internalThermalCheck(null, 31).newborn).toBe("cold");
    expect(internalThermalCheck(null, 32).newborn).toBe("aboveMin");
  });
  it("sem medição interna não presume conforto", () => {
    expect(internalThermalCheck(null, null)).toEqual({ sow: "unknown", newborn: "unknown" });
    expect(internalThermalCheck(NaN, 100)).toEqual({ sow: "unknown", newborn: "unknown" });
  });
  it("chuva prioriza inspeção do lado exposto mesmo com calor", () => {
    expect(curtainReview({ ...h, rainMm: 2 }).kind).toBe("rain");
    expect(curtainReview(h).kind).toBe("heat");
    expect(curtainReview({ ...h, temperature: 24 }).kind).toBe("check");
  });
  it("horários usam o fuso de Poloni", () => expect(localWeatherTime(h.time)).toBe("12:00"));
  it("não apresenta horas antigas como previsão atual", () => {
    expect(upcomingWeather([h], Date.parse("2026-12-07T15:00:00Z"))).toEqual([]);
    expect(upcomingWeather([h], Date.parse(h.time))).toEqual([h]);
  });
});
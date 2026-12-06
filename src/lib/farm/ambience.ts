/** Referências Embrapa: ambientes distintos para porca e recém-nascidos. */
export const THERMAL_REFERENCE = { sowMax: 24, newbornMin: 32 } as const;
export const FARM_WEATHER_LOCATION = {
  label: "Poloni, SP",
  latitude: -20.7853,
  longitude: -49.8236,
  timezone: "America/Sao_Paulo",
} as const;

export type WeatherHour = {
  time: string;
  temperature: number;
  humidity: number;
  windKmh: number;
  rainMm: number | null;
  symbol: string;
};
export type WeatherForecast = { updatedAt: string; hours: WeatherHour[] };

export function curtainReview(hour: WeatherHour) {
  // São lembretes de inspeção, nunca comandos automáticos de abertura/fechamento.
  if ((hour.rainMm ?? 0) > 0)
    return { kind: "rain", title: "Conferir lado exposto à chuva", detail: "Se a chuva entrar, proteger esse lado parcialmente. Manter renovação do ar e o piso seco." } as const;
  if (hour.temperature > THERMAL_REFERENCE.sowMax)
    return { kind: "heat", title: "Conferir ventilação no calor", detail: "Se também estiver quente junto à porca, aumentar a abertura gradualmente, sem corrente de ar nos leitões." } as const;
  return { kind: "check", title: "Conferir conforto e correntes de ar", detail: "Ajustar a abertura pela medição interna e pelo comportamento. Não fechar tudo apenas porque anoiteceu." } as const;
}

export function internalThermalCheck(sow: number | null, newborn: number | null) {
  const valid = (n: number | null): n is number => n !== null && Number.isFinite(n) && n >= -10 && n <= 60;
  return {
    sow: !valid(sow) ? "unknown" : sow > THERMAL_REFERENCE.sowMax ? "hot" : "belowMax",
    newborn: !valid(newborn) ? "unknown" : newborn < THERMAL_REFERENCE.newbornMin ? "cold" : "aboveMin",
  } as const;
}

export function upcomingWeather(hours: WeatherHour[], now: number) {
  return hours.filter((h) => Date.parse(h.time) >= now - 3_600_000).slice(0, 24);
}

export function localWeatherTime(time: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FARM_WEATHER_LOCATION.timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(time));
}
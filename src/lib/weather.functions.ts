import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { FARM_WEATHER_LOCATION, type WeatherForecast } from "@/lib/farm/ambience";

const entrySchema = z.object({
  time: z.string().datetime(),
  data: z.object({
    instant: z.object({ details: z.object({ air_temperature: z.number(), relative_humidity: z.number(), wind_speed: z.number() }) }),
    next_1_hours: z.object({ summary: z.object({ symbol_code: z.string() }), details: z.object({ precipitation_amount: z.number().optional() }) }).optional(),
  }),
});
const forecastSchema = z.object({ properties: z.object({ meta: z.object({ updated_at: z.string().datetime() }), timeseries: z.array(entrySchema).min(1) }) });

// Public fixed-location forecast only: no farm records, session or caller-supplied URL.
let cached: { forecast: WeatherForecast; until: number } | null = null;
let pending: Promise<WeatherForecast> | null = null;
export const getFarmWeather = createServerFn({ method: "GET" }).handler(async () => {
  if (cached && cached.until > Date.now()) return { forecast: cached.forecast, error: null };
  try {
    if (!pending) pending = (async () => {
      const location = FARM_WEATHER_LOCATION;
      const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${location.latitude}&lon=${location.longitude}`;
      const response = await fetch(url, {
        headers: { "User-Agent": "FazendaSantoAntonio/1.0 (https://santo-ant.lovable.app)", Accept: "application/json" },
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error("weather unavailable");
      const parsed = forecastSchema.parse(await response.json());
      const forecast: WeatherForecast = {
        updatedAt: parsed.properties.meta.updated_at,
        hours: parsed.properties.timeseries.slice(0, 72).map(({ time, data }) => ({
          time, temperature: data.instant.details.air_temperature,
          humidity: data.instant.details.relative_humidity,
          windKmh: data.instant.details.wind_speed * 3.6,
          rainMm: data.next_1_hours?.details.precipitation_amount ?? null,
          symbol: data.next_1_hours?.summary.symbol_code ?? "unknown",
        })),
      };
      const expires = Date.parse(response.headers.get("Expires") ?? "");
      cached = { forecast, until: Math.max(Date.now() + 10 * 60_000, Number.isFinite(expires) ? expires : 0) };
      return forecast;
    })();
    return { forecast: await pending, error: null };
  } catch {
    return { forecast: null, error: "A previsão está indisponível. Confira as condições no local e tente novamente mais tarde." };
  } finally {
    pending = null;
  }
});
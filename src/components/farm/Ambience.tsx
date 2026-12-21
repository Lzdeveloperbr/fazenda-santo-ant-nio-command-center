import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, CloudSun, CloudRain, Wind, Thermometer, RefreshCw, MapPin, Droplets } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDec } from "@/lib/farm";
import { Input } from "@/components/ui/input";
import { getFarmWeather } from "@/lib/weather.functions";
import { curtainReview, FARM_WEATHER_LOCATION, internalThermalCheck, localWeatherTime, upcomingWeather } from "@/lib/farm/ambience";

export function WeatherPanel({ compact = false }: { compact?: boolean }) {
  const weather = useQuery({ queryKey: ["farm-weather", FARM_WEATHER_LOCATION.label], queryFn: () => getFarmWeather(), staleTime: 10 * 60_000, refetchInterval: 15 * 60_000, retry: false });
  const forecast = weather.data?.forecast;
  const hours = upcomingWeather(forecast?.hours ?? [], Date.now());
  const current = hours[0];
  const rain = current?.symbol.includes("rain");
  const Icon = rain ? CloudRain : CloudSun;
  const review = current ? curtainReview(current) : null;
  return <section className="min-w-0 border-y border-border py-4" aria-label="Clima e cortinas">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2"><CloudSun className="h-5 w-5 text-petrol" /><h2 className="text-base font-bold">Clima e cortinas</h2></div>
      <Button variant="ghost" size="icon" aria-label="Atualizar clima" title="Atualizar clima" disabled={weather.isFetching} onClick={() => void weather.refetch()}><RefreshCw className={weather.isFetching ? "animate-spin" : ""} /></Button>
    </div>
    <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{FARM_WEATHER_LOCATION.label} · previsão regional, não sensor da baia</p>
    {weather.data === undefined && (weather.isError || weather.fetchStatus === "paused") ? <p className="py-4 text-sm text-muted-foreground" role="status">Sem internet agora: a previsão aparece quando o sinal voltar.</p> : weather.isPending ? <p className="py-4 text-sm text-muted-foreground" role="status">Consultando previsão…</p> : !current ? <p className="py-4 text-sm text-muted-foreground" role="status">{weather.data?.error ?? "Previsão sem horários atuais. Atualize para consultar novamente."}</p> : <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3"><Icon className="h-10 w-10 text-petrol" /><div><p className="font-mono text-3xl font-bold">{fmtDec(current.temperature)}°C</p><p className="text-xs text-muted-foreground">Previsto às {localWeatherTime(current.time)}</p></div></div>
        <div className="flex gap-4 text-xs"><span className="flex items-center gap-1"><Droplets className="h-4 w-4 text-petrol" />{Math.round(current.humidity)}%</span><span className="flex items-center gap-1"><Wind className="h-4 w-4 text-olive" />{Math.round(current.windKmh)} km/h</span></div>
      </div>
      {review && <div className="mt-4 border-l-2 border-petrol pl-3"><p className="text-sm font-semibold">{review.title}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{review.detail}</p></div>}
      {!compact && <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[460px] text-left text-xs"><caption className="mb-2 text-left font-semibold">Próximas 24 horas · horários de conferência sugeridos</caption><thead className="border-b text-muted-foreground"><tr><th className="py-2">Horário</th><th>Exterior</th><th>Chuva / 1h</th><th>Conferência</th></tr></thead><tbody className="divide-y">{hours.filter((_, i) => i % 3 === 0).map((h) => <tr key={h.time}><td className="py-3 font-mono">{new Intl.DateTimeFormat("pt-BR", { timeZone: FARM_WEATHER_LOCATION.timezone, day: "2-digit", month: "2-digit" }).format(new Date(h.time))} {localWeatherTime(h.time)}</td><td className="font-mono">{fmtDec(h.temperature)}°C</td><td className="font-mono">{h.rainMm === null ? "—" : `${fmtDec(h.rainMm)} mm`}</td><td className="max-w-48 pr-2">{curtainReview(h).title}</td></tr>)}</tbody></table></div>}
      <p className="mt-3 text-[11px] text-muted-foreground">Modelo atualizado em {new Intl.DateTimeFormat("pt-BR", { timeZone: FARM_WEATHER_LOCATION.timezone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(forecast?.updatedAt ?? current.time))} · <a href="https://api.met.no/" target="_blank" rel="noreferrer" className="underline">MET Norway · CC BY 4.0</a></p>
    </>}
    {compact && <Button asChild variant="link" className="mt-2 h-auto px-0"><Link to="/ambiencia">Temperaturas e horários <ArrowRight /></Link></Button>}
  </section>;
}

export function ThermalReference({ compact = false }: { compact?: boolean }) {
  const [sow, setSow] = useState("");
  const [newborn, setNewborn] = useState("");
  const checks = internalThermalCheck(sow.trim() === "" ? null : Number(sow), newborn.trim() === "" ? null : Number(newborn));
  return <section className="py-4" aria-label="Temperatura da maternidade">
    <h2 className="flex items-center gap-2 text-base font-bold"><Thermometer className="h-5 w-5 text-olive" />Dois ambientes, dois cuidados</h2>
    <dl className="mt-4 grid grid-cols-2 gap-4"><div className="border-l-2 border-petrol pl-3"><dt className="text-xs text-muted-foreground">Junto à porca</dt><dd className="mt-1 font-mono text-xl font-bold text-petrol">até 24°C</dd><dd className="mt-1 text-xs text-muted-foreground">Referência de limite superior</dd></div><div className="border-l-2 border-olive pl-3"><dt className="text-xs text-muted-foreground">Recém-nascidos</dt><dd className="mt-1 font-mono text-xl font-bold text-olive">mín. 32°C</dd><dd className="mt-1 text-xs text-muted-foreground">No abrigo aquecido, não na sala toda</dd></div></dl>
    <p className="mt-3 text-xs leading-5 text-muted-foreground">Escamoteador seco e aquecimento regulável. Leitões amontoados podem indicar frio; afastados da fonte, calor. Ajuste pela idade, comportamento e orientação técnica.</p>
    {!compact && <>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="space-y-2 text-sm font-medium">Medição junto à porca (°C)<Input aria-label="Medição junto à porca" type="number" min={-10} max={60} step="0.1" value={sow} onChange={(e) => setSow(e.target.value)} placeholder="Sem medição" /></label>
        <label className="space-y-2 text-sm font-medium">Medição no abrigo de recém-nascidos (°C)<Input aria-label="Medição no abrigo" type="number" min={-10} max={60} step="0.1" value={newborn} onChange={(e) => setNewborn(e.target.value)} placeholder="Sem medição" /></label>
      </div>
      <div className="mt-3 space-y-2 text-sm" aria-live="polite"><p className={checks.sow === "hot" ? "text-warn" : "text-muted-foreground"}>{checks.sow === "unknown" ? "Porca: sem medição válida; conforto não confirmado." : checks.sow === "hot" ? "Porca: acima de 24°C. Conferir ventilação, água e sinais de calor." : "Porca: abaixo do limite superior de referência; confira frio e comportamento também."}</p><p className={checks.newborn === "cold" ? "text-warn" : "text-muted-foreground"}>{checks.newborn === "unknown" ? "Recém-nascidos: sem medição válida; aquecimento não confirmado." : checks.newborn === "cold" ? "Recém-nascidos: abaixo de 32°C. Conferir aquecimento, piso seco e correntes de ar." : "Recém-nascidos: mínimo de referência atingido; confira sinais de excesso de calor."}</p></div>
      <p className="mt-2 text-xs text-muted-foreground">Conferência momentânea: estas medições não são salvas no histórico.</p>
    </>}
    <a className="mt-3 inline-block text-xs text-primary underline" href="https://www.embrapa.br/agencia-de-informacao-tecnologica/criacoes/suinos/producao/manejo-da-producao/maternidade/caracteristicas-da-maternidade?p_p_id=2_WAR_kaleodesignerportlet&p_p_lifecycle=0" target="_blank" rel="noreferrer">Fonte: Embrapa · características da maternidade</a>
  </section>;
}
import { createFileRoute, Link } from "@tanstack/react-router";
import { Wind, Syringe, CalendarDays, ArrowRight } from "lucide-react";
import { WeatherPanel, ThermalReference } from "@/components/farm/Ambience";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/ambiencia")({
  head: () => ({ meta: [
    { title: "Clima e ambiência | Fazenda Santo Antônio" },
    { name: "description", content: "Previsão regional de Poloni, SP, conferência de cortinas e referências térmicas para maternidade suína." },
    { property: "og:title", content: "Clima e ambiência | Fazenda Santo Antônio" },
    { property: "og:description", content: "Clima de Poloni, temperaturas de referência e cuidados com porcas e leitões." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AmbiencePage,
});
function AmbiencePage() {
  return <div className="space-y-5">
    <header><p className="text-xs font-semibold text-primary">Maternidade · Poloni, SP</p><h1 className="mt-1 text-3xl font-bold">Clima e ambiência</h1><p className="mt-2 text-sm text-muted-foreground">Conforto da porca, proteção dos leitões e renovação do ar.</p></header>
    <div className="grid gap-6 xl:grid-cols-2"><WeatherPanel /><ThermalReference /></div>
    <section className="border-t py-5"><h2 className="flex items-center gap-2 text-lg font-bold"><Wind className="h-5 w-5 text-petrol" />Cortinas: abrir ou fechar?</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-3">{[
        ["Na primeira ronda", "Medir junto à porca e no abrigo dos leitões. Conferir piso, aquecimento e se há vento direto."],
        ["Durante o calor", "Se houver calor dentro da sala, ampliar a abertura aos poucos. Proteger o abrigo dos leitões de correntes de ar."],
        ["Com chuva ou ao anoitecer", "Reavaliar o lado exposto e a temperatura interna. Reduzir a abertura se houver frio ou entrada de chuva, sem bloquear toda a ventilação."],
      ].map(([title, detail]) => <div key={title} className="border-l-2 border-border pl-3"><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p></div>)}</div>
      <p className="mt-4 text-xs leading-5 text-muted-foreground">Não existe horário fixo universal para erguer ou abaixar. O sentido do movimento depende da instalação. A previsão indica quando conferir; a abertura depende da medição interna, chuva, vento e animais. Nenhuma cortina é acionada pelo aplicativo.</p>
      <a href="https://www.embrapa.br/web/agencia-de-informacao-tecnologica/criacoes/suinos/pre-producao/equipamentos-e-instalacoes/construcoes/instalacoes-por-fases/maternidade" target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs text-primary underline">Fonte: Embrapa · instalações da maternidade</a>
    </section>
    <section className="border-t py-5"><h2 className="flex items-center gap-2 text-lg font-bold"><Syringe className="h-5 w-5 text-olive" />Calendário sanitário</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">As datas são calculadas pelas coberturas e partos. O protocolo validado define a vacina e o momento; sem ele, o aviso é apenas referência para conversar com o veterinário. Aplicações só entram no histórico após confirmação do que realmente foi feito.</p><div className="mt-4 flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/vacinas"><Syringe />Mapa de vacinação</Link></Button><Button asChild variant="outline"><Link to="/sanidade">Protocolos sanitários <ArrowRight /></Link></Button><Button asChild variant="outline"><Link to="/agenda"><CalendarDays />Agenda da granja</Link></Button></div></section>
  </div>;
}
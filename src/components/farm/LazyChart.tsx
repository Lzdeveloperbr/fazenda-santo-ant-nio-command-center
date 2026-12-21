import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadChartKit, loadedChartKit, SHOW_ALL_CHARTS, type ChartKit } from "./chart-kit";

type Render = (kit: ChartKit) => ReactNode;

/**
 * Gráfico que só baixa a biblioteca de gráficos (~95 KB comprimidos) quando chega perto da
 * tela. Assim a tela inicial e a maternidade abrem mais rápido no celular com internet fraca.
 * Enquanto carrega, fica um espaço do mesmo tamanho (a tela não pula); se a internet cair,
 * aparece um aviso no lugar do gráfico e o resto da tela continua funcionando.
 */
export function LazyChart({
  render,
  className = "h-full w-full",
}: {
  render: Render;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(() => loadedChartKit() !== null);
  const [kit, setKit] = useState<ChartKit | null>(loadedChartKit);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (near) return;
    // Impressão: todos os gráficos precisam estar desenhados, mesmo os que ainda não apareceram.
    const show = () => setNear(true);
    window.addEventListener(SHOW_ALL_CHARTS, show);
    window.addEventListener("beforeprint", show);
    return () => {
      window.removeEventListener(SHOW_ALL_CHARTS, show);
      window.removeEventListener("beforeprint", show);
    };
  }, [near]);

  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near || kit) return;
    let alive = true;
    loadChartKit().then(
      (loaded) => {
        if (!alive) return;
        setKit(loaded);
        setFailed(false);
      },
      () => {
        if (alive) setFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [near, kit, attempt]);

  useEffect(() => {
    if (!failed) return;
    const retry = () => setAttempt((n) => n + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [failed]);

  return (
    <div
      ref={ref}
      className={className}
      data-lazy-chart={kit ? "pronto" : failed ? "falhou" : "carregando"}
    >
      {kit ? (
        render(kit)
      ) : failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl bg-muted/40 p-4 text-center text-sm text-muted-foreground">
          <p>O gráfico não carregou (internet fraca ou sem sinal).</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="rounded-lg border border-border bg-background px-3 py-2 font-semibold text-foreground print:hidden"
          >
            Tentar de novo
          </button>
        </div>
      ) : (
        <div className="h-full w-full rounded-xl bg-muted/40" aria-hidden />
      )}
    </div>
  );
}

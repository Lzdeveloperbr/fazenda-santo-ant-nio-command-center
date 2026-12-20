import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/errors";
import { blockedLoad, type LoadState } from "@/lib/load-state";

type Query = LoadState & { error: unknown; isFetching: boolean; refetch: () => unknown };

/**
 * Aviso no lugar da tela quando uma leitura essencial falhou (ou está parada sem internet)
 * e não há cópia no aparelho. Evita "nenhum registro" e zeros que não existem.
 */
export function LoadProblem({ queries, what = "os dados" }: { queries: Query[]; what?: string }) {
  const blocked = queries.filter(blockedLoad);
  if (!blocked.length) return null;
  const offline =
    blocked.some((q) => q.fetchStatus === "paused") ||
    (typeof navigator !== "undefined" && !navigator.onLine);
  const failed = blocked.filter((q) => q.isError);
  const busy = failed.some((q) => q.isFetching);
  const reason = offline
    ? "O celular está sem internet e esta tela ainda não tem cópia guardada no aparelho. Os dados aparecem sozinhos quando o sinal voltar."
    : friendlyError(failed[0]?.error, "Confira a internet e tente de novo.");
  return (
    <div role="alert" className="panel space-y-4 border-warn/40 p-5">
      <div className="flex items-start gap-3">
        <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold">Não foi possível carregar {what}.</p>
          <p className="mt-1 text-sm text-muted-foreground">{reason}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Nada foi apagado: os registros continuam guardados.
          </p>
        </div>
      </div>
      {!offline && (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full sm:w-auto"
          disabled={busy}
          onClick={() => failed.forEach((q) => void q.refetch())}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden />
          {busy ? "Tentando…" : "Tentar de novo"}
        </Button>
      )}
    </div>
  );
}

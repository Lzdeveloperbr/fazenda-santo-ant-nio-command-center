import { Link } from "@tanstack/react-router";
import { ArrowRight, Wheat } from "lucide-react";
import { useMillEntries } from "@/components/farm/useMillSheet";
import { fmtNum, todayISO } from "@/lib/farm";
import { isLow, siloStatus } from "@/lib/farm/feed-mill-silo";

/** Aviso na tela inicial quando o milho do silo está acabando (só com contagem anotada). */
export function SiloAlert() {
  const { records, entries, days } = useMillEntries();
  if (!records.data) return null;
  const silo = siloStatus(entries, days, todayISO());
  if (!isLow(silo)) return null;
  const left = Math.max(0, silo.balance!);

  return (
    <Link
      to="/fabrica-racao"
      className="flex min-h-16 items-center gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 sm:p-5"
    >
      <Wheat className="h-6 w-6 shrink-0 text-amber-600" strokeWidth={1.8} />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">
          {left > 0 ? "Milho do silo acabando" : "Milho do silo: conferir"}
        </span>
        <span className="block text-xs">
          {left > 0
            ? `≈ ${fmtNum(left)} kg${silo.daysLeft !== null ? `, para uns ${silo.daysLeft} ${silo.daysLeft === 1 ? "dia" : "dias"}` : ""}. Hora de pedir mais.`
            : "Pelas anotações já acabou. Conte o silo de novo."}
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

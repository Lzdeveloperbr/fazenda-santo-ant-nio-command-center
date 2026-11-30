import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Sparkles, Syringe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";
import { healthProtocolsQuery, todayISO } from "@/lib/farm";
import { missingReference, REFERENCE_PROTOCOL } from "@/lib/farm/reference-protocol";

const when = (anchor: string, d: number) =>
  anchor === "nascimento"
    ? `${d}º dia de vida`
    : d < 0
      ? `${-d} dias antes do parto`
      : `${d} dias depois do ${anchor}`;

/** Carrega o modelo de referência (sem produto nem dose) e permite validar tudo de uma vez. */
export function ReferenceProtocolPanel() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  const [busy, setBusy] = useState(false);
  const [validator, setValidator] = useState("");
  if (protos.isError || !protos.data) return null;
  const missing = missingReference(protos.data);
  const pending = protos.data.filter((p) => p.active && !p.validated_at);
  const can = !!perms?.canManageHealth;
  if (!missing.length && !pending.length) return null;

  const load = async () => {
    setBusy(true);
    const { error } = await supabase.from("health_protocols").insert(
      missing.map((r) => ({
        ...r,
        product: null,
        dose_instructions: "Conforme bula e veterinário",
      })),
    );
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success(`${missing.length} item(ns) carregado(s). Falta o veterinário validar.`);
    await qc.invalidateQueries({ queryKey: ["health_protocols"] });
  };
  const validateAll = async () => {
    if (validator.trim().length < 3) {
      toast.error("Informe o nome e o CRMV de quem validou.");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("health_protocols")
      .update({ validated_by_name: validator.trim(), validated_at: todayISO() })
      .in(
        "id",
        pending.map((p) => p.id),
      );
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success("Protocolos validados. Os lembretes já entram na agenda e na tela inicial.");
    await qc.invalidateQueries({ queryKey: ["health_protocols"] });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
      {missing.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 font-bold">
            <Sparkles className="h-4 w-4 text-primary" />
            Calendário de vacinas automático (modelo de referência)
          </p>
          <p className="text-muted-foreground">
            Esquema usado em muitas granjas: o sistema calcula sozinho o dia de cada porca e de cada
            leitegada pela data da cobertura, do parto e do nascimento. Não traz produto nem dose: o
            veterinário confirma e ajusta.
          </p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {(missing.length === REFERENCE_PROTOCOL.length ? REFERENCE_PROTOCOL : missing).map(
              (r) => (
                <li key={r.name} className="flex gap-2">
                  <Syringe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>
                    <b>{r.name}</b>
                    <span className="block text-xs text-muted-foreground">
                      {r.target === "matriz" ? "Porcas" : "Leitões"} ·{" "}
                      {when(r.anchor, r.offset_days)}
                    </span>
                  </span>
                </li>
              ),
            )}
          </ul>
          {can ? (
            <Button size="sm" onClick={load} disabled={busy}>
              Carregar {missing.length} item(ns) no protocolo da granja
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              Peça ao veterinário, gerente ou administrador para carregar.
            </p>
          )}
        </div>
      )}
      {pending.length > 0 && can && (
        <div className="space-y-2 border-t pt-3">
          <p className="flex items-center gap-2 font-bold">
            <ShieldCheck className="h-4 w-4 text-primary" />
            {pending.length} protocolo(s) aguardando validação
          </p>
          <p className="text-muted-foreground">
            Depois de conferir com o veterinário (dias e vacina usada), valide para os lembretes
            entrarem na agenda. Para mudar um dia ou colocar o nome da vacina, use Editar no item.
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              value={validator}
              onChange={(e) => setValidator(e.target.value)}
              placeholder="Nome e CRMV do veterinário"
              className="h-10 max-w-xs"
            />
            <Button size="sm" variant="outline" onClick={validateAll} disabled={busy}>
              Validar todos
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Aviso na tela inicial enquanto o calendário automático não estiver ligado. */
export function ProtocolNudge() {
  const protos = useQuery({ ...healthProtocolsQuery, retry: false });
  if (!protos.data) return null;
  const missing = missingReference(protos.data).length === REFERENCE_PROTOCOL.length;
  const pending = protos.data.filter((p) => p.active && !p.validated_at).length;
  if (!missing && !pending) return null;
  return (
    <Link
      to="/agenda"
      search={{ tab: "protocolos" } as never}
      className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm"
    >
      <Sparkles className="h-5 w-5 shrink-0 text-primary" />
      <span className="flex-1">
        <b>
          {missing
            ? "Ligue o calendário de vacinas automático"
            : `${pending} protocolo(s) esperando o veterinário validar`}
        </b>
        <span className="block text-xs text-muted-foreground">
          {missing
            ? "Vacinas das porcas e dos leitões calculadas sozinhas pelas datas de parto e nascimento."
            : "Depois de validar, os lembretes entram na agenda."}
        </span>
      </span>
    </Link>
  );
}

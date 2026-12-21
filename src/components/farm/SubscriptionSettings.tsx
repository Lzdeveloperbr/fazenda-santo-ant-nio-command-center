import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { farmQuery } from "@/lib/farm";
import { functionErrorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";

type Plan = {
  id: string; code: string; name: string; description: string; price_cents: number;
  billing_interval: "month" | "year"; max_users: number | null; features: unknown;
};
type Subscription = {
  id: string; plan_id: string; status: string; checkout_url: string | null;
  current_period_end: string | null; last_payment_at: string | null;
};
const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const statusLabel: Record<string, string> = {
  pending: "Aguardando pagamento", authorized: "Ativa", paused: "Pausada",
  past_due: "Pagamento pendente", cancelled: "Cancelada", expired: "Expirada",
};

export function SubscriptionSettings() {
  const qc = useQueryClient();
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const plans = useQuery({
    queryKey: ["subscription-plans"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("subscription_plans")
        .select("id,code,name,description,price_cents,billing_interval,max_users,features")
        .eq("active", true).order("price_cents");
      if (error) throw error;
      return (data ?? []) as Plan[];
    },
  });
  const farm = useQuery(farmQuery);
  const subscription = useQuery({
    queryKey: ["farm-subscription", farm.data?.id],
    enabled: !!farm.data?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("farm_subscriptions")
        .select("id,plan_id,status,checkout_url,current_period_end,last_payment_at")
        .eq("farm_id", farm.data!.id).maybeSingle();
      if (error) throw error;
      return data as Subscription | null;
    },
  });

  async function checkout(plan: Plan) {
    setBusyPlan(plan.id);
    const { data, error } = await supabase.functions.invoke("subscription-checkout", { body: { plan_id: plan.id } });
    setBusyPlan(null);
    if (error || !data?.checkout_url) {
      toast.error(
        data?.error ??
          (await functionErrorMessage(error, "Não foi possível iniciar o pagamento.")),
      );
      return;
    }
    window.location.assign(data.checkout_url);
  }

  return (
    <div className="space-y-4">
      <section className="panel space-y-3 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Assinatura da granja</h2>
        </div>
        {subscription.isLoading ? <p className="text-sm text-muted-foreground">Consultando assinatura…</p> :
          subscription.data ? (
            <div className="rounded-xl border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Situação atual</span>
                <span className="rounded-full border px-3 py-1 text-xs font-semibold">{statusLabel[subscription.data.status] ?? subscription.data.status}</span>
              </div>
              {subscription.data.current_period_end && <p className="mt-2 text-sm text-muted-foreground">Próximo vencimento: {new Date(subscription.data.current_period_end).toLocaleDateString("pt-BR")}</p>}
              {subscription.data.status === "pending" && subscription.data.checkout_url && (
                <Button className="mt-3" onClick={() => window.location.assign(subscription.data!.checkout_url!)}>
                  Continuar pagamento <ExternalLink className="ml-2 h-4 w-4" />
                </Button>
              )}
            </div>
          ) : <p className="text-sm text-muted-foreground">Nenhuma assinatura registrada para esta granja.</p>}
        <Button variant="outline" size="sm" onClick={() => void qc.invalidateQueries({ queryKey: ["farm-subscription"] })}>
          <RefreshCw className="mr-2 h-4 w-4" /> Atualizar situação
        </Button>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-semibold">Planos disponíveis</h2>
          <p className="text-sm text-muted-foreground">A contratação é concluída com segurança no ambiente do Mercado Pago.</p>
        </div>
        {plans.isLoading ? <p className="text-sm text-muted-foreground">Carregando planos…</p> :
          plans.error && !plans.data ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar os planos.</p> :
          plans.data?.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {plans.data.map((plan) => (
                <article key={plan.id} className="panel flex flex-col gap-3 p-4 sm:p-5">
                  <div>
                    <h3 className="font-semibold">{plan.name}</h3>
                    <p className="mt-1 min-h-10 text-sm text-muted-foreground">{plan.description}</p>
                  </div>
                  <p className="text-2xl font-bold tabular-nums">{money(plan.price_cents)}<span className="ml-1 text-xs font-normal text-muted-foreground">/{plan.billing_interval === "year" ? "ano" : "mês"}</span></p>
                  <p className="text-xs text-muted-foreground">{plan.max_users ? `Até ${plan.max_users} usuários` : "Usuários conforme configuração"}</p>
                  <Button className="mt-auto" disabled={!!busyPlan || subscription.data?.status === "authorized" || plan.price_cents <= 0} onClick={() => void checkout(plan)}>
                    {busyPlan === plan.id ? "Preparando checkout…" : "Assinar com Mercado Pago"}
                  </Button>
                </article>
              ))}
            </div>
          ) : <div className="panel p-4 text-sm text-muted-foreground">Nenhum plano comercial foi publicado ainda. Cadastre os valores e limites aprovados na tabela de planos antes de abrir as vendas.</div>}
      </section>
      <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />A assinatura só é ativada após confirmação autenticada do Mercado Pago. O retorno do checkout não libera o sistema.</p>
    </div>
  );
}

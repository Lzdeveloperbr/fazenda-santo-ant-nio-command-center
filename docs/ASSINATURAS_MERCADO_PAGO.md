# Integração de assinaturas — Mercado Pago

## Componentes preparados
- Tabela subscription_plans: catálogo de planos com preço em centavos, intervalo, limites e recursos.
- Tabela farm_subscriptions: uma assinatura por granja, sincronizada pelo backend.
- Tabela subscription_payment_events: eventos idempotentes de cobrança.
- Edge Function subscription-checkout: valida sessão e perfil, cria assinatura recorrente e devolve o checkout.
- Edge Function mercadopago-webhook: valida HMAC x-signature, consulta o recurso na API e sincroniza o estado.

## Secrets obrigatórios no Supabase
- MERCADOPAGO_ACCESS_TOKEN: Access Token da aplicação Mercado Pago (começar com credenciais de teste).
- MERCADOPAGO_WEBHOOK_SECRET: assinatura secreta de Webhooks.
- APP_ORIGIN: URL HTTPS pública do app, sem barra final.
As variáveis padrão SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY devem permanecer configuradas nas Edge Functions. Nunca colocar credenciais no frontend ou Git.

## Ativação
1. Aplicar a migration em homologação e validar RLS.
2. Inserir planos comerciais em subscription_plans com active=true somente após definir nome, preço e limites.
3. Configurar secrets no Supabase.
4. Publicar as duas Edge Functions.
5. Ativar Webhooks para Planos e assinaturas e Pagamentos, apontando para mercadopago-webhook.
6. Testar contratação, aprovação, recusa, cancelamento e webhook duplicado com credenciais de teste.
7. Só então trocar para credenciais de produção.

## Limites desta entrega
Nenhum preço foi inventado ou ativado. O retorno do navegador nunca ativa a assinatura; apenas webhook autenticado e consulta servidor-a-servidor atualizam o estado. A tela de planos, a interface do assinante e a aplicação efetiva dos limites ainda precisam ser conectadas antes de vender publicamente.

-- Assinaturas SaaS com Mercado Pago. Valores em centavos; nunca confiar em retorno do navegador.
create table if not exists public.subscription_plans (
 id uuid primary key default gen_random_uuid(), code text not null unique, name text not null,
 description text not null default '', price_cents integer not null check(price_cents>=0),
 currency text not null default 'BRL' check(currency='BRL'),
 billing_interval text not null default 'month' check(billing_interval in ('month','year')),
 max_users integer check(max_users is null or max_users>0), features jsonb not null default '[]'::jsonb,
 active boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.farm_subscriptions (
 id uuid primary key default gen_random_uuid(), farm_id uuid not null references public.farms(id) on delete cascade unique,
 plan_id uuid not null references public.subscription_plans(id), provider text not null default 'mercadopago' check(provider='mercadopago'),
 provider_subscription_id text unique, status text not null default 'pending' check(status in ('pending','authorized','paused','past_due','cancelled','expired')),
 checkout_url text, payer_email text, current_period_start timestamptz, current_period_end timestamptz,
 last_payment_at timestamptz, cancelled_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.subscription_payment_events (
 id uuid primary key default gen_random_uuid(), provider_event_id text not null unique,
 farm_subscription_id uuid references public.farm_subscriptions(id) on delete set null,
 provider_payment_id text, status text not null, amount_cents integer check(amount_cents is null or amount_cents>=0),
 currency text not null default 'BRL', payload jsonb not null default '{}'::jsonb,
 occurred_at timestamptz, received_at timestamptz not null default now()
);
create index if not exists farm_subscriptions_status_idx on public.farm_subscriptions(status);
create index if not exists subscription_events_subscription_idx on public.subscription_payment_events(farm_subscription_id,received_at desc);
alter table public.subscription_plans enable row level security;
alter table public.farm_subscriptions enable row level security;
alter table public.subscription_payment_events enable row level security;
revoke all on public.subscription_plans,public.farm_subscriptions,public.subscription_payment_events from public,anon,authenticated;
grant select on public.subscription_plans to authenticated;
grant select on public.farm_subscriptions to authenticated;
grant all on public.subscription_plans,public.farm_subscriptions,public.subscription_payment_events to service_role;
drop policy if exists "active plans are visible" on public.subscription_plans;
create policy "active plans are visible" on public.subscription_plans for select to authenticated using(active=true);
drop policy if exists "farm admins view subscription" on public.farm_subscriptions;
create policy "farm admins view subscription" on public.farm_subscriptions for select to authenticated
 using(public.is_farm_admin() and exists(select 1 from public.farms f where f.id=farm_subscriptions.farm_id));
comment on table public.subscription_plans is 'Catálogo comercial; configurar preços e ativação antes de vender.';
comment on table public.farm_subscriptions is 'Estado sincronizado exclusivamente pelo backend e webhooks.';
comment on table public.subscription_payment_events is 'Eventos Mercado Pago idempotentes.';

-- Cadastro de planos restrito ao administrador; o frontend nunca recebe privilégios de escrita direta.
drop policy if exists "active plans are visible" on public.subscription_plans;
create policy "active plans are visible" on public.subscription_plans
 for select to authenticated using(active=true or public.is_farm_admin());

create or replace function public.create_subscription_plan(
 p_code text,p_name text,p_description text,p_price_cents integer,p_billing_interval text,p_max_users integer default null
) returns uuid language plpgsql security definer set search_path=public
as $$
declare new_id uuid;
begin
 if not public.is_farm_admin() then raise exception 'Apenas administrador pode cadastrar planos.'; end if;
 if p_code is null or p_code !~ '^[a-z0-9][a-z0-9_-]{1,39}$' then raise exception 'Código do plano inválido.'; end if;
 if p_name is null or length(trim(p_name))<3 or length(trim(p_name))>60 then raise exception 'Nome do plano inválido.'; end if;
 if p_price_cents is null or p_price_cents<1 or p_price_cents>100000000 then raise exception 'Preço fora do limite permitido.'; end if;
 if p_billing_interval not in ('month','year') then raise exception 'Periodicidade inválida.'; end if;
 if p_max_users is not null and (p_max_users<1 or p_max_users>10000) then raise exception 'Limite de usuários inválido.'; end if;
 insert into public.subscription_plans(code,name,description,price_cents,billing_interval,max_users,active)
 values(lower(p_code),trim(p_name),left(trim(coalesce(p_description,'')),500),p_price_cents,p_billing_interval,p_max_users,true)
 returning id into new_id;
 return new_id;
end $$;
revoke all on function public.create_subscription_plan(text,text,text,integer,text,integer) from public,anon;
grant execute on function public.create_subscription_plan(text,text,text,integer,text,integer) to authenticated;

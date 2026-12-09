-- REVISADO, NÃO APLICADO. Não substitui silenciosamente a migração original.
-- Agenda no celular: link de assinatura (Google Agenda, iPhone) com os manejos previstos.
-- Só cria uma tabela nova; nenhuma tabela ou dado existente é alterado.
-- O link leva um código secreto que só aparece uma vez no aplicativo. Aqui fica apenas o
-- resumo SHA-256 dele (token_hash): quem lê o banco não consegue montar o link.
-- A função calendar-feed confere o resumo, a granja e se quem criou o link ainda está ativo.

create table if not exists public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null default public.default_farm_id() references public.farms(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label text not null default 'Agenda da granja' check (char_length(btrim(label)) between 1 and 60),
  -- Endereço do aplicativo, para cada lembrete abrir a tela certa.
  app_url text check (app_url is null or app_url ~ '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$'),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  -- Última leitura pela agenda (a auditoria ignora esta coluna).
  last_seen_at timestamptz
);
revoke all on table public.calendar_feeds from public, anon, authenticated;
grant select, insert, update on table public.calendar_feeds to authenticated;
grant all on table public.calendar_feeds to service_role;

create index if not exists calendar_feeds_farm_idx on public.calendar_feeds (farm_id, created_at desc);

-- Link cancelado não volta; código, granja e autor não mudam; no máximo 10 links ativos por granja.
create or replace function public.guard_calendar_feed()
returns trigger language plpgsql set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.calendar_feeds f where f.farm_id = new.farm_id and f.revoked_at is null) >= 10 then
      raise exception 'Já existem 10 links de agenda ativos. Cancele um antes de criar outro.';
    end if;
    new.revoked_at := null;
    new.last_seen_at := null;
    return new;
  end if;
  if new.token_hash is distinct from old.token_hash or new.farm_id is distinct from old.farm_id
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'O link da agenda não pode ser alterado; cancele e crie outro.';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'Link cancelado não pode ser reativado; crie outro.';
  end if;
  return new;
end $$;
drop trigger if exists guard_calendar_feed on public.calendar_feeds;
create trigger guard_calendar_feed before insert or update on public.calendar_feeds
  for each row execute function public.guard_calendar_feed();

alter table public.calendar_feeds enable row level security;

drop policy if exists "granja isolada" on public.calendar_feeds;
create policy "granja isolada" on public.calendar_feeds as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()));
drop policy if exists "gestao le links" on public.calendar_feeds;
create policy "gestao le links" on public.calendar_feeds for select to authenticated
  using (public.can_view_audit());
drop policy if exists "gestao cria links" on public.calendar_feeds;
create policy "gestao cria links" on public.calendar_feeds for insert to authenticated
  with check (public.can_view_audit() and created_by = auth.uid());
drop policy if exists "gestao cancela links" on public.calendar_feeds;
create policy "gestao cancela links" on public.calendar_feeds for update to authenticated
  using (public.can_view_audit()) with check (public.can_view_audit());
-- Mesmo padrão das demais tabelas: regras de perfil restritivas (apagar nunca; cancelar é o caminho).
drop policy if exists "perfil insere" on public.calendar_feeds;
create policy "perfil insere" on public.calendar_feeds as restrictive for insert to authenticated
  with check (public.can_view_audit());
drop policy if exists "perfil altera" on public.calendar_feeds;
create policy "perfil altera" on public.calendar_feeds as restrictive for update to authenticated
  using (public.can_view_audit()) with check (public.can_view_audit());
drop policy if exists "perfil exclui" on public.calendar_feeds;
create policy "perfil exclui" on public.calendar_feeds as restrictive for delete to authenticated
  using (false);

drop trigger if exists audit_log on public.calendar_feeds;
create trigger audit_log after insert or update or delete on public.calendar_feeds
  for each row execute function public.write_audit_log();

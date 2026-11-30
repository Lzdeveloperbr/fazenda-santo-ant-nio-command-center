-- ATUALIZAÇÃO DO BANCO: migrations 0015 a 0028 da Fazenda Santo Antônio, num arquivo só.
-- Como usar: faça um backup; abra o SQL Editor do Supabase; cole TODO este arquivo e execute.
-- Tudo roda numa transação: se qualquer parte falhar, nada é alterado.
-- Não apaga dados. Se o banco já estiver atualizado, só avisa e não muda nada.
-- Gerado a partir de drizzle/migrations; não edite aqui.

begin;

do $$
begin
  if to_regprocedure('public.whatsapp_answer(uuid,text)') is not null then
    raise exception 'O banco já está atualizado (0015 a 0028 já aplicadas). Nada foi alterado.';
  end if;
end $$;

-- ===== 0015_perfis_acesso_auditoria.sql =====
-- 0015 — Perfis de acesso e trilha de auditoria
--
-- Não destrutiva: não apaga tabelas, colunas nem dados.
--  * Cria public.user_access (perfil, ativo, último acesso) ao lado de
--    user_roles. O papel 'member' continua sendo a entrada na granja.
--  * is_member() passa a recusar usuários desativados, o que vale para
--    todas as políticas existentes sem reescrevê-las.
--  * Políticas RESTRITIVAS exigem perfil com escrita para inserir/alterar e
--    perfil administrador/gerente para excluir, em todas as tabelas da granja.
--  * public.audit_logs registra inserções, alterações e exclusões com valor
--    anterior e novo. Clientes só podem ler (administrador/gerente).
--
-- Perfis existentes: os dois primeiros membros (por data de cadastro) viram
-- 'admin'; os demais membros viram 'funcionario'. Ajuste na tela Usuários.

-- 1. Perfis -----------------------------------------------------------------
create table if not exists public.user_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'funcionario'
    check (role in ('admin', 'gerente', 'veterinario', 'funcionario', 'consulta')),
  active boolean not null default true,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.user_access enable row level security;
revoke all on table public.user_access from public, anon, authenticated;
grant select on table public.user_access to authenticated;
grant all on table public.user_access to service_role;

insert into public.user_access (user_id, role)
select r.user_id,
       case when row_number() over (order by p.created_at nulls last, r.user_id) <= 2
            then 'admin' else 'funcionario' end
from public.user_roles r
left join public.profiles p on p.id = r.user_id
where r.role = 'member'
on conflict (user_id) do nothing;

-- Membro ativo: tem o papel 'member' e não foi desativado.
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public
as $$
  select public.has_role(auth.uid(), 'member')
     and not exists (
       select 1 from public.user_access a
       where a.user_id = auth.uid() and a.active = false
     )
$$;

-- Perfil efetivo do usuário atual (null quando não é membro ativo).
create or replace function public.access_role()
returns text language sql stable security definer set search_path = public
as $$
  select case when public.is_member()
    then coalesce((select a.role from public.user_access a where a.user_id = auth.uid()), 'funcionario')
  end
$$;

create or replace function public.can_write()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.access_role() <> 'consulta', false) $$;

create or replace function public.can_delete()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.access_role() in ('admin', 'gerente'), false) $$;

create or replace function public.is_farm_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.access_role() = 'admin', false) $$;

create or replace function public.can_view_audit()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.access_role() in ('admin', 'gerente'), false) $$;

revoke all on function public.access_role(), public.can_write(), public.can_delete(),
  public.is_farm_admin(), public.can_view_audit() from public, anon;
grant execute on function public.access_role(), public.can_write(), public.can_delete(),
  public.is_farm_admin(), public.can_view_audit() to authenticated;

drop policy if exists "members read access" on public.user_access;
create policy "members read access" on public.user_access
  for select to authenticated using (public.is_member() or user_id = auth.uid());

-- Alteração de perfil: somente administrador, sempre mantendo um admin ativo.
create or replace function public.set_user_access(p_user_id uuid, p_role text, p_active boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_farm_admin() then
    raise exception 'Apenas administradores podem alterar perfis.';
  end if;
  if p_role not in ('admin', 'gerente', 'veterinario', 'funcionario', 'consulta') then
    raise exception 'Perfil inválido.';
  end if;
  if not public.has_role(p_user_id, 'member') then
    raise exception 'Usuário não pertence à granja.';
  end if;
  insert into public.user_access (user_id, role, active, updated_at, updated_by)
  values (p_user_id, p_role, coalesce(p_active, true), now(), auth.uid())
  on conflict (user_id) do update
    set role = excluded.role, active = excluded.active,
        updated_at = now(), updated_by = auth.uid();
  if not exists (select 1 from public.user_access where role = 'admin' and active) then
    raise exception 'A granja precisa manter pelo menos um administrador ativo.';
  end if;
end $$;
revoke all on function public.set_user_access(uuid, text, boolean) from public, anon;
grant execute on function public.set_user_access(uuid, text, boolean) to authenticated;

-- Registro de último acesso do próprio usuário.
create or replace function public.touch_last_seen()
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_member() then return; end if;
  insert into public.user_access (user_id, last_seen_at) values (auth.uid(), now())
  on conflict (user_id) do update set last_seen_at = now();
end $$;
revoke all on function public.touch_last_seen() from public, anon;
grant execute on function public.touch_last_seen() to authenticated;

-- Lista da equipe (com e-mail) para administrador e gerente.
create or replace function public.farm_users()
returns table (user_id uuid, display_name text, email text, role text, active boolean,
               last_seen_at timestamptz, joined_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select r.user_id, p.display_name, u.email::text,
         coalesce(a.role, 'funcionario'), coalesce(a.active, true),
         a.last_seen_at, p.created_at
  from public.user_roles r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  left join public.user_access a on a.user_id = r.user_id
  where r.role = 'member' and public.can_view_audit()
  order by p.created_at nulls last
$$;
revoke all on function public.farm_users() from public, anon;
grant execute on function public.farm_users() to authenticated;

-- Novos cadastros: mesmas regras de entrada da 0008 + perfil inicial.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  supplied_code text := upper(regexp_replace(trim(coalesce(new.raw_user_meta_data->>'farm_code','')), '[^A-Z0-9]', '', 'g'));
  invited boolean := false;
  founders int;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)));

  if length(supplied_code) >= 8 then
    select exists (
      select 1 from public.farm_access_codes
      where active = true
        and code_hash = encode(digest(convert_to(supplied_code, 'UTF8'), 'sha256'), 'hex')
    ) into invited;
  end if;

  select count(*) into founders from public.user_roles where role = 'member';
  if invited or founders < 2 then
    insert into public.user_roles (user_id, role) values (new.id, 'member')
    on conflict (user_id, role) do nothing;
    insert into public.user_access (user_id, role)
    values (new.id, case when founders < 2 and not invited then 'admin' else 'funcionario' end)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

-- Funções privilegiadas existentes passam a respeitar o perfil.
create or replace function public.create_farm_access_code(p_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare normalized text := upper(regexp_replace(trim(coalesce(p_code,'')), '[^A-Z0-9]', '', 'g'));
begin
  if auth.uid() is null or not public.is_farm_admin() then
    raise exception 'Apenas administradores podem gerar código.';
  end if;
  if length(normalized) < 8 or length(normalized) > 20 then
    raise exception 'Código inválido.';
  end if;
  update public.farm_access_codes set active = false where active;
  insert into public.farm_access_codes(code_hash, created_by)
  values (encode(digest(convert_to(normalized, 'UTF8'), 'sha256'), 'hex'), auth.uid());
end;
$$;

create or replace function public.delete_sow(p_sow_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l_ids uuid[];
begin
  if not public.can_delete() then
    raise exception 'Sem permissão: apenas administrador ou gerente pode excluir matrizes.';
  end if;
  select coalesce(array_agg(id), '{}') into l_ids from public.litters where sow_id = p_sow_id;
  delete from public.tasks where sow_id = p_sow_id or litter_id = any(l_ids);
  delete from public.medication_records where sow_id = p_sow_id or litter_id = any(l_ids);
  delete from public.vaccination_records where sow_id = p_sow_id or litter_id = any(l_ids);
  delete from public.health_records where sow_id = p_sow_id or litter_id = any(l_ids);
  delete from public.inventory_checks where sow_id = p_sow_id;
  delete from public.piglet_identifications where litter_id = any(l_ids);
  delete from public.weaning_feed_schedules where litter_id = any(l_ids);
  delete from public.litter_events where litter_id = any(l_ids);
  delete from public.litters where id = any(l_ids);
  delete from public.gestation_events where sow_id = p_sow_id;
  delete from public.pregnancy_diagnoses where sow_id = p_sow_id;
  delete from public.sow_events where sow_id = p_sow_id;
  delete from public.breedings where sow_id = p_sow_id;
  delete from public.sows where id = p_sow_id;
end $$;

-- 2. Trilha de auditoria ----------------------------------------------------
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  action text not null check (action in ('insert', 'update', 'delete')),
  table_name text not null,
  record_id text,
  changed_fields text[],
  old_data jsonb,
  new_data jsonb,
  origin text not null check (origin in ('app', 'automatico', 'sistema'))
);
create index if not exists audit_logs_occurred_idx on public.audit_logs (occurred_at desc);
create index if not exists audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index if not exists audit_logs_actor_idx on public.audit_logs (actor_id, occurred_at desc);
alter table public.audit_logs enable row level security;
revoke all on table public.audit_logs from public, anon, authenticated, service_role;
grant select on table public.audit_logs to authenticated, service_role;
drop policy if exists "audit readers" on public.audit_logs;
create policy "audit readers" on public.audit_logs
  for select to authenticated using (public.can_view_audit());

create or replace function public.write_audit_log()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  old_j jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into changed
    from jsonb_object_keys(new_j) k
    where new_j -> k is distinct from old_j -> k;
    -- Sem mudança real, ou só carimbo de acesso/horário: não polui a trilha.
    if changed is null or changed <@ array['last_seen_at', 'updated_at'] then return null; end if;
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id,
                                 changed_fields, old_data, new_data, origin)
  values (
    auth.uid(),
    (select a.role from public.user_access a where a.user_id = auth.uid()),
    lower(tg_op),
    tg_table_name,
    coalesce(new_j ->> 'id', old_j ->> 'id', new_j ->> 'user_id', old_j ->> 'user_id'),
    changed,
    old_j,
    new_j,
    case when pg_trigger_depth() > 1 then 'automatico'
         when auth.uid() is null then 'sistema'
         else 'app' end
  );
  return null;
end $$;
revoke all on function public.write_audit_log() from public, anon, authenticated;

-- 3. Aplicar regras em todas as tabelas da granja ---------------------------
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and c.relname not in ('audit_logs', 'farm_access_codes', 'user_roles', 'user_access', 'profiles')
  loop
    execute format('drop policy if exists "perfil insere" on public.%I', t);
    execute format('drop policy if exists "perfil altera" on public.%I', t);
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
    execute format('create policy "perfil insere" on public.%I as restrictive for insert to authenticated with check (public.can_write())', t);
    execute format('create policy "perfil altera" on public.%I as restrictive for update to authenticated using (public.can_write()) with check (public.can_write())', t);
    execute format('create policy "perfil exclui" on public.%I as restrictive for delete to authenticated using (public.can_delete())', t);
    execute format('drop trigger if exists audit_log on public.%I', t);
    execute format('create trigger audit_log after insert or update or delete on public.%I for each row execute function public.write_audit_log()', t);
  end loop;
end $$;

drop trigger if exists audit_log on public.user_access;
create trigger audit_log after insert or update or delete on public.user_access
  for each row execute function public.write_audit_log();
drop trigger if exists audit_log on public.user_roles;
create trigger audit_log after insert or update or delete on public.user_roles
  for each row execute function public.write_audit_log();

-- Evidências veterinárias seguem a mesma regra de escrita.
drop policy if exists "perfil escreve evidencias" on storage.objects;
create policy "perfil escreve evidencias" on storage.objects as restrictive
  for insert to authenticated
  with check (bucket_id <> 'veterinary-evidence' or public.can_write());
drop policy if exists "perfil altera evidencias" on storage.objects;
create policy "perfil altera evidencias" on storage.objects as restrictive
  for update to authenticated
  using (bucket_id <> 'veterinary-evidence' or public.can_write())
  with check (bucket_id <> 'veterinary-evidence' or public.can_write());

-- ===== 0016_prontuario_matriz_parametros.sql =====
-- 0016 — Prontuário da matriz e parâmetros da granja
--
-- Não destrutiva: só adiciona colunas (todas opcionais), uma tabela de
-- parâmetros com uma única linha e um bucket privado de fotos.
--  * sows.status continua sendo mantido pelos gatilhos existentes; as novas
--    colunas category/condition complementam a situação sem conflitar com eles.
--  * Arquivar (exclusão lógica) exige administrador/gerente e motivo.
--  * Prazos reprodutivos passam do aparelho (localStorage) para o banco, para
--    todos os usuários verem os mesmos alertas. Prazos sem valor (null) não
--    são inventados: a tela pede para configurar.

-- 1. Prontuário ----------------------------------------------------------------
alter table public.sows
  add column if not exists lineage text,
  add column if not exists origin text,
  add column if not exists sire text,
  add column if not exists dam text,
  add column if not exists entry_date date,
  add column if not exists pen_id uuid references public.farm_pens(id) on delete set null,
  add column if not exists group_label text,
  add column if not exists weight_kg numeric(6,1),
  add column if not exists weight_date date,
  add column if not exists category text,
  add column if not exists condition text,
  add column if not exists photo_path text,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_reason text,
  add column if not exists archived_by uuid references auth.users(id) on delete set null;

alter table public.sows drop constraint if exists sows_category_check;
alter table public.sows add constraint sows_category_check
  check (category is null or category in ('leitoa', 'em_preparacao', 'matriz'));
alter table public.sows drop constraint if exists sows_condition_check;
alter table public.sows add constraint sows_condition_check
  check (condition is null or condition in ('em_observacao', 'em_tratamento', 'em_recuperacao'));
alter table public.sows drop constraint if exists sows_weight_check;
alter table public.sows add constraint sows_weight_check
  check (weight_kg is null or (weight_kg > 0 and weight_kg < 500));
alter table public.sows drop constraint if exists sows_weight_date_check;
alter table public.sows add constraint sows_weight_date_check
  check (weight_kg is null or weight_date is not null);
alter table public.sows drop constraint if exists sows_entry_after_birth_check;
alter table public.sows add constraint sows_entry_after_birth_check
  check (entry_date is null or birth_date is null or entry_date >= birth_date);
alter table public.sows drop constraint if exists sows_archive_reason_check;
alter table public.sows add constraint sows_archive_reason_check
  check (archived_at is null or length(trim(coalesce(archived_reason, ''))) >= 3);

create index if not exists sows_pen_idx on public.sows (pen_id);
create index if not exists sows_active_idx on public.sows (ear_tag) where archived_at is null;

-- Arquivar/desarquivar: somente administrador ou gerente; registra quem fez.
create or replace function public.guard_sow_archive()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.archived_at is distinct from old.archived_at then
    if auth.uid() is not null and not public.can_delete() then
      raise exception 'Apenas administrador ou gerente pode arquivar ou reativar o cadastro da matriz.';
    end if;
    if new.archived_at is null then
      new.archived_reason := null;
      new.archived_by := null;
    else
      new.archived_by := auth.uid();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_sow_archive on public.sows;
create trigger guard_sow_archive before update on public.sows
  for each row execute function public.guard_sow_archive();

-- 2. Parâmetros da granja --------------------------------------------------------
create table if not exists public.farm_settings (
  id boolean primary key default true check (id),
  farm_name text not null default 'Fazenda Santo Antônio',
  heat_prep_day int not null default 18,
  heat_start_day int not null default 19,
  heat_end_day int not null default 21,
  attention_start_day int not null default 105,
  approach_day int not null default 110,
  intensive_day int not null default 112,
  gestation_days int not null default 114,
  diagnosis_day int,
  maternity_transfer_day int,
  weaning_age_days int,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint farm_settings_order_check check (
    heat_prep_day >= 1 and heat_prep_day < heat_start_day and heat_start_day <= heat_end_day
    and heat_end_day < attention_start_day and attention_start_day <= approach_day
    and approach_day <= intensive_day and intensive_day <= gestation_days and gestation_days <= 130
  ),
  constraint farm_settings_diagnosis_check check (diagnosis_day is null or diagnosis_day between heat_end_day and 60),
  constraint farm_settings_transfer_check check (maternity_transfer_day is null or maternity_transfer_day between 60 and gestation_days),
  constraint farm_settings_weaning_check check (weaning_age_days is null or weaning_age_days between 7 and 60)
);
insert into public.farm_settings (id) values (true) on conflict (id) do nothing;

create or replace function public.can_manage_farm()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.access_role() in ('admin', 'gerente'), false) $$;
revoke all on function public.can_manage_farm() from public, anon;
grant execute on function public.can_manage_farm() to authenticated;

alter table public.farm_settings enable row level security;
revoke all on table public.farm_settings from public, anon, authenticated;
grant select, update on table public.farm_settings to authenticated;
grant all on table public.farm_settings to service_role;
drop policy if exists "membros leem parametros" on public.farm_settings;
create policy "membros leem parametros" on public.farm_settings
  for select to authenticated using (public.is_member());
drop policy if exists "gestao altera parametros" on public.farm_settings;
create policy "gestao altera parametros" on public.farm_settings
  for update to authenticated using (public.can_manage_farm()) with check (public.can_manage_farm());

-- Mesmo padrão das demais tabelas (0015).
drop policy if exists "perfil insere" on public.farm_settings;
drop policy if exists "perfil altera" on public.farm_settings;
drop policy if exists "perfil exclui" on public.farm_settings;
create policy "perfil insere" on public.farm_settings as restrictive for insert to authenticated with check (public.can_write());
create policy "perfil altera" on public.farm_settings as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil exclui" on public.farm_settings as restrictive for delete to authenticated using (public.can_delete());

create or replace function public.stamp_farm_settings()
returns trigger language plpgsql set search_path = public
as $$ begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists stamp_farm_settings on public.farm_settings;
create trigger stamp_farm_settings before update on public.farm_settings
  for each row execute function public.stamp_farm_settings();
drop trigger if exists audit_log on public.farm_settings;
create trigger audit_log after insert or update or delete on public.farm_settings
  for each row execute function public.write_audit_log();

-- 3. Fotos das matrizes (bucket privado) -----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sow-photos', 'sow-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "membros veem fotos de matrizes" on storage.objects;
create policy "membros veem fotos de matrizes" on storage.objects
  for select to authenticated using (bucket_id = 'sow-photos' and public.is_member());
drop policy if exists "perfil envia fotos de matrizes" on storage.objects;
create policy "perfil envia fotos de matrizes" on storage.objects
  for insert to authenticated with check (bucket_id = 'sow-photos' and public.can_write());
drop policy if exists "perfil troca fotos de matrizes" on storage.objects;
create policy "perfil troca fotos de matrizes" on storage.objects
  for update to authenticated
  using (bucket_id = 'sow-photos' and public.can_write())
  with check (bucket_id = 'sow-photos' and public.can_write());
drop policy if exists "gestao remove fotos de matrizes" on storage.objects;
create policy "gestao remove fotos de matrizes" on storage.objects
  for delete to authenticated using (bucket_id = 'sow-photos' and public.can_delete());

-- ===== 0017_maternidade_leitoes_instalacoes.sql =====
-- 0017 — Maternidade detalhada, leitões individuais, desmame e instalações
--
-- Não destrutiva: só adiciona colunas opcionais, gatilhos e uma função.
-- O livro litter_events continua sendo a fonte da verdade dos saldos: os
-- novos campos (motivo, peso, sexo, destino…) só detalham os eventos.

-- 1. Parto ------------------------------------------------------------------------
alter table public.litters
  add column if not exists runts int,
  add column if not exists pen_id uuid references public.farm_pens(id) on delete set null;
alter table public.litters drop constraint if exists litters_runts_check;
alter table public.litters add constraint litters_runts_check
  check (runts is null or (runts >= 0 and runts <= born_alive));
create index if not exists litters_pen_idx on public.litters (pen_id);

-- 2. Detalhes dos eventos da leitegada --------------------------------------------
alter table public.litter_events
  add column if not exists cause text,
  add column if not exists piglet_id uuid references public.piglet_identifications(id) on delete set null,
  add column if not exists weight_kg numeric(6,2),
  add column if not exists responsible text,
  add column if not exists related_litter_id uuid references public.litters(id) on delete set null,
  add column if not exists males int,
  add column if not exists females int,
  add column if not exists destination text,
  add column if not exists destination_pen_id uuid references public.farm_pens(id) on delete set null;
alter table public.litter_events drop constraint if exists litter_events_sex_split_check;
alter table public.litter_events add constraint litter_events_sex_split_check
  check ((males is null or males >= 0) and (females is null or females >= 0)
         and coalesce(males, 0) + coalesce(females, 0) <= greatest(quantity, 0));
alter table public.litter_events drop constraint if exists litter_events_weight_check;
alter table public.litter_events add constraint litter_events_weight_check
  check (weight_kg is null or (weight_kg > 0 and weight_kg < 60));
alter table public.litter_events drop constraint if exists litter_events_related_check;
alter table public.litter_events add constraint litter_events_related_check
  check (related_litter_id is null or related_litter_id <> litter_id);
create index if not exists litter_events_type_date_idx on public.litter_events (event_type, event_date desc);
create index if not exists litter_events_piglet_idx on public.litter_events (piglet_id);

-- Adoção / transferência entre leitegadas em uma única operação (saída + entrada).
create or replace function public.transfer_piglets(
  p_from uuid, p_to uuid, p_quantity int, p_date date, p_reason text, p_responsible text
) returns void language plpgsql security invoker set search_path = public
as $$
begin
  if p_from = p_to then raise exception 'Escolha leitegadas diferentes.'; end if;
  if not exists (select 1 from public.litters where id = p_to and status = 'maternidade') then
    raise exception 'A leitegada receptora precisa estar em maternidade.';
  end if;
  insert into public.litter_events (litter_id, event_type, quantity, event_date, cause, responsible, related_litter_id, note)
  values (p_from, 'transferencia_saida', p_quantity, p_date, nullif(trim(p_reason), ''), nullif(trim(p_responsible), ''), p_to, 'Adoção / transferência para outra matriz');
  insert into public.litter_events (litter_id, event_type, quantity, event_date, cause, responsible, related_litter_id, note)
  values (p_to, 'transferencia_entrada', p_quantity, p_date, nullif(trim(p_reason), ''), nullif(trim(p_responsible), ''), p_from, 'Adoção / transferência de outra matriz');
end $$;
revoke all on function public.transfer_piglets(uuid, uuid, int, date, text, text) from public, anon;
grant execute on function public.transfer_piglets(uuid, uuid, int, date, text, text) to authenticated;

-- 3. Leitão individual ----------------------------------------------------------------
alter table public.piglet_identifications
  add column if not exists status text not null default 'ativo',
  add column if not exists birth_condition text,
  add column if not exists colostrum_checked boolean,
  add column if not exists iron_date date,
  add column if not exists tail_dock_date date,
  add column if not exists castration_date date,
  add column if not exists pen_id uuid references public.farm_pens(id) on delete set null,
  add column if not exists death_date date,
  add column if not exists death_cause text,
  add column if not exists weaning_date date,
  add column if not exists weaning_weight_kg numeric(5,2);
alter table public.piglet_identifications drop constraint if exists piglet_status_check;
alter table public.piglet_identifications add constraint piglet_status_check
  check (status in ('ativo', 'morto', 'transferido', 'desmamado'));
alter table public.piglet_identifications drop constraint if exists piglet_condition_check;
alter table public.piglet_identifications add constraint piglet_condition_check
  check (birth_condition is null or birth_condition in ('normal', 'fraco', 'refugo'));
alter table public.piglet_identifications drop constraint if exists piglet_death_check;
alter table public.piglet_identifications add constraint piglet_death_check
  check (status <> 'morto' or death_date is not null);
alter table public.piglet_identifications drop constraint if exists piglet_weaning_weight_check;
alter table public.piglet_identifications add constraint piglet_weaning_weight_check
  check (weaning_weight_kg is null or (weaning_weight_kg > 0 and weaning_weight_kg < 60));

-- Eventos da leitegada refletem no leitão identificado (sem criar saldo novo).
create or replace function public.sync_piglet_from_event()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.event_type = 'morte' and new.piglet_id is not null then
    update public.piglet_identifications
      set status = 'morto', death_date = new.event_date, death_cause = coalesce(new.cause, death_cause)
      where id = new.piglet_id and litter_id = new.litter_id;
  elsif new.event_type = 'desmame' then
    update public.piglet_identifications
      set status = 'desmamado', weaning_date = new.event_date, pen_id = coalesce(new.destination_pen_id, pen_id)
      where litter_id = new.litter_id and status = 'ativo';
  end if;
  return new;
end $$;
drop trigger if exists sync_piglet_from_event on public.litter_events;
create trigger sync_piglet_from_event after insert on public.litter_events
  for each row execute function public.sync_piglet_from_event();

-- 4. Instalações -----------------------------------------------------------------------
alter table public.farm_pens
  add column if not exists building text,
  add column if not exists room text,
  add column if not exists animal_type text;

-- Lotação de matrizes por baia: acima da capacidade só com perfil de gestão.
create or replace function public.guard_sow_pen_capacity()
returns trigger language plpgsql security definer set search_path = public
as $$
declare cap int; used int;
begin
  if new.pen_id is null or new.archived_at is not null or new.status in ('morta', 'descartada', 'transferida') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.pen_id is not distinct from old.pen_id then return new; end if;
  select capacity into cap from public.farm_pens where id = new.pen_id;
  select count(*) into used from public.sows
    where pen_id = new.pen_id and id <> new.id and archived_at is null
      and status not in ('morta', 'descartada', 'transferida');
  if used + 1 > cap and auth.uid() is not null and not public.can_manage_farm() then
    raise exception 'Baia lotada: capacidade % e já há % matriz(es). Peça a um administrador ou gerente.', cap, used;
  end if;
  return new;
end $$;
drop trigger if exists guard_sow_pen_capacity on public.sows;
create trigger guard_sow_pen_capacity before insert or update of pen_id, status, archived_at on public.sows
  for each row execute function public.guard_sow_pen_capacity();

-- ===== 0018_estoque_fornecedores_financeiro.sql =====
-- 0018 — Estoque geral, fornecedores e financeiro
--
-- Não destrutiva: cria tabelas novas e adiciona colunas opcionais.
--  * Movimentações de estoque são imutáveis (sem UPDATE/DELETE): correções
--    se fazem com ajuste de inventário, que exige motivo e perfil de gestão.
--  * Saída acima do saldo é recusada pelo banco.
--  * Financeiro: valores pagos e pendentes continuam separados (status), com
--    data de pagamento, centro de custo e fornecedor.

-- 1. Fornecedores ---------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 2),
  document text,
  phone text,
  email text,
  category text,
  notes text,
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists suppliers_name_unique on public.suppliers (lower(trim(name)));

-- 2. Estoque geral (materiais e insumos fora de ração e farmácia) ---------------
create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 2),
  category text not null check (category in ('seringas', 'agulhas', 'materiais_manejo', 'suplementos', 'limpeza', 'equipamentos', 'epi', 'outros')),
  unit text not null check (length(trim(unit)) >= 1),
  minimum_stock numeric(12,3) not null default 0 check (minimum_stock >= 0),
  current_stock numeric(12,3) not null default 0 check (current_stock >= 0),
  location text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  active boolean not null default true,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists stock_items_name_unique on public.stock_items (lower(trim(name)), unit);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.stock_items(id) on delete restrict,
  movement_type text not null check (movement_type in ('entrada', 'saida', 'devolucao', 'transferencia', 'ajuste')),
  quantity numeric(12,3) not null,
  unit_cost numeric(12,4) check (unit_cost is null or unit_cost >= 0),
  lot text,
  expiry_date date,
  supplier_id uuid references public.suppliers(id) on delete set null,
  invoice_number text,
  from_location text,
  to_location text,
  reason text,
  responsible text,
  balance_after numeric(12,3),
  movement_date date not null default current_date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint stock_movements_qty_check check (
    (movement_type = 'ajuste' and quantity <> 0)
    or (movement_type = 'transferencia' and quantity > 0 and length(trim(coalesce(to_location, ''))) >= 1)
    or (movement_type in ('entrada', 'saida', 'devolucao') and quantity > 0)
  ),
  constraint stock_movements_reason_check check (
    movement_type not in ('ajuste', 'devolucao') or length(trim(coalesce(reason, ''))) >= 3
  )
);
create index if not exists stock_movements_item_idx on public.stock_movements (item_id, movement_date desc);

create or replace function public.apply_stock_movement()
returns trigger language plpgsql security definer set search_path = public
as $$
declare cur numeric; delta numeric;
begin
  select current_stock into cur from public.stock_items where id = new.item_id for update;
  if not found then raise exception 'Item de estoque não encontrado.'; end if;
  if new.movement_type = 'ajuste' and auth.uid() is not null and not public.can_manage_farm() then
    raise exception 'Ajuste de inventário só pode ser feito por administrador ou gerente.';
  end if;
  delta := case new.movement_type
    when 'entrada' then new.quantity
    when 'devolucao' then new.quantity
    when 'saida' then -new.quantity
    when 'ajuste' then new.quantity
    else 0 end;
  if cur + delta < 0 then
    raise exception 'Estoque insuficiente: saldo atual % . Para corrigir divergência, um administrador ou gerente registra um ajuste de inventário.', cur;
  end if;
  new.balance_after := cur + delta;
  update public.stock_items
    set current_stock = cur + delta,
        location = case when new.movement_type = 'transferencia' then new.to_location else location end
    where id = new.item_id;
  return new;
end $$;
drop trigger if exists apply_stock_movement on public.stock_movements;
create trigger apply_stock_movement before insert on public.stock_movements
  for each row execute function public.apply_stock_movement();

-- Saldo só muda por movimentação.
create or replace function public.guard_stock_balance()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.current_stock is distinct from old.current_stock and pg_trigger_depth() = 1 then
    raise exception 'O saldo muda somente por movimentação de estoque.';
  end if;
  return new;
end $$;
drop trigger if exists guard_stock_balance on public.stock_items;
create trigger guard_stock_balance before update on public.stock_items
  for each row execute function public.guard_stock_balance();

-- 3. Permissões das tabelas novas -------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['suppliers', 'stock_items', 'stock_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('drop policy if exists "membros leem" on public.%I', t);
    execute format('create policy "membros leem" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "perfil insere" on public.%I', t);
    execute format('create policy "perfil insere" on public.%I for insert to authenticated with check (public.can_write())', t);
    execute format('drop policy if exists "perfil altera" on public.%I', t);
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
    execute format('drop trigger if exists audit_log on public.%I', t);
    execute format('create trigger audit_log after insert or update or delete on public.%I for each row execute function public.write_audit_log()', t);
  end loop;
end $$;
grant select, insert, update on table public.suppliers, public.stock_items to authenticated;
grant select, insert on table public.stock_movements to authenticated;
create policy "perfil altera" on public.suppliers for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil altera" on public.stock_items for update to authenticated using (public.can_write()) with check (public.can_write());
-- Para o teste de cobertura da 0015: políticas restritivas no mesmo padrão.
create policy "perfil exclui" on public.suppliers as restrictive for delete to authenticated using (public.can_delete());
create policy "perfil exclui" on public.stock_items as restrictive for delete to authenticated using (public.can_delete());
create policy "perfil exclui" on public.stock_movements as restrictive for delete to authenticated using (public.can_delete());
create policy "perfil altera restrito" on public.stock_movements as restrictive for update to authenticated using (false);

-- 4. Fornecedor, NF e custo nas entradas de ração e farmácia --------------------------
alter table public.feed_movements
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null,
  add column if not exists invoice_number text,
  add column if not exists unit_cost numeric(12,4) check (unit_cost is null or unit_cost >= 0);
alter table public.farm_medication_movements
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null,
  add column if not exists invoice_number text,
  add column if not exists unit_cost numeric(12,4) check (unit_cost is null or unit_cost >= 0);

-- 5. Financeiro -----------------------------------------------------------------------
alter table public.finance_entries
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null,
  add column if not exists cost_center text,
  add column if not exists paid_at date,
  add column if not exists payment_method text,
  add column if not exists document_number text;
alter table public.finance_entries drop constraint if exists finance_cost_center_check;
alter table public.finance_entries add constraint finance_cost_center_check check (
  cost_center is null or cost_center in ('geral', 'reproducao', 'gestacao', 'maternidade', 'creche', 'crescimento', 'terminacao', 'administrativo')
);
alter table public.finance_entries drop constraint if exists finance_paid_at_check;
alter table public.finance_entries add constraint finance_paid_at_check check (status = 'pago' or paid_at is null);
create index if not exists finance_entries_due_idx on public.finance_entries (status, due_date);

-- 6. Descarte: destino e valor de venda ------------------------------------------------
alter table public.sow_events
  add column if not exists destination text,
  add column if not exists sale_value numeric(12,2) check (sale_value is null or sale_value >= 0);

-- ===== 0019_agenda_protocolos_sanitarios.sql =====
-- 0019 — Agenda: quem executou cada tarefa; protocolos sanitários configuráveis
--
-- Não destrutiva. Protocolos não trazem nenhum valor pronto: produto, dose e
-- prazos são escritos e validados pelo responsável técnico. Só protocolos
-- validados geram lembretes na agenda.

-- 1. Tarefas: quem criou e quem concluiu -----------------------------------------
alter table public.tasks
  add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null,
  add column if not exists completed_by uuid references auth.users(id) on delete set null,
  add column if not exists notes text;

create or replace function public.stamp_task_completion()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'concluida' and (tg_op = 'INSERT' or old.status is distinct from 'concluida') then
    new.completed_at := coalesce(new.completed_at, now());
    new.completed_by := coalesce(auth.uid(), new.completed_by);
  elsif new.status <> 'concluida' then
    new.completed_at := null;
    new.completed_by := null;
  end if;
  return new;
end $$;
drop trigger if exists stamp_task_completion on public.tasks;
create trigger stamp_task_completion before insert or update of status on public.tasks
  for each row execute function public.stamp_task_completion();

-- 2. Protocolos sanitários ------------------------------------------------------------
create or replace function public.can_manage_health()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.access_role() in ('admin', 'gerente', 'veterinario'), false) $$;
revoke all on function public.can_manage_health() from public, anon;
grant execute on function public.can_manage_health() to authenticated;

create table if not exists public.health_protocols (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 3),
  kind text not null check (kind in ('vacina', 'vermifugacao', 'ferro', 'medicacao', 'manejo', 'outro')),
  target text not null check (target in ('matriz', 'leitegada', 'reprodutor', 'lote')),
  anchor text not null check (anchor in ('cobertura', 'parto', 'nascimento', 'desmame', 'entrada_lote')),
  offset_days int not null check (offset_days between -120 and 400),
  repeat_every_days int check (repeat_every_days is null or repeat_every_days between 1 and 400),
  product text,
  dose_instructions text,
  notes text,
  validated_by_name text,
  validated_at date,
  validated_by uuid references auth.users(id) on delete set null,
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint health_protocols_validation_check check (
    (validated_at is null and validated_by_name is null) or (validated_at is not null and length(trim(coalesce(validated_by_name, ''))) >= 3)
  )
);

-- Qualquer mudança de conteúdo exige nova validação.
create or replace function public.guard_health_protocol()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and (
      new.name, new.kind, new.target, new.anchor, new.offset_days, new.repeat_every_days, new.product, new.dose_instructions
    ) is distinct from (
      old.name, old.kind, old.target, old.anchor, old.offset_days, old.repeat_every_days, old.product, old.dose_instructions
    ) and new.validated_at is not distinct from old.validated_at then
    new.validated_at := null;
    new.validated_by_name := null;
    new.validated_by := null;
  end if;
  if new.validated_at is not null and (tg_op = 'INSERT' or old.validated_at is distinct from new.validated_at) then
    new.validated_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_health_protocol on public.health_protocols;
create trigger guard_health_protocol before insert or update on public.health_protocols
  for each row execute function public.guard_health_protocol();

alter table public.health_protocols enable row level security;
revoke all on table public.health_protocols from public, anon, authenticated;
grant select, insert, update on table public.health_protocols to authenticated;
grant all on table public.health_protocols to service_role;
drop policy if exists "membros leem" on public.health_protocols;
create policy "membros leem" on public.health_protocols for select to authenticated using (public.is_member());
drop policy if exists "saude gerencia" on public.health_protocols;
create policy "saude gerencia" on public.health_protocols for insert to authenticated with check (public.can_manage_health());
drop policy if exists "saude altera" on public.health_protocols;
create policy "saude altera" on public.health_protocols for update to authenticated using (public.can_manage_health()) with check (public.can_manage_health());
drop policy if exists "perfil insere" on public.health_protocols;
drop policy if exists "perfil altera" on public.health_protocols;
drop policy if exists "perfil exclui" on public.health_protocols;
create policy "perfil insere" on public.health_protocols as restrictive for insert to authenticated with check (public.can_write());
create policy "perfil altera" on public.health_protocols as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil exclui" on public.health_protocols as restrictive for delete to authenticated using (public.can_delete());
drop trigger if exists audit_log on public.health_protocols;
create trigger audit_log after insert or update or delete on public.health_protocols
  for each row execute function public.write_audit_log();

-- ===== 0020_assistente_perguntas.sql =====
-- 0020 — Registro das perguntas ao Santo Antônio AI
--
-- Não destrutiva. Cada pergunta e resposta fica registrada (quem perguntou,
-- quando, se a resposta veio do cálculo local ou da IA). Qualquer membro ativo
-- pode perguntar, inclusive o perfil Consulta; ninguém altera o registro.

create table if not exists public.ai_questions (
  id uuid primary key default gen_random_uuid(),
  question text not null check (length(trim(question)) between 2 and 1000),
  answer text,
  mode text not null check (mode in ('local', 'ia', 'erro')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists ai_questions_user_idx on public.ai_questions (created_by, created_at desc);

alter table public.ai_questions enable row level security;
revoke all on table public.ai_questions from public, anon, authenticated;
grant select, insert on table public.ai_questions to authenticated;
grant all on table public.ai_questions to service_role;
drop policy if exists "proprias ou gestao leem" on public.ai_questions;
create policy "proprias ou gestao leem" on public.ai_questions
  for select to authenticated using (public.is_member() and (created_by = auth.uid() or public.can_view_audit()));
drop policy if exists "membro pergunta" on public.ai_questions;
create policy "membro pergunta" on public.ai_questions
  for insert to authenticated with check (public.is_member() and created_by = auth.uid());
drop policy if exists "perfil insere" on public.ai_questions;
drop policy if exists "perfil altera" on public.ai_questions;
drop policy if exists "perfil exclui" on public.ai_questions;
-- Mesmo padrão das demais tabelas; aqui inserir exige só ser membro ativo.
create policy "perfil insere" on public.ai_questions as restrictive for insert to authenticated with check (public.is_member());
create policy "perfil altera" on public.ai_questions as restrictive for update to authenticated using (false);
create policy "perfil exclui" on public.ai_questions as restrictive for delete to authenticated using (public.can_delete());
drop trigger if exists audit_log on public.ai_questions;
create trigger audit_log after insert or update or delete on public.ai_questions
  for each row execute function public.write_audit_log();

-- ===== 0021_cio_semen_condicao_nutricao.sql =====
-- 0021 — Cio (início/fim), lotes de sêmen, condição corporal e planos de alimentação
--
-- Não destrutiva: só cria tabelas e adiciona uma coluna opcional em breedings.
--  * Doses de sêmen: o saldo do lote só muda pela cobertura vinculada; usar
--    mais doses do que o lote tem é recusado.
--  * Planos de alimentação não trazem valores prontos e só são "vigentes"
--    depois de validados por responsável técnico (nome e registro).

-- 1. Observações de cio ------------------------------------------------------------
create table if not exists public.heat_detections (
  id uuid primary key default gen_random_uuid(),
  sow_id uuid not null references public.sows(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  intensity text check (intensity is null or intensity in ('fraco', 'moderado', 'forte')),
  signs text[] not null default '{}',
  detected_by text,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint heat_detections_end_check check (ended_at is null or ended_at >= started_at),
  constraint heat_detections_future_check check (started_at <= now() + interval '1 hour')
);
create index if not exists heat_detections_sow_idx on public.heat_detections (sow_id, started_at desc);

-- 2. Lotes de sêmen -------------------------------------------------------------------
create table if not exists public.semen_batches (
  id uuid primary key default gen_random_uuid(),
  code text not null check (length(trim(code)) >= 1),
  boar_id uuid references public.boars(id) on delete set null,
  boar_description text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  collection_date date,
  received_date date not null default current_date,
  expiry_date date,
  doses_received int not null check (doses_received > 0),
  doses_available int not null,
  storage text,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint semen_doses_check check (doses_available >= 0 and doses_available <= doses_received),
  constraint semen_dates_check check (expiry_date is null or collection_date is null or expiry_date >= collection_date)
);
create unique index if not exists semen_batches_code_unique on public.semen_batches (lower(trim(code)));

create or replace function public.init_semen_batch()
returns trigger language plpgsql set search_path = public
as $$
begin
  if tg_op = 'INSERT' then new.doses_available := new.doses_received; end if;
  return new;
end $$;
drop trigger if exists init_semen_batch on public.semen_batches;
create trigger init_semen_batch before insert on public.semen_batches
  for each row execute function public.init_semen_batch();

-- Saldo de doses só muda pelas coberturas (não por edição direta).
create or replace function public.guard_semen_balance()
returns trigger language plpgsql set search_path = public
as $$
begin
  if (new.doses_available is distinct from old.doses_available or new.doses_received is distinct from old.doses_received)
     and pg_trigger_depth() = 1 then
    raise exception 'As doses do lote mudam somente pelas coberturas registradas.';
  end if;
  return new;
end $$;
drop trigger if exists guard_semen_balance on public.semen_batches;
create trigger guard_semen_balance before update on public.semen_batches
  for each row execute function public.guard_semen_balance();

alter table public.breedings
  add column if not exists semen_batch_id uuid references public.semen_batches(id) on delete set null,
  add column if not exists semen_doses_used int check (semen_doses_used is null or semen_doses_used between 1 and 10);

create or replace function public.consume_semen_doses()
returns trigger language plpgsql security definer set search_path = public
as $$
declare used_old int := 0; used_new int := 0; left_doses int; exp date;
begin
  if tg_op = 'UPDATE' and old.semen_batch_id is not null then
    used_old := coalesce(old.semen_doses_used, 1);
    update public.semen_batches set doses_available = doses_available + used_old where id = old.semen_batch_id;
  end if;
  if new.semen_batch_id is not null then
    used_new := coalesce(new.semen_doses_used, 1);
    select doses_available, expiry_date into left_doses, exp from public.semen_batches where id = new.semen_batch_id for update;
    if exp is not null and new.breeding_date > exp then
      raise exception 'Lote de sêmen vencido em % (cobertura em %).', exp, new.breeding_date;
    end if;
    if left_doses < used_new then
      raise exception 'Lote de sêmen sem doses suficientes: restam %.', left_doses;
    end if;
    update public.semen_batches set doses_available = doses_available - used_new where id = new.semen_batch_id;
  end if;
  return new;
end $$;
drop trigger if exists consume_semen_doses on public.breedings;
create trigger consume_semen_doses before insert or update of semen_batch_id, semen_doses_used on public.breedings
  for each row execute function public.consume_semen_doses();

-- 3. Condição corporal e alimentação da matriz -------------------------------------
create table if not exists public.sow_condition_records (
  id uuid primary key default gen_random_uuid(),
  sow_id uuid not null references public.sows(id) on delete cascade,
  record_date date not null default current_date,
  body_condition_score numeric(2,1) check (body_condition_score is null or (body_condition_score between 1 and 5 and body_condition_score * 2 = round(body_condition_score * 2))),
  backfat_mm numeric(4,1) check (backfat_mm is null or (backfat_mm > 0 and backfat_mm < 60)),
  feed_product_id uuid references public.feed_products(id) on delete set null,
  feed_kg_day numeric(5,2) check (feed_kg_day is null or (feed_kg_day > 0 and feed_kg_day < 20)),
  responsible text,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint sow_condition_something_check check (body_condition_score is not null or backfat_mm is not null or feed_kg_day is not null or length(trim(coalesce(notes, ''))) > 0),
  constraint sow_condition_future_check check (record_date <= current_date)
);
create index if not exists sow_condition_sow_idx on public.sow_condition_records (sow_id, record_date desc);

-- 4. Planos de alimentação por fase (validados) -------------------------------------
create table if not exists public.feed_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 3),
  category text not null check (category in ('gestacao', 'lactacao', 'pre_inicial', 'inicial', 'crescimento', 'terminacao', 'reproducao', 'outra')),
  day_from int check (day_from is null or day_from >= 0),
  day_to int check (day_to is null or day_to >= 0),
  feed_product_id uuid references public.feed_products(id) on delete set null,
  kg_per_animal_day numeric(5,2) check (kg_per_animal_day is null or (kg_per_animal_day > 0 and kg_per_animal_day < 20)),
  notes text,
  validated_by_name text,
  validated_at date,
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feed_plans_days_check check (day_from is null or day_to is null or day_to >= day_from),
  constraint feed_plans_validation_check check (
    (validated_at is null and validated_by_name is null) or (validated_at is not null and length(trim(coalesce(validated_by_name, ''))) >= 3)
  )
);

create or replace function public.guard_feed_plan()
returns trigger language plpgsql set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and (new.name, new.category, new.day_from, new.day_to, new.feed_product_id, new.kg_per_animal_day)
       is distinct from (old.name, old.category, old.day_from, old.day_to, old.feed_product_id, old.kg_per_animal_day)
     and new.validated_at is not distinct from old.validated_at then
    new.validated_at := null;
    new.validated_by_name := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_feed_plan on public.feed_plans;
create trigger guard_feed_plan before update on public.feed_plans
  for each row execute function public.guard_feed_plan();

-- 5. Permissões e auditoria -------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['heat_detections', 'semen_batches', 'sow_condition_records', 'feed_plans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('drop policy if exists "membros leem" on public.%I', t);
    execute format('create policy "membros leem" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "membros gravam" on public.%I', t);
    execute format('create policy "membros gravam" on public.%I for insert to authenticated with check (public.is_member())', t);
    execute format('drop policy if exists "membros alteram" on public.%I', t);
    execute format('create policy "membros alteram" on public.%I for update to authenticated using (public.is_member()) with check (public.is_member())', t);
    execute format('drop policy if exists "perfil insere" on public.%I', t);
    execute format('drop policy if exists "perfil altera" on public.%I', t);
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
    execute format('create policy "perfil insere" on public.%I as restrictive for insert to authenticated with check (public.can_write())', t);
    execute format('create policy "perfil altera" on public.%I as restrictive for update to authenticated using (public.can_write()) with check (public.can_write())', t);
    execute format('create policy "perfil exclui" on public.%I as restrictive for delete to authenticated using (public.can_delete())', t);
    execute format('drop trigger if exists audit_log on public.%I', t);
    execute format('create trigger audit_log after insert or update or delete on public.%I for each row execute function public.write_audit_log()', t);
  end loop;
end $$;
-- Planos de alimentação: criar/alterar só gestão ou veterinário (responsável técnico).
drop policy if exists "tecnico gerencia planos" on public.feed_plans;
create policy "tecnico gerencia planos" on public.feed_plans as restrictive for insert to authenticated with check (public.can_manage_health());
drop policy if exists "tecnico altera planos" on public.feed_plans;
create policy "tecnico altera planos" on public.feed_plans as restrictive for update to authenticated using (public.can_manage_health()) with check (public.can_manage_health());

-- ===== 0022_isolamento_por_granja.sql =====
-- 0022 — Isolamento dos dados por granja (multi-granja)
--
-- Não apaga dados. Todos os registros existentes passam a pertencer à granja
-- criada aqui ("Fazenda Santo Antônio"). Depois disso:
--  * cada usuário pertence a UMA granja (user_access.farm_id);
--  * toda tabela da granja ganha farm_id + política RESTRITIVA "granja isolada",
--    que se soma às regras de perfil já existentes;
--  * códigos passam a ser únicos POR GRANJA (baia, leitão, sêmen, material,
--    fornecedor) e o brinco da matriz não pode repetir entre matrizes ativas;
--  * um registro não pode apontar para animal/item de outra granja.
-- Durante o preenchimento de farm_id os gatilhos de usuário ficam desligados,
-- para não gerar milhares de linhas falsas na auditoria.

-- 1. Granjas -------------------------------------------------------------------------
create table if not exists public.farms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 3),
  legal_name text,
  document text,
  city text,
  state text,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from public.farms) then
    insert into public.farms (name) values ('Fazenda Santo Antônio');
  end if;
end $$;

-- 2. Usuário ↔ granja -------------------------------------------------------------------
alter table public.user_access add column if not exists farm_id uuid references public.farms(id) on delete restrict;
update public.user_access set farm_id = (select id from public.farms order by created_at limit 1) where farm_id is null;
-- Membros antigos sem linha de perfil passam a ter uma, na granja existente.
insert into public.user_access (user_id, role, farm_id)
select r.user_id, 'funcionario', (select id from public.farms order by created_at limit 1)
from public.user_roles r
where r.role = 'member' and not exists (select 1 from public.user_access a where a.user_id = r.user_id)
on conflict (user_id) do nothing;

create or replace function public.current_farm_id()
returns uuid language sql stable security definer set search_path = public
as $$ select a.farm_id from public.user_access a where a.user_id = auth.uid() and a.active $$;
revoke all on function public.current_farm_id() from public, anon;
grant execute on function public.current_farm_id() to authenticated;

-- Granja padrão para novos registros: a do usuário; em rotinas do sistema
-- (sem usuário), só quando existe uma única granja — com várias, é obrigatório informar.
create or replace function public.default_farm_id()
returns uuid language sql stable security definer set search_path = public
as $$
  select coalesce(
    public.current_farm_id(),
    (select f.id from public.farms f where (select count(*) from public.farms) = 1)
  )
$$;
grant execute on function public.default_farm_id() to authenticated, service_role;

alter table public.user_access alter column farm_id set default public.default_farm_id();
alter table public.user_access alter column farm_id set not null;
create index if not exists user_access_farm_idx on public.user_access (farm_id);

-- 3. farm_id em todas as tabelas da granja --------------------------------------------------
do $$
declare t text; f uuid := (select id from public.farms order by created_at limit 1);
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname not in ('farms', 'profiles', 'user_roles', 'user_access')
  loop
    execute format('alter table public.%I add column if not exists farm_id uuid references public.farms(id) on delete restrict', t);
    execute format('alter table public.%I disable trigger user', t);
    execute format('update public.%I set farm_id = $1 where farm_id is null', t) using f;
    execute format('alter table public.%I enable trigger user', t);
    execute format('alter table public.%I alter column farm_id set default public.default_farm_id()', t);
    if t <> 'audit_logs' then
      execute format('alter table public.%I alter column farm_id set not null', t);
    end if;
    execute format('create index if not exists %I on public.%I (farm_id)', t || '_farm_idx', t);
    if t not in ('audit_logs', 'farm_access_codes') then
      execute format('drop policy if exists "granja isolada" on public.%I', t);
      execute format('create policy "granja isolada" on public.%I as restrictive for all to authenticated using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()))', t);
    end if;
  end loop;
end $$;

-- 4. Leituras de equipe, perfis e auditoria limitadas à própria granja ----------------------
drop policy if exists "members read access" on public.user_access;
create policy "members read access" on public.user_access for select to authenticated
  using (user_id = auth.uid() or (public.is_member() and farm_id = (select public.current_farm_id())));

drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles for select to authenticated
  using (id = auth.uid() or (public.is_member() and exists (
    select 1 from public.user_access a where a.user_id = profiles.id and a.farm_id = (select public.current_farm_id())
  )));

drop policy if exists "audit readers" on public.audit_logs;
create policy "audit readers" on public.audit_logs for select to authenticated
  using (public.can_view_audit() and farm_id = (select public.current_farm_id()));

create or replace function public.write_audit_log()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  old_j jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into changed
    from jsonb_object_keys(new_j) k
    where new_j -> k is distinct from old_j -> k;
    if changed is null or changed <@ array['last_seen_at', 'updated_at'] then return null; end if;
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, changed_fields, old_data, new_data, origin, farm_id)
  values (
    auth.uid(),
    (select a.role from public.user_access a where a.user_id = auth.uid()),
    lower(tg_op), tg_table_name,
    coalesce(new_j ->> 'id', old_j ->> 'id', new_j ->> 'user_id', old_j ->> 'user_id'),
    changed, old_j, new_j,
    case when pg_trigger_depth() > 1 then 'automatico' when auth.uid() is null then 'sistema' else 'app' end,
    coalesce((coalesce(new_j, old_j) ->> 'farm_id')::uuid, public.current_farm_id(), case when tg_table_name = 'farms' then (coalesce(new_j, old_j) ->> 'id')::uuid end)
  );
  return null;
end $$;

-- Equipe: só a própria granja; perfil só pode ser alterado entre usuários da mesma granja.
create or replace function public.farm_users()
returns table (user_id uuid, display_name text, email text, role text, active boolean, last_seen_at timestamptz, joined_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select r.user_id, p.display_name, u.email::text, coalesce(a.role, 'funcionario'), coalesce(a.active, true), a.last_seen_at, p.created_at
  from public.user_roles r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  join public.user_access a on a.user_id = r.user_id
  where r.role = 'member' and public.can_view_audit() and a.farm_id = public.current_farm_id()
  order by p.created_at nulls last
$$;

create or replace function public.set_user_access(p_user_id uuid, p_role text, p_active boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare my_farm uuid := public.current_farm_id();
begin
  if not public.is_farm_admin() then raise exception 'Apenas administradores podem alterar perfis.'; end if;
  if p_role not in ('admin', 'gerente', 'veterinario', 'funcionario', 'consulta') then raise exception 'Perfil inválido.'; end if;
  if not public.has_role(p_user_id, 'member') or not exists (select 1 from public.user_access where user_id = p_user_id and farm_id = my_farm) then
    raise exception 'Usuário não pertence à granja.';
  end if;
  update public.user_access set role = p_role, active = coalesce(p_active, true), updated_at = now(), updated_by = auth.uid()
    where user_id = p_user_id and farm_id = my_farm;
  if not exists (select 1 from public.user_access where farm_id = my_farm and role = 'admin' and active) then
    raise exception 'A granja precisa manter pelo menos um administrador ativo.';
  end if;
end $$;

-- 5. Convites por granja e entrada de novos usuários ------------------------------------------
create or replace function public.create_farm_access_code(p_code text)
returns void language plpgsql security definer set search_path = public, extensions
as $$
declare normalized text := upper(regexp_replace(trim(coalesce(p_code,'')), '[^A-Z0-9]', '', 'g'));
begin
  if auth.uid() is null or not public.is_farm_admin() then raise exception 'Apenas administradores podem gerar código.'; end if;
  if length(normalized) < 8 or length(normalized) > 20 then raise exception 'Código inválido.'; end if;
  update public.farm_access_codes set active = false where active and farm_id = public.current_farm_id();
  insert into public.farm_access_codes(code_hash, created_by, farm_id)
  values (encode(digest(convert_to(normalized, 'UTF8'), 'sha256'), 'hex'), auth.uid(), public.current_farm_id());
end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, extensions
as $$
declare
  supplied_code text := upper(regexp_replace(trim(coalesce(new.raw_user_meta_data->>'farm_code','')), '[^A-Z0-9]', '', 'g'));
  invited_farm uuid;
  founders int;
  first_farm uuid := (select id from public.farms order by created_at limit 1);
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)));
  if length(supplied_code) >= 8 then
    select farm_id into invited_farm from public.farm_access_codes
      where active = true and code_hash = encode(digest(convert_to(supplied_code, 'UTF8'), 'sha256'), 'hex') limit 1;
  end if;
  select count(*) into founders from public.user_roles where role = 'member';
  if invited_farm is not null or (founders < 2 and first_farm is not null) then
    insert into public.user_roles (user_id, role) values (new.id, 'member') on conflict (user_id, role) do nothing;
    insert into public.user_access (user_id, role, farm_id)
    values (new.id, case when invited_farm is null then 'admin' else 'funcionario' end, coalesce(invited_farm, first_farm))
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

-- Nova granja com seu administrador: só pelo servidor (service_role), nunca pelo app.
create or replace function public.create_farm_with_owner(p_name text, p_owner uuid)
returns uuid language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if exists (select 1 from public.user_access where user_id = p_owner and farm_id is not null and active) then
    raise exception 'Este usuário já pertence a uma granja.';
  end if;
  insert into public.farms (name) values (p_name) returning id into fid;
  insert into public.user_roles (user_id, role) values (p_owner, 'member') on conflict do nothing;
  insert into public.user_access (user_id, role, farm_id) values (p_owner, 'admin', fid)
    on conflict (user_id) do update set role = 'admin', farm_id = fid, active = true;
  return fid;
end $$;
revoke all on function public.create_farm_with_owner(text, uuid) from public, anon, authenticated;
grant execute on function public.create_farm_with_owner(text, uuid) to service_role;

-- 6. Parâmetros por granja -----------------------------------------------------------------------
alter table public.farm_settings drop constraint if exists farm_settings_pkey;
alter table public.farm_settings drop constraint if exists farm_settings_id_check;
alter table public.farm_settings alter column id drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.farm_settings'::regclass and contype = 'p') then
    alter table public.farm_settings add primary key (farm_id);
  end if;
end $$;
insert into public.farm_settings (farm_id) select id from public.farms f
  where not exists (select 1 from public.farm_settings s where s.farm_id = f.id);

create or replace function public.init_farm()
returns trigger language plpgsql security definer set search_path = public
as $$ begin insert into public.farm_settings (farm_id) values (new.id) on conflict do nothing; return new; end $$;
drop trigger if exists init_farm on public.farms;
create trigger init_farm after insert on public.farms for each row execute function public.init_farm();

-- 7. Unicidade por granja ---------------------------------------------------------------------------
alter table public.farm_pens drop constraint if exists farm_pens_code_key;
create unique index if not exists farm_pens_farm_code_unique on public.farm_pens (farm_id, code);
alter table public.piglet_identifications drop constraint if exists piglet_identifications_australian_number_key;
create unique index if not exists piglets_farm_australian_unique on public.piglet_identifications (farm_id, australian_number);
drop index if exists public.semen_batches_code_unique;
create unique index if not exists semen_batches_farm_code_unique on public.semen_batches (farm_id, lower(trim(code)));
drop index if exists public.stock_items_name_unique;
create unique index if not exists stock_items_farm_name_unique on public.stock_items (farm_id, lower(trim(name)), unit);
drop index if exists public.suppliers_name_unique;
create unique index if not exists suppliers_farm_name_unique on public.suppliers (farm_id, lower(trim(name)));

-- Brinco/código: sem repetição entre registros ativos da mesma granja. Duplicatas antigas
-- não impedem a migration (aparecem na conferência de dados); novas são recusadas.
create or replace function public.guard_unique_identifier()
returns trigger language plpgsql security definer set search_path = public
as $$
declare col text := tg_argv[0]; val text; dup boolean;
begin
  val := lower(trim(to_jsonb(new) ->> col));
  if val is null or val = '' then return new; end if;
  if tg_table_name = 'sows' then
    if new.archived_at is not null then return new; end if;
    select exists (select 1 from public.sows s where s.farm_id = new.farm_id and s.id <> new.id and s.archived_at is null and lower(trim(s.ear_tag)) = val) into dup;
  else
    execute format('select exists (select 1 from public.%I x where x.farm_id = $1 and x.id <> $2 and lower(trim(x.%I)) = $3)', tg_table_name, col)
      into dup using new.farm_id, new.id, val;
  end if;
  if dup then
    raise exception 'Já existe registro ativo com a identificação "%" nesta granja.', to_jsonb(new) ->> col using errcode = 'unique_violation';
  end if;
  return new;
end $$;
drop trigger if exists guard_unique_ear_tag on public.sows;
create trigger guard_unique_ear_tag before insert or update of ear_tag, archived_at on public.sows
  for each row execute function public.guard_unique_identifier('ear_tag');
drop trigger if exists guard_unique_boar_code on public.boars;
create trigger guard_unique_boar_code before insert or update of code on public.boars
  for each row execute function public.guard_unique_identifier('code');

-- 8. Relações sempre dentro da mesma granja --------------------------------------------------------
create or replace function public.guard_same_farm()
returns trigger language plpgsql security definer set search_path = public
as $$
declare parent text := tg_argv[0]; col text := tg_argv[1]; ref uuid; parent_farm uuid;
begin
  ref := (to_jsonb(new) ->> col)::uuid;
  if ref is null then return new; end if;
  execute format('select farm_id from public.%I where id = $1', parent) into parent_farm using ref;
  if parent_farm is not null and parent_farm <> new.farm_id then
    raise exception 'Registro de outra granja não pode ser vinculado (%).', col using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('breedings', 'sow_id', 'sows'), ('breedings', 'boar_id', 'boars'), ('breedings', 'semen_batch_id', 'semen_batches'),
    ('litters', 'sow_id', 'sows'), ('litters', 'breeding_id', 'breedings'), ('litters', 'pen_id', 'farm_pens'),
    ('litter_events', 'litter_id', 'litters'), ('litter_events', 'related_litter_id', 'litters'), ('litter_events', 'piglet_id', 'piglet_identifications'),
    ('piglet_identifications', 'litter_id', 'litters'), ('sow_events', 'sow_id', 'sows'), ('pregnancy_diagnoses', 'sow_id', 'sows'),
    ('pregnancy_diagnoses', 'breeding_id', 'breedings'), ('gestation_events', 'sow_id', 'sows'), ('sows', 'pen_id', 'farm_pens'),
    ('heat_detections', 'sow_id', 'sows'), ('sow_condition_records', 'sow_id', 'sows'), ('vaccination_records', 'sow_id', 'sows'),
    ('medication_records', 'sow_id', 'sows'), ('stock_movements', 'item_id', 'stock_items'), ('farm_medication_lots', 'medication_id', 'farm_medications'),
    ('farm_medication_movements', 'lot_id', 'farm_medication_lots'), ('pen_records', 'pen_id', 'farm_pens'), ('tasks', 'sow_id', 'sows'),
    ('finance_entries', 'batch_id', 'production_batches'), ('batch_events', 'batch_id', 'production_batches'), ('batch_weights', 'batch_id', 'production_batches')
  ) as v(child, col, parent)
  loop
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.child and column_name = r.col) then
      execute format('drop trigger if exists %I on public.%I', 'same_farm_' || r.col, r.child);
      execute format('create trigger %I before insert or update of %I, farm_id on public.%I for each row execute function public.guard_same_farm(%L, %L)', 'same_farm_' || r.col, r.col, r.child, r.parent, r.col);
    end if;
  end loop;
end $$;

-- 9. Permissões da tabela de granjas ----------------------------------------------------------------
alter table public.farms enable row level security;
revoke all on table public.farms from public, anon, authenticated;
grant select, update on table public.farms to authenticated;
grant all on table public.farms to service_role;
drop policy if exists "propria granja" on public.farms;
create policy "propria granja" on public.farms for select to authenticated using (id = (select public.current_farm_id()));
drop policy if exists "admin altera granja" on public.farms;
create policy "admin altera granja" on public.farms for update to authenticated
  using (id = (select public.current_farm_id()) and public.is_farm_admin()) with check (id = (select public.current_farm_id()));
drop policy if exists "perfil insere" on public.farms;
drop policy if exists "perfil altera" on public.farms;
drop policy if exists "perfil exclui" on public.farms;
create policy "perfil insere" on public.farms as restrictive for insert to authenticated with check (false);
create policy "perfil altera" on public.farms as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil exclui" on public.farms as restrictive for delete to authenticated using (false);
drop trigger if exists audit_log on public.farms;
create trigger audit_log after insert or update or delete on public.farms for each row execute function public.write_audit_log();

-- 10. Fotos das matrizes: só da própria granja (o caminho começa com o id da matriz) ----------------
drop policy if exists "membros veem fotos de matrizes" on storage.objects;
create policy "membros veem fotos de matrizes" on storage.objects for select to authenticated
  using (bucket_id = 'sow-photos' and public.is_member() and exists (select 1 from public.sows s where s.id::text = split_part(name, '/', 1)));

-- ===== 0023_fluxos_guiados_extras.sql =====
-- 0023 — Fluxos guiados (parto, inseminação, desmame) e tabelas dos recursos extras
--
-- Não destrutiva. Os fluxos são funções SECURITY INVOKER: rodam com as
-- permissões e a granja do próprio usuário (RLS vale) e são atômicas — se
-- qualquer passo falhar, nada é gravado.

-- Identificação australiana passa a ser opcional (granjas que não usam o sistema
-- australiano podem numerar só pela leitegada). Continua única por granja.
alter table public.piglet_identifications alter column australian_number drop not null;

-- 1. Fluxo de inseminação / cobertura -------------------------------------------------------
create or replace function public.flow_register_breeding(
  p_sow_id uuid, p_date date, p_time time, p_type text, p_boar_id uuid, p_boar text,
  p_semen_batch_id uuid, p_doses int, p_responsible text, p_heat_started_at timestamptz, p_notes text
) returns jsonb language plpgsql security invoker set search_path = public
as $$
declare
  s record; cfg record; bid uuid; tag text;
  diag_date date; heat_date date;
begin
  select id, ear_tag, status, archived_at into s from public.sows where id = p_sow_id;
  if not found then raise exception 'Matriz não encontrada.'; end if;
  if s.archived_at is not null or s.status not in ('vazia', 'coberta') then
    raise exception 'A matriz % está como "%"; só matrizes vazias ou cobertas recebem nova cobertura.', s.ear_tag, s.status;
  end if;
  if p_date is null or p_date > current_date then raise exception 'Data da cobertura inválida (não pode ser futura).'; end if;
  if p_type not in ('monta_natural', 'inseminacao', 'reinseminacao', 'complementar') then raise exception 'Tipo de cobertura inválido.'; end if;
  if p_semen_batch_id is not null and coalesce(p_doses, 0) < 1 then raise exception 'Informe as doses usadas do lote de sêmen.'; end if;
  if p_heat_started_at is not null and p_heat_started_at::date > p_date then raise exception 'O cio não pode começar depois da cobertura.'; end if;
  select * into cfg from public.farm_settings limit 1;
  tag := s.ear_tag;

  if p_heat_started_at is not null then
    insert into public.heat_detections (sow_id, started_at, detected_by, notes) values (p_sow_id, p_heat_started_at, p_responsible, 'Registrado no fluxo de cobertura');
  end if;
  insert into public.breedings (sow_id, breeding_date, breeding_time, breeding_type, boar_id, boar, semen_batch_id, semen_doses_used, responsible, notes)
  values (p_sow_id, p_date, p_time, p_type, p_boar_id, nullif(trim(p_boar), ''), p_semen_batch_id, case when p_semen_batch_id is null then null else p_doses end, nullif(trim(p_responsible), ''), nullif(trim(p_notes), ''))
  returning id into bid;
  update public.sows set status = 'coberta' where id = p_sow_id and status = 'vazia';

  heat_date := p_date + coalesce(cfg.heat_start_day, 19);
  insert into public.tasks (title, priority, sector, due_date, sow_id)
  values ('Observar retorno ao cio · ' || tag, 'media', 'Gestação', heat_date, p_sow_id);
  if cfg.diagnosis_day is not null then
    diag_date := p_date + cfg.diagnosis_day;
    insert into public.tasks (title, priority, sector, due_date, sow_id)
    values ('Diagnóstico de gestação · ' || tag, 'alta', 'Gestação', diag_date, p_sow_id);
  end if;
  return jsonb_build_object('breeding_id', bid, 'heat_check', heat_date, 'diagnosis', diag_date,
    'farrowing', p_date + coalesce(cfg.gestation_days, 114));
end $$;

-- 2. Fluxo de parto ----------------------------------------------------------------------------
create or replace function public.flow_register_farrowing(
  p_breeding_id uuid, p_date date, p_start time, p_end time, p_responsible text,
  p_alive int, p_stillborn int, p_mummified int, p_runts int, p_deaths_after int,
  p_pen_id uuid, p_complications text[], p_notes text, p_piglets jsonb
) returns jsonb language plpgsql security invoker set search_path = public
as $$
declare
  b record; cfg record; lid uuid; tag text; p jsonb; n int := 0; wean date;
begin
  select br.id, br.sow_id, br.breeding_date, br.cycle_status, so.ear_tag into b
    from public.breedings br join public.sows so on so.id = br.sow_id where br.id = p_breeding_id;
  if not found then raise exception 'Ciclo de cobertura não encontrado.'; end if;
  if b.cycle_status <> 'ativo' then raise exception 'Este ciclo não está ativo (%).', b.cycle_status; end if;
  if p_date is null or p_date < b.breeding_date or p_date > current_date then raise exception 'Data do parto inválida.'; end if;
  if least(p_alive, p_stillborn, p_mummified, coalesce(p_runts, 0), coalesce(p_deaths_after, 0)) < 0 then raise exception 'Quantidades não podem ser negativas.'; end if;
  if p_alive + p_stillborn + p_mummified = 0 then raise exception 'Informe os leitões nascidos.'; end if;
  if coalesce(p_runts, 0) > p_alive or coalesce(p_deaths_after, 0) > p_alive then raise exception 'Refugos e mortes após o nascimento não podem passar dos nascidos vivos.'; end if;
  if jsonb_array_length(coalesce(p_piglets, '[]'::jsonb)) > p_alive then raise exception 'Mais leitões identificados do que nascidos vivos.'; end if;
  select * into cfg from public.farm_settings limit 1;
  tag := b.ear_tag;

  insert into public.litters (sow_id, breeding_id, farrowing_date, start_time, end_time, responsible, born_total, born_alive, stillborn, mummified, runts, pen_id, complications, farrowing_notes)
  values (b.sow_id, b.id, p_date, p_start, p_end, nullif(trim(p_responsible), ''), p_alive + p_stillborn + p_mummified, p_alive, p_stillborn, p_mummified, p_runts, p_pen_id, coalesce(p_complications, '{}'), nullif(trim(p_notes), ''))
  returning id into lid;
  update public.sows set status = 'lactante' where id = b.sow_id;

  for p in select * from jsonb_array_elements(coalesce(p_piglets, '[]'::jsonb)) loop
    n := n + 1;
    insert into public.piglet_identifications (litter_id, piglet_number, australian_number, birth_date, sex, birth_weight_kg, birth_condition, colostrum_checked, iron_date, tail_dock_date)
    values (lid, coalesce((p ->> 'piglet_number')::int, n), (p ->> 'australian_number')::int, p_date, nullif(p ->> 'sex', ''),
            (p ->> 'birth_weight_kg')::numeric, nullif(p ->> 'birth_condition', ''), (p ->> 'colostrum_checked')::boolean,
            (p ->> 'iron_date')::date, (p ->> 'tail_dock_date')::date);
  end loop;
  if coalesce(p_deaths_after, 0) > 0 then
    insert into public.litter_events (litter_id, event_type, quantity, event_date, cause, responsible, note)
    values (lid, 'morte', p_deaths_after, p_date, 'Causa não identificada', nullif(trim(p_responsible), ''), 'Morte após o nascimento (registro do parto)');
  end if;
  if cfg.weaning_age_days is not null then
    wean := p_date + cfg.weaning_age_days;
    insert into public.tasks (title, priority, sector, due_date, sow_id, litter_id)
    values ('Desmame previsto · ' || tag, 'media', 'Maternidade', wean, b.sow_id, lid);
  end if;
  return jsonb_build_object('litter_id', lid, 'piglets', n, 'weaning', wean);
end $$;

-- 3. Fluxo de desmame ---------------------------------------------------------------------------
create or replace function public.flow_register_weaning(
  p_litter_id uuid, p_date date, p_males int, p_females int, p_avg_weight numeric,
  p_piglet_weights jsonb, p_destination text, p_dest_pen uuid, p_responsible text, p_notes text
) returns jsonb language plpgsql security invoker set search_path = public
as $$
declare l record; live int; w jsonb; tag text; avg_w numeric := p_avg_weight; individual numeric[];
begin
  select li.*, so.ear_tag into l from public.litters li join public.sows so on so.id = li.sow_id where li.id = p_litter_id;
  if not found then raise exception 'Leitegada não encontrada.'; end if;
  if l.status <> 'maternidade' then raise exception 'A leitegada não está em maternidade.'; end if;
  if p_date is null or p_date < l.farrowing_date or p_date > current_date then raise exception 'Data de desmame inválida.'; end if;
  live := l.born_alive - l.deaths + l.transfers_in - l.transfers_out;
  if live <= 0 then raise exception 'A leitegada não tem leitões vivos registrados.'; end if;
  if coalesce(p_males, 0) + coalesce(p_females, 0) > live then raise exception 'Machos + fêmeas (%) passam dos % leitões vivos.', coalesce(p_males, 0) + coalesce(p_females, 0), live; end if;
  tag := l.ear_tag;

  for w in select * from jsonb_array_elements(coalesce(p_piglet_weights, '[]'::jsonb)) loop
    if (w ->> 'weight')::numeric is null or (w ->> 'weight')::numeric <= 0 or (w ->> 'weight')::numeric >= 60 then raise exception 'Peso individual inválido.'; end if;
    update public.piglet_identifications set weaning_weight_kg = (w ->> 'weight')::numeric
      where id = (w ->> 'piglet_id')::uuid and litter_id = p_litter_id;
    if not found then raise exception 'Leitão % não pertence a esta leitegada.', w ->> 'piglet_id'; end if;
    individual := array_append(individual, (w ->> 'weight')::numeric);
  end loop;
  if avg_w is null and individual is not null then
    select round(avg(x), 2) into avg_w from unnest(individual) x;
  end if;
  if avg_w is not null and (avg_w <= 0 or avg_w >= 60) then raise exception 'Peso médio inválido.'; end if;

  insert into public.litter_events (litter_id, event_type, quantity, event_date, males, females, weight_kg, destination, destination_pen_id, responsible, note)
  values (p_litter_id, 'desmame', live, p_date, p_males, p_females, avg_w, nullif(trim(p_destination), ''), p_dest_pen, nullif(trim(p_responsible), ''), nullif(trim(p_notes), ''));
  update public.sows set status = 'vazia' where id = l.sow_id and status = 'lactante';
  update public.tasks set status = 'concluida' where litter_id = p_litter_id and status <> 'concluida' and title like 'Desmame previsto%';
  return jsonb_build_object('weaned', live, 'avg_weight', avg_w, 'age_days', p_date - l.farrowing_date);
end $$;

revoke all on function public.flow_register_breeding(uuid, date, time, text, uuid, text, uuid, int, text, timestamptz, text) from public, anon;
revoke all on function public.flow_register_farrowing(uuid, date, time, time, text, int, int, int, int, int, uuid, text[], text, jsonb) from public, anon;
revoke all on function public.flow_register_weaning(uuid, date, int, int, numeric, jsonb, text, uuid, text, text) from public, anon;
grant execute on function public.flow_register_breeding(uuid, date, time, text, uuid, text, uuid, int, text, timestamptz, text) to authenticated;
grant execute on function public.flow_register_farrowing(uuid, date, time, time, text, int, int, int, int, int, uuid, text[], text, jsonb) to authenticated;
grant execute on function public.flow_register_weaning(uuid, date, int, int, numeric, jsonb, text, uuid, text, text) to authenticated;

-- 4. Extras: problemas, passagem de turno, favoritos -----------------------------------------------
create table if not exists public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) >= 4),
  description text not null check (length(trim(description)) >= 10),
  category text not null check (category in ('erro', 'dado_incorreto', 'sugestao', 'duvida', 'outro')),
  page text,
  status text not null default 'aberto' check (status in ('aberto', 'em_analise', 'resolvido', 'descartado')),
  resolution text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create table if not exists public.shift_handovers (
  id uuid primary key default gen_random_uuid(),
  shift_date date not null default current_date,
  shift text not null check (shift in ('manha', 'tarde', 'noite', 'integral')),
  sector text,
  summary text not null check (length(trim(summary)) >= 10),
  pending text,
  occurrences text,
  received_by uuid references auth.users(id) on delete set null,
  received_at timestamptz,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.user_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  kind text not null check (kind in ('pagina', 'matriz', 'baia', 'lote')),
  ref text not null,
  label text not null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, ref)
);

create or replace function public.guard_handover_receipt()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.received_at is distinct from old.received_at then
    if new.received_at is not null and auth.uid() = old.created_by then raise exception 'Quem passa o turno não pode confirmar o recebimento.'; end if;
    new.received_by := case when new.received_at is null then null else auth.uid() end;
  end if;
  if (new.summary, new.pending, new.occurrences, new.shift, new.shift_date) is distinct from (old.summary, old.pending, old.occurrences, old.shift, old.shift_date)
     and old.received_at is not null then
    raise exception 'Passagem de turno já recebida não pode ser alterada.';
  end if;
  return new;
end $$;
drop trigger if exists guard_handover_receipt on public.shift_handovers;
create trigger guard_handover_receipt before update on public.shift_handovers for each row execute function public.guard_handover_receipt();

create or replace function public.guard_issue_update()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.status is distinct from old.status and not public.can_manage_farm() then raise exception 'Somente administrador ou gerente muda a situação do problema.'; end if;
  if (new.title, new.description, new.category) is distinct from (old.title, old.description, old.category) and auth.uid() <> old.created_by then
    raise exception 'Só quem registrou pode editar o relato.';
  end if;
  new.resolved_at := case when new.status in ('resolvido', 'descartado') then coalesce(new.resolved_at, now()) else null end;
  return new;
end $$;
drop trigger if exists guard_issue_update on public.issue_reports;
create trigger guard_issue_update before update on public.issue_reports for each row execute function public.guard_issue_update();

do $$
declare t text;
begin
  foreach t in array array['issue_reports', 'shift_handovers', 'user_favorites'] loop
    execute format('alter table public.%I add column if not exists farm_id uuid not null default public.default_farm_id() references public.farms(id) on delete restrict', t);
    execute format('create index if not exists %I on public.%I (farm_id)', t || '_farm_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('drop policy if exists "granja isolada" on public.%I', t);
    execute format('create policy "granja isolada" on public.%I as restrictive for all to authenticated using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()))', t);
    execute format('drop policy if exists "perfil insere" on public.%I', t);
    execute format('drop policy if exists "perfil altera" on public.%I', t);
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
    execute format('create policy "perfil exclui" on public.%I as restrictive for delete to authenticated using (public.can_delete() or %s)', t, case when t = 'user_favorites' then 'user_id = auth.uid()' else 'false' end);
    execute format('drop trigger if exists audit_log on public.%I', t);
    execute format('create trigger audit_log after insert or update or delete on public.%I for each row execute function public.write_audit_log()', t);
  end loop;
end $$;
-- Problemas e turnos: qualquer membro ativo registra (inclusive Consulta, para relatar problemas).
create policy "perfil insere" on public.issue_reports as restrictive for insert to authenticated with check (public.is_member());
create policy "perfil altera" on public.issue_reports as restrictive for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "perfil insere" on public.shift_handovers as restrictive for insert to authenticated with check (public.can_write());
create policy "perfil altera" on public.shift_handovers as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil insere" on public.user_favorites as restrictive for insert to authenticated with check (user_id = auth.uid());
create policy "perfil altera" on public.user_favorites as restrictive for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant delete on table public.user_favorites to authenticated;

drop policy if exists "membros leem problemas" on public.issue_reports;
create policy "membros leem problemas" on public.issue_reports for select to authenticated using (public.is_member());
drop policy if exists "membros relatam" on public.issue_reports;
create policy "membros relatam" on public.issue_reports for insert to authenticated with check (public.is_member() and created_by = auth.uid());
drop policy if exists "membros atualizam problemas" on public.issue_reports;
create policy "membros atualizam problemas" on public.issue_reports for update to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "membros leem turnos" on public.shift_handovers;
create policy "membros leem turnos" on public.shift_handovers for select to authenticated using (public.is_member());
drop policy if exists "membros passam turno" on public.shift_handovers;
create policy "membros passam turno" on public.shift_handovers for insert to authenticated with check (public.is_member() and created_by = auth.uid());
drop policy if exists "membros recebem turno" on public.shift_handovers;
create policy "membros recebem turno" on public.shift_handovers for update to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "proprios favoritos" on public.user_favorites;
create policy "proprios favoritos" on public.user_favorites for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===== 0024_problemas_permissoes.sql =====
-- 0024: quem pode mudar um problema relatado.
-- Antes qualquer membro podia alterar status/resolução de qualquer relato.
-- Agora: o autor (para corrigir o próprio texto enquanto aberto) ou administrador/gerente
-- (triagem e resolução). Não apaga nem altera dados.

drop policy if exists "membros atualizam problemas" on public.issue_reports;
create policy "membros atualizam problemas" on public.issue_reports for update to authenticated
  using (public.is_member() and (public.can_delete() or created_by = auth.uid()))
  with check (public.is_member() and (public.can_delete() or created_by = auth.uid()));

create or replace function public.guard_issue_report()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.created_by is distinct from old.created_by then raise exception 'O autor do relato não pode ser trocado.'; end if;
  if (new.status, new.resolution) is distinct from (old.status, old.resolution) and not public.can_delete() then
    raise exception 'Somente administrador ou gerente muda a situação do relato.';
  end if;
  if (new.title, new.description, new.category) is distinct from (old.title, old.description, old.category)
     and (old.created_by is distinct from auth.uid() or old.status <> 'aberto') then
    raise exception 'Só o autor edita o relato, e apenas enquanto está aberto.';
  end if;
  new.resolved_at := case when new.status in ('resolvido', 'descartado') then coalesce(old.resolved_at, now()) else null end;
  return new;
end $$;
drop trigger if exists guard_issue_report on public.issue_reports;
create trigger guard_issue_report before update on public.issue_reports for each row execute function public.guard_issue_report();

-- ===== 0025_historico_peso_matrizes.sql =====
-- 0025: histórico de pesagens das matrizes.
-- Antes só existia o último peso em sows.weight_kg/weight_date. Agora cada pesagem fica
-- guardada em sow_weighings e o último peso da matriz é atualizado por gatilho.
-- Não apaga nem altera dados: o peso atual de cada matriz vira a primeira pesagem do histórico.

create table if not exists public.sow_weighings (
  id uuid primary key default gen_random_uuid(),
  sow_id uuid not null references public.sows(id) on delete cascade,
  weighed_on date not null default current_date,
  weight_kg numeric(6, 2) not null check (weight_kg > 20 and weight_kg < 500),
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  farm_id uuid not null default public.default_farm_id() references public.farms(id) on delete restrict,
  unique (sow_id, weighed_on)
);
create index if not exists sow_weighings_sow_idx on public.sow_weighings (sow_id, weighed_on desc);
create index if not exists sow_weighings_farm_idx on public.sow_weighings (farm_id);

create or replace function public.guard_sow_weighing()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.weighed_on > current_date then raise exception 'A data da pesagem não pode ser futura.'; end if;
  return new;
end $$;
drop trigger if exists guard_sow_weighing on public.sow_weighings;
create trigger guard_sow_weighing before insert or update on public.sow_weighings for each row execute function public.guard_sow_weighing();

-- Último peso da matriz = pesagem mais recente (ou nada, se todas forem apagadas).
create or replace function public.sync_sow_last_weight()
returns trigger language plpgsql set search_path = public
as $$
declare v_sow uuid := coalesce(new.sow_id, old.sow_id); w record;
begin
  select weight_kg, weighed_on into w from public.sow_weighings where sow_id = v_sow order by weighed_on desc, created_at desc limit 1;
  update public.sows set weight_kg = w.weight_kg, weight_date = w.weighed_on
   where id = v_sow and (weight_kg is distinct from w.weight_kg or weight_date is distinct from w.weighed_on);
  return null;
end $$;
drop trigger if exists sync_sow_last_weight on public.sow_weighings;
create trigger sync_sow_last_weight after insert or update or delete on public.sow_weighings for each row execute function public.sync_sow_last_weight();

-- Peso editado direto na ficha também entra no histórico.
create or replace function public.record_sow_weight_change()
returns trigger language plpgsql set search_path = public
as $$
begin
  if new.weight_kg is not null and new.weight_kg > 20 and new.weight_kg < 500 then
    insert into public.sow_weighings (sow_id, weighed_on, weight_kg, farm_id)
    values (new.id, least(coalesce(new.weight_date, current_date), current_date), new.weight_kg, new.farm_id)
    on conflict (sow_id, weighed_on) do update set weight_kg = excluded.weight_kg
      where public.sow_weighings.weight_kg is distinct from excluded.weight_kg;
  end if;
  return null;
end $$;
drop trigger if exists record_sow_weight_change on public.sows;
create trigger record_sow_weight_change after insert or update of weight_kg, weight_date on public.sows
  for each row when (new.weight_kg is not null) execute function public.record_sow_weight_change();

-- Segurança: mesma granja, perfis, auditoria.
alter table public.sow_weighings enable row level security;
revoke all on table public.sow_weighings from public, anon, authenticated;
grant select, insert, update, delete on table public.sow_weighings to authenticated;
grant all on table public.sow_weighings to service_role;
drop policy if exists "granja isolada" on public.sow_weighings;
create policy "granja isolada" on public.sow_weighings as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()));
drop policy if exists "perfil insere" on public.sow_weighings;
create policy "perfil insere" on public.sow_weighings as restrictive for insert to authenticated with check (public.can_write());
drop policy if exists "perfil altera" on public.sow_weighings;
create policy "perfil altera" on public.sow_weighings as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
drop policy if exists "perfil exclui" on public.sow_weighings;
create policy "perfil exclui" on public.sow_weighings as restrictive for delete to authenticated using (public.can_delete());
drop policy if exists "membros leem" on public.sow_weighings;
create policy "membros leem" on public.sow_weighings for select to authenticated using (public.is_member());
drop policy if exists "membros gravam" on public.sow_weighings;
create policy "membros gravam" on public.sow_weighings for insert to authenticated with check (public.is_member());
drop policy if exists "membros alteram" on public.sow_weighings;
create policy "membros alteram" on public.sow_weighings for update to authenticated using (public.is_member()) with check (public.is_member());
drop policy if exists "membros excluem" on public.sow_weighings;
create policy "membros excluem" on public.sow_weighings for delete to authenticated using (public.is_member());
drop trigger if exists same_farm_sow_id on public.sow_weighings;
create trigger same_farm_sow_id before insert or update of sow_id, farm_id on public.sow_weighings
  for each row execute function public.guard_same_farm('sows', 'sow_id');
drop trigger if exists audit_log on public.sow_weighings;
create trigger audit_log after insert or update or delete on public.sow_weighings for each row execute function public.write_audit_log();

-- Peso atual vira a primeira pesagem (sem gatilhos de usuário, para não reescrever as matrizes nem a auditoria).
alter table public.sow_weighings disable trigger user;
insert into public.sow_weighings (sow_id, weighed_on, weight_kg, farm_id, created_by)
select s.id, least(coalesce(s.weight_date, s.created_at::date), current_date), s.weight_kg, s.farm_id, null
from public.sows s
where s.weight_kg is not null and s.weight_kg > 20 and s.weight_kg < 500
on conflict (sow_id, weighed_on) do nothing;
alter table public.sow_weighings enable trigger user;

-- ===== 0026_whatsapp_bot.sql =====
-- 0026: bot do WhatsApp.
-- Números autorizados (cadastrados pelo administrador), registro das mensagens e as funções que
-- conferem e gravam as ações. As funções agem COMO o usuário dono do número: mesmo perfil, mesma
-- granja, mesma auditoria. Só o serviço (Edge Function com service_role) pode chamá-las.
-- Não apaga nem altera dados existentes.

create table if not exists public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[0-9]{10,15}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text,
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  farm_id uuid not null default public.default_farm_id() references public.farms(id) on delete restrict
);
create index if not exists whatsapp_contacts_farm_idx on public.whatsapp_contacts (farm_id);

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references public.whatsapp_contacts(id) on delete set null,
  phone text not null,
  direction text not null check (direction in ('entrada', 'saida')),
  kind text not null default 'texto' check (kind in ('texto', 'audio', 'outro')),
  body text,
  action jsonb,
  status text not null default 'recebida' check (status in ('recebida', 'aguardando', 'gravada', 'cancelada', 'erro', 'ignorada', 'resposta')),
  result text,
  wa_message_id text unique,
  created_at timestamptz not null default now(),
  farm_id uuid references public.farms(id) on delete set null
);
create index if not exists whatsapp_messages_farm_idx on public.whatsapp_messages (farm_id, created_at desc);
create index if not exists whatsapp_messages_phone_idx on public.whatsapp_messages (phone, created_at desc);

create table if not exists public.whatsapp_pending (
  contact_id uuid primary key references public.whatsapp_contacts(id) on delete cascade,
  action jsonb not null,
  message_id uuid references public.whatsapp_messages(id) on delete set null,
  expires_at timestamptz not null default now() + interval '30 minutes'
);

-- O usuário vinculado precisa ser da mesma granja do número.
create or replace function public.guard_whatsapp_contact()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.user_access a where a.user_id = new.user_id and a.farm_id = new.farm_id) then
    raise exception 'A pessoa escolhida não faz parte desta granja.';
  end if;
  new.phone := regexp_replace(new.phone, '[^0-9]', '', 'g');
  return new;
end $$;
drop trigger if exists guard_whatsapp_contact on public.whatsapp_contacts;
create trigger guard_whatsapp_contact before insert or update on public.whatsapp_contacts for each row execute function public.guard_whatsapp_contact();

-- Segurança: contatos só o administrador gerencia; mensagens só administrador/gerente leem; pendências só o serviço.
alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_pending enable row level security;
revoke all on table public.whatsapp_contacts, public.whatsapp_messages, public.whatsapp_pending from public, anon, authenticated;
grant select, insert, update, delete on table public.whatsapp_contacts to authenticated;
grant select on table public.whatsapp_messages to authenticated;
grant all on table public.whatsapp_contacts, public.whatsapp_messages, public.whatsapp_pending to service_role;

drop policy if exists "granja isolada" on public.whatsapp_contacts;
create policy "granja isolada" on public.whatsapp_contacts as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()));
drop policy if exists "gestao le contatos" on public.whatsapp_contacts;
create policy "gestao le contatos" on public.whatsapp_contacts for select to authenticated using (public.can_view_audit());
drop policy if exists "admin gerencia contatos" on public.whatsapp_contacts;
create policy "admin gerencia contatos" on public.whatsapp_contacts for all to authenticated
  using (public.is_farm_admin()) with check (public.is_farm_admin());

drop policy if exists "perfil insere" on public.whatsapp_contacts;
create policy "perfil insere" on public.whatsapp_contacts as restrictive for insert to authenticated with check (public.is_farm_admin());
drop policy if exists "perfil altera" on public.whatsapp_contacts;
create policy "perfil altera" on public.whatsapp_contacts as restrictive for update to authenticated using (public.is_farm_admin()) with check (public.is_farm_admin());
drop policy if exists "perfil exclui" on public.whatsapp_contacts;
create policy "perfil exclui" on public.whatsapp_contacts as restrictive for delete to authenticated using (public.is_farm_admin());

drop policy if exists "granja isolada" on public.whatsapp_messages;
create policy "granja isolada" on public.whatsapp_messages as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id()));
drop policy if exists "gestao le mensagens" on public.whatsapp_messages;
create policy "gestao le mensagens" on public.whatsapp_messages for select to authenticated using (public.can_view_audit());

drop trigger if exists audit_log on public.whatsapp_contacts;
create trigger audit_log after insert or update or delete on public.whatsapp_contacts for each row execute function public.write_audit_log();

-- Encontra a porca pelo número falado ("131" acha "A0131" se for a única parecida).
create or replace function public.whatsapp_find_sow(p_farm uuid, p_tag text)
returns uuid language plpgsql stable security definer set search_path = public
as $$
declare v_tag text := upper(trim(p_tag)); v_id uuid; v_n int; v_list text;
begin
  select id into v_id from public.sows where farm_id = p_farm and archived_at is null and upper(trim(ear_tag)) = v_tag limit 1;
  if v_id is not null then return v_id; end if;
  if v_tag ~ '^[0-9]+$' then
    select count(*), min(id::text)::uuid, string_agg(ear_tag, ', ' order by ear_tag) into v_n, v_id, v_list
      from public.sows
     where farm_id = p_farm and archived_at is null
       and ltrim(regexp_replace(ear_tag, '[^0-9]', '', 'g'), '0') = ltrim(v_tag, '0');
    if v_n = 1 then return v_id; end if;
    if v_n > 1 then raise exception 'Tem mais de uma porca com número parecido (%). Mande o número completo.', v_list; end if;
  end if;
  return null;
end $$;

create or replace function public.whatsapp_nursing_litter(p_sow uuid)
returns uuid language sql stable security definer set search_path = public
as $$ select id from public.litters where sow_id = p_sow and status = 'maternidade' order by farrowing_date desc, created_at desc limit 1 $$;

-- Age como o dono do número (perfil, granja e auditoria dele).
create or replace function public.whatsapp_act_as(p_contact uuid)
returns public.whatsapp_contacts language plpgsql security definer set search_path = public
as $$
declare c public.whatsapp_contacts;
begin
  select * into c from public.whatsapp_contacts where id = p_contact and active;
  if not found then raise exception 'Este número não está autorizado. Peça ao administrador para cadastrar em Configurações › WhatsApp.'; end if;
  perform set_config('request.jwt.claim.sub', c.user_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated')::text, true);
  if not public.can_write() then raise exception 'Seu perfil não pode gravar dados.'; end if;
  if public.current_farm_id() is distinct from c.farm_id then raise exception 'Este número não pertence à sua granja.'; end if;
  return c;
end $$;

-- Confere a ação antes do "SIM" e devolve avisos (ex.: porca será cadastrada). Não grava nada.
create or replace function public.whatsapp_check(p_contact uuid, p_action jsonb)
returns text language plpgsql security definer set search_path = public
as $$
declare c public.whatsapp_contacts; v_tipo text := p_action->>'tipo'; v_sow uuid; v_lit uuid; v_live int; v_tag text; v_missing text[] := '{}'; v_note text := '';
begin
  c := public.whatsapp_act_as(p_contact);
  if v_tipo = 'vacina' then
    if (p_action->'matrizes'->>0) = 'TODAS' then
      return format('Vai registrar em %s matriz(es) ativa(s).', (select count(*) from public.sows where farm_id = c.farm_id and archived_at is null and status in ('vazia','coberta','gestante','lactante')));
    end if;
    for v_tag in select jsonb_array_elements_text(p_action->'matrizes') loop
      if public.whatsapp_find_sow(c.farm_id, v_tag) is null then v_missing := v_missing || v_tag; end if;
    end loop;
    if array_length(v_missing, 1) > 0 then raise exception 'Não achei a(s) porca(s) %.', array_to_string(v_missing, ', '); end if;
    return '';
  end if;
  v_sow := public.whatsapp_find_sow(c.farm_id, p_action->>'matriz');
  if v_tipo = 'nova_matriz' then
    if v_sow is not null then raise exception 'A porca % já está cadastrada.', p_action->>'matriz'; end if;
    return '';
  end if;
  if v_sow is null then
    if v_tipo = 'parto' then return format('A porca %s ainda não está cadastrada: vou cadastrar junto.', p_action->>'matriz'); end if;
    raise exception 'Não achei a porca % no sistema.', p_action->>'matriz';
  end if;
  select ear_tag into v_tag from public.sows where id = v_sow;
  if upper(v_tag) <> upper(p_action->>'matriz') then v_note := format('Porca encontrada: %s.', v_tag); end if;
  if v_tipo in ('morte', 'desmame') then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    select born_alive - deaths + transfers_in - transfers_out into v_live from public.litters where id = v_lit;
    if v_tipo = 'morte' and (p_action->>'quantidade')::int > v_live then raise exception 'A leitegada da % tem só % leitão(ões) vivo(s).', v_tag, v_live; end if;
    v_note := trim(v_note || format(' Leitões vivos agora: %s.', v_live));
  end if;
  return v_note;
end $$;

-- Grava a ação confirmada. Tudo numa transação: se algo falhar, nada fica pela metade.
create or replace function public.whatsapp_apply(p_contact uuid, p_action jsonb)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; v_tipo text := p_action->>'tipo'; v_sow uuid; v_tag text; v_lit uuid; v_br uuid;
  v_date date := coalesce(nullif(p_action->>'data', '')::date, current_date); v_n int := 0; v_t text;
  v_note text := 'Registrado pelo WhatsApp';
begin
  c := public.whatsapp_act_as(p_contact);
  if v_date > current_date then raise exception 'A data não pode ser no futuro.'; end if;

  if v_tipo = 'nova_matriz' then
    if public.whatsapp_find_sow(c.farm_id, p_action->>'matriz') is not null then raise exception 'A porca % já está cadastrada.', p_action->>'matriz'; end if;
    insert into public.sows (ear_tag, notes) values (upper(trim(p_action->>'matriz')), v_note) returning ear_tag into v_tag;
    return format('✅ Porca %s cadastrada.', v_tag);
  end if;

  if v_tipo = 'vacina' then
    if (p_action->'matrizes'->>0) = 'TODAS' then
      insert into public.vaccination_records (animal_scope, sow_id, target_group, vaccine_name, vaccination_date, animals_planned, animals_vaccinated, notes)
      select 'matriz', id, 'Matriz', p_action->>'vacina', v_date, 1, 1, v_note from public.sows
       where farm_id = c.farm_id and archived_at is null and status in ('vazia','coberta','gestante','lactante');
      get diagnostics v_n = row_count;
    else
      for v_t in select jsonb_array_elements_text(p_action->'matrizes') loop
        v_sow := public.whatsapp_find_sow(c.farm_id, v_t);
        if v_sow is null then raise exception 'Não achei a porca %.', v_t; end if;
        insert into public.vaccination_records (animal_scope, sow_id, target_group, vaccine_name, vaccination_date, animals_planned, animals_vaccinated, notes)
        values ('matriz', v_sow, 'Matriz', p_action->>'vacina', v_date, 1, 1, v_note);
        v_n := v_n + 1;
      end loop;
    end if;
    return format('✅ Vacina %s registrada em %s matriz(es).', p_action->>'vacina', v_n);
  end if;

  v_sow := public.whatsapp_find_sow(c.farm_id, p_action->>'matriz');
  if v_sow is null and v_tipo = 'parto' then
    insert into public.sows (ear_tag, notes) values (upper(trim(p_action->>'matriz')), v_note) returning id into v_sow;
  end if;
  if v_sow is null then raise exception 'Não achei a porca % no sistema.', p_action->>'matriz'; end if;
  select ear_tag into v_tag from public.sows where id = v_sow;

  if v_tipo = 'parto' then
    select id into v_br from public.breedings where sow_id = v_sow and cycle_status = 'ativo' order by breeding_date desc limit 1;
    insert into public.litters (sow_id, breeding_id, farrowing_date, born_alive, stillborn, mummified, born_total, farrowing_notes)
    values (v_sow, v_br, v_date, (p_action->>'vivos')::int, coalesce((p_action->>'natimortos')::int, 0), coalesce((p_action->>'mumificados')::int, 0),
            (p_action->>'vivos')::int + coalesce((p_action->>'natimortos')::int, 0) + coalesce((p_action->>'mumificados')::int, 0), v_note)
    returning id into v_lit;
    if coalesce((p_action->>'mortos')::int, 0) > 0 then
      insert into public.litter_events (litter_id, event_type, quantity, event_date, note)
      values (v_lit, 'morte', (p_action->>'mortos')::int, v_date, 'Morte após o parto · ' || v_note);
    end if;
    update public.sows set status = 'lactante' where id = v_sow;
    return format('✅ Parto da %s salvo: %s vivos, %s natimortos, %s mumificados, %s morreram depois.', v_tag,
      p_action->>'vivos', coalesce(p_action->>'natimortos', '0'), coalesce(p_action->>'mumificados', '0'), coalesce(p_action->>'mortos', '0'));
  end if;

  if v_tipo = 'morte' then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    insert into public.litter_events (litter_id, event_type, quantity, event_date, note, cause)
    values (v_lit, 'morte', (p_action->>'quantidade')::int, v_date, v_note, nullif(p_action->>'causa', ''));
    return format('✅ %s morte(s) registrada(s) na leitegada da %s.', p_action->>'quantidade', v_tag);
  end if;

  if v_tipo = 'peso' then
    insert into public.sow_weighings (sow_id, weighed_on, weight_kg, notes) values (v_sow, v_date, (p_action->>'kg')::numeric, v_note)
    on conflict (sow_id, weighed_on) do update set weight_kg = excluded.weight_kg;
    return format('✅ Peso da %s: %s kg.', v_tag, replace(p_action->>'kg', '.', ','));
  end if;

  if v_tipo = 'cobertura' then
    perform public.flow_register_breeding(v_sow, v_date, null, coalesce(nullif(p_action->>'modo', ''), 'inseminacao'), null,
      nullif(p_action->>'reprodutor', ''), null, null, null, null, v_note);
    return format('✅ Cobertura da %s registrada. Os lembretes de retorno ao cio e diagnóstico foram criados.', v_tag);
  end if;

  if v_tipo = 'desmame' then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    perform public.flow_register_weaning(v_lit, v_date, null, null, null, '[]'::jsonb, null, null, null, v_note);
    return format('✅ Desmame da %s registrado. A porca voltou para vazia.', v_tag);
  end if;

  raise exception 'Não sei registrar esse tipo de informação.';
end $$;

revoke all on function public.whatsapp_find_sow(uuid, text), public.whatsapp_nursing_litter(uuid), public.whatsapp_act_as(uuid),
  public.whatsapp_check(uuid, jsonb), public.whatsapp_apply(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.whatsapp_check(uuid, jsonb), public.whatsapp_apply(uuid, jsonb) to service_role;

-- ===== 0027_dose_veterinaria.sql =====
-- 0027: dose orientada pelo médico-veterinário em cada medicamento da farmácia.
-- O sistema não sugere dose: só registra o que o veterinário (ou gerente/administrador) escreveu,
-- com quem e quando. Não apaga nem altera dados existentes.

alter table public.farm_medications
  add column if not exists vet_dose text check (vet_dose is null or length(trim(vet_dose)) between 2 and 600),
  add column if not exists vet_dose_by uuid references auth.users(id) on delete set null,
  add column if not exists vet_dose_by_name text,
  add column if not exists vet_dose_at timestamptz;

create or replace function public.guard_vet_dose()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.vet_dose is null then return new; end if;
  if tg_op = 'UPDATE' and new.vet_dose is not distinct from old.vet_dose then
    new.vet_dose_by := old.vet_dose_by; new.vet_dose_by_name := old.vet_dose_by_name; new.vet_dose_at := old.vet_dose_at;
    return new;
  end if;
  if not public.can_manage_health() then
    raise exception 'Só o veterinário, o gerente ou o administrador registram a dose.';
  end if;
  new.vet_dose_by := auth.uid();
  new.vet_dose_by_name := (select coalesce(nullif(display_name, ''), 'Usuário') from public.profiles where id = auth.uid());
  new.vet_dose_at := case when new.vet_dose is null then null else now() end;
  return new;
end $$;
drop trigger if exists guard_vet_dose on public.farm_medications;
create trigger guard_vet_dose before insert or update on public.farm_medications for each row execute function public.guard_vet_dose();

-- ===== 0028_whatsapp_perguntas.sql =====
-- 0028: o bot do WhatsApp responde perguntas (só leitura) com os dados da granja de quem pergunta.
-- Qualquer membro ativo autorizado pode perguntar, inclusive o perfil Consulta. Não grava nada.

create or replace function public.whatsapp_act_as_reader(p_contact uuid)
returns public.whatsapp_contacts language plpgsql security definer set search_path = public
as $$
declare c public.whatsapp_contacts;
begin
  select * into c from public.whatsapp_contacts where id = p_contact and active;
  if not found then raise exception 'Este número não está autorizado. Peça ao administrador para cadastrar em Configurações › WhatsApp.'; end if;
  perform set_config('request.jwt.claim.sub', c.user_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated')::text, true);
  if not public.is_member() then raise exception 'Seu acesso está desativado.'; end if;
  if public.current_farm_id() is distinct from c.farm_id then raise exception 'Este número não pertence à sua granja.'; end if;
  return c;
end $$;

create or replace function public.whatsapp_answer(p_contact uuid, p_topic text)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; f uuid; t date := current_date; out text := ''; r record; n int := 0; v_alive int := 0;
  active_status text[] := array['vazia','coberta','gestante','lactante'];
begin
  c := public.whatsapp_act_as_reader(p_contact); f := c.farm_id;

  if p_topic = 'partos_semana' then
    for r in
      select s.ear_tag, b.expected_farrowing d from public.breedings b join public.sows s on s.id = b.sow_id
       where s.farm_id = f and s.archived_at is null and b.cycle_status = 'ativo'
         and b.expected_farrowing between t - 7 and t + 7
       order by b.expected_farrowing, s.ear_tag limit 30
    loop
      n := n + 1;
      out := out || format(E'\n• %s — %s %s', r.ear_tag, to_char(r.d, 'DD/MM'),
        case when r.d < t then format('(passou %s dia(s), conferir)', t - r.d) when r.d = t then '(hoje)' else format('(em %s dia(s))', r.d - t) end);
    end loop;
    return case when n = 0 then '🐖 Nenhum parto previsto para os próximos 7 dias (nem atrasado na última semana).'
      else format('🐖 *Partos previstos* (estimativa pela cobertura), %s porca(s):%s', n, out) end;
  end if;

  if p_topic = 'vacinas_atrasadas' then
    for r in
      select s.ear_tag, v.vaccine_name, v.next_due_date d from (
        select distinct on (vr.sow_id, lower(trim(vr.vaccine_name))) vr.sow_id, vr.vaccine_name, vr.next_due_date
          from public.vaccination_records vr where vr.animal_scope = 'matriz' and vr.sow_id is not null
         order by vr.sow_id, lower(trim(vr.vaccine_name)), vr.vaccination_date desc) v
      join public.sows s on s.id = v.sow_id
      where s.farm_id = f and s.archived_at is null and s.status = any(active_status) and v.next_due_date is not null and v.next_due_date < t + 7
      order by v.next_due_date, s.ear_tag limit 30
    loop
      n := n + 1;
      out := out || format(E'\n• %s — %s: %s', r.ear_tag, r.vaccine_name,
        case when r.d < t then format('atrasada desde %s', to_char(r.d, 'DD/MM')) else format('vence %s', to_char(r.d, 'DD/MM')) end);
    end loop;
    return case when n = 0 then '💉 Nenhuma vacina atrasada ou vencendo em 7 dias, pela próxima dose anotada. O mapa completo (com protocolos) está em Mapa de vacinação.'
      else format(E'💉 *Vacinas atrasadas ou vencendo em 7 dias* (pela próxima dose anotada):%s\n\nVeja o mapa completo em Mapa de vacinação.', out) end;
  end if;

  if p_topic = 'resumo_dia' then
    select count(*), coalesce(sum(born_alive), 0) into n, v_alive from public.litters where farm_id = f and farrowing_date = t;
    out := format(E'📋 *Resumo de hoje* (%s)\n• Partos: %s (%s nascidos vivos)', to_char(t, 'DD/MM/YYYY'), n, v_alive);
    select coalesce(sum(e.quantity), 0) into n from public.litter_events e join public.litters l on l.id = e.litter_id where l.farm_id = f and e.event_type = 'morte' and e.event_date = t;
    out := out || format(E'\n• Mortes de leitões: %s', n);
    select count(*) into n from public.breedings b join public.sows s on s.id = b.sow_id where s.farm_id = f and b.breeding_date = t;
    out := out || format(E'\n• Coberturas: %s', n);
    select count(*) into n from public.litters where farm_id = f and weaning_date = t;
    out := out || format(E'\n• Desmames: %s', n);
    select count(*) into n from public.tasks where farm_id = f and status not in ('concluida', 'cancelada') and due_date <= t;
    out := out || format(E'\n• Tarefas pendentes até hoje: %s', n);
    return out;
  end if;

  if p_topic = 'plantel' then
    for r in select status, count(*) q from public.sows where farm_id = f and archived_at is null and status = any(active_status) group by status order by status loop
      n := n + r.q; out := out || format(E'\n• %s: %s', initcap(r.status), r.q);
    end loop;
    return format('🐷 *Plantel ativo*: %s matriz(es)%s', n, out);
  end if;

  if p_topic = 'maternidade' then
    for r in
      select s.ear_tag, l.farrowing_date d, l.born_alive - l.deaths + l.transfers_in - l.transfers_out vivos
        from public.litters l join public.sows s on s.id = l.sow_id
       where l.farm_id = f and l.status = 'maternidade' order by l.farrowing_date limit 20
    loop
      n := n + 1;
      out := out || format(E'\n• %s — %s leitões, %s dia(s)', r.ear_tag, r.vivos, t - r.d);
    end loop;
    return case when n = 0 then '🍼 Nenhuma leitegada na maternidade agora.'
      else format('🍼 *Maternidade*: %s leitegada(s), %s leitões vivos:%s', n,
        (select coalesce(sum(born_alive - deaths + transfers_in - transfers_out), 0) from public.litters where farm_id = f and status = 'maternidade'), out) end;
  end if;

  if p_topic = 'tarefas' then
    for r in select title, due_date d from public.tasks where farm_id = f and status not in ('concluida', 'cancelada') and due_date <= t + 1 order by due_date nulls last limit 15 loop
      n := n + 1;
      out := out || format(E'\n• %s%s', r.title, case when r.d < t then format(' (atrasada desde %s)', to_char(r.d, 'DD/MM')) when r.d = t then ' (hoje)' else ' (amanhã)' end);
    end loop;
    return case when n = 0 then '✅ Nenhuma tarefa atrasada, para hoje ou amanhã.' else format('📝 *Tarefas*:%s', out) end;
  end if;

  raise exception 'Não sei responder essa pergunta ainda.';
end $$;

revoke all on function public.whatsapp_act_as_reader(uuid), public.whatsapp_answer(uuid, text) from public, anon, authenticated;
grant execute on function public.whatsapp_answer(uuid, text) to service_role;

commit;

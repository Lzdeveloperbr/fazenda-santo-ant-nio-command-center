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

do $$
declare t text;
begin
  foreach t in array array['suppliers','stock_items','stock_movements','ai_questions','whatsapp_contacts','issue_reports','shift_handovers','user_favorites','farms'] loop
    execute format('drop policy if exists "perfil insere" on public.%I', t);
    execute format('drop policy if exists "perfil altera" on public.%I', t);
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
  end loop;
  foreach t in array array['suppliers','stock_items','stock_movements'] loop
    execute format('create policy "perfil insere" on public.%I for insert to authenticated with check (public.can_write())', t);
  end loop;
  foreach t in array array['issue_reports','shift_handovers','user_favorites'] loop
    execute format('create policy "perfil exclui" on public.%I as restrictive for delete to authenticated using (public.can_delete() or %s)', t, case when t = 'user_favorites' then 'user_id = auth.uid()' else 'false' end);
  end loop;
end $$;
create policy "perfil altera" on public.suppliers for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil insere" on public.ai_questions as restrictive for insert to authenticated with check (public.is_member());
create policy "perfil altera" on public.ai_questions as restrictive for update to authenticated using (false);
create policy "perfil exclui" on public.ai_questions as restrictive for delete to authenticated using (public.can_delete());
create policy "perfil insere" on public.whatsapp_contacts as restrictive for insert to authenticated with check (public.is_farm_admin());
create policy "perfil altera" on public.whatsapp_contacts as restrictive for update to authenticated using (public.is_farm_admin()) with check (public.is_farm_admin());
create policy "perfil exclui" on public.whatsapp_contacts as restrictive for delete to authenticated using (public.is_farm_admin());
create policy "perfil insere" on public.issue_reports as restrictive for insert to authenticated with check (public.is_member());
create policy "perfil altera" on public.issue_reports as restrictive for update to authenticated using (public.is_member()) with check (public.is_member());
create policy "perfil insere" on public.shift_handovers as restrictive for insert to authenticated with check (public.can_write());
create policy "perfil altera" on public.shift_handovers as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil insere" on public.user_favorites as restrictive for insert to authenticated with check (user_id = auth.uid());
create policy "perfil altera" on public.user_favorites as restrictive for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "perfil insere" on public.farms as restrictive for insert to authenticated with check (false);
create policy "perfil altera" on public.farms as restrictive for update to authenticated using (public.can_write()) with check (public.can_write());
create policy "perfil exclui" on public.farms as restrictive for delete to authenticated using (false);
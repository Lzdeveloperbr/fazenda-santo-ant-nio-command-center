-- Restaura regras de segurança que a 0029 (reaplicação da 0015) desfez e a 0030 não recuperou.
-- Só recria funções, políticas e gatilhos: nenhum dado é alterado ou apagado.

-- 1) Auditoria: cada granja lê só a própria auditoria e o gatilho volta a gravar a granja (como na 0022).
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
revoke all on function public.write_audit_log() from public, anon, authenticated;

drop policy if exists "audit readers" on public.audit_logs;
create policy "audit readers" on public.audit_logs for select to authenticated
  using (public.can_view_audit() and farm_id = (select public.current_farm_id()));

-- 2) Perfis de acesso: cada pessoa vê o próprio perfil e a equipe da própria granja, nunca a de outra.
drop policy if exists "members read access" on public.user_access;
create policy "members read access" on public.user_access for select to authenticated
  using (user_id = auth.uid() or (public.is_member() and farm_id = (select public.current_farm_id())));

-- 3) Almoxarifado: editar material volta a gravar; exclusão só por administrador ou gerente (como na 0018).
drop policy if exists "perfil altera" on public.stock_items;
create policy "perfil altera" on public.stock_items for update to authenticated
  using (public.can_write()) with check (public.can_write());
do $$
declare t text;
begin
  foreach t in array array['suppliers', 'stock_items', 'stock_movements'] loop
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
    execute format('create policy "perfil exclui" on public.%I as restrictive for delete to authenticated using (public.can_delete())', t);
  end loop;
end $$;

-- 4) Registro do WhatsApp: só o serviço do bot grava e o próprio registro já é o histórico;
--    sem gatilho de auditoria (cada mensagem viraria uma linha de auditoria), como na 0026.
do $$
declare t text;
begin
  foreach t in array array['whatsapp_messages', 'whatsapp_pending'] loop
    execute format('drop trigger if exists audit_log on public.%I', t);
    execute format('drop policy if exists "perfil insere" on public.%I', t);
    execute format('drop policy if exists "perfil altera" on public.%I', t);
    execute format('drop policy if exists "perfil exclui" on public.%I', t);
  end loop;
end $$;

-- 5) Excluir matriz: a função passa por cima das regras de linha, então confere a granja antes.
create or replace function public.delete_sow(p_sow_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l_ids uuid[];
begin
  if not public.can_delete() then
    raise exception 'Sem permissão: apenas administrador ou gerente pode excluir matrizes.';
  end if;
  if not exists (select 1 from public.sows where id = p_sow_id and farm_id = public.current_farm_id()) then
    raise exception 'Matriz não encontrada nesta granja.';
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
revoke all on function public.delete_sow(uuid) from public, anon;
grant execute on function public.delete_sow(uuid) to authenticated;

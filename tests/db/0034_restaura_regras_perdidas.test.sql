-- Testes da migration 0034: regras restauradas depois da 0029.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000003401', 'cons34@example.test') on conflict do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-000000003401', 'member') on conflict do nothing;
insert into public.user_access (user_id, role, farm_id)
select '00000000-0000-0000-0000-000000003401', 'consulta', farm_id from public.user_access where user_id = '00000000-0000-0000-0000-00000000000a'
on conflict (user_id) do update set role = 'consulta', farm_id = excluded.farm_id, active = true;

-- Admin da granja A cadastra material e matriz e edita o material.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.stock_items (id, name, category, unit, minimum_stock) values ('93400000-0000-0000-0000-000000000001', 'Agulha 40x12', 'agulhas', 'caixa', 2);
insert into public.sows (id, ear_tag) values ('a3400000-0000-0000-0000-000000000001', 'M-3401');
update public.stock_items set name = 'Agulha 40x12 descartável', minimum_stock = 3, location = 'Farmácia' where id = '93400000-0000-0000-0000-000000000001';
do $$ begin
  assert (select name from public.stock_items where id = '93400000-0000-0000-0000-000000000001') = 'Agulha 40x12 descartável', 'edição do material grava';
  assert (select minimum_stock from public.stock_items where id = '93400000-0000-0000-0000-000000000001') = 3, 'mínimo editado';
  assert exists (select 1 from public.audit_logs where table_name = 'stock_items' and record_id = '93400000-0000-0000-0000-000000000001'
                 and action = 'update' and farm_id = public.current_farm_id()), 'auditoria grava a granja';
end $$;

-- Consulta lê, mas não edita material.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000003401', false);
update public.stock_items set name = 'trocado' where id = '93400000-0000-0000-0000-000000000001';
do $$ begin
  assert (select name from public.stock_items where id = '93400000-0000-0000-0000-000000000001') = 'Agulha 40x12 descartável', 'consulta não edita material';
end $$;

-- Admin da granja B: não vê auditoria nem equipe da A e não exclui matriz da A, mesmo sabendo o id.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin
  assert not exists (select 1 from public.audit_logs where farm_id is distinct from public.current_farm_id()), 'auditoria só da própria granja';
  assert not exists (select 1 from public.user_access where farm_id <> public.current_farm_id()), 'equipe só da própria granja';
  assert exists (select 1 from public.user_access where user_id = auth.uid()), 'vê o próprio perfil';
  begin
    perform public.delete_sow('a3400000-0000-0000-0000-000000000001');
    raise exception 'excluir matriz de outra granja deveria falhar';
  exception when others then if sqlerrm not like 'Matriz não encontrada%' then raise; end if; end;
end $$;

-- Na granja A a matriz continua e o admin da A ainda exclui normalmente.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert exists (select 1 from public.sows where id = 'a3400000-0000-0000-0000-000000000001'), 'matriz da A intacta';
  assert (select count(*) from public.user_access where farm_id = public.current_farm_id()) >= 2, 'A vê a própria equipe';
end $$;
select public.delete_sow('a3400000-0000-0000-0000-000000000001');
do $$ begin
  assert not exists (select 1 from public.sows where id = 'a3400000-0000-0000-0000-000000000001'), 'admin da A exclui a própria matriz';
end $$;
reset role;

-- Registro do WhatsApp fica fora da auditoria e sem regras de perfil.
do $$ begin
  assert not exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                     where c.relname in ('whatsapp_messages', 'whatsapp_pending') and t.tgname = 'audit_log'), 'sem auditoria no registro do bot';
  assert not exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid
                     where c.relname in ('whatsapp_messages', 'whatsapp_pending') and p.polname like 'perfil %'), 'sem regras de perfil no registro do bot';
  assert (select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid
          where c.relname in ('suppliers', 'stock_items', 'stock_movements') and p.polname = 'perfil exclui') = 3, 'exclusão restrita no estoque';
end $$;

-- Testes da migration 0035: links da agenda no celular (só gestão, por granja, sem reativar).
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000035f1', 'agenda-func@example.test'),
  ('00000000-0000-0000-0000-0000000035c1', 'agenda-outra@example.test')
on conflict do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000035f1', 'member') on conflict do nothing;
insert into public.user_access (user_id, role, farm_id)
values ('00000000-0000-0000-0000-0000000035f1', 'funcionario',
        (select farm_id from public.user_access where user_id = '00000000-0000-0000-0000-00000000000a'))
on conflict (user_id) do update set role = excluded.role, farm_id = excluded.farm_id, active = true;
select public.create_farm_with_owner('Granja da Agenda', '00000000-0000-0000-0000-0000000035c1');

set role authenticated;
-- Funcionário não cria nem vê links.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000035f1', false);
do $$ begin
  begin
    insert into public.calendar_feeds (token_hash) values (repeat('a', 64));
    raise exception 'funcionário não deveria criar link';
  exception when insufficient_privilege then null; end;
end $$;

-- Administrador cria; granja e autor preenchidos sozinhos.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.calendar_feeds (id, token_hash, label, app_url)
values ('35000000-0000-0000-0000-000000000001', repeat('b', 64), 'Celular da granja', 'https://santo-ant.lovable.app');
do $$ begin
  assert (select farm_id from public.calendar_feeds where id = '35000000-0000-0000-0000-000000000001') = public.current_farm_id(), 'granja do usuário';
  assert (select created_by from public.calendar_feeds where id = '35000000-0000-0000-0000-000000000001') = auth.uid(), 'autor é quem criou';
  begin
    insert into public.calendar_feeds (token_hash) values ('nao-e-hash');
    raise exception 'resumo inválido deveria falhar';
  exception when check_violation then null; end;
  begin
    insert into public.calendar_feeds (token_hash, app_url) values (repeat('c', 64), 'javascript:alert(1)');
    raise exception 'endereço inválido deveria falhar';
  exception when check_violation then null; end;
  begin
    insert into public.calendar_feeds (token_hash, created_by) values (repeat('d', 64), '00000000-0000-0000-0000-0000000035f1');
    raise exception 'não pode criar em nome de outro';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.calendar_feeds (token_hash) values (repeat('b', 64));
    raise exception 'resumo repetido deveria falhar';
  exception when unique_violation then null; end;
  -- Nome muda; código não.
  update public.calendar_feeds set label = 'Celular' where id = '35000000-0000-0000-0000-000000000001';
  begin
    update public.calendar_feeds set token_hash = repeat('e', 64) where id = '35000000-0000-0000-0000-000000000001';
    raise exception 'código não deveria mudar';
  exception when others then if sqlerrm not like '%não pode ser alterado%' then raise; end if; end;
  -- Cancelado não volta.
  update public.calendar_feeds set revoked_at = now() where id = '35000000-0000-0000-0000-000000000001';
  begin
    update public.calendar_feeds set revoked_at = null where id = '35000000-0000-0000-0000-000000000001';
    raise exception 'link cancelado não deveria voltar';
  exception when others then if sqlerrm not like '%não pode ser reativado%' then raise; end if; end;
  begin
    delete from public.calendar_feeds where id = '35000000-0000-0000-0000-000000000001';
    raise exception 'apagar não é permitido';
  exception when insufficient_privilege then null; end;
  -- No máximo 10 ativos (o cancelado não conta).
  for i in 1..10 loop
    insert into public.calendar_feeds (token_hash) values (lpad(to_hex(i), 64, '0'));
  end loop;
  begin
    insert into public.calendar_feeds (token_hash) values (repeat('f', 64));
    raise exception 'deveria limitar a 10 links ativos';
  exception when others then if sqlerrm not like '%10 links%' then raise; end if; end;
end $$;

-- Funcionário da mesma granja não vê; administrador de outra granja também não.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000035f1', false);
do $$ begin
  assert (select count(*) from public.calendar_feeds) = 0, 'funcionário não vê links';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000035c1', false);
do $$ begin
  assert (select count(*) from public.calendar_feeds) = 0, 'outra granja não vê links';
  insert into public.calendar_feeds (token_hash) values (repeat('9', 64));
  assert (select count(*) from public.calendar_feeds) = 1, 'a outra granja tem o próprio link';
end $$;
reset role;

-- Sem login, nada.
set role anon;
do $$ begin
  begin
    perform 1 from public.calendar_feeds;
    raise exception 'anônimo não deveria ler';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A função do servidor marca a última leitura sem encher a auditoria.
set role service_role;
do $$ declare n bigint := (select count(*) from public.audit_logs where table_name = 'calendar_feeds'); begin
  update public.calendar_feeds set last_seen_at = now() where token_hash = lpad(to_hex(1), 64, '0');
  assert (select last_seen_at from public.calendar_feeds where token_hash = lpad(to_hex(1), 64, '0')) is not null, 'última leitura gravada';
  assert (select count(*) from public.audit_logs where table_name = 'calendar_feeds') = n, 'última leitura não vai para a auditoria';
  assert n >= 12, 'criação e cancelamento auditados';
end $$;
reset role;

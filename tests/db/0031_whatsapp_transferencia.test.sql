-- Testes da migration 0031: transferência de leitões pelo WhatsApp.
\set ON_ERROR_STOP 1
reset role;
truncate public.sows cascade;
truncate public.whatsapp_contacts cascade;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'zap-func@example.test'), ('00000000-0000-0000-0000-0000000000f2', 'zap-cons@example.test') on conflict do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000f1', 'member'), ('00000000-0000-0000-0000-0000000000f2', 'member') on conflict do nothing;
insert into public.user_access (user_id, role, farm_id)
select u, r, (select farm_id from public.user_access where user_id = '00000000-0000-0000-0000-00000000000a')
from (values ('00000000-0000-0000-0000-0000000000f1'::uuid, 'funcionario'), ('00000000-0000-0000-0000-0000000000f2'::uuid, 'consulta')) v(u, r)
on conflict (user_id) do update set role = excluded.role, farm_id = excluded.farm_id, active = true;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.whatsapp_contacts (id, phone, user_id, label) values
  ('c3100000-0000-0000-0000-000000000001', '5544999990101', '00000000-0000-0000-0000-0000000000f1', 'Funcionário'),
  ('c3100000-0000-0000-0000-000000000002', '5544999990102', '00000000-0000-0000-0000-0000000000f2', 'Consulta');
insert into public.sows (ear_tag, status) values ('18', 'vazia'), ('87', 'vazia'), ('40', 'vazia');
reset role;

set role service_role;
do $$
declare c uuid := 'c3100000-0000-0000-0000-000000000001'; r text; l18 uuid; l87 uuid;
begin
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','18','data',current_date - 2,'vivos',14));
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','87','data',current_date - 2,'vivos',8));
  l18 := (select l.id from public.litters l join public.sows s on s.id = l.sow_id where s.ear_tag = '18');
  l87 := (select l.id from public.litters l join public.sows s on s.id = l.sow_id where s.ear_tag = '87');

  -- conferência não grava
  r := public.whatsapp_transfer(c, '{"tipo":"transferencia","matriz":"18","para":"87","quantidade":3}', false);
  assert r like '%18 fica com 11%' and r like '%87 recebe 3%', 'aviso: ' || r;
  assert not exists (select 1 from public.litter_events where litter_id in (l18, l87) and event_type like 'transferencia%'), 'check não grava';

  -- de uma para outra
  r := public.whatsapp_transfer(c, jsonb_build_object('tipo','transferencia','matriz','18','para','87','quantidade',3,'data',current_date), true);
  assert (select born_alive - deaths + transfers_in - transfers_out from public.litters where id = l18) = 11, 'doadora 11';
  assert (select born_alive - deaths + transfers_in - transfers_out from public.litters where id = l87) = 11, 'receptora 11';
  assert (select related_litter_id from public.litter_events where litter_id = l18 and event_type = 'transferencia_saida') = l87, 'liga as leitegadas';
  assert (select created_by from public.litter_events where litter_id = l18 and event_type = 'transferencia_saida') = '00000000-0000-0000-0000-0000000000f1', 'como o dono do número';

  -- só saída (sem destino)
  perform public.whatsapp_transfer(c, jsonb_build_object('tipo','transferencia','matriz','18','para','','quantidade',2), true);
  assert (select born_alive - deaths + transfers_in - transfers_out from public.litters where id = l18) = 9, 'saída sem destino';

  -- recusas
  begin
    perform public.whatsapp_transfer(c, '{"matriz":"18","quantidade":20}', false);
    raise exception 'deveria recusar mais que os vivos';
  exception when others then if sqlerrm not like '%só 9%' then raise; end if; end;
  begin
    perform public.whatsapp_transfer(c, '{"matriz":"40","quantidade":1}', false);
    raise exception 'deveria recusar porca sem leitegada';
  exception when others then if sqlerrm not like '%não tem leitegada%' then raise; end if; end;
  begin
    perform public.whatsapp_transfer(c, '{"matriz":"18","para":"18","quantidade":1}', false);
    raise exception 'deveria recusar a mesma porca';
  exception when others then if sqlerrm not like '%mesma%' then raise; end if; end;
  -- perfil consulta não grava
  begin
    perform public.whatsapp_transfer('c3100000-0000-0000-0000-000000000002', '{"matriz":"18","quantidade":1}', true);
    raise exception 'consulta não deveria gravar';
  exception when others then if sqlerrm not like '%não pode gravar%' then raise; end if; end;
end $$;
reset role;

-- Só o servidor chama a função.
set role authenticated;
do $$ begin
  perform public.whatsapp_transfer('c3100000-0000-0000-0000-000000000001', '{"matriz":"18","quantidade":1}', false);
  raise exception 'authenticated não deveria executar';
exception when insufficient_privilege then null; end $$;
reset role;

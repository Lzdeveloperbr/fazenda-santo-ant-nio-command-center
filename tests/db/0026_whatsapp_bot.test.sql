-- Testes da migration 0026: bot do WhatsApp grava como o dono do número, com o perfil dele.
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

-- Só o administrador cadastra números.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
begin
  insert into public.whatsapp_contacts (phone, user_id) values ('5544999990000', '00000000-0000-0000-0000-0000000000f1');
  raise exception 'funcionário não deveria cadastrar número';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.whatsapp_contacts (id, phone, user_id, label) values
  ('c2600000-0000-0000-0000-000000000001', '+55 (44) 99999-0001', '00000000-0000-0000-0000-0000000000f1', 'Funcionário'),
  ('c2600000-0000-0000-0000-000000000002', '5544999990002', '00000000-0000-0000-0000-0000000000f2', 'Consulta');
insert into public.sows (ear_tag, status) values ('A0131', 'gestante'), ('B0200', 'vazia'), ('A0300', 'vazia');
reset role;

set role service_role;
do $$
declare c uuid := 'c2600000-0000-0000-0000-000000000001'; r text; s uuid; l uuid;
begin
  assert (select phone from public.whatsapp_contacts where id = c) = '5544999990001', 'telefone só com dígitos';
  -- "131" acha a A0131
  r := public.whatsapp_check(c, '{"tipo":"parto","matriz":"131","data":"2026-01-01","vivos":12,"natimortos":1,"mumificados":0,"mortos":2}');
  assert r like '%A0131%', 'avisa qual porca encontrou: ' || r;
  r := public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','131','data',current_date - 1,'vivos',12,'natimortos',1,'mumificados',0,'mortos',2));
  s := (select id from public.sows where ear_tag = 'A0131');
  l := (select id from public.litters where sow_id = s);
  assert (select born_alive - deaths from public.litters where id = l) = 10, 'parto e mortes gravados';
  assert (select status from public.sows where id = s) = 'lactante', 'matriz lactante';
  assert (select created_by from public.litter_events where litter_id = l limit 1) = '00000000-0000-0000-0000-0000000000f1', 'gravado como o dono do número';
  -- parto de porca nova cadastra junto
  r := public.whatsapp_check(c, '{"tipo":"parto","matriz":"C900","vivos":9}');
  assert r like '%vou cadastrar%', 'avisa cadastro';
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','C900','data',current_date,'vivos',9));
  assert exists (select 1 from public.sows where ear_tag = 'C900' and status = 'lactante'), 'porca nova criada';
  -- morte, peso, vacina, nova matriz, cobertura, desmame
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','morte','matriz','A0131','data',current_date,'quantidade',1,'causa','esmagamento'));
  assert (select born_alive - deaths from public.litters where id = l) = 9, 'morte registrada';
  begin
    perform public.whatsapp_check(c, '{"tipo":"morte","matriz":"A0131","quantidade":30}');
    raise exception 'deveria recusar mais mortes que vivos';
  exception when others then if sqlerrm not like '%só 9%' then raise; end if; end;
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','peso','matriz','B0200','data',current_date,'kg',201.5));
  assert (select weight_kg from public.sows where ear_tag = 'B0200') = 201.5, 'peso';
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','vacina','matrizes',jsonb_build_array('B0200','300'),'data',current_date,'vacina','Parvovirose'));
  assert (select count(*) from public.vaccination_records where vaccine_name = 'Parvovirose') = 2, 'vacina em duas';
  perform public.whatsapp_apply(c, '{"tipo":"nova_matriz","matriz":"d500"}');
  assert exists (select 1 from public.sows where ear_tag = 'D500'), 'nova matriz';
  begin
    perform public.whatsapp_apply(c, '{"tipo":"nova_matriz","matriz":"D500"}');
    raise exception 'duplicada';
  exception when others then if sqlerrm not like '%já está cadastrada%' then raise; end if; end;
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','cobertura','matriz','B0200','data',current_date,'reprodutor','7','modo','monta_natural'));
  assert (select status from public.sows where ear_tag = 'B0200') = 'coberta', 'cobertura';
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','desmame','matriz','A0131','data',current_date));
  assert (select status from public.sows where id = s) = 'vazia', 'desmame';
  -- não acha
  begin
    perform public.whatsapp_check(c, '{"tipo":"peso","matriz":"999","kg":200}');
    raise exception 'deveria não achar';
  exception when others then if sqlerrm not like 'Não achei%' then raise; end if; end;
  -- perfil consulta e número inativo
  begin
    perform public.whatsapp_apply('c2600000-0000-0000-0000-000000000002', '{"tipo":"nova_matriz","matriz":"X1"}');
    raise exception 'consulta não deveria gravar';
  exception when others then if sqlerrm not like 'Seu perfil%' then raise; end if; end;
  update public.whatsapp_contacts set active = false where id = c;
  begin
    perform public.whatsapp_apply(c, '{"tipo":"nova_matriz","matriz":"X2"}');
    raise exception 'inativo não deveria gravar';
  exception when others then if sqlerrm not like '%não está autorizado%' then raise; end if; end;
end $$;
reset role;

-- Usuário comum não chama as funções do bot.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$
begin
  perform public.whatsapp_apply('c2600000-0000-0000-0000-000000000001', '{"tipo":"nova_matriz","matriz":"Y1"}');
  raise exception 'usuário não deveria chamar o bot';
exception when insufficient_privilege then null;
end $$;
reset role;

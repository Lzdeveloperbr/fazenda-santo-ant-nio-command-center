-- Testes da migration 0036: mortes de leitões no geral e desmame com o número real.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000036f1', 'mortes-func@example.test'),
  ('00000000-0000-0000-0000-0000000036f2', 'mortes-cons@example.test'),
  ('00000000-0000-0000-0000-0000000036c1', 'mortes-outra@example.test')
on conflict do nothing;
insert into public.user_roles (user_id, role) values
  ('00000000-0000-0000-0000-0000000036f1', 'member'), ('00000000-0000-0000-0000-0000000036f2', 'member')
on conflict do nothing;
insert into public.user_access (user_id, role, farm_id)
select u, r, (select farm_id from public.user_access where user_id = '00000000-0000-0000-0000-00000000000a')
from (values ('00000000-0000-0000-0000-0000000036f1'::uuid, 'funcionario'), ('00000000-0000-0000-0000-0000000036f2'::uuid, 'consulta')) v(u, r)
on conflict (user_id) do update set role = excluded.role, farm_id = excluded.farm_id, active = true;
select public.create_farm_with_owner('Granja das Mortes', '00000000-0000-0000-0000-0000000036c1');

-- 1) Tabela: funcionário lança; granja e autor preenchidos sozinhos.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000036f1', false);
insert into public.piglet_deaths (id, death_date, quantity, cause, notes)
values ('36000000-0000-0000-0000-000000000001', current_date, 2, '  Esmagamento  ', '   ');
do $$ begin
  assert (select farm_id from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001') = public.current_farm_id(), 'granja do usuário';
  assert (select created_by from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001') = auth.uid(), 'autor é quem lançou';
  assert (select cause from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001') = 'Esmagamento', 'motivo sem espaços';
  assert (select notes from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001') is null, 'observação vazia vira nula';
  begin
    insert into public.piglet_deaths (death_date, quantity) values (current_date + 1, 1);
    raise exception 'data no futuro deveria falhar';
  exception when others then if sqlerrm not like '%não pode ser no futuro%' then raise; end if; end;
  begin
    insert into public.piglet_deaths (quantity) values (0);
    raise exception 'zero mortes deveria falhar';
  exception when check_violation then null; end;
  begin
    insert into public.piglet_deaths (quantity) values (201);
    raise exception 'quantidade absurda deveria falhar';
  exception when check_violation then null; end;
  begin
    update public.piglet_deaths set created_by = '00000000-0000-0000-0000-00000000000a' where id = '36000000-0000-0000-0000-000000000001';
    raise exception 'autor não deveria mudar';
  exception when others then if sqlerrm not like '%não mudam%' then raise; end if; end;
  -- Corrigir a quantidade pode.
  update public.piglet_deaths set quantity = 3 where id = '36000000-0000-0000-0000-000000000001';
  assert (select quantity from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001') = 3, 'quantidade corrigida';
  -- Funcionário não apaga (só administrador ou gerente).
  delete from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001';
  assert exists (select 1 from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001'), 'funcionário não apaga';
end $$;

-- Consulta lê, mas não grava.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000036f2', false);
do $$ begin
  assert (select count(*) from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000001') = 1, 'consulta lê';
  begin
    insert into public.piglet_deaths (quantity) values (1);
    raise exception 'consulta não deveria gravar';
  exception when insufficient_privilege then null; end;
end $$;

-- Outra granja não vê.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000036c1', false);
do $$ begin
  assert (select count(*) from public.piglet_deaths) = 0, 'outra granja não vê as mortes';
end $$;

-- Administrador apaga; fica no histórico de alterações.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.piglet_deaths (id, quantity) values ('36000000-0000-0000-0000-000000000002', 1);
delete from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000002';
reset role;
do $$ begin
  assert not exists (select 1 from public.piglet_deaths where id = '36000000-0000-0000-0000-000000000002'), 'administrador apaga';
  assert exists (select 1 from public.audit_logs where table_name = 'piglet_deaths' and action = 'delete'
                  and record_id = '36000000-0000-0000-0000-000000000002'), 'exclusão no histórico';
  assert exists (select 1 from public.audit_logs where table_name = 'piglet_deaths' and action = 'update'
                  and record_id = '36000000-0000-0000-0000-000000000001'), 'correção no histórico';
end $$;

-- 2) Desmame com o número real (até o registrado).
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000036f1', false);
insert into public.sows (id, ear_tag, status) values
  ('36100000-0000-0000-0000-000000000001', '3601', 'lactante'),
  ('36100000-0000-0000-0000-000000000002', '3602', 'lactante'),
  ('36100000-0000-0000-0000-000000000003', '3603', 'lactante'),
  ('36100000-0000-0000-0000-000000000004', '3604', 'lactante');
insert into public.litters (id, sow_id, farrowing_date, born_alive, stillborn, born_total) values
  ('36200000-0000-0000-0000-000000000001', '36100000-0000-0000-0000-000000000001', current_date - 21, 12, 0, 12),
  ('36200000-0000-0000-0000-000000000002', '36100000-0000-0000-0000-000000000002', current_date - 21, 11, 0, 11),
  ('36200000-0000-0000-0000-000000000003', '36100000-0000-0000-0000-000000000003', current_date - 21, 12, 0, 12),
  ('36200000-0000-0000-0000-000000000004', '36100000-0000-0000-0000-000000000004', current_date - 21, 10, 0, 10);
do $$
declare r jsonb;
begin
  begin
    insert into public.litter_events (litter_id, event_type, quantity, event_date) values ('36200000-0000-0000-0000-000000000001', 'desmame', 13, current_date);
    raise exception 'desmame acima do registrado deveria falhar';
  exception when others then if sqlerrm not like '%ultrapassa os 12 leitões%' then raise; end if; end;
  -- Morreram 2 (lançadas no geral): saem 10.
  insert into public.litter_events (litter_id, event_type, quantity, event_date) values ('36200000-0000-0000-0000-000000000001', 'desmame', 10, current_date);
  assert (select weaned from public.litters where id = '36200000-0000-0000-0000-000000000001') = 10, 'desmamou 10';
  assert (select status from public.litters where id = '36200000-0000-0000-0000-000000000001') = 'desmamada', 'leitegada encerrada';
  assert (select deaths from public.litters where id = '36200000-0000-0000-0000-000000000001') = 0, 'morte do geral não entra na porca';

  -- Fluxo guiado: sem número vale o registrado; com número, o número.
  r := public.flow_register_weaning('36200000-0000-0000-0000-000000000002', current_date, null, null, null, '[]'::jsonb, null, null, null, null);
  assert (r ->> 'weaned')::int = 11 and (r ->> 'registered')::int = 11, r::text;
  begin
    perform public.flow_register_weaning('36200000-0000-0000-0000-000000000003', current_date, null, null, null, '[]'::jsonb, null, null, null, null, 13);
    raise exception 'mais que o registrado deveria falhar';
  exception when others then if sqlerrm not like 'Leitões desmamados (13)%' then raise; end if; end;
  begin
    perform public.flow_register_weaning('36200000-0000-0000-0000-000000000003', current_date, 6, 6, null, '[]'::jsonb, null, null, null, null, 11);
    raise exception 'machos + fêmeas acima dos desmamados deveria falhar';
  exception when others then if sqlerrm not like 'Machos + fêmeas (12) passam dos 11%' then raise; end if; end;
  r := public.flow_register_weaning('36200000-0000-0000-0000-000000000003', current_date, 5, 6, 6.5, '[]'::jsonb, null, null, null, null, 11);
  assert (r ->> 'weaned')::int = 11 and (r ->> 'registered')::int = 12, r::text;
  assert (select weaned from public.litters where id = '36200000-0000-0000-0000-000000000003') = 11, 'guiado desmamou 11';
  assert (select status from public.sows where id = '36100000-0000-0000-0000-000000000003') = 'vazia', 'porca vazia';
end $$;

-- 3) Bot do WhatsApp.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.whatsapp_contacts (id, phone, user_id, label) values
  ('c3600000-0000-0000-0000-000000000001', '5544999990361', '00000000-0000-0000-0000-0000000036f1', 'Funcionário'),
  ('c3600000-0000-0000-0000-000000000002', '5544999990362', '00000000-0000-0000-0000-0000000036f2', 'Consulta');
reset role;

set role service_role;
do $$
declare
  c uuid := 'c3600000-0000-0000-0000-000000000001';
  cons uuid := 'c3600000-0000-0000-0000-000000000002';
  sp date := (now() at time zone 'America/Sao_Paulo')::date;
  r text; k int;
begin
  -- Morte no geral: confere, grava e avisa se já tem morte no dia.
  r := public.whatsapp_morte_geral(c, '{"tipo":"morte","matriz":"","quantidade":2,"causa":"diarreia"}', false);
  k := (select coalesce(sum(quantity), 0) from public.piglet_deaths where death_date = sp);
  assert r = case when k > 0 then format('Já tem %s morte(s) lançada(s) no geral nesse dia.', k) else '' end, r;
  r := public.whatsapp_morte_geral(c, '{"tipo":"morte","matriz":"","quantidade":2,"causa":"diarreia"}', true);
  assert r = format('✅ 2 morte(s) de leitão lançada(s) no geral em %s (diarreia). Total do dia: %s.', to_char(sp, 'DD/MM'), k + 2), r;
  assert exists (select 1 from public.piglet_deaths where death_date = sp and quantity = 2 and cause = 'diarreia'
                   and notes = 'Registrado pelo WhatsApp' and created_by = '00000000-0000-0000-0000-0000000036f1'), 'gravou no geral, em nome do dono do número';
  assert public.whatsapp_morte_geral(c, '{"tipo":"morte","quantidade":1}', false) like 'Já tem % morte(s) lançada(s) no geral nesse dia.', 'aviso de morte no dia';
  begin
    perform public.whatsapp_morte_geral(c, '{"tipo":"morte","quantidade":0}', false);
    raise exception 'zero mortes deveria falhar';
  exception when others then if sqlerrm <> 'Quantidade de mortes inválida.' then raise; end if; end;
  begin
    perform public.whatsapp_morte_geral(c, jsonb_build_object('tipo', 'morte', 'quantidade', 1, 'data', sp + 1), false);
    raise exception 'data no futuro deveria falhar';
  exception when others then if sqlerrm <> 'A data não pode ser no futuro.' then raise; end if; end;
  begin
    perform public.whatsapp_morte_geral(cons, '{"tipo":"morte","quantidade":1}', true);
    raise exception 'perfil consulta não deveria gravar';
  exception when others then if sqlerrm not like '%não pode gravar%' then raise; end if; end;

  -- Desmame pelo bot com o número dito (menos que o registro da porca).
  r := public.whatsapp_check(c, '{"tipo":"desmame","matriz":"3604"}');
  assert r = 'No registro da porca: 10 leitões. Se saíram menos, responda com o número certo (ex.: *foram 9*).', r;
  r := public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"3604","quantidade":8}', false);
  assert r = '8 leitões com 21 dias. No registro da porca eram 10: a diferença fica como perda da leitegada.', r;
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"3604","quantidade":11}', false);
    raise exception 'mais que o registrado deveria falhar';
  exception when others then if sqlerrm not like '%tem 10 leitões, e você disse 11%' then raise; end if; end;
  r := public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"3604","quantidade":8,"peso_total":56}', true);
  assert r = '✅ Desmame da 3604: 8 leitões, média de 7,00 kg. A porca voltou para vazia.', r;
  assert (select weaned from public.litters where id = '36200000-0000-0000-0000-000000000004') = 8, 'bot desmamou 8';

  -- Resumos somam as mortes do geral.
  k := (select coalesce(sum(e.quantity), 0) from public.litter_events e where e.event_type = 'morte' and e.event_date = current_date)
     + (select coalesce(sum(quantity), 0) from public.piglet_deaths where death_date = current_date);
  r := public.whatsapp_answer(c, 'resumo_dia');
  assert r like format('%%Mortes de leitões: %s%%', k), r;
  k := (select coalesce(sum(quantity), 0) from public.piglet_deaths where death_date between date_trunc('month', sp)::date and sp);
  r := public.whatsapp_lookup(c, 'numeros', null);
  assert r like format('%%(%s lançada(s) no geral)%%', k), r;
end $$;

-- Maternidade pelo bot: avisa que as mortes do geral não saem da conta de cada porca.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000036f1', false);
insert into public.sows (id, ear_tag, status) values ('36100000-0000-0000-0000-000000000005', '3605', 'lactante');
insert into public.litters (sow_id, farrowing_date, born_alive, stillborn, born_total)
values ('36100000-0000-0000-0000-000000000005', current_date - 3, 9, 0, 9);
reset role;
set role service_role;
do $$
declare r text;
begin
  r := public.whatsapp_answer('c3600000-0000-0000-0000-000000000002', 'maternidade');
  assert r like '%leitões pelo registro de cada porca:%' and r like '%3605 — 9 leitões%'
     and r like '%Mortes lançadas no geral nos últimos 7 dias:%' and r like '%o número certo de cada uma fica no desmame.', r;
end $$;
reset role;

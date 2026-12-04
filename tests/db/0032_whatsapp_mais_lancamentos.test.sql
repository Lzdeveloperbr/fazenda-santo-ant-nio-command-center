-- Testes da migration 0032: mais lançamentos pelo WhatsApp.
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
  ('c3200000-0000-0000-0000-000000000001', '5544999990201', '00000000-0000-0000-0000-0000000000f1', 'Funcionário'),
  ('c3200000-0000-0000-0000-000000000002', '5544999990202', '00000000-0000-0000-0000-0000000000f2', 'Consulta');
insert into public.sows (ear_tag, status) values ('131', 'vazia'), ('140', 'vazia'), ('150', 'vazia'), ('160', 'vazia');
reset role;

set role service_role;
do $$
declare c uuid := 'c3200000-0000-0000-0000-000000000001'; r text; s uuid; l uuid;
begin
  -- diagnóstico e retorno ao cio
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','cobertura','matriz','131','data',current_date - 30,'modo','inseminacao'));
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','cobertura','matriz','140','data',current_date - 20,'modo','inseminacao'));
  r := public.whatsapp_extra(c, '{"tipo":"diagnostico","matriz":"131","resultado":"positivo"}', false);
  assert r like 'Cobertura de%', r;
  r := public.whatsapp_extra(c, '{"tipo":"diagnostico","matriz":"131","resultado":"positivo","metodo":"ultrassom"}', true);
  assert (select status from public.sows where ear_tag = '131') = 'gestante', 'diagnóstico positivo';
  perform public.whatsapp_extra(c, '{"tipo":"retorno_cio","matriz":"140"}', true);
  assert (select cycle_status from public.breedings b join public.sows s on s.id = b.sow_id where s.ear_tag = '140') <> 'ativo', 'retorno fecha ciclo';
  begin
    perform public.whatsapp_extra(c, '{"tipo":"diagnostico","matriz":"150","resultado":"positivo"}', false);
    raise exception 'sem cobertura';
  exception when others then if sqlerrm not like '%não tem cobertura%' then raise; end if; end;

  -- leitões: vacina, ferro, castração, remédio
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','150','data',current_date - 8,'vivos',11));
  s := (select id from public.sows where ear_tag = '150');
  l := (select id from public.litters where sow_id = s);
  r := public.whatsapp_extra(c, '{"tipo":"vacina_leitoes","matriz":"150"}', true);
  assert (select animals_vaccinated from public.vaccination_records where litter_id = l) = 11, 'vacina nos 11';
  assert (select vaccine_name from public.vaccination_records where litter_id = l) = 'Vacina dos leitões (7 a 10 dias)', 'nome padrão';
  perform public.whatsapp_extra(c, '{"tipo":"ferro","matriz":"150"}', true);
  perform public.whatsapp_extra(c, '{"tipo":"castracao","matriz":"150"}', true);
  perform public.whatsapp_extra(c, '{"tipo":"medicacao","matriz":"150","alvo":"leitegada","produto":"Remédio X"}', true);
  perform public.whatsapp_extra(c, '{"tipo":"medicacao","matriz":"131","alvo":"matriz","produto":"Remédio Y"}', true);
  assert (select count(*) from public.medication_records where litter_id = l) = 3, 'ferro, castração e remédio nos leitões';
  assert exists (select 1 from public.medication_records where sow_id = (select id from public.sows where ear_tag = '131') and litter_id is null), 'remédio na porca';
  assert (select created_by from public.medication_records where litter_id = l limit 1) = '00000000-0000-0000-0000-0000000000f1', 'como o dono do número';

  -- anotação, tarefa, financeiro
  perform public.whatsapp_extra(c, '{"tipo":"observacao","matriz":"131","texto":"mancando da pata de trás"}', true);
  assert exists (select 1 from public.sow_events where event_type = 'observacao' and notes like 'mancando%'), 'observação';
  perform public.whatsapp_extra(c, jsonb_build_object('tipo','tarefa','titulo','comprar ração','data',current_date + 2), true);
  assert exists (select 1 from public.tasks where title = 'comprar ração' and due_date = current_date + 2), 'tarefa';
  r := public.whatsapp_extra(c, '{"tipo":"financeiro","lancamento":"despesa","valor":1500,"categoria":"Ração","descricao":"ração gestação"}', true);
  assert r like '%1500,00%', r;
  perform public.whatsapp_extra(c, jsonb_build_object('tipo','financeiro','lancamento','receita','valor',12000,'categoria','Venda de leitões','pago',false,'data',current_date + 10), true);
  assert (select status from public.finance_entries where amount = 12000) = 'pendente', 'receita a receber';

  -- baixa de matriz
  perform public.whatsapp_extra(c, '{"tipo":"baixa_matriz","matriz":"160","motivo":"venda","valor":1800}', true);
  assert (select status from public.sows where ear_tag = '160') = 'descartada', 'venda vira descarte com valor';
  assert (select sale_value from public.sow_events where event_type = 'descarte') = 1800, 'valor da venda';
  begin
    perform public.whatsapp_extra(c, '{"tipo":"baixa_matriz","matriz":"160","motivo":"morte"}', false);
    raise exception 'já saiu';
  exception when others then if sqlerrm not like '%já está como%' then raise; end if; end;

  -- perfil consulta não grava
  begin
    perform public.whatsapp_extra('c3200000-0000-0000-0000-000000000002', '{"tipo":"tarefa","titulo":"x"}', true);
    raise exception 'consulta não deveria gravar';
  exception when others then if sqlerrm not like '%não pode gravar%' then raise; end if; end;
end $$;
reset role;

set role authenticated;
do $$ begin
  perform public.whatsapp_extra('c3200000-0000-0000-0000-000000000001', '{"tipo":"tarefa","titulo":"x"}', false);
  raise exception 'authenticated não deveria executar';
exception when insufficient_privilege then null; end $$;
reset role;

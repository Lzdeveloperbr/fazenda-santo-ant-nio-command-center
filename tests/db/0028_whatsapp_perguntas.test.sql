-- Testes da migration 0028: o bot responde perguntas só lendo, para qualquer membro autorizado.
\set ON_ERROR_STOP 1
reset role;
truncate public.sows cascade;
truncate public.tasks cascade;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.sows (id, ear_tag, status) values
  ('b2800000-0000-0000-0000-000000000001', 'P1', 'gestante'), ('b2800000-0000-0000-0000-000000000002', 'P2', 'vazia'), ('b2800000-0000-0000-0000-000000000003', 'P3', 'lactante');
insert into public.breedings (sow_id, breeding_date, cycle_status) values ('b2800000-0000-0000-0000-000000000001', current_date - 110, 'ativo');
insert into public.litters (sow_id, farrowing_date, born_alive, stillborn, born_total) values ('b2800000-0000-0000-0000-000000000003', current_date, 11, 1, 12);
insert into public.vaccination_records (animal_scope, sow_id, target_group, vaccine_name, vaccination_date, next_due_date, animals_planned, animals_vaccinated)
values ('matriz', 'b2800000-0000-0000-0000-000000000002', 'Matriz', 'Parvovirose', current_date - 200, current_date - 10, 1, 1);
insert into public.tasks (title, due_date) values ('Lavar baia 3', current_date - 1);
reset role;

set role service_role;
do $$
declare cons uuid := 'c2600000-0000-0000-0000-000000000002'; r text;
begin
  -- perfil Consulta pode perguntar (não grava)
  update public.whatsapp_contacts set active = true;
  r := public.whatsapp_answer(cons, 'partos_semana');
  assert r like '%P1%' and r like '%em 4 dia(s)%', r;
  r := public.whatsapp_answer(cons, 'vacinas_atrasadas');
  assert r like '%P2 — Parvovirose: atrasada desde%', r;
  r := public.whatsapp_answer(cons, 'resumo_dia');
  assert r like '%Partos: 1 (11 nascidos vivos)%' and r like '%Tarefas pendentes até hoje: 1%', r;
  r := public.whatsapp_answer(cons, 'plantel');
  assert r like '%Plantel ativo*: 3%', r;
  r := public.whatsapp_answer(cons, 'maternidade');
  assert r like '%P3 — 11 leitões%', r;
  r := public.whatsapp_answer(cons, 'tarefas');
  assert r like '%Lavar baia 3 (atrasada%', r;
  update public.whatsapp_contacts set active = false where id = cons;
  begin
    perform public.whatsapp_answer(cons, 'plantel');
    raise exception 'inativo não deveria perguntar';
  exception when others then if sqlerrm not like '%não está autorizado%' then raise; end if; end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$
begin
  perform public.whatsapp_answer('c2600000-0000-0000-0000-000000000002', 'plantel');
  raise exception 'usuário não deveria chamar direto';
exception when insufficient_privilege then null;
end $$;
reset role;

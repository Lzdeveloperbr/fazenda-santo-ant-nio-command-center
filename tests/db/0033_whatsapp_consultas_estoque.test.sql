-- Testes da migration 0033: perguntas e lançamentos de estoque/leitegada pelo WhatsApp.
\set ON_ERROR_STOP 1
reset role;
truncate public.sows cascade;
truncate public.whatsapp_contacts cascade;
truncate public.finance_entries cascade;
truncate public.feed_products cascade;
truncate public.stock_items cascade;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'zap-func@example.test'), ('00000000-0000-0000-0000-0000000000f2', 'zap-cons@example.test') on conflict do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000f1', 'member'), ('00000000-0000-0000-0000-0000000000f2', 'member') on conflict do nothing;
insert into public.user_access (user_id, role, farm_id)
select u, r, (select farm_id from public.user_access where user_id = '00000000-0000-0000-0000-00000000000a')
from (values ('00000000-0000-0000-0000-0000000000f1'::uuid, 'funcionario'), ('00000000-0000-0000-0000-0000000000f2'::uuid, 'consulta')) v(u, r)
on conflict (user_id) do update set role = excluded.role, farm_id = excluded.farm_id, active = true;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.whatsapp_contacts (id, phone, user_id, label) values
  ('c3300000-0000-0000-0000-000000000001', '5544999990301', '00000000-0000-0000-0000-0000000000f1', 'Funcionário'),
  ('c3300000-0000-0000-0000-000000000002', '5544999990302', '00000000-0000-0000-0000-0000000000f2', 'Consulta');
insert into public.sows (ear_tag, status) values ('131', 'vazia'), ('140', 'vazia'), ('150', 'vazia'), ('00482', 'vazia');
insert into public.feed_products (name, phase, bag_weight_kg, stock_kg, minimum_stock_kg) values
  ('Ração Lactação', 'lactação', 40, 400, 500), ('Ração Gestação', 'gestação', 40, 1000, 200);
insert into public.stock_items (name, category, unit, minimum_stock, current_stock) values
  ('Seringa 5 ml', 'seringas', 'unidade', 50, 20), ('Luva de procedimento', 'epi', 'caixa', 1, 3);
insert into public.finance_entries (entry_type, category, description, amount, entry_date, status, paid_at) values
  ('despesa', 'Ração', 'ração lactação', 1200, (now() at time zone 'America/Sao_Paulo')::date, 'pago', (now() at time zone 'America/Sao_Paulo')::date),
  ('receita', 'Venda de leitões', '10 leitões', 3000, (now() at time zone 'America/Sao_Paulo')::date, 'pago', (now() at time zone 'America/Sao_Paulo')::date);
insert into public.finance_entries (entry_type, category, description, amount, entry_date, status, due_date) values
  ('despesa', 'Energia', 'conta de luz', 420, (now() at time zone 'America/Sao_Paulo')::date - 5, 'pendente', (now() at time zone 'America/Sao_Paulo')::date - 2);
reset role;
-- Outra granja: nada dela pode aparecer.
insert into public.feed_products (name, phase, stock_kg, farm_id) select 'Ração Vizinha', 'creche', 999, id from public.farms where name = 'Granja Vizinha';
insert into public.whatsapp_messages (contact_id, phone, direction, kind, body, status, result, farm_id)
select 'c3300000-0000-0000-0000-000000000001', '5544999990301', 'entrada', 'texto', 'porca 140 pariu', 'gravada', '✅ Parto da 140 salvo: 10 vivos', farm_id
  from public.whatsapp_contacts where id = 'c3300000-0000-0000-0000-000000000001';

set role service_role;
do $$
declare
  c uuid := 'c3300000-0000-0000-0000-000000000001'; cons uuid := 'c3300000-0000-0000-0000-000000000002';
  r text; d date := (now() at time zone 'America/Sao_Paulo')::date; l uuid;
begin
  -- Ficha da porca (o perfil Consulta pode perguntar)
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','cobertura','matriz','131','data', d - 30,'modo','inseminacao','reprodutor','7'));
  perform public.whatsapp_extra(c, '{"tipo":"diagnostico","matriz":"131","resultado":"positivo","metodo":"ultrassom"}', true);
  perform public.whatsapp_extra(c, '{"tipo":"observacao","matriz":"131","texto":"mancando da pata de trás"}', true);
  r := public.whatsapp_lookup(cons, 'ficha', '131');
  assert r like '🐷 *Porca 131*%' and r like '%gestante%' and r like '%Coberta em%(30 dias)%' and r like '%Parto previsto%'
     and r like '%Diagnóstico: positivo%(ultrassom)%' and r like '%mancando da pata de trás%', r;
  assert r not like '%Registrado pelo WhatsApp%', r;
  r := public.whatsapp_lookup(c, 'ficha', '482');
  assert r like '🐷 *Porca 00482*%' and r like '%Partos registrados: nenhum%', r;
  begin
    perform public.whatsapp_lookup(c, 'ficha', '999');
    raise exception 'achou porca que não existe';
  exception when others then if sqlerrm not like 'Não achei a porca 999%' then raise; end if; end;

  -- Leitegada: vacina pendente, pesagem, desmame com peso
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','150','data', d - 8,'vivos',12,'natimortos',1));
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','parto','matriz','140','data', d,'vivos',10));
  r := public.whatsapp_lookup(c, 'vacina_leitoes', null);
  assert r like '%150 — 12 leitões, 8 dias 👉 vacinar%' and r like '%vacinei os leitões da 150%' and r not like '%140 —%', r;
  assert public.whatsapp_lookup(c, 'vacina_leitoes', 'hoje') like '%150 —%', 'só o urgente';
  r := public.whatsapp_lancar(c, '{"tipo":"pesagem_leitoes","matriz":"150","peso_total":30}', false);
  assert r = '12 leitões com 8 dias · média de 2,50 kg por leitão (30,0 kg no total).', r;
  perform public.whatsapp_lancar(c, '{"tipo":"pesagem_leitoes","matriz":"150","peso_total":30}', true);
  l := (select li.id from public.litters li join public.sows so on so.id = li.sow_id where so.ear_tag = '150');
  assert (select avg_weight from public.litters where id = l) = 2.5, 'peso médio na leitegada';
  r := public.whatsapp_lookup(c, 'ficha', '150');
  assert r like '%*12 vivos* agora%' and r like '%Feito nos leitões: nada registrado ainda%', r;
  -- Mais que o registrado não passa (menos passa desde a 0036: mortes lançadas no geral).
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"150","quantidade":13,"peso_medio":7}', false);
    raise exception 'aceitou quantidade acima do registrado';
  exception when others then if sqlerrm not like '%tem 12 leitões, e você disse 13%' then raise; end if; end;
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"150","peso_medio":70}', false);
    raise exception 'aceitou peso absurdo';
  exception when others then if sqlerrm not like 'Média de 70,00 kg%' then raise; end if; end;
  r := public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"150","quantidade":12,"peso_total":84}', true);
  assert r = '✅ Desmame da 150: 12 leitões, média de 7,00 kg. A porca voltou para vazia.', r;
  assert (select status from public.litters where id = l) = 'desmamada', 'desmamou';
  assert (select weight_kg from public.litter_events where litter_id = l and event_type = 'desmame') = 7, 'peso do desmame';
  assert (select status from public.sows where ear_tag = '150') = 'vazia', 'porca vazia';
  r := public.whatsapp_lookup(c, 'numeros', null);
  assert r like '%Partos: 1%' and r like '%Nascidos vivos: 10 (média de 10,0 por parto)%'
     and r like '%Desmames: 1 · 12 leitões (média de 12,0) · peso médio 7,0 kg%' and r like '%só com o que está lançado%', r;

  -- Ração e materiais
  r := public.whatsapp_lancar(c, '{"tipo":"racao","movimento":"entrada","produto":"lactação","sacos":10}', false);
  assert r = 'Ração Lactação: 400 kg (10 sacos de 40 kg). Estoque: 400 kg → 800 kg.', r;
  r := public.whatsapp_lancar(c, '{"tipo":"racao","movimento":"entrada","produto":"ração lactacao","sacos":10,"valor":1000}', true);
  assert r = '✅ Entrada de 400 kg de Ração Lactação. Estoque agora: 800 kg.', r;
  assert (select stock_kg from public.feed_products where name = 'Ração Lactação') = 800, 'entrada de ração';
  assert (select unit_cost from public.feed_movements where movement_type = 'entrada' order by created_at desc limit 1) = 2.5, 'custo por kg';
  perform public.whatsapp_lancar(c, '{"tipo":"racao","movimento":"consumo","produto":"gestacao","kg":100}', true);
  assert (select stock_kg from public.feed_products where name = 'Ração Gestação') = 900, 'consumo de ração';
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"racao","movimento":"entrada","produto":"","sacos":1}', false);
    raise exception 'escolheu ração sozinho';
  exception when others then if sqlerrm not like 'Qual ração? Achei: Ração Gestação, Ração Lactação%' then raise; end if; end;
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"racao","movimento":"entrada","produto":"vizinha","sacos":1}', false);
    raise exception 'achou ração de outra granja';
  exception when others then if sqlerrm not like 'Não achei a ração "vizinha"%' then raise; end if; end;
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"racao","movimento":"consumo","produto":"gestação","kg":5000}', false);
    raise exception 'consumo maior que o estoque';
  exception when others then if sqlerrm not like '%tem só 900 kg%' then raise; end if; end;
  r := public.whatsapp_lancar(c, '{"tipo":"estoque","movimento":"entrada","item":"seringa","quantidade":100,"unidade":"caixas"}', false);
  assert r = 'Seringa 5 ml: 100 unidade. Saldo: 20 → 120 unidade. Atenção: este item é contado em "unidade".', r;
  perform public.whatsapp_lancar(c, '{"tipo":"estoque","movimento":"saida","item":"luvas","quantidade":1}', true);
  assert (select current_stock from public.stock_items where name = 'Luva de procedimento') = 2, 'saída de material';
  assert (select responsible from public.stock_movements order by created_at desc limit 1) = 'Funcionário', 'quem lançou';
  begin
    perform public.whatsapp_lancar(c, '{"tipo":"estoque","movimento":"entrada","item":"parafuso","quantidade":1}', false);
    raise exception 'achou item que não existe';
  exception when others then if sqlerrm not like 'Não achei "parafuso" no estoque de materiais. Itens cadastrados:%' then raise; end if; end;

  -- Estoque, financeiro e contas
  r := public.whatsapp_lookup(c, 'estoque', null);
  assert r like '%Ração Lactação: 800 kg (≈ 20 sacos)%' and r like '%Seringa 5 ml: 20 unidade ⚠️ abaixo do mínimo%'
     and r not like '%Luva%' and r not like '%Vizinha%', r;
  r := public.whatsapp_lookup(c, 'estoque', 'alertas');
  assert r like '%Seringa%' and r not like '%Ração%', r;
  r := public.whatsapp_lookup(c, 'estoque', 'quanto tem de ração de gestação');
  assert r like '%Ração Gestação: 900 kg%' and r not like '%Lactação%', r;
  r := public.whatsapp_lookup(c, 'estoque', 'parafuso');
  assert r like '📦 Não achei "parafuso"%', r;
  r := public.whatsapp_lookup(c, 'financeiro', null);
  assert r like '%Entrou: R$ 3.000,00%' and r like '%Saiu: R$ 1.200,00%' and r like '%Saldo: *R$ 1.800,00*%'
     and r like '%Ração: R$ 1.200,00%' and r like '%Vencidas: 1 (R$ 420,00)%', r;
  r := public.whatsapp_lookup(c, 'contas', null);
  assert r like '%conta de luz · R$ 420,00 ⚠️ vencida%', r;
  assert public.whatsapp_lookup(c, 'contas', 'hoje') like '%conta de luz%', 'conta vencida é urgente';

  -- Reprodução
  perform public.whatsapp_apply(c, jsonb_build_object('tipo','cobertura','matriz','00482','data', d - 20,'modo','inseminacao'));
  r := public.whatsapp_lookup(c, 'reproducao', null);
  assert r like '%Observar retorno ao cio%00482 (20 d)%' and r like '%Vazias, para cobrir* (1): 150 (desmamou há 0 d)%', r;

  -- O que foi lançado hoje
  r := public.whatsapp_lookup(c, 'lancei', null);
  assert r like '%(1):%Parto da 140 salvo: 10 vivos%' and r not like '%✅%', r;
  assert public.whatsapp_lookup(cons, 'lancei', null) = '📒 Nada lançado pelo WhatsApp hoje.', 'só os do próprio número';
  begin
    perform public.whatsapp_lookup(c, 'lancei', 'granja');
    raise exception 'funcionário viu os lançamentos de todos';
  exception when others then if sqlerrm not like 'Só administrador ou gerente%' then raise; end if; end;

  -- Desmame só com a quantidade (sem peso)
  r := public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"140","quantidade":10}', false);
  assert r = '10 leitões com 0 dias.', r;
  r := public.whatsapp_lancar(c, '{"tipo":"desmame","matriz":"140","quantidade":10}', true);
  assert r = '✅ Desmame da 140: 10 leitões. A porca voltou para vazia.', r;
  assert (select status from public.sows where ear_tag = '140') = 'vazia', 'porca 140 vazia';

  -- Consulta pergunta, mas não grava
  begin
    perform public.whatsapp_lancar(cons, '{"tipo":"estoque","movimento":"saida","item":"luva","quantidade":1}', true);
    raise exception 'perfil consulta gravou';
  exception when others then if sqlerrm not like 'Seu perfil não pode gravar%' then raise; end if; end;
end $$;
reset role;

-- Só o service_role (a edge function) chama as funções novas.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
do $$
begin
  begin
    perform public.whatsapp_lookup('c3300000-0000-0000-0000-000000000001', 'estoque', null);
    raise exception 'authenticated chamou whatsapp_lookup';
  exception when insufficient_privilege then null; end;
  begin
    perform public.whatsapp_lancar('c3300000-0000-0000-0000-000000000001', '{"tipo":"estoque"}', false);
    raise exception 'authenticated chamou whatsapp_lancar';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- SUPERADA EM 09/12/2026, NÃO APLICAR: ver docs/REVISAO_MIGRACAO_0036.md.
-- REVISADO, NÃO APLICADO. Depende de 0032–0035 revisadas e aplicadas.
-- Mortes de leitões lançadas no geral, sem escolher a porca.
--
-- 1. Tabela nova piglet_deaths: dia, quantidade, motivo e observação, por granja. Ela não mexe nos
--    números de cada leitegada; a conta certa de cada porca fica no desmame.
-- 2. O desmame passa a aceitar o número real de leitões que saíram (até o total registrado na
--    leitegada). A diferença fica como perda daquela leitegada. Mais do que o registrado continua
--    proibido.
-- 3. Bot do WhatsApp: "morreram 2 leitões" (sem porca) grava no geral, o desmame aceita o número
--    dito e os resumos de mortes somam o geral.
--
-- Nenhuma tabela existente é alterada e nenhum dado é apagado. As funções copiadas abaixo são as das
-- migrations 0009, 0023, 0026, 0028 e 0033, só com as mudanças descritas nos comentários.

-- 1) Mortes no geral ------------------------------------------------------------------------------
create table if not exists public.piglet_deaths (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null default public.default_farm_id() references public.farms(id) on delete restrict,
  death_date date not null default current_date,
  quantity int not null check (quantity between 1 and 200),
  -- Motivo observado pela equipe (não é diagnóstico).
  cause text check (cause is null or char_length(cause) between 1 and 80),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
revoke all on table public.piglet_deaths from public, anon;
grant select, insert, update, delete on table public.piglet_deaths to authenticated;
grant all on table public.piglet_deaths to service_role;

create index if not exists piglet_deaths_farm_date_idx on public.piglet_deaths (farm_id, death_date desc);

-- Data não pode ser no futuro; granja, autor e hora do lançamento não mudam.
create or replace function public.guard_piglet_death()
returns trigger language plpgsql set search_path = public
as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  new.cause := nullif(btrim(new.cause), '');
  new.notes := nullif(btrim(new.notes), '');
  if new.death_date > current_date then raise exception 'A data da morte não pode ser no futuro.'; end if;
  if new.death_date < date '2000-01-01' then raise exception 'Data da morte inválida.'; end if;
  if tg_op = 'UPDATE' and (new.farm_id is distinct from old.farm_id or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at) then
    raise exception 'Granja, autor e hora do lançamento não mudam.';
  end if;
  return new;
end $$;
drop trigger if exists guard_piglet_death on public.piglet_deaths;
create trigger guard_piglet_death before insert or update on public.piglet_deaths
  for each row execute function public.guard_piglet_death();

-- Mesmas regras das outras tabelas da granja: membros leem e gravam; perfil Consulta não grava;
-- apagar só administrador ou gerente; tudo fica no histórico de alterações.
alter table public.piglet_deaths enable row level security;
drop policy if exists "granja isolada" on public.piglet_deaths;
create policy "granja isolada" on public.piglet_deaths as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()));
drop policy if exists "members all" on public.piglet_deaths;
create policy "members all" on public.piglet_deaths for all to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists "perfil insere" on public.piglet_deaths;
create policy "perfil insere" on public.piglet_deaths as restrictive for insert to authenticated
  with check (public.can_write());
drop policy if exists "perfil altera" on public.piglet_deaths;
create policy "perfil altera" on public.piglet_deaths as restrictive for update to authenticated
  using (public.can_write()) with check (public.can_write());
drop policy if exists "perfil exclui" on public.piglet_deaths;
create policy "perfil exclui" on public.piglet_deaths as restrictive for delete to authenticated
  using (public.can_delete());
drop trigger if exists audit_log on public.piglet_deaths;
create trigger audit_log after insert or update or delete on public.piglet_deaths
  for each row execute function public.write_audit_log();

-- 2) Desmame com o número real ----------------------------------------------------------------
-- Igual à 0009, sem a regra "o desmame precisa registrar todos os leitões vivos".
CREATE OR REPLACE FUNCTION public.validate_litter_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_live integer;
BEGIN
  IF NEW.event_type IN ('morte','transferencia_entrada','transferencia_saida','desmame') AND NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'Informe uma quantidade de leitões maior que zero.';
  END IF;

  IF NEW.event_type IN ('morte','transferencia_saida','desmame') THEN
    SELECT born_alive - deaths + transfers_in - transfers_out
      INTO current_live
      FROM public.litters
      WHERE id = NEW.litter_id
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Leitegada não encontrada.';
    END IF;
    IF NEW.quantity > current_live THEN
      RAISE EXCEPTION 'A quantidade informada ultrapassa os % leitões vivos da leitegada.', current_live;
    END IF;
  END IF;

  IF NEW.event_type = 'pesagem' AND (NEW.value IS NULL OR NEW.value <= 0) THEN
    RAISE EXCEPTION 'Informe um peso médio maior que zero.';
  END IF;

  RETURN NEW;
END;
$$;

-- Igual à 0023, com o número de desmamados opcional (p_weaned). Sem ele, vale o registrado.
-- Mantém a assinatura antiga; wrapper abaixo delega ao novo desmame.
create or replace function public.flow_register_weaning(
  p_litter_id uuid, p_date date, p_males int, p_females int, p_avg_weight numeric,
  p_piglet_weights jsonb, p_destination text, p_dest_pen uuid, p_responsible text, p_notes text,
  p_weaned int
) returns jsonb language plpgsql security invoker set search_path = public
as $$
declare l record; live int; weaned int; w jsonb; tag text; avg_w numeric := p_avg_weight; individual numeric[];
begin
  select li.*, so.ear_tag into l from public.litters li join public.sows so on so.id = li.sow_id where li.id = p_litter_id;
  if not found then raise exception 'Leitegada não encontrada.'; end if;
  if l.status <> 'maternidade' then raise exception 'A leitegada não está em maternidade.'; end if;
  if p_date is null or p_date < l.farrowing_date or p_date > current_date then raise exception 'Data de desmame inválida.'; end if;
  live := l.born_alive - l.deaths + l.transfers_in - l.transfers_out;
  if live <= 0 then raise exception 'A leitegada não tem leitões vivos registrados.'; end if;
  -- Número real que saiu (mortes lançadas no geral não saem da conta da porca); sem número, vai o registrado.
  weaned := coalesce(p_weaned, live);
  if weaned < 1 or weaned > live then raise exception 'Leitões desmamados (%) devem ficar entre 1 e os % registrados na leitegada.', weaned, live; end if;
  if coalesce(p_males, 0) + coalesce(p_females, 0) > weaned then raise exception 'Machos + fêmeas (%) passam dos % leitões desmamados.', coalesce(p_males, 0) + coalesce(p_females, 0), weaned; end if;
  tag := l.ear_tag;

  for w in select * from jsonb_array_elements(coalesce(p_piglet_weights, '[]'::jsonb)) loop
    if (w ->> 'weight')::numeric is null or (w ->> 'weight')::numeric <= 0 or (w ->> 'weight')::numeric >= 60 then raise exception 'Peso individual inválido.'; end if;
    update public.piglet_identifications set weaning_weight_kg = (w ->> 'weight')::numeric
      where id = (w ->> 'piglet_id')::uuid and litter_id = p_litter_id;
    if not found then raise exception 'Leitão % não pertence a esta leitegada.', w ->> 'piglet_id'; end if;
    individual := array_append(individual, (w ->> 'weight')::numeric);
  end loop;
  if avg_w is null and individual is not null then
    select round(avg(x), 2) into avg_w from unnest(individual) x;
  end if;
  if avg_w is not null and (avg_w <= 0 or avg_w >= 60) then raise exception 'Peso médio inválido.'; end if;

  insert into public.litter_events (litter_id, event_type, quantity, event_date, males, females, weight_kg, destination, destination_pen_id, responsible, note)
  values (p_litter_id, 'desmame', weaned, p_date, p_males, p_females, avg_w, nullif(trim(p_destination), ''), p_dest_pen, nullif(trim(p_responsible), ''), nullif(trim(p_notes), ''));
  update public.sows set status = 'vazia' where id = l.sow_id and status = 'lactante';
  update public.tasks set status = 'concluida' where litter_id = p_litter_id and status <> 'concluida' and title like 'Desmame previsto%';
  return jsonb_build_object('weaned', weaned, 'registered', live, 'avg_weight', avg_w, 'age_days', p_date - l.farrowing_date);
end $$;
revoke all on function public.flow_register_weaning(uuid, date, int, int, numeric, jsonb, text, uuid, text, text, int) from public, anon;
grant execute on function public.flow_register_weaning(uuid, date, int, int, numeric, jsonb, text, uuid, text, text, int) to authenticated;

-- 3) Bot do WhatsApp -----------------------------------------------------------------------------
-- Igual à 0026; no desmame mostra o registro da porca e como mandar o número certo.
create or replace function public.whatsapp_check(p_contact uuid, p_action jsonb)
returns text language plpgsql security definer set search_path = public
as $$
declare c public.whatsapp_contacts; v_tipo text := p_action->>'tipo'; v_sow uuid; v_lit uuid; v_live int; v_tag text; v_missing text[] := '{}'; v_note text := '';
begin
  c := public.whatsapp_act_as(p_contact);
  if v_tipo = 'vacina' then
    if (p_action->'matrizes'->>0) = 'TODAS' then
      return format('Vai registrar em %s matriz(es) ativa(s).', (select count(*) from public.sows where farm_id = c.farm_id and archived_at is null and status in ('vazia','coberta','gestante','lactante')));
    end if;
    for v_tag in select jsonb_array_elements_text(p_action->'matrizes') loop
      if public.whatsapp_find_sow(c.farm_id, v_tag) is null then v_missing := v_missing || v_tag; end if;
    end loop;
    if array_length(v_missing, 1) > 0 then raise exception 'Não achei a(s) porca(s) %.', array_to_string(v_missing, ', '); end if;
    return '';
  end if;
  v_sow := public.whatsapp_find_sow(c.farm_id, p_action->>'matriz');
  if v_tipo = 'nova_matriz' then
    if v_sow is not null then raise exception 'A porca % já está cadastrada.', p_action->>'matriz'; end if;
    return '';
  end if;
  if v_sow is null then
    if v_tipo = 'parto' then return format('A porca %s ainda não está cadastrada: vou cadastrar junto.', p_action->>'matriz'); end if;
    raise exception 'Não achei a porca % no sistema.', p_action->>'matriz';
  end if;
  select ear_tag into v_tag from public.sows where id = v_sow;
  if upper(v_tag) <> upper(p_action->>'matriz') then v_note := format('Porca encontrada: %s.', v_tag); end if;
  if v_tipo in ('morte', 'desmame') then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    select born_alive - deaths + transfers_in - transfers_out into v_live from public.litters where id = v_lit;
    if v_tipo = 'morte' and (p_action->>'quantidade')::int > v_live then raise exception 'A leitegada da % tem só % leitão(ões) vivo(s).', v_tag, v_live; end if;
    v_note := trim(v_note || case when v_tipo = 'desmame'
      then format(' No registro da porca: %s leitões. Se saíram menos, responda com o número certo%s.', v_live,
        case when v_live > 1 then format(' (ex.: *foram %s*)', v_live - 1) else '' end)
      else format(' Leitões vivos agora: %s.', v_live) end);
  end if;
  return v_note;
end $$;

-- Bot do WhatsApp: "morreram 2 leitões" sem dizer a porca. Confere e grava em piglet_deaths.
create or replace function public.whatsapp_morte_geral(p_contact uuid, p_action jsonb, p_apply boolean)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_date date := coalesce(nullif(p_action->>'data', '')::date, (now() at time zone 'America/Sao_Paulo')::date);
  v_qty numeric := nullif(p_action->>'quantidade', '')::numeric;
  v_cause text := left(nullif(btrim(coalesce(p_action->>'causa', '')), ''), 80);
  v_day int;
begin
  c := public.whatsapp_act_as(p_contact);
  if v_qty is null or v_qty < 1 or v_qty > 40 or v_qty <> trunc(v_qty) then raise exception 'Quantidade de mortes inválida.'; end if;
  if v_date > v_today then raise exception 'A data não pode ser no futuro.'; end if;
  select coalesce(sum(quantity), 0) into v_day from public.piglet_deaths where farm_id = c.farm_id and death_date = v_date;
  if not p_apply then
    -- Aviso para não lançar duas vezes a mesma morte (ex.: duas pessoas avisando).
    return case when v_day > 0 then format('Já tem %s morte(s) lançada(s) no geral nesse dia.', v_day) else '' end;
  end if;
  insert into public.piglet_deaths (farm_id, death_date, quantity, cause, notes)
  values (c.farm_id, v_date, v_qty::int, v_cause, 'Registrado pelo WhatsApp');
  return format('✅ %s morte(s) de leitão lançada(s) no geral em %s%s. Total do dia: %s.', v_qty::int, to_char(v_date, 'DD/MM'),
    coalesce(' (' || v_cause || ')', ''), v_day + v_qty::int);
end $$;

revoke all on function public.whatsapp_morte_geral(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.whatsapp_morte_geral(uuid, jsonb, boolean) to service_role;

-- Igual à 0028; resumo do dia e maternidade contam as mortes do geral.
create or replace function public.whatsapp_answer(p_contact uuid, p_topic text)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; f uuid; t date := current_date; out text := ''; r record; n int := 0; v_alive int := 0; v_geral int := 0;
  active_status text[] := array['vazia','coberta','gestante','lactante'];
begin
  c := public.whatsapp_act_as_reader(p_contact); f := c.farm_id;

  if p_topic = 'partos_semana' then
    for r in
      select s.ear_tag, b.expected_farrowing d from public.breedings b join public.sows s on s.id = b.sow_id
       where s.farm_id = f and s.archived_at is null and b.cycle_status = 'ativo'
         and b.expected_farrowing between t - 7 and t + 7
       order by b.expected_farrowing, s.ear_tag limit 30
    loop
      n := n + 1;
      out := out || format(E'\n• %s — %s %s', r.ear_tag, to_char(r.d, 'DD/MM'),
        case when r.d < t then format('(passou %s dia(s), conferir)', t - r.d) when r.d = t then '(hoje)' else format('(em %s dia(s))', r.d - t) end);
    end loop;
    return case when n = 0 then '🐖 Nenhum parto previsto para os próximos 7 dias (nem atrasado na última semana).'
      else format('🐖 *Partos previstos* (estimativa pela cobertura), %s porca(s):%s', n, out) end;
  end if;

  if p_topic = 'vacinas_atrasadas' then
    for r in
      select s.ear_tag, v.vaccine_name, v.next_due_date d from (
        select distinct on (vr.sow_id, lower(trim(vr.vaccine_name))) vr.sow_id, vr.vaccine_name, vr.next_due_date
          from public.vaccination_records vr where vr.animal_scope = 'matriz' and vr.sow_id is not null
         order by vr.sow_id, lower(trim(vr.vaccine_name)), vr.vaccination_date desc) v
      join public.sows s on s.id = v.sow_id
      where s.farm_id = f and s.archived_at is null and s.status = any(active_status) and v.next_due_date is not null and v.next_due_date < t + 7
      order by v.next_due_date, s.ear_tag limit 30
    loop
      n := n + 1;
      out := out || format(E'\n• %s — %s: %s', r.ear_tag, r.vaccine_name,
        case when r.d < t then format('atrasada desde %s', to_char(r.d, 'DD/MM')) else format('vence %s', to_char(r.d, 'DD/MM')) end);
    end loop;
    return case when n = 0 then '💉 Nenhuma vacina atrasada ou vencendo em 7 dias, pela próxima dose anotada. O mapa completo (com protocolos) está em Mapa de vacinação.'
      else format(E'💉 *Vacinas atrasadas ou vencendo em 7 dias* (pela próxima dose anotada):%s\n\nVeja o mapa completo em Mapa de vacinação.', out) end;
  end if;

  if p_topic = 'resumo_dia' then
    select count(*), coalesce(sum(born_alive), 0) into n, v_alive from public.litters where farm_id = f and farrowing_date = t;
    out := format(E'📋 *Resumo de hoje* (%s)\n• Partos: %s (%s nascidos vivos)', to_char(t, 'DD/MM/YYYY'), n, v_alive);
    select coalesce(sum(e.quantity), 0) into n from public.litter_events e join public.litters l on l.id = e.litter_id where l.farm_id = f and e.event_type = 'morte' and e.event_date = t;
    select coalesce(sum(quantity), 0) into v_geral from public.piglet_deaths where farm_id = f and death_date = t;
    out := out || format(E'\n• Mortes de leitões: %s', n + v_geral);
    select count(*) into n from public.breedings b join public.sows s on s.id = b.sow_id where s.farm_id = f and b.breeding_date = t;
    out := out || format(E'\n• Coberturas: %s', n);
    select count(*) into n from public.litters where farm_id = f and weaning_date = t;
    out := out || format(E'\n• Desmames: %s', n);
    select count(*) into n from public.tasks where farm_id = f and status not in ('concluida', 'cancelada') and due_date <= t;
    out := out || format(E'\n• Tarefas pendentes até hoje: %s', n);
    return out;
  end if;

  if p_topic = 'plantel' then
    for r in select status, count(*) q from public.sows where farm_id = f and archived_at is null and status = any(active_status) group by status order by status loop
      n := n + r.q; out := out || format(E'\n• %s: %s', initcap(r.status), r.q);
    end loop;
    return format('🐷 *Plantel ativo*: %s matriz(es)%s', n, out);
  end if;

  if p_topic = 'maternidade' then
    for r in
      select s.ear_tag, l.farrowing_date d, l.born_alive - l.deaths + l.transfers_in - l.transfers_out vivos
        from public.litters l join public.sows s on s.id = l.sow_id
       where l.farm_id = f and l.status = 'maternidade' order by l.farrowing_date limit 20
    loop
      n := n + 1;
      out := out || format(E'\n• %s — %s leitões, %s dia(s)', r.ear_tag, r.vivos, t - r.d);
    end loop;
    -- Mortes lançadas no geral não saem da conta de cada porca: avisa para não confundir.
    select coalesce(sum(quantity), 0) into v_geral from public.piglet_deaths where farm_id = f and death_date > t - 7;
    return case when n = 0 then '🍼 Nenhuma leitegada na maternidade agora.'
      else format('🍼 *Maternidade*: %s leitegada(s), %s leitões %s:%s%s', n,
        (select coalesce(sum(born_alive - deaths + transfers_in - transfers_out), 0) from public.litters where farm_id = f and status = 'maternidade'),
        case when v_geral > 0 then 'pelo registro de cada porca' else 'vivos' end, out,
        case when v_geral > 0 then format(E'\n\n✝️ Mortes lançadas no geral nos últimos 7 dias: %s. Elas não saem da conta de cada porca; o número certo de cada uma fica no desmame.', v_geral) else '' end) end;
  end if;

  if p_topic = 'tarefas' then
    for r in select title, due_date d from public.tasks where farm_id = f and status not in ('concluida', 'cancelada') and due_date <= t + 1 order by due_date nulls last limit 15 loop
      n := n + 1;
      out := out || format(E'\n• %s%s', r.title, case when r.d < t then format(' (atrasada desde %s)', to_char(r.d, 'DD/MM')) when r.d = t then ' (hoje)' else ' (amanhã)' end);
    end loop;
    return case when n = 0 then '✅ Nenhuma tarefa atrasada, para hoje ou amanhã.' else format('📝 *Tarefas*:%s', out) end;
  end if;

  raise exception 'Não sei responder essa pergunta ainda.';
end $$;

-- Igual à 0033; "números do período" somam as mortes do geral.
create or replace function public.whatsapp_lookup(p_contact uuid, p_topic text, p_arg text default null)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; f uuid;
  t date := (now() at time zone 'America/Sao_Paulo')::date;
  out text := ''; part text := ''; r record; s record; b record; d record; l record;
  n int := 0; k int := 0; k2 int := 0; k3 int := 0; k4 int := 0;
  v_sow uuid; v_lit uuid; v_txt text; v_last date; v_from date; v_to date; v_label text; v_words text[];
  a numeric; x numeric; y numeric; z numeric;
  hs int; he int; dd int;
begin
  c := public.whatsapp_act_as_reader(p_contact); f := c.farm_id;

  if p_topic in ('financeiro', 'numeros') then
    if p_arg = 'mes_passado' then
      v_from := (date_trunc('month', t) - interval '1 month')::date; v_to := date_trunc('month', t)::date - 1;
      v_label := 'mês passado (' || to_char(v_from, 'MM/YYYY') || ')';
    elsif p_arg = 'semana' then v_from := t - 6; v_to := t; v_label := 'últimos 7 dias';
    elsif p_arg = 'ano' then v_from := date_trunc('year', t)::date; v_to := t; v_label := 'ano de ' || to_char(t, 'YYYY');
    else v_from := date_trunc('month', t)::date; v_to := t; v_label := 'este mês (' || to_char(t, 'MM/YYYY') || ')';
    end if;
  end if;

  -- Ficha da porca ----------------------------------------------------------------------
  if p_topic = 'ficha' then
    if nullif(trim(coalesce(p_arg, '')), '') is null then raise exception 'Faltou o número da porca (ex.: ficha da 131).'; end if;
    v_sow := public.whatsapp_find_sow(f, p_arg);
    if v_sow is null then raise exception 'Não achei a porca % no sistema.', upper(trim(p_arg)); end if;
    select so.*, pe.code pen_code into s from public.sows so left join public.farm_pens pe on pe.id = so.pen_id where so.id = v_sow;
    out := format('🐷 *Porca %s*%s', s.ear_tag, coalesce(' — ' || nullif(trim(s.name), ''), ''));
    out := out || format(E'\n• Situação: *%s*%s%s%s', coalesce(s.status, 'sem status'),
      case s.category when 'leitoa' then ', leitoa' when 'em_preparacao' then ', leitoa em preparação' else '' end,
      coalesce(', baia ' || s.pen_code, ''),
      case when s.birth_date is not null then format(', %s meses de idade', (extract(year from age(t, s.birth_date)) * 12 + extract(month from age(t, s.birth_date)))::int) else '' end);
    if s.condition is not null then out := out || format(E'\n• Saúde: %s', replace(s.condition, '_', ' ')); end if;

    select br.*, coalesce(nullif(trim(br.boar), ''), bo.code, bo.name) boar_label into b
      from public.breedings br left join public.boars bo on bo.id = br.boar_id
     where br.sow_id = v_sow and br.cycle_status = 'ativo' order by br.breeding_date desc limit 1;
    if found then
      out := out || format(E'\n• Coberta em %s (%s dias)%s%s', to_char(b.breeding_date, 'DD/MM'), t - b.breeding_date,
        coalesce(' com ' || b.boar_label, ''), case when b.breeding_type = 'inseminacao' then ', inseminação' else '' end);
      if b.expected_farrowing is not null then
        out := out || format(E'\n• Parto previsto: %s (%s)', to_char(b.expected_farrowing, 'DD/MM/YYYY'),
          case when b.expected_farrowing < t then format('passou %s dia(s)', t - b.expected_farrowing)
               when b.expected_farrowing = t then 'hoje' else format('faltam %s dia(s)', b.expected_farrowing - t) end);
      end if;
      select pd.result, pd.diagnosis_date, pd.method into d from public.pregnancy_diagnoses pd
       where pd.breeding_id = b.id order by pd.diagnosis_date desc, pd.created_at desc limit 1;
      out := out || case when found then format(E'\n• Diagnóstico: %s em %s%s', d.result, to_char(d.diagnosis_date, 'DD/MM'),
                                                  case when d.method = 'ultrassom' then ' (ultrassom)' else '' end)
                         else E'\n• Diagnóstico de prenhez: ainda não registrado' end;
    end if;

    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is not null then
      select * into l from public.litters where id = v_lit;
      out := out || format(E'\n• Leitegada: nasceu %s (%s dias), *%s vivos* agora (%s nascidos vivos, %s morte(s)%s)',
        to_char(l.farrowing_date, 'DD/MM'), t - l.farrowing_date, l.born_alive - l.deaths + l.transfers_in - l.transfers_out,
        l.born_alive, l.deaths,
        case when l.transfers_in + l.transfers_out > 0 then format(', %s recebido(s), %s doado(s)', l.transfers_in, l.transfers_out) else '' end);
      select string_agg(x2, ', ' order by x2) into v_txt from (
        select case when public.whatsapp_plain(product_name) like '%ferro%' then 'ferro'
                    when public.whatsapp_plain(product_name) like '%castra%' then 'castração'
                    else product_name end x2
          from public.medication_records where litter_id = v_lit
        union
        select vaccine_name from public.vaccination_records where litter_id = v_lit) q;
      out := out || format(E'\n• Feito nos leitões: %s', coalesce(v_txt, 'nada registrado ainda'));
    end if;

    select count(*), avg(born_alive), avg(coalesce(stillborn, 0) + coalesce(mummified, 0)), max(farrowing_date),
           count(*) filter (where weaning_date is not null), avg(weaned) filter (where weaning_date is not null and weaned is not null)
      into k, a, x, v_last, k2, y
      from public.litters where sow_id = v_sow;
    if k > 0 then
      out := out || format(E'\n• Partos registrados: %s · média de %s nascidos vivos e %s natimortos/mumificados · último em %s',
        k, public.whatsapp_fmt(a, 1), public.whatsapp_fmt(x, 1), to_char(v_last, 'DD/MM/YYYY'));
      if k2 > 0 and y is not null then out := out || format(E'\n• Desmames: %s · média de %s leitões desmamados', k2, public.whatsapp_fmt(y, 1)); end if;
    else
      out := out || E'\n• Partos registrados: nenhum';
    end if;

    select weight_kg, weighed_on into x, v_last from public.sow_weighings where sow_id = v_sow order by weighed_on desc limit 1;
    if x is null and s.weight_kg is not null then x := s.weight_kg; v_last := s.weight_date; end if;
    if x is not null then out := out || format(E'\n• Peso: %s kg em %s', public.whatsapp_fmt(x, 1), to_char(v_last, 'DD/MM/YYYY')); end if;

    select string_agg(format('%s (%s)', vaccine_name, to_char(vaccination_date, 'DD/MM/YY')), ', ') into v_txt from (
      select * from (
        select distinct on (lower(trim(vaccine_name))) vaccine_name, vaccination_date from public.vaccination_records
         where sow_id = v_sow and animal_scope = 'matriz' order by lower(trim(vaccine_name)), vaccination_date desc) q1
      order by vaccination_date desc limit 4) q;
    if v_txt is not null then out := out || format(E'\n• Vacinas: %s', v_txt); end if;

    for r in select event_date, regexp_replace(coalesce(notes, ''), '\s*·?\s*Registrado pelo WhatsApp.*$', '') txt
               from public.sow_events where sow_id = v_sow and event_type = 'observacao'
              order by event_date desc, created_at desc limit 3 loop
      if r.txt <> '' then out := out || format(E'\n• Anotação de %s: %s', to_char(r.event_date, 'DD/MM'), left(r.txt, 120)); end if;
    end loop;
    for r in select title, due_date from public.tasks where sow_id = v_sow and status not in ('concluida', 'cancelada')
              order by due_date nulls last limit 3 loop
      out := out || format(E'\n• Tarefa: %s%s', r.title, coalesce(' (' || to_char(r.due_date, 'DD/MM') || ')', ''));
    end loop;
    return out;
  end if;

  -- Financeiro do período ---------------------------------------------------------------
  if p_topic = 'financeiro' then
    select coalesce(sum(amount) filter (where entry_type = 'receita'), 0), coalesce(sum(amount) filter (where entry_type = 'despesa'), 0)
      into a, x from public.finance_entries
     where farm_id = f and status = 'pago' and coalesce(paid_at, entry_date) between v_from and v_to;
    out := format(E'💰 *Financeiro — %s*\n• Entrou: %s\n• Saiu: %s\n• Saldo: *%s*', v_label,
      public.whatsapp_brl(a), public.whatsapp_brl(x), public.whatsapp_brl(a - x));
    for r in select category, sum(amount) tot from public.finance_entries
              where farm_id = f and status = 'pago' and entry_type = 'despesa' and coalesce(paid_at, entry_date) between v_from and v_to
              group by category order by tot desc limit 5 loop
      if n = 0 then out := out || E'\n\n*Maiores gastos:*'; end if;
      n := n + 1;
      out := out || format(E'\n• %s: %s', r.category, public.whatsapp_brl(r.tot));
    end loop;
    select count(*), coalesce(sum(amount), 0) into k, y from public.finance_entries
     where farm_id = f and status = 'pendente' and entry_type = 'despesa' and coalesce(due_date, entry_date) < t;
    select count(*), coalesce(sum(amount), 0) into k2, z from public.finance_entries
     where farm_id = f and status = 'pendente' and entry_type = 'despesa' and coalesce(due_date, entry_date) between t and t + 7;
    if k + k2 > 0 then
      out := out || E'\n\n*Contas a pagar:*'
        || case when k > 0 then format(E'\n• ⚠️ Vencidas: %s (%s)', k, public.whatsapp_brl(y)) else '' end
        || case when k2 > 0 then format(E'\n• Próximos 7 dias: %s (%s)', k2, public.whatsapp_brl(z)) else '' end;
    end if;
    select count(*), coalesce(sum(amount), 0) into k3, y from public.finance_entries where farm_id = f and status = 'pendente' and entry_type = 'receita';
    if k3 > 0 then out := out || format(E'\n• A receber: %s (%s)', k3, public.whatsapp_brl(y)); end if;
    return out || E'\n\n_Só o que está lançado no financeiro do app._';
  end if;

  -- Contas pendentes --------------------------------------------------------------------
  if p_topic = 'contas' then
    for r in select entry_type, coalesce(nullif(trim(description), ''), category) descr, amount, coalesce(due_date, entry_date) due
               from public.finance_entries
              where farm_id = f and status = 'pendente' and (p_arg is distinct from 'hoje' or coalesce(due_date, entry_date) <= t + 3)
              order by coalesce(due_date, entry_date), amount desc limit 20 loop
      n := n + 1;
      out := out || format(E'\n• %s %s — %s · %s%s', case r.entry_type when 'receita' then '💰' else '💸' end, to_char(r.due, 'DD/MM'),
        left(r.descr, 60), public.whatsapp_brl(r.amount),
        case when r.due < t then ' ⚠️ vencida' when r.due = t then ' (hoje)' else '' end);
    end loop;
    if n = 0 then return case when p_arg = 'hoje' then '' else '✅ Nenhuma conta pendente no financeiro.' end; end if;
    return format(E'🧾 *Contas pendentes*%s (💸 pagar · 💰 receber):%s', case when p_arg = 'hoje' then ' até daqui a 3 dias' else '' end, out);
  end if;

  -- Estoque -----------------------------------------------------------------------------
  if p_topic = 'estoque' then
    v_words := case when p_arg is null or p_arg = 'alertas' then '{}'::text[] else public.whatsapp_words(p_arg, array['racao', 'racoes',
      'estoque', 'tem', 'quanto', 'quantos', 'quantas', 'ainda', 'de', 'da', 'do', 'das', 'dos', 'no', 'na', 'o', 'a', 'os', 'as']) end;
    for r in select name, stock_kg, minimum_stock_kg, bag_weight_kg from public.feed_products fp
              where farm_id = f
                and case when cardinality(v_words) > 0 then public.whatsapp_matches(fp.name || ' ' || coalesce(fp.phase, ''), v_words)
                         when p_arg = 'alertas' then fp.minimum_stock_kg > 0 and fp.stock_kg <= fp.minimum_stock_kg
                         else true end
              order by name limit 20 loop
      k := k + 1;
      part := part || format(E'\n• %s: %s kg%s%s', r.name, public.whatsapp_fmt(r.stock_kg, 0),
        case when r.bag_weight_kg > 0 then format(' (≈ %s sacos)', public.whatsapp_fmt(floor(r.stock_kg / r.bag_weight_kg), 0)) else '' end,
        case when r.minimum_stock_kg > 0 and r.stock_kg <= r.minimum_stock_kg then ' ⚠️ abaixo do mínimo' else '' end);
    end loop;
    if k > 0 then out := out || E'\n*Ração:*' || part; end if;
    part := '';
    for r in select name, unit, current_stock, minimum_stock from public.stock_items si
              where farm_id = f and active
                and case when cardinality(v_words) > 0 then public.whatsapp_matches(si.name, v_words)
                         else si.minimum_stock > 0 and si.current_stock <= si.minimum_stock end
              order by name limit 20 loop
      k2 := k2 + 1;
      part := part || format(E'\n• %s: %s %s%s', r.name, public.whatsapp_fmt(r.current_stock, case when r.current_stock = trunc(r.current_stock) then 0 else 2 end),
        r.unit, case when r.minimum_stock > 0 and r.current_stock <= r.minimum_stock then ' ⚠️ abaixo do mínimo' else '' end);
    end loop;
    if k2 > 0 then out := out || case when out <> '' then E'\n' else '' end || E'\n*Materiais*' || case when cardinality(v_words) = 0 then ' (abaixo do mínimo)' else '' end || ':' || part; end if;
    part := '';
    for r in select m.name, lo.lot_number, lo.expiry_date, lo.quantity, lo.unit from public.farm_medication_lots lo
               join public.farm_medications m on m.id = lo.medication_id
              where lo.farm_id = f and lo.quantity > 0
                and case when cardinality(v_words) > 0 then public.whatsapp_matches(m.name || ' ' || coalesce(m.active_ingredient, ''), v_words)
                         else lo.expiry_date is not null and lo.expiry_date <= t + 30 end
              order by lo.expiry_date nulls last, m.name limit 15 loop
      k3 := k3 + 1;
      part := part || format(E'\n• %s%s: %s %s%s', r.name, coalesce(' lote ' || r.lot_number, ''),
        public.whatsapp_fmt(r.quantity, case when r.quantity = trunc(r.quantity) then 0 else 2 end), r.unit,
        case when r.expiry_date < t then ' ⚠️ vencido' when r.expiry_date <= t + 30 then ' · vence ' || to_char(r.expiry_date, 'DD/MM/YY')
             when r.expiry_date is not null then ' · validade ' || to_char(r.expiry_date, 'DD/MM/YY') else '' end);
    end loop;
    if k3 > 0 then out := out || case when out <> '' then E'\n' else '' end || E'\n*Farmácia*' || case when cardinality(v_words) = 0 then ' (vencendo em 30 dias)' else '' end || ':' || part; end if;
    if out = '' then
      return case when cardinality(v_words) > 0 then format('📦 Não achei "%s" no estoque (ração, materiais e farmácia).', trim(p_arg))
                  when p_arg = 'alertas' then '' else '📦 Nada no estoque para mostrar (nenhuma ração cadastrada, nenhum material abaixo do mínimo, nenhum remédio vencendo).' end;
    end if;
    return '📦 *Estoque*' || case when p_arg = 'alertas' then ' (o que pede atenção)' else '' end || out;
  end if;

  -- Números do período (só o que está registrado) ----------------------------------------
  if p_topic = 'numeros' then
    select count(*), coalesce(sum(born_alive), 0), coalesce(sum(stillborn), 0), coalesce(sum(mummified), 0), avg(born_alive)
      into k, a, x, y, z from public.litters where farm_id = f and farrowing_date between v_from and v_to;
    out := format(E'📊 *Números — %s*\n• Partos: %s', v_label, k);
    if k > 0 then
      out := out || format(E'\n• Nascidos vivos: %s (média de %s por parto)\n• Natimortos: %s · mumificados: %s',
        a::int, public.whatsapp_fmt(z, 1), x::int, y::int);
    end if;
    select coalesce(sum(quantity), 0) into k from public.litter_events where farm_id = f and event_type = 'morte' and event_date between v_from and v_to;
    select coalesce(sum(quantity), 0) into k2 from public.piglet_deaths where farm_id = f and death_date between v_from and v_to;
    out := out || format(E'\n• Mortes de leitões na maternidade: %s%s', k + k2,
      case when k2 > 0 then format(' (%s lançada(s) no geral)', k2) else '' end);
    select count(*), coalesce(sum(quantity), 0), avg(quantity), avg(weight_kg) into k, a, z, y
      from public.litter_events where farm_id = f and event_type = 'desmame' and event_date between v_from and v_to;
    out := out || format(E'\n• Desmames: %s%s', k, case when k > 0 then format(' · %s leitões (média de %s)%s', a::int, public.whatsapp_fmt(z, 1),
      case when y is not null then format(' · peso médio %s kg', public.whatsapp_fmt(y, 1)) else '' end) else '' end);
    select count(*) into k from public.breedings where farm_id = f and breeding_date between v_from and v_to;
    select count(*) filter (where result = 'positivo'), count(*) filter (where result = 'negativo') into k2, k3
      from public.pregnancy_diagnoses where farm_id = f and diagnosis_date between v_from and v_to;
    out := out || format(E'\n• Coberturas: %s · diagnósticos: %s positivo(s), %s negativo(s)', k, k2, k3);
    select count(*) filter (where event_type = 'retorno_cio'), count(*) filter (where event_type = 'morte'),
           count(*) filter (where event_type = 'descarte' and destination = 'Venda'),
           count(*) filter (where event_type = 'descarte' and destination is distinct from 'Venda')
      into k, k2, k3, k4 from public.sow_events where farm_id = f and event_date between v_from and v_to;
    out := out || format(E'\n• Retornos ao cio: %s\n• Saída de matrizes: %s morte(s), %s venda(s), %s descarte(s)', k, k2, k3, k4);
    return out || E'\n\n_Contas feitas só com o que está lançado no app._';
  end if;

  -- Reprodução: cio, diagnóstico, vazias ------------------------------------------------
  if p_topic = 'reproducao' then
    select heat_start_day, heat_end_day, diagnosis_day into hs, he, dd from public.farm_settings where farm_id = f limit 1;
    hs := coalesce(hs, 19); he := coalesce(he, 21); dd := coalesce(dd, 28);
    v_txt := null;
    for r in select so.ear_tag, t - br.breeding_date dias from public.breedings br join public.sows so on so.id = br.sow_id
              where br.farm_id = f and so.archived_at is null and br.cycle_status = 'ativo' and t - br.breeding_date between hs - 1 and he + 2
              order by br.breeding_date limit 25 loop
      n := n + 1; v_txt := coalesce(v_txt || ', ', '') || format('%s (%s d)', r.ear_tag, r.dias);
    end loop;
    if n > 0 then out := out || format(E'\n🔥 *Observar retorno ao cio* (%s a %s dias da cobertura): %s', hs - 1, he + 2, v_txt); end if;
    n := 0; v_txt := null;
    for r in select so.ear_tag, t - br.breeding_date dias from public.breedings br join public.sows so on so.id = br.sow_id
              where br.farm_id = f and so.archived_at is null and br.cycle_status = 'ativo' and t - br.breeding_date between dd and 60
                and coalesce(br.pregnancy_check, '') not in ('positivo', 'negativo')
              order by br.breeding_date limit 25 loop
      n := n + 1; v_txt := coalesce(v_txt || ', ', '') || format('%s (%s d)', r.ear_tag, r.dias);
    end loop;
    if n > 0 then out := out || format(E'\n🩺 *Sem diagnóstico de prenhez* (cobertas há %s dias ou mais): %s', dd, v_txt); end if;
    select count(*) into k from public.sows where farm_id = f and archived_at is null and status = 'vazia';
    n := 0; v_txt := null;
    for r in select so.ear_tag, so.category, (select max(li.weaning_date) from public.litters li where li.sow_id = so.id) desm
               from public.sows so where so.farm_id = f and so.archived_at is null and so.status = 'vazia'
              order by 3 nulls last, so.ear_tag limit 30 loop
      n := n + 1;
      v_txt := coalesce(v_txt || ', ', '') || r.ear_tag || case when r.desm is not null then format(' (desmamou há %s d)', t - r.desm)
        when r.category in ('leitoa', 'em_preparacao') then ' (leitoa)' else '' end;
    end loop;
    if k > 0 then out := out || format(E'\n❤️ *Vazias, para cobrir* (%s): %s%s', k, v_txt, case when k > n then ' …' else '' end); end if;
    return case when out = '' then '❤️ Nada pendente na reprodução agora (sem cio para observar, sem diagnóstico atrasado, nenhuma vazia).'
                else '❤️ *Reprodução*' || out end;
  end if;

  -- Leitões para vacinar (7 a 10 dias, como o cartão da tela inicial) -------------------
  if p_topic = 'vacina_leitoes' then
    for r in select so.ear_tag, t - li.farrowing_date idade, li.born_alive - li.deaths + li.transfers_in - li.transfers_out vivos
               from public.litters li join public.sows so on so.id = li.sow_id
              where li.farm_id = f and li.status = 'maternidade'
                and t - li.farrowing_date between case when p_arg = 'hoje' then 7 else 4 end and 17
                and not exists (select 1 from public.vaccination_records v where v.litter_id = li.id and v.vaccination_date >= li.farrowing_date + 4)
              order by li.farrowing_date limit 30 loop
      if r.vivos <= 0 then continue; end if;
      n := n + 1;
      if v_txt is null and r.idade >= 7 then v_txt := r.ear_tag; end if;
      out := out || format(E'\n• %s — %s leitões, %s dias%s', r.ear_tag, r.vivos, r.idade,
        case when r.idade > 10 then ' ⚠️ atrasada' when r.idade < 7 then format(' (entra na faixa em %s dia(s))', 7 - r.idade) else ' 👉 vacinar' end);
    end loop;
    return case when n = 0 then case when p_arg = 'hoje' then '' else '💉 Nenhuma leitegada de 7 a 10 dias esperando vacina.' end
                else format(E'💉 *Vacinar os leitões (7 a 10 dias)*:%s%s', out,
                  case when v_txt is not null then format(E'\nDepois mande: _vacinei os leitões da %s_', v_txt) else '' end) end;
  end if;

  -- O que foi lançado hoje pelo WhatsApp ------------------------------------------------
  if p_topic = 'lancei' then
    if p_arg = 'granja' and not public.can_view_audit() then raise exception 'Só administrador ou gerente vê os lançamentos de todos.'; end if;
    for r in select m.created_at, m.result, coalesce(nullif(trim(wc.label), ''), m.phone) quem
               from public.whatsapp_messages m left join public.whatsapp_contacts wc on wc.id = m.contact_id
              where m.direction = 'entrada' and m.status = 'gravada'
                and m.created_at >= (t::timestamp at time zone 'America/Sao_Paulo')
                and case when p_arg = 'granja' then m.farm_id = f else m.contact_id = p_contact end
              order by m.created_at limit 40 loop
      n := n + 1;
      out := out || format(E'\n• %s %s%s', to_char(r.created_at at time zone 'America/Sao_Paulo', 'HH24:MI'),
        case when p_arg = 'granja' then r.quem || ': ' else '' end,
        left(regexp_replace(replace(coalesce(r.result, ''), E'\n', ' · '), '^✅\s*', ''), 160));
    end loop;
    return case when n = 0 then '📒 Nada lançado pelo WhatsApp hoje.'
                else format(E'📒 *Lançado pelo WhatsApp hoje* (%s):%s', n, out) end;
  end if;

  raise exception 'Não sei responder essa pergunta ainda.';
end $$;

-- Igual à 0033; desmame e pesagem dos leitões aceitam o número dito, até o registrado.
create or replace function public.whatsapp_lancar(p_contact uuid, p_action jsonb, p_apply boolean)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; v_tipo text := p_action->>'tipo';
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_date date := coalesce(nullif(p_action->>'data', '')::date, (now() at time zone 'America/Sao_Paulo')::date);
  v_note text := 'Registrado pelo WhatsApp';
  v_mov text; v_id uuid; v_kg numeric; v_bags numeric; v_qty numeric; v_val numeric; v_avg numeric; v_total numeric; v_after numeric;
  v_sow uuid; v_lit uuid; v_tag text; v_live int; v_age int; v_count int; fp public.feed_products; it public.stock_items;
begin
  c := public.whatsapp_act_as(p_contact);
  if v_date > v_today then raise exception 'A data não pode ser no futuro.'; end if;

  if v_tipo = 'racao' then
    v_mov := p_action->>'movimento';
    if v_mov is null or v_mov not in ('entrada', 'consumo') then raise exception 'Faltou dizer se a ração chegou ou foi usada.'; end if;
    v_id := public.whatsapp_find_feed(c.farm_id, p_action->>'produto');
    select * into fp from public.feed_products where id = v_id;
    v_kg := nullif(p_action->>'kg', '')::numeric;
    v_bags := nullif(p_action->>'sacos', '')::numeric;
    if v_kg is null and v_bags is not null then
      if coalesce(fp.bag_weight_kg, 0) <= 0 then
        raise exception 'A ração % não tem o peso do saco cadastrado no app. Mande em kg (ex.: 500 kg de %).', fp.name, fp.name;
      end if;
      v_kg := v_bags * fp.bag_weight_kg;
    end if;
    if v_kg is null or v_kg <= 0 or v_kg > 500000 then raise exception 'Faltou a quantidade de ração (em sacos ou kg).'; end if;
    if v_mov = 'consumo' and fp.stock_kg < v_kg then
      raise exception 'O estoque de % tem só % kg no app. Lance antes a entrada que falta.', fp.name, public.whatsapp_fmt(fp.stock_kg, 0);
    end if;
    v_after := fp.stock_kg + case when v_mov = 'entrada' then v_kg else -v_kg end;
    if not p_apply then
      return format('%s: %s kg%s. Estoque: %s kg → %s kg.', fp.name, public.whatsapp_fmt(v_kg, 0),
        case when v_bags is not null and v_kg = v_bags * fp.bag_weight_kg then format(' (%s sacos de %s kg)', public.whatsapp_fmt(v_bags, 0), public.whatsapp_fmt(fp.bag_weight_kg, 0)) else '' end,
        public.whatsapp_fmt(fp.stock_kg, 0), public.whatsapp_fmt(v_after, 0));
    end if;
    v_val := nullif(p_action->>'valor', '')::numeric;
    insert into public.feed_movements (product_id, movement_type, quantity_kg, movement_date, notes, unit_cost)
    values (v_id, v_mov, v_kg, v_date, v_note, case when v_mov = 'entrada' and v_val > 0 then round(v_val / v_kg, 4) end);
    return format('✅ %s de %s kg de %s. Estoque agora: %s kg.', case v_mov when 'entrada' then 'Entrada' else 'Consumo' end,
      public.whatsapp_fmt(v_kg, 0), fp.name, public.whatsapp_fmt(v_after, 0));
  end if;

  if v_tipo = 'estoque' then
    v_mov := p_action->>'movimento';
    if v_mov is null or v_mov not in ('entrada', 'saida') then raise exception 'Faltou dizer se o material chegou ou foi usado.'; end if;
    v_id := public.whatsapp_find_item(c.farm_id, p_action->>'item');
    select * into it from public.stock_items where id = v_id;
    v_qty := nullif(p_action->>'quantidade', '')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 1000000 then raise exception 'Faltou a quantidade.'; end if;
    if v_mov = 'saida' and it.current_stock < v_qty then
      raise exception 'O estoque de % tem só % % no app.', it.name, public.whatsapp_fmt(it.current_stock, 2), it.unit;
    end if;
    v_after := it.current_stock + case when v_mov = 'entrada' then v_qty else -v_qty end;
    if not p_apply then
      return format('%s: %s %s. Saldo: %s → %s %s.%s', it.name, public.whatsapp_fmt(v_qty, case when v_qty = trunc(v_qty) then 0 else 2 end), it.unit,
        public.whatsapp_fmt(it.current_stock, case when it.current_stock = trunc(it.current_stock) then 0 else 2 end),
        public.whatsapp_fmt(v_after, case when v_after = trunc(v_after) then 0 else 2 end), it.unit,
        case when nullif(trim(coalesce(p_action->>'unidade', '')), '') is not null
              and left(public.whatsapp_plain(p_action->>'unidade'), 3) <> left(public.whatsapp_plain(it.unit), 3)
             then format(' Atenção: este item é contado em "%s".', it.unit) else '' end);
    end if;
    insert into public.stock_movements (item_id, movement_type, quantity, movement_date, reason, responsible)
    values (v_id, v_mov, v_qty, v_date, v_note, nullif(trim(coalesce(c.label, '')), ''));
    return format('✅ %s de %s %s de %s. Saldo: %s %s.', case v_mov when 'entrada' then 'Entrada' else 'Saída' end,
      public.whatsapp_fmt(v_qty, case when v_qty = trunc(v_qty) then 0 else 2 end), it.unit, it.name,
      public.whatsapp_fmt(v_after, case when v_after = trunc(v_after) then 0 else 2 end), it.unit);
  end if;

  if v_tipo in ('pesagem_leitoes', 'desmame') then
    v_tag := nullif(trim(coalesce(p_action->>'matriz', '')), '');
    if v_tag is null then raise exception 'Faltou o número da porca.'; end if;
    v_sow := public.whatsapp_find_sow(c.farm_id, v_tag);
    if v_sow is null then raise exception 'Não achei a porca % no sistema.', v_tag; end if;
    select ear_tag into v_tag from public.sows where id = v_sow;
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    select born_alive - deaths + transfers_in - transfers_out, v_date - farrowing_date into v_live, v_age from public.litters where id = v_lit;
    if v_live <= 0 then raise exception 'A leitegada da % não tem leitões vivos registrados.', v_tag; end if;
    v_qty := nullif(p_action->>'quantidade', '')::numeric;
    if v_qty is not null and (v_qty < 1 or v_qty <> trunc(v_qty)) then raise exception 'Quantidade de leitões inválida.'; end if;
    if v_qty is not null and v_qty > v_live then
      raise exception 'No app a leitegada da % tem % leitões, e você disse %. Se ela recebeu leitões de outra porca, lance a transferência antes.',
        v_tag, v_live, v_qty::int;
    end if;
    -- Com as mortes lançadas no geral, o número dito vale mais que o registro da porca.
    v_count := coalesce(v_qty::int, v_live);
    v_total := nullif(p_action->>'peso_total', '')::numeric;
    v_avg := coalesce(nullif(p_action->>'peso_medio', '')::numeric, round(v_total / v_count, 2));
    if v_tipo = 'pesagem_leitoes' and v_avg is null then raise exception 'Faltou o peso (média por leitão ou o total da leitegada).'; end if;
    if v_avg is not null and (v_avg < 0.3 or v_avg >= 40) then
      raise exception 'Média de % kg por leitão não parece certa. Confira o número.', public.whatsapp_fmt(v_avg, 2);
    end if;
    if not p_apply then
      return format('%s leitões com %s dias%s.%s', v_count, v_age,
        case when v_avg is not null then format(' · média de %s kg por leitão%s', public.whatsapp_fmt(v_avg, 2),
          case when v_total is not null then format(' (%s kg no total)', public.whatsapp_fmt(v_total, 1)) else '' end) else '' end,
        case when v_tipo = 'desmame' and v_count < v_live
          then format(' No registro da porca eram %s: a diferença fica como perda da leitegada.', v_live) else '' end);
    end if;
    if v_tipo = 'pesagem_leitoes' then
      insert into public.litter_events (litter_id, event_type, quantity, value, weight_kg, event_date, note)
      values (v_lit, 'pesagem', v_count, v_avg, v_avg, v_date, v_note);
      return format('✅ Pesagem dos leitões da %s: média de %s kg (%s leitões).', v_tag, public.whatsapp_fmt(v_avg, 2), v_count);
    end if;
    perform public.flow_register_weaning(v_lit, v_date, null, null, v_avg, '[]'::jsonb, null, null, null, v_note, v_count);
    return format('✅ Desmame da %s: %s leitões%s. A porca voltou para vazia.', v_tag, v_count,
      case when v_avg is not null then format(', média de %s kg', public.whatsapp_fmt(v_avg, 2)) else '' end);
  end if;

  raise exception 'Não sei registrar esse tipo de informação.';
end $$;

-- Compatibilidade: chamadas antigas com 10 parâmetros continuam válidas.
CREATE OR REPLACE FUNCTION public.flow_register_weaning(
  p_litter_id uuid, p_date date, p_males int, p_females int, p_avg_weight numeric,
  p_piglet_weights jsonb, p_destination text, p_dest_pen uuid, p_responsible text, p_notes text
) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = public AS $$
  SELECT public.flow_register_weaning(p_litter_id, p_date, p_males, p_females, p_avg_weight,
    p_piglet_weights, p_destination, p_dest_pen, p_responsible, p_notes, null::int);
$$;
REVOKE ALL ON FUNCTION public.flow_register_weaning(uuid,date,int,int,numeric,jsonb,text,uuid,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.flow_register_weaning(uuid,date,int,int,numeric,jsonb,text,uuid,text,text) TO authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.flow_register_weaning(uuid,date,int,int,numeric,jsonb,text,uuid,text,text,int) TO service_role;
REVOKE ALL ON FUNCTION public.whatsapp_lookup(uuid,text,text), public.whatsapp_lancar(uuid,jsonb,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_lookup(uuid,text,text), public.whatsapp_lancar(uuid,jsonb,boolean) TO service_role;

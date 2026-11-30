-- 0028: o bot do WhatsApp responde perguntas (só leitura) com os dados da granja de quem pergunta.
-- Qualquer membro ativo autorizado pode perguntar, inclusive o perfil Consulta. Não grava nada.

create or replace function public.whatsapp_act_as_reader(p_contact uuid)
returns public.whatsapp_contacts language plpgsql security definer set search_path = public
as $$
declare c public.whatsapp_contacts;
begin
  select * into c from public.whatsapp_contacts where id = p_contact and active;
  if not found then raise exception 'Este número não está autorizado. Peça ao administrador para cadastrar em Configurações › WhatsApp.'; end if;
  perform set_config('request.jwt.claim.sub', c.user_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated')::text, true);
  if not public.is_member() then raise exception 'Seu acesso está desativado.'; end if;
  if public.current_farm_id() is distinct from c.farm_id then raise exception 'Este número não pertence à sua granja.'; end if;
  return c;
end $$;

create or replace function public.whatsapp_answer(p_contact uuid, p_topic text)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; f uuid; t date := current_date; out text := ''; r record; n int := 0; v_alive int := 0;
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
    out := out || format(E'\n• Mortes de leitões: %s', n);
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
    return case when n = 0 then '🍼 Nenhuma leitegada na maternidade agora.'
      else format('🍼 *Maternidade*: %s leitegada(s), %s leitões vivos:%s', n,
        (select coalesce(sum(born_alive - deaths + transfers_in - transfers_out), 0) from public.litters where farm_id = f and status = 'maternidade'), out) end;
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

revoke all on function public.whatsapp_act_as_reader(uuid), public.whatsapp_answer(uuid, text) from public, anon, authenticated;
grant execute on function public.whatsapp_answer(uuid, text) to service_role;

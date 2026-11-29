-- 0026: bot do WhatsApp.
-- Números autorizados (cadastrados pelo administrador), registro das mensagens e as funções que
-- conferem e gravam as ações. As funções agem COMO o usuário dono do número: mesmo perfil, mesma
-- granja, mesma auditoria. Só o serviço (Edge Function com service_role) pode chamá-las.
-- Não apaga nem altera dados existentes.

create table if not exists public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[0-9]{10,15}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text,
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  farm_id uuid not null default public.default_farm_id() references public.farms(id) on delete restrict
);
create index if not exists whatsapp_contacts_farm_idx on public.whatsapp_contacts (farm_id);

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references public.whatsapp_contacts(id) on delete set null,
  phone text not null,
  direction text not null check (direction in ('entrada', 'saida')),
  kind text not null default 'texto' check (kind in ('texto', 'audio', 'outro')),
  body text,
  action jsonb,
  status text not null default 'recebida' check (status in ('recebida', 'aguardando', 'gravada', 'cancelada', 'erro', 'ignorada', 'resposta')),
  result text,
  wa_message_id text unique,
  created_at timestamptz not null default now(),
  farm_id uuid references public.farms(id) on delete set null
);
create index if not exists whatsapp_messages_farm_idx on public.whatsapp_messages (farm_id, created_at desc);
create index if not exists whatsapp_messages_phone_idx on public.whatsapp_messages (phone, created_at desc);

create table if not exists public.whatsapp_pending (
  contact_id uuid primary key references public.whatsapp_contacts(id) on delete cascade,
  action jsonb not null,
  message_id uuid references public.whatsapp_messages(id) on delete set null,
  expires_at timestamptz not null default now() + interval '30 minutes'
);

-- O usuário vinculado precisa ser da mesma granja do número.
create or replace function public.guard_whatsapp_contact()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.user_access a where a.user_id = new.user_id and a.farm_id = new.farm_id) then
    raise exception 'A pessoa escolhida não faz parte desta granja.';
  end if;
  new.phone := regexp_replace(new.phone, '[^0-9]', '', 'g');
  return new;
end $$;
drop trigger if exists guard_whatsapp_contact on public.whatsapp_contacts;
create trigger guard_whatsapp_contact before insert or update on public.whatsapp_contacts for each row execute function public.guard_whatsapp_contact();

-- Segurança: contatos só o administrador gerencia; mensagens só administrador/gerente leem; pendências só o serviço.
alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_pending enable row level security;
revoke all on table public.whatsapp_contacts, public.whatsapp_messages, public.whatsapp_pending from public, anon, authenticated;
grant select, insert, update, delete on table public.whatsapp_contacts to authenticated;
grant select on table public.whatsapp_messages to authenticated;
grant all on table public.whatsapp_contacts, public.whatsapp_messages, public.whatsapp_pending to service_role;

drop policy if exists "granja isolada" on public.whatsapp_contacts;
create policy "granja isolada" on public.whatsapp_contacts as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id())) with check (farm_id = (select public.current_farm_id()));
drop policy if exists "gestao le contatos" on public.whatsapp_contacts;
create policy "gestao le contatos" on public.whatsapp_contacts for select to authenticated using (public.can_view_audit());
drop policy if exists "admin gerencia contatos" on public.whatsapp_contacts;
create policy "admin gerencia contatos" on public.whatsapp_contacts for all to authenticated
  using (public.is_farm_admin()) with check (public.is_farm_admin());

drop policy if exists "perfil insere" on public.whatsapp_contacts;
create policy "perfil insere" on public.whatsapp_contacts as restrictive for insert to authenticated with check (public.is_farm_admin());
drop policy if exists "perfil altera" on public.whatsapp_contacts;
create policy "perfil altera" on public.whatsapp_contacts as restrictive for update to authenticated using (public.is_farm_admin()) with check (public.is_farm_admin());
drop policy if exists "perfil exclui" on public.whatsapp_contacts;
create policy "perfil exclui" on public.whatsapp_contacts as restrictive for delete to authenticated using (public.is_farm_admin());

drop policy if exists "granja isolada" on public.whatsapp_messages;
create policy "granja isolada" on public.whatsapp_messages as restrictive for all to authenticated
  using (farm_id = (select public.current_farm_id()));
drop policy if exists "gestao le mensagens" on public.whatsapp_messages;
create policy "gestao le mensagens" on public.whatsapp_messages for select to authenticated using (public.can_view_audit());

drop trigger if exists audit_log on public.whatsapp_contacts;
create trigger audit_log after insert or update or delete on public.whatsapp_contacts for each row execute function public.write_audit_log();

-- Encontra a porca pelo número falado ("131" acha "A0131" se for a única parecida).
create or replace function public.whatsapp_find_sow(p_farm uuid, p_tag text)
returns uuid language plpgsql stable security definer set search_path = public
as $$
declare v_tag text := upper(trim(p_tag)); v_id uuid; v_n int; v_list text;
begin
  select id into v_id from public.sows where farm_id = p_farm and archived_at is null and upper(trim(ear_tag)) = v_tag limit 1;
  if v_id is not null then return v_id; end if;
  if v_tag ~ '^[0-9]+$' then
    select count(*), min(id::text)::uuid, string_agg(ear_tag, ', ' order by ear_tag) into v_n, v_id, v_list
      from public.sows
     where farm_id = p_farm and archived_at is null
       and ltrim(regexp_replace(ear_tag, '[^0-9]', '', 'g'), '0') = ltrim(v_tag, '0');
    if v_n = 1 then return v_id; end if;
    if v_n > 1 then raise exception 'Tem mais de uma porca com número parecido (%). Mande o número completo.', v_list; end if;
  end if;
  return null;
end $$;

create or replace function public.whatsapp_nursing_litter(p_sow uuid)
returns uuid language sql stable security definer set search_path = public
as $$ select id from public.litters where sow_id = p_sow and status = 'maternidade' order by farrowing_date desc, created_at desc limit 1 $$;

-- Age como o dono do número (perfil, granja e auditoria dele).
create or replace function public.whatsapp_act_as(p_contact uuid)
returns public.whatsapp_contacts language plpgsql security definer set search_path = public
as $$
declare c public.whatsapp_contacts;
begin
  select * into c from public.whatsapp_contacts where id = p_contact and active;
  if not found then raise exception 'Este número não está autorizado. Peça ao administrador para cadastrar em Configurações › WhatsApp.'; end if;
  perform set_config('request.jwt.claim.sub', c.user_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', c.user_id, 'role', 'authenticated')::text, true);
  if not public.can_write() then raise exception 'Seu perfil não pode gravar dados.'; end if;
  if public.current_farm_id() is distinct from c.farm_id then raise exception 'Este número não pertence à sua granja.'; end if;
  return c;
end $$;

-- Confere a ação antes do "SIM" e devolve avisos (ex.: porca será cadastrada). Não grava nada.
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
    v_note := trim(v_note || format(' Leitões vivos agora: %s.', v_live));
  end if;
  return v_note;
end $$;

-- Grava a ação confirmada. Tudo numa transação: se algo falhar, nada fica pela metade.
create or replace function public.whatsapp_apply(p_contact uuid, p_action jsonb)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts; v_tipo text := p_action->>'tipo'; v_sow uuid; v_tag text; v_lit uuid; v_br uuid;
  v_date date := coalesce(nullif(p_action->>'data', '')::date, current_date); v_n int := 0; v_t text;
  v_note text := 'Registrado pelo WhatsApp';
begin
  c := public.whatsapp_act_as(p_contact);
  if v_date > current_date then raise exception 'A data não pode ser no futuro.'; end if;

  if v_tipo = 'nova_matriz' then
    if public.whatsapp_find_sow(c.farm_id, p_action->>'matriz') is not null then raise exception 'A porca % já está cadastrada.', p_action->>'matriz'; end if;
    insert into public.sows (ear_tag, notes) values (upper(trim(p_action->>'matriz')), v_note) returning ear_tag into v_tag;
    return format('✅ Porca %s cadastrada.', v_tag);
  end if;

  if v_tipo = 'vacina' then
    if (p_action->'matrizes'->>0) = 'TODAS' then
      insert into public.vaccination_records (animal_scope, sow_id, target_group, vaccine_name, vaccination_date, animals_planned, animals_vaccinated, notes)
      select 'matriz', id, 'Matriz', p_action->>'vacina', v_date, 1, 1, v_note from public.sows
       where farm_id = c.farm_id and archived_at is null and status in ('vazia','coberta','gestante','lactante');
      get diagnostics v_n = row_count;
    else
      for v_t in select jsonb_array_elements_text(p_action->'matrizes') loop
        v_sow := public.whatsapp_find_sow(c.farm_id, v_t);
        if v_sow is null then raise exception 'Não achei a porca %.', v_t; end if;
        insert into public.vaccination_records (animal_scope, sow_id, target_group, vaccine_name, vaccination_date, animals_planned, animals_vaccinated, notes)
        values ('matriz', v_sow, 'Matriz', p_action->>'vacina', v_date, 1, 1, v_note);
        v_n := v_n + 1;
      end loop;
    end if;
    return format('✅ Vacina %s registrada em %s matriz(es).', p_action->>'vacina', v_n);
  end if;

  v_sow := public.whatsapp_find_sow(c.farm_id, p_action->>'matriz');
  if v_sow is null and v_tipo = 'parto' then
    insert into public.sows (ear_tag, notes) values (upper(trim(p_action->>'matriz')), v_note) returning id into v_sow;
  end if;
  if v_sow is null then raise exception 'Não achei a porca % no sistema.', p_action->>'matriz'; end if;
  select ear_tag into v_tag from public.sows where id = v_sow;

  if v_tipo = 'parto' then
    select id into v_br from public.breedings where sow_id = v_sow and cycle_status = 'ativo' order by breeding_date desc limit 1;
    insert into public.litters (sow_id, breeding_id, farrowing_date, born_alive, stillborn, mummified, born_total, farrowing_notes)
    values (v_sow, v_br, v_date, (p_action->>'vivos')::int, coalesce((p_action->>'natimortos')::int, 0), coalesce((p_action->>'mumificados')::int, 0),
            (p_action->>'vivos')::int + coalesce((p_action->>'natimortos')::int, 0) + coalesce((p_action->>'mumificados')::int, 0), v_note)
    returning id into v_lit;
    if coalesce((p_action->>'mortos')::int, 0) > 0 then
      insert into public.litter_events (litter_id, event_type, quantity, event_date, note)
      values (v_lit, 'morte', (p_action->>'mortos')::int, v_date, 'Morte após o parto · ' || v_note);
    end if;
    update public.sows set status = 'lactante' where id = v_sow;
    return format('✅ Parto da %s salvo: %s vivos, %s natimortos, %s mumificados, %s morreram depois.', v_tag,
      p_action->>'vivos', coalesce(p_action->>'natimortos', '0'), coalesce(p_action->>'mumificados', '0'), coalesce(p_action->>'mortos', '0'));
  end if;

  if v_tipo = 'morte' then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    insert into public.litter_events (litter_id, event_type, quantity, event_date, note, cause)
    values (v_lit, 'morte', (p_action->>'quantidade')::int, v_date, v_note, nullif(p_action->>'causa', ''));
    return format('✅ %s morte(s) registrada(s) na leitegada da %s.', p_action->>'quantidade', v_tag);
  end if;

  if v_tipo = 'peso' then
    insert into public.sow_weighings (sow_id, weighed_on, weight_kg, notes) values (v_sow, v_date, (p_action->>'kg')::numeric, v_note)
    on conflict (sow_id, weighed_on) do update set weight_kg = excluded.weight_kg;
    return format('✅ Peso da %s: %s kg.', v_tag, replace(p_action->>'kg', '.', ','));
  end if;

  if v_tipo = 'cobertura' then
    perform public.flow_register_breeding(v_sow, v_date, null, coalesce(nullif(p_action->>'modo', ''), 'inseminacao'), null,
      nullif(p_action->>'reprodutor', ''), null, null, null, null, v_note);
    return format('✅ Cobertura da %s registrada. Os lembretes de retorno ao cio e diagnóstico foram criados.', v_tag);
  end if;

  if v_tipo = 'desmame' then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    perform public.flow_register_weaning(v_lit, v_date, null, null, null, '[]'::jsonb, null, null, null, v_note);
    return format('✅ Desmame da %s registrado. A porca voltou para vazia.', v_tag);
  end if;

  raise exception 'Não sei registrar esse tipo de informação.';
end $$;

revoke all on function public.whatsapp_find_sow(uuid, text), public.whatsapp_nursing_litter(uuid), public.whatsapp_act_as(uuid),
  public.whatsapp_check(uuid, jsonb), public.whatsapp_apply(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.whatsapp_check(uuid, jsonb), public.whatsapp_apply(uuid, jsonb) to service_role;

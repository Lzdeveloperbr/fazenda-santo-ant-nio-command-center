-- Bot do WhatsApp: transferência de leitões entre porcas ("a 18 doou 3 leitões para a 87").
-- Só adiciona uma função nova; não altera tabelas nem apaga dados.
-- Os contadores das leitegadas mudam pelo gatilho de litter_events, como no app.
create or replace function public.whatsapp_transfer(p_contact uuid, p_action jsonb, p_apply boolean)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts;
  v_qty int := coalesce((p_action->>'quantidade')::int, 0);
  v_date date := coalesce(nullif(p_action->>'data', '')::date, current_date);
  v_from text := nullif(trim(coalesce(p_action->>'matriz', '')), '');
  v_to text := nullif(trim(coalesce(p_action->>'para', '')), '');
  v_sow_from uuid; v_sow_to uuid; v_lit_from uuid; v_lit_to uuid;
  v_tag_from text; v_tag_to text; v_live int;
  v_note text := 'Registrado pelo WhatsApp';
begin
  c := public.whatsapp_act_as(p_contact);
  if v_from is null and v_to is null then raise exception 'Faltou dizer de qual porca saíram os leitões.'; end if;
  if v_qty < 1 or v_qty > 30 then raise exception 'Quantidade de leitões inválida.'; end if;
  if v_date > current_date then raise exception 'A data não pode ser no futuro.'; end if;

  if v_from is not null then
    v_sow_from := public.whatsapp_find_sow(c.farm_id, v_from);
    if v_sow_from is null then raise exception 'Não achei a porca % no sistema.', v_from; end if;
    select ear_tag into v_tag_from from public.sows where id = v_sow_from;
    v_lit_from := public.whatsapp_nursing_litter(v_sow_from);
    if v_lit_from is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag_from; end if;
    select born_alive - deaths + transfers_in - transfers_out into v_live from public.litters where id = v_lit_from;
    if v_qty > v_live then raise exception 'A leitegada da % tem só % leitão(ões) vivo(s).', v_tag_from, v_live; end if;
  end if;
  if v_to is not null then
    v_sow_to := public.whatsapp_find_sow(c.farm_id, v_to);
    if v_sow_to is null then raise exception 'Não achei a porca % no sistema.', v_to; end if;
    select ear_tag into v_tag_to from public.sows where id = v_sow_to;
    v_lit_to := public.whatsapp_nursing_litter(v_sow_to);
    if v_lit_to is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag_to; end if;
    if v_lit_to = v_lit_from then raise exception 'A porca que doa e a que recebe são a mesma.'; end if;
  end if;

  if not p_apply then
    return trim(
      case when v_tag_from is not null then format('A %s fica com %s leitão(ões).', v_tag_from, v_live - v_qty) else '' end
      || case when v_tag_to is not null then format(' A %s recebe %s.', v_tag_to, v_qty) else '' end);
  end if;

  if v_lit_from is not null then
    insert into public.litter_events (litter_id, event_type, quantity, event_date, related_litter_id, note)
    values (v_lit_from, 'transferencia_saida', v_qty, v_date, v_lit_to,
            coalesce('Para a ' || v_tag_to || ' · ', '') || v_note);
  end if;
  if v_lit_to is not null then
    insert into public.litter_events (litter_id, event_type, quantity, event_date, related_litter_id, note)
    values (v_lit_to, 'transferencia_entrada', v_qty, v_date, v_lit_from,
            coalesce('Da ' || v_tag_from || ' · ', '') || v_note);
  end if;
  return format('✅ %s leitão(ões) transferido(s)%s%s.', v_qty,
    coalesce(' da ' || v_tag_from, ''), coalesce(' para a ' || v_tag_to, ''));
end $$;

revoke all on function public.whatsapp_transfer(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.whatsapp_transfer(uuid, jsonb, boolean) to service_role;

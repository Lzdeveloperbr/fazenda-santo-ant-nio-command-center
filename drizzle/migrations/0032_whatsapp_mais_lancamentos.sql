-- Bot do WhatsApp: mais lançamentos pelo mesmo caminho seguro (age como o dono do número,
-- mesmo perfil, mesma granja, mesma auditoria). Só adiciona uma função; não altera tabelas
-- nem apaga dados. Os gatilhos que já existem fazem o resto (diagnóstico fecha o ciclo,
-- retorno ao cio, morte/descarte mudam o status da porca).
--
-- p_apply = false: só confere e devolve um aviso (nada é gravado).
-- p_apply = true : grava e devolve a confirmação.
create or replace function public.whatsapp_extra(p_contact uuid, p_action jsonb, p_apply boolean)
returns text language plpgsql security definer set search_path = public
as $$
declare
  c public.whatsapp_contacts;
  v_tipo text := p_action->>'tipo';
  v_date date := coalesce(nullif(p_action->>'data', '')::date, current_date);
  v_tag_in text := nullif(trim(coalesce(p_action->>'matriz', '')), '');
  v_sow uuid; v_tag text; v_status text; v_lit uuid; v_live int; v_br uuid; v_n int;
  v_txt text; v_val numeric; v_note text := 'Registrado pelo WhatsApp';
begin
  c := public.whatsapp_act_as(p_contact);
  if v_date > current_date and v_tipo not in ('tarefa', 'financeiro') then
    raise exception 'A data não pode ser no futuro.';
  end if;

  -- Porca (quando o tipo usa uma)
  if v_tag_in is not null then
    v_sow := public.whatsapp_find_sow(c.farm_id, v_tag_in);
    if v_sow is null then raise exception 'Não achei a porca % no sistema.', v_tag_in; end if;
    select ear_tag, status into v_tag, v_status from public.sows where id = v_sow;
  elsif v_tipo in ('diagnostico', 'retorno_cio', 'vacina_leitoes', 'ferro', 'castracao', 'baixa_matriz', 'observacao') then
    raise exception 'Faltou o número da porca.';
  end if;

  if v_tipo = 'diagnostico' then
    v_txt := coalesce(nullif(p_action->>'resultado', ''), '');
    if v_txt not in ('positivo', 'negativo', 'inconclusivo') then raise exception 'Faltou o resultado (prenha, vazia ou inconclusivo).'; end if;
    select id into v_br from public.breedings where sow_id = v_sow and cycle_status = 'ativo' order by breeding_date desc limit 1;
    if v_br is null then raise exception 'A % não tem cobertura em andamento para diagnosticar.', v_tag; end if;
    if not p_apply then return format('Cobertura de %s.', to_char((select breeding_date from public.breedings where id = v_br), 'DD/MM/YYYY')); end if;
    insert into public.pregnancy_diagnoses (sow_id, breeding_id, diagnosis_date, result, method, notes)
    values (v_sow, v_br, v_date, v_txt,
            case when p_action->>'metodo' in ('ultrassom', 'veterinario', 'retorno_cio', 'outro') then p_action->>'metodo' else 'outro' end, v_note);
    return format('✅ Diagnóstico da %s: %s.', v_tag, case v_txt when 'positivo' then 'prenha (positivo)' when 'negativo' then 'vazia (negativo)' else 'inconclusivo' end);
  end if;

  if v_tipo = 'retorno_cio' then
    if not exists (select 1 from public.breedings where sow_id = v_sow and cycle_status = 'ativo') then
      raise exception 'A % não tem cobertura em andamento.', v_tag;
    end if;
    if not p_apply then return 'A cobertura atual dela vai ser fechada (não pegou).'; end if;
    insert into public.sow_events (sow_id, event_type, event_date, notes) values (v_sow, 'retorno_cio', v_date, v_note);
    return format('✅ Retorno ao cio da %s registrado. Ela volta para "para cobrir".', v_tag);
  end if;

  if v_tipo in ('vacina_leitoes', 'ferro', 'castracao') then
    v_lit := public.whatsapp_nursing_litter(v_sow);
    if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
    select born_alive - deaths + transfers_in - transfers_out into v_live from public.litters where id = v_lit;
    if not p_apply then return format('Leitões vivos: %s.', v_live); end if;
    if v_tipo = 'vacina_leitoes' then
      v_txt := coalesce(nullif(trim(p_action->>'vacina'), ''), 'Vacina dos leitões (7 a 10 dias)');
      insert into public.vaccination_records (animal_scope, sow_id, litter_id, target_group, vaccine_name, vaccination_date,
        animals_planned, animals_vaccinated, protocol_reference, notes)
      values ('leitegada', v_sow, v_lit, 'Leitegada', v_txt, v_date, v_live, v_live, v_txt, v_note);
      return format('✅ Vacina "%s" registrada nos %s leitões da %s.', v_txt, v_live, v_tag);
    end if;
    insert into public.medication_records (animal_scope, sow_id, litter_id, product_name, administration_start, animals_treated, notes)
    values ('leitegada', v_sow, v_lit, case v_tipo when 'ferro' then 'Ferro' else 'Castração' end, v_date, v_live, v_note);
    if v_tipo = 'ferro' then
      update public.piglet_identifications set iron_date = v_date where litter_id = v_lit and status = 'ativo' and iron_date is null;
      return format('✅ Ferro registrado nos %s leitões da %s.', v_live, v_tag);
    end if;
    update public.piglet_identifications set castration_date = v_date
     where litter_id = v_lit and status = 'ativo' and sex = 'macho' and castration_date is null;
    return format('✅ Castração registrada na leitegada da %s.', v_tag);
  end if;

  if v_tipo = 'medicacao' then
    v_txt := nullif(trim(coalesce(p_action->>'produto', '')), '');
    if v_txt is null then raise exception 'Faltou o nome do remédio.'; end if;
    if p_action->>'alvo' = 'leitegada' then
      if v_sow is null then raise exception 'Faltou o número da porca dos leitões.'; end if;
      v_lit := public.whatsapp_nursing_litter(v_sow);
      if v_lit is null then raise exception 'A porca % não tem leitegada na maternidade.', v_tag; end if;
      select born_alive - deaths + transfers_in - transfers_out into v_live from public.litters where id = v_lit;
    elsif v_sow is null then
      raise exception 'Faltou o número da porca.';
    end if;
    if not p_apply then return 'Só registra o que foi aplicado; dose e carência ficam com o veterinário.'; end if;
    insert into public.medication_records (animal_scope, sow_id, litter_id, product_name, administration_start, animals_treated, notes)
    values (case when v_lit is not null then 'leitegada' else 'matriz' end, v_sow, v_lit, v_txt, v_date, coalesce(v_live, 1),
            coalesce(nullif(trim(p_action->>'obs'), '') || ' · ', '') || v_note);
    return format('✅ %s registrado %s.', v_txt, case when v_lit is not null then format('nos leitões da %s', v_tag) else format('na %s', v_tag) end);
  end if;

  if v_tipo = 'baixa_matriz' then
    v_txt := coalesce(p_action->>'motivo', '');
    if v_txt not in ('morte', 'descarte', 'venda') then raise exception 'Faltou dizer se a porca morreu, foi descartada ou vendida.'; end if;
    if v_status in ('morta', 'descartada', 'vendida', 'transferida') then raise exception 'A % já está como %.', v_tag, v_status; end if;
    v_val := nullif(p_action->>'valor', '')::numeric;
    if v_val is not null and v_val < 0 then raise exception 'Valor inválido.'; end if;
    if not p_apply then
      return case when public.whatsapp_nursing_litter(v_sow) is not null then format('Atenção: a %s ainda tem leitegada na maternidade.', v_tag) else '' end;
    end if;
    insert into public.sow_events (sow_id, event_type, event_date, notes, destination, sale_value)
    values (v_sow, case v_txt when 'morte' then 'morte' else 'descarte' end, v_date,
            coalesce(nullif(trim(p_action->>'obs'), '') || ' · ', '') || v_note,
            case v_txt when 'venda' then 'Venda' when 'descarte' then nullif(trim(p_action->>'destino'), '') end, v_val);
    return format('✅ %s: %s registrada.', v_tag, case v_txt when 'morte' then 'morte' when 'venda' then 'venda' else 'descarte' end);
  end if;

  if v_tipo = 'observacao' then
    v_txt := nullif(trim(coalesce(p_action->>'texto', '')), '');
    if v_txt is null then raise exception 'Faltou o que anotar.'; end if;
    if not p_apply then return ''; end if;
    insert into public.sow_events (sow_id, event_type, event_date, notes) values (v_sow, 'observacao', v_date, left(v_txt, 500) || ' · ' || v_note);
    return format('✅ Anotado na ficha da %s.', v_tag);
  end if;

  if v_tipo = 'tarefa' then
    v_txt := nullif(trim(coalesce(p_action->>'titulo', '')), '');
    if v_txt is null then raise exception 'Faltou o que é para fazer.'; end if;
    if not p_apply then return ''; end if;
    insert into public.tasks (title, due_date, sow_id, priority, notes)
    values (left(v_txt, 200), v_date, v_sow, 'media', v_note);
    return format('✅ Tarefa anotada para %s: %s', to_char(v_date, 'DD/MM'), left(v_txt, 200));
  end if;

  if v_tipo = 'financeiro' then
    v_val := nullif(p_action->>'valor', '')::numeric;
    if v_val is null or v_val <= 0 then raise exception 'Faltou o valor.'; end if;
    v_txt := coalesce(p_action->>'lancamento', '');
    if v_txt not in ('receita', 'despesa') then raise exception 'Faltou dizer se foi gasto ou recebimento.'; end if;
    if not p_apply then return ''; end if;
    if coalesce((p_action->>'pago')::boolean, true) then
      insert into public.finance_entries (entry_type, category, amount, description, entry_date, status, paid_at)
      values (v_txt, coalesce(nullif(trim(p_action->>'categoria'), ''), 'Outros'), v_val,
              left(coalesce(nullif(trim(p_action->>'descricao'), ''), v_note), 300), least(v_date, current_date), 'pago', least(v_date, current_date));
    else
      insert into public.finance_entries (entry_type, category, amount, description, entry_date, status, due_date)
      values (v_txt, coalesce(nullif(trim(p_action->>'categoria'), ''), 'Outros'), v_val,
              left(coalesce(nullif(trim(p_action->>'descricao'), ''), v_note), 300), current_date, 'pendente', v_date);
    end if;
    return format('✅ %s de R$ %s lançada no financeiro.', case v_txt when 'receita' then 'Receita' else 'Despesa' end,
      replace(to_char(v_val, 'FM999999990.00'), '.', ','));
  end if;

  raise exception 'Não sei registrar esse tipo de informação.';
end $$;

revoke all on function public.whatsapp_extra(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.whatsapp_extra(uuid, jsonb, boolean) to service_role;

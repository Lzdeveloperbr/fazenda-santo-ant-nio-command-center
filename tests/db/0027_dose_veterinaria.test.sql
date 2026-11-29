-- Testes da migration 0027: só veterinário/gerente/administrador registram a dose.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d7', 'vet27@example.test') on conflict do nothing;
insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000d7', 'member') on conflict do nothing;
insert into public.user_access (user_id, role, farm_id)
select '00000000-0000-0000-0000-0000000000d7', 'veterinario', farm_id from public.user_access where user_id = '00000000-0000-0000-0000-00000000000a'
on conflict (user_id) do update set role = 'veterinario', farm_id = excluded.farm_id, active = true;
insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000000d7', 'Dra. Teste') on conflict (id) do update set display_name = 'Dra. Teste';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false); -- funcionário (0026)
insert into public.farm_medications (id, name, requires_veterinary_prescription) values ('a2700000-0000-0000-0000-000000000001', 'Teste Ferro', false);
do $$
begin
  update public.farm_medications set vet_dose = '2 mL por leitão' where id = 'a2700000-0000-0000-0000-000000000001';
  raise exception 'funcionário não deveria registrar dose';
exception when others then if sqlerrm not like 'Só o veterinário%' then raise; end if;
end $$;
-- funcionário altera outro campo sem mexer na dose
update public.farm_medications set notes = 'prateleira 2' where id = 'a2700000-0000-0000-0000-000000000001';

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d7', false); -- veterinária
update public.farm_medications set vet_dose = '1 mL por leitão no 3º dia, conforme bula' where id = 'a2700000-0000-0000-0000-000000000001';
do $$
begin
  assert (select vet_dose_by_name from public.farm_medications where id = 'a2700000-0000-0000-0000-000000000001') = 'Dra. Teste', 'quem registrou';
  assert (select vet_dose_at is not null from public.farm_medications where id = 'a2700000-0000-0000-0000-000000000001'), 'quando';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', false);
update public.farm_medications set notes = 'prateleira 3', vet_dose_by_name = 'Outro' where id = 'a2700000-0000-0000-0000-000000000001';
do $$
begin
  assert (select vet_dose_by_name from public.farm_medications where id = 'a2700000-0000-0000-0000-000000000001') = 'Dra. Teste', 'assinatura não pode ser trocada';
end $$;
reset role;

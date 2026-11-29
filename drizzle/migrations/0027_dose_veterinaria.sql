-- 0027: dose orientada pelo médico-veterinário em cada medicamento da farmácia.
-- O sistema não sugere dose: só registra o que o veterinário (ou gerente/administrador) escreveu,
-- com quem e quando. Não apaga nem altera dados existentes.

alter table public.farm_medications
  add column if not exists vet_dose text check (vet_dose is null or length(trim(vet_dose)) between 2 and 600),
  add column if not exists vet_dose_by uuid references auth.users(id) on delete set null,
  add column if not exists vet_dose_by_name text,
  add column if not exists vet_dose_at timestamptz;

create or replace function public.guard_vet_dose()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.vet_dose is null then return new; end if;
  if tg_op = 'UPDATE' and new.vet_dose is not distinct from old.vet_dose then
    new.vet_dose_by := old.vet_dose_by; new.vet_dose_by_name := old.vet_dose_by_name; new.vet_dose_at := old.vet_dose_at;
    return new;
  end if;
  if not public.can_manage_health() then
    raise exception 'Só o veterinário, o gerente ou o administrador registram a dose.';
  end if;
  new.vet_dose_by := auth.uid();
  new.vet_dose_by_name := (select coalesce(nullif(display_name, ''), 'Usuário') from public.profiles where id = auth.uid());
  new.vet_dose_at := case when new.vet_dose is null then null else now() end;
  return new;
end $$;
drop trigger if exists guard_vet_dose on public.farm_medications;
create trigger guard_vet_dose before insert or update on public.farm_medications for each row execute function public.guard_vet_dose();

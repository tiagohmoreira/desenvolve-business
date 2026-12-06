alter table public.clinic_agendamentos
  add column realizado_em timestamptz,
  add constraint clinic_agendamentos_realizado_check
    check (realizado_em is null or (not cancelado and realizado_em >= inicio));

grant update (realizado_em) on public.clinic_agendamentos to authenticated;

create function public.clinic_marcar_realizado(p_empresa uuid, p_agendamento uuid)
returns timestamptz language plpgsql security invoker set search_path to '' as $$
declare
  realizado timestamptz;
begin
  update public.clinic_agendamentos
    set realizado_em = coalesce(realizado_em, now())
    where empresa_id = p_empresa and id = p_agendamento
      and not cancelado and inicio <= now()
    returning realizado_em into realizado;

  if not found then
    raise exception 'Não foi possível marcar este atendimento como realizado. Atualize a agenda e confira o horário e o status.';
  end if;

  return realizado;
end
$$;

revoke execute on function public.clinic_marcar_realizado(uuid, uuid) from public, anon;
grant execute on function public.clinic_marcar_realizado(uuid, uuid) to authenticated;

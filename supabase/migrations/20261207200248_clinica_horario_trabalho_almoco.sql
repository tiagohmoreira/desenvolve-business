create or replace function public.clinic_salvar_horarios(
  p_empresa uuid, p_profissional uuid, p_dias integer[],
  p_inicio time, p_fim time,
  p_almoco_inicio time default null, p_almoco_fim time default null
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if auth.uid() is null or not clinic_private.owns(p_empresa) then
    raise exception 'Sem acesso à clínica.' using errcode='42501';
  end if;
  perform 1 from public.clinic_profissionais
    where id=p_profissional and empresa_id=p_empresa for update;
  if not found then raise exception 'Profissional não encontrado.' using errcode='42501'; end if;
  if coalesce(cardinality(p_dias),0) not between 1 and 7
    or exists(select 1 from unnest(p_dias) dia where dia is null or dia not between 0 and 6) then
    raise exception 'Selecione dias da semana válidos.';
  end if;
  if (p_inicio is null) <> (p_fim is null)
    or (p_inicio is not null and p_fim <= p_inicio) then
    raise exception 'Confira o início e o fim do horário de trabalho.';
  end if;
  if (p_almoco_inicio is null) <> (p_almoco_fim is null)
    or (p_almoco_inicio is not null and (
      p_inicio is null or p_almoco_fim <= p_almoco_inicio
      or p_almoco_inicio < p_inicio or p_almoco_fim > p_fim
      or (p_almoco_inicio=p_inicio and p_almoco_fim=p_fim))) then
    raise exception 'O almoço precisa ficar dentro do horário de trabalho e deixar tempo para atendimento.';
  end if;
  delete from public.clinic_expedientes
    where empresa_id=p_empresa and profissional_id=p_profissional
      and dia=any(p_dias) and tipo in ('expediente','almoco');
  if p_inicio is not null then
    insert into public.clinic_expedientes(empresa_id,profissional_id,dia,tipo,inicio,fim)
      select p_empresa,p_profissional,dia,'expediente',p_inicio,p_fim from (select distinct unnest(p_dias) dia) d;
    if p_almoco_inicio is not null then
      insert into public.clinic_expedientes(empresa_id,profissional_id,dia,tipo,inicio,fim)
        select p_empresa,p_profissional,dia,'almoco',p_almoco_inicio,p_almoco_fim from (select distinct unnest(p_dias) dia) d;
    end if;
  end if;
end
$$;
revoke all on function public.clinic_salvar_horarios(uuid,uuid,integer[],time,time,time,time) from public, anon;
grant execute on function public.clinic_salvar_horarios(uuid,uuid,integer[],time,time,time,time) to authenticated;


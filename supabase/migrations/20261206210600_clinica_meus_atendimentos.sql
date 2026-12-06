create index clinic_agendamentos_empresa_telefone_inicio_idx
  on public.clinic_agendamentos (empresa_id, telefone, inicio desc);

create table clinic_private.historico_codigos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  telefone text not null,
  segredo bytea not null,
  criado_em timestamptz not null default now(),
  tentativas smallint not null default 0,
  usado boolean not null default false
);
alter table clinic_private.historico_codigos enable row level security;
revoke all on clinic_private.historico_codigos from public, anon, authenticated;
create index clinic_historico_codigos_limite_idx
  on clinic_private.historico_codigos (empresa_id, telefone, criado_em desc);

create function public.clinic_historico_emitir(p_slug text,p_telefone text,p_codigo text,p_desafio uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  empresa uuid;
begin
  if p_desafio is null or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$'
    or coalesce(p_codigo,'') !~ '^[0-9]{6}$' then return null; end if;
  select p.empresa_id into empresa
    from public.clinic_perfis p join public.clinic_assinaturas a using (empresa_id)
    where p.slug=p_slug and clinic_private.publicavel(a.ativa,a.vence_em);
  if not found then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended(empresa::text || ':historico:' || p_telefone,0));
  if exists (select from clinic_private.historico_codigos
      where empresa_id=empresa and telefone=p_telefone and criado_em>now()-interval '1 minute')
    or (select count(*) from clinic_private.historico_codigos
      where empresa_id=empresa and telefone=p_telefone and criado_em>now()-interval '1 hour') >= 4
    or not exists (select from public.clinic_agendamentos where empresa_id=empresa and telefone=p_telefone)
    then return null; end if;

  update clinic_private.historico_codigos set usado=true
    where empresa_id=empresa and telefone=p_telefone and not usado;
  insert into clinic_private.historico_codigos (id,empresa_id,telefone,segredo)
    values (p_desafio,empresa,p_telefone,sha256(convert_to(p_desafio::text || ':' || p_codigo,'UTF8')));
  return p_desafio;
end
$$;

create function clinic_private.historico_verificar(p_desafio uuid,p_codigo text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  desafio clinic_private.historico_codigos;
begin
  if coalesce(p_codigo,'') !~ '^[0-9]{6}$' then return null; end if;
  select * into desafio from clinic_private.historico_codigos
    where id=p_desafio and not usado and tentativas<5
      and criado_em>now()-interval '10 minutes'
    for update;
  if not found then return null; end if;
  if desafio.segredo <> sha256(convert_to(desafio.id::text || ':' || p_codigo,'UTF8')) then
    update clinic_private.historico_codigos set tentativas=tentativas+1 where id=desafio.id;
    return null;
  end if;
  update clinic_private.historico_codigos set usado=true where id=desafio.id;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'inicio',a.inicio,'servico',a.servico,'status',a.status
  ) order by a.inicio desc) from (
    select r.inicio,s.nome as servico,
      case when r.cancelado then 'Cancelado' when r.realizado_em is not null then 'Realizado'
        when r.inicio>now() then 'Agendado' else 'Aguardando confirmação do atendimento' end as status
    from public.clinic_agendamentos r
    join public.clinic_servicos s on s.id=r.servico_id and s.empresa_id=r.empresa_id
    where r.empresa_id=desafio.empresa_id and r.telefone=desafio.telefone
    order by r.inicio desc limit 100
  ) a),'[]'::jsonb);
end
$$;
create function public.clinic_historico_verificar(p_desafio uuid,p_codigo text)
returns jsonb language sql set search_path to '' as $$
  select clinic_private.historico_verificar(p_desafio,p_codigo)
$$;

revoke execute on function public.clinic_historico_emitir(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.clinic_historico_emitir(text,text,text,uuid) to service_role;
revoke execute on function clinic_private.historico_verificar(uuid,text),
  public.clinic_historico_verificar(uuid,text) from public;
grant execute on function clinic_private.historico_verificar(uuid,text),
  public.clinic_historico_verificar(uuid,text) to anon,authenticated;

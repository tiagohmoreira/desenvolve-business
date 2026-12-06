alter table public.barber_agendamentos
 add column forma_pagamento text check (forma_pagamento in ('pix','no_dia')),
 add column realizado_em timestamptz,
 add constraint barber_agendamentos_realizado_check check (realizado_em is null or (not cancelado and realizado_em>=inicio));
grant update (realizado_em) on public.barber_agendamentos to authenticated;

alter table public.barber_agendamentos add column codigo_gestao_hash bytea unique;

create table business_private.confirmacoes (
  id bigint generated always as identity primary key,
  reserva_id uuid not null references public.barber_agendamentos(id) on delete cascade,
  empresa_id uuid not null,
  evento text not null check (evento in ('reserva','reagendamento')),
  inicio timestamptz not null,
  codigo_gestao text not null,
  criado_em timestamptz not null default now()
);
alter table business_private.confirmacoes enable row level security;
revoke all on business_private.confirmacoes from public, anon, authenticated;

CREATE OR REPLACE FUNCTION business_private.reservar(p_slug text, p_profissional uuid, p_servico uuid, p_inicio timestamp with time zone, p_cliente text, p_telefone text, p_forma_pagamento text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare reserva public.barber_agendamentos; pix_chave text; telefone_loja text;
  codigo text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if p_forma_pagamento is null or p_forma_pagamento not in ('pix', 'no_dia') then
    raise exception 'Escolha uma forma de pagamento.';
  end if;
  if length(trim(coalesce(p_cliente,''))) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' then
    raise exception 'Informe nome e telefone com DDI e DDD.';
  end if;
  -- Serialize competing requests and cap repeated anonymous reservations for one phone/shop.
  perform pg_advisory_xact_lock(hashtextextended(p_slug || ':' || p_telefone, 0));
  if (select count(*) from public.barber_agendamentos ag join public.barber_perfis p using (empresa_id)
      where p.slug=p_slug and ag.telefone=p_telefone and ag.criado_em > now()-interval '1 hour') >= 5 then
    raise exception 'Limite de reservas atingido. Entre em contato com a barbearia.';
  end if;
  insert into public.barber_agendamentos (empresa_id,profissional_id,servico_id,inicio,fim,cliente,telefone,preco,forma_pagamento,codigo_gestao_hash)
  select s.empresa_id,p_profissional,s.id,h.inicio,h.fim,trim(p_cliente),p_telefone,s.preco,p_forma_pagamento,sha256(convert_to(codigo,'UTF8'))
  from business_private.horarios(p_slug,p_profissional,p_servico,(p_inicio at time zone 'America/Sao_Paulo')::date) h
  join public.barber_servicos s on s.id=p_servico where h.inicio=p_inicio
  returning * into reserva;
  if not found then raise exception 'Este horário não está mais disponível.'; end if;
  select pix,whatsapp into pix_chave,telefone_loja from public.barber_perfis where empresa_id=reserva.empresa_id;
  if p_forma_pagamento = 'pix' and (nullif(trim(pix_chave), '') is null or reserva.preco <= 0) then
    raise exception 'Pix indisponível para este atendimento. Selecione pagamento no estabelecimento.';
  end if;
  insert into business_private.confirmacoes (reserva_id, empresa_id, evento, inicio, codigo_gestao)
  values (reserva.id,reserva.empresa_id,'reserva',reserva.inicio,codigo);
  return jsonb_build_object('id',reserva.id,'codigo_gestao',codigo,'inicio',reserva.inicio,'preco',reserva.preco,'forma_pagamento',reserva.forma_pagamento,'pix',case when p_forma_pagamento = 'pix' then pix_chave end,'whatsapp',telefone_loja);
exception when exclusion_violation then
  raise exception 'Este horário não está mais disponível.';
end $function$;

create function business_private.gerenciar_reserva(p_codigo text,p_dia date,p_inicio timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  reserva public.barber_agendamentos;
  slug_loja text;
  nome_servico text;
  novo_fim timestamptz;
begin
  if p_codigo is null or p_codigo !~ '^[a-f0-9]{64}$' then
    raise exception 'Link de agendamento indisponível.';
  end if;
  select ag.* into reserva from public.barber_agendamentos ag
  where ag.codigo_gestao_hash=sha256(convert_to(p_codigo,'UTF8'))
    and not ag.cancelado and ag.inicio>now()
  for update;
  if not found then raise exception 'Link de agendamento indisponível.'; end if;

  select p.slug,s.nome into slug_loja,nome_servico
  from public.barber_perfis p join public.barber_servicos s using (empresa_id)
  where p.empresa_id=reserva.empresa_id and s.id=reserva.servico_id;

  if p_inicio is not null and p_inicio is distinct from reserva.inicio then
    select h.fim into novo_fim from business_private.horarios(
      slug_loja,reserva.profissional_id,reserva.servico_id,
      (p_inicio at time zone 'America/Sao_Paulo')::date
    ) h where h.inicio=p_inicio;
    if not found then raise exception 'Este horário não está mais disponível.'; end if;
    update public.barber_agendamentos
      set inicio=p_inicio,fim=novo_fim
      where id=reserva.id returning * into reserva;
    insert into business_private.confirmacoes (reserva_id, empresa_id, evento, inicio, codigo_gestao)
      values (reserva.id,reserva.empresa_id,'reagendamento',reserva.inicio,p_codigo);
  end if;

  return jsonb_build_object('inicio',reserva.inicio,'servico',nome_servico,
    'horarios',case when p_dia is null then '[]'::jsonb else coalesce((
      select jsonb_agg(h.inicio order by h.inicio)
      from business_private.horarios(slug_loja,reserva.profissional_id,reserva.servico_id,p_dia) h
    ),'[]'::jsonb) end);
exception when exclusion_violation then
  raise exception 'Este horário não está mais disponível.';
end
$$;

create function public.barber_gerenciar_reserva(p_codigo text,p_dia date,p_inicio timestamptz)
returns jsonb language sql set search_path to '' as $$
  select business_private.gerenciar_reserva(p_codigo,p_dia,p_inicio)
$$;

revoke execute on function business_private.gerenciar_reserva(text,date,timestamptz),
  public.barber_gerenciar_reserva(text,date,timestamptz) from public;
grant execute on function business_private.gerenciar_reserva(text,date,timestamptz),
  public.barber_gerenciar_reserva(text,date,timestamptz) to anon, authenticated;

CREATE OR REPLACE FUNCTION business_private.vitrine(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('nome', e.nome,'whatsapp',p.whatsapp,'logo',p.logo,'fotos',p.fotos,
    'aceita_pix',nullif(trim(p.pix), '') is not null,
    'profissionais',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'nome',r.nome) order by r.nome)
      from public.barber_profissionais r where r.empresa_id=e.id and r.ativo),'[]'),
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'nome',s.nome,'preco',s.preco,'minutos',s.minutos) order by s.nome)
      from public.barber_servicos s where s.empresa_id=e.id and s.ativo),'[]'))
  from public.barber_perfis p join public.barber_assinaturas a using (empresa_id)
  join public.empresas e on e.id=p.empresa_id
  where p.slug=p_slug and e.segmento='barbearia' and business_private.publicavel(a.ativa,a.vence_em)
$function$
;
create function public.barber_reservar(p_slug text,p_profissional uuid,p_servico uuid,p_inicio timestamptz,p_cliente text,p_telefone text,p_forma_pagamento text)
returns jsonb language sql set search_path to '' as $$
 select business_private.reservar(p_slug,p_profissional,p_servico,p_inicio,p_cliente,p_telefone,p_forma_pagamento)
$$;
revoke execute on function public.barber_reservar(text,uuid,uuid,timestamptz,text,text,text),
 business_private.reservar(text,uuid,uuid,timestamptz,text,text,text) from public;
grant execute on function public.barber_reservar(text,uuid,uuid,timestamptz,text,text,text),
 business_private.reservar(text,uuid,uuid,timestamptz,text,text,text) to anon,authenticated;
CREATE OR REPLACE FUNCTION public.barber_marcar_realizado(p_empresa uuid, p_agendamento uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  realizado timestamptz;
begin
  update public.barber_agendamentos
    set realizado_em = coalesce(realizado_em, now())
    where empresa_id = p_empresa and id = p_agendamento
      and not cancelado and inicio <= now()
    returning realizado_em into realizado;

  if not found then
    raise exception 'Não foi possível marcar este atendimento como realizado. Atualize a agenda e confira o horário e o status.';
  end if;

  return realizado;
end
$function$
;
revoke execute on function public.barber_marcar_realizado(uuid,uuid) from public,anon;
grant execute on function public.barber_marcar_realizado(uuid,uuid) to authenticated;
create index barber_agendamentos_empresa_telefone_inicio_idx
  on public.barber_agendamentos (empresa_id, telefone, inicio desc);

create table business_private.historico_codigos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  telefone text not null,
  segredo bytea not null,
  criado_em timestamptz not null default now(),
  tentativas smallint not null default 0,
  usado boolean not null default false
);
alter table business_private.historico_codigos enable row level security;
revoke all on business_private.historico_codigos from public, anon, authenticated;
create index barber_historico_codigos_limite_idx
  on business_private.historico_codigos (empresa_id, telefone, criado_em desc);

create function public.barber_historico_emitir(p_slug text,p_telefone text,p_codigo text,p_desafio uuid)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  empresa uuid;
begin
  if p_desafio is null or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$'
    or coalesce(p_codigo,'') !~ '^[0-9]{6}$' then return null; end if;
  select p.empresa_id into empresa
    from public.barber_perfis p join public.barber_assinaturas a using (empresa_id)
    where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em);
  if not found then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended(empresa::text || ':historico:' || p_telefone,0));
  if exists (select from business_private.historico_codigos
      where empresa_id=empresa and telefone=p_telefone and criado_em>now()-interval '1 minute')
    or (select count(*) from business_private.historico_codigos
      where empresa_id=empresa and telefone=p_telefone and criado_em>now()-interval '1 hour') >= 4
    or not exists (select from public.barber_agendamentos where empresa_id=empresa and telefone=p_telefone)
    then return null; end if;

  update business_private.historico_codigos set usado=true
    where empresa_id=empresa and telefone=p_telefone and not usado;
  insert into business_private.historico_codigos (id,empresa_id,telefone,segredo)
    values (p_desafio,empresa,p_telefone,sha256(convert_to(p_desafio::text || ':' || p_codigo,'UTF8')));
  return p_desafio;
end
$$;

create function business_private.historico_verificar(p_desafio uuid,p_codigo text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  desafio business_private.historico_codigos;
begin
  if coalesce(p_codigo,'') !~ '^[0-9]{6}$' then return null; end if;
  select * into desafio from business_private.historico_codigos
    where id=p_desafio and not usado and tentativas<5
      and criado_em>now()-interval '10 minutes'
    for update;
  if not found then return null; end if;
  if desafio.segredo <> sha256(convert_to(desafio.id::text || ':' || p_codigo,'UTF8')) then
    update business_private.historico_codigos set tentativas=tentativas+1 where id=desafio.id;
    return null;
  end if;
  update business_private.historico_codigos set usado=true where id=desafio.id;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'inicio',a.inicio,'servico',a.servico,'status',a.status
  ) order by a.inicio desc) from (
    select r.inicio,s.nome as servico,
      case when r.cancelado then 'Cancelado' when r.realizado_em is not null then 'Realizado'
        when r.inicio>now() then 'Agendado' else 'Aguardando confirmação do atendimento' end as status
    from public.barber_agendamentos r
    join public.barber_servicos s on s.id=r.servico_id and s.empresa_id=r.empresa_id
    where r.empresa_id=desafio.empresa_id and r.telefone=desafio.telefone
    order by r.inicio desc limit 100
  ) a),'[]'::jsonb);
end
$$;
create function public.barber_historico_verificar(p_desafio uuid,p_codigo text)
returns jsonb language sql set search_path to '' as $$
  select business_private.historico_verificar(p_desafio,p_codigo)
$$;

revoke execute on function public.barber_historico_emitir(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.barber_historico_emitir(text,text,text,uuid) to service_role;
revoke execute on function business_private.historico_verificar(uuid,text),
  public.barber_historico_verificar(uuid,text) from public;
grant execute on function business_private.historico_verificar(uuid,text),
  public.barber_historico_verificar(uuid,text) to anon,authenticated;

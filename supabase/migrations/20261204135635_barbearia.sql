create schema if not exists business_private;
revoke all on schema business_private from public;
grant usage on schema business_private to anon, authenticated;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

create table business_private.administradores (
  usuario uuid primary key references auth.users on delete cascade
);
alter table business_private.administradores enable row level security;

create table public.barber_perfis (
  empresa_id uuid primary key references public.empresas on delete cascade,
  slug text unique not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
  whatsapp text not null default '' check (whatsapp = '' or whatsapp ~ '^[1-9][0-9]{9,14}$'),
  pix text not null default '' check (length(pix) <= 150),
  logo text check (length(logo) <= 500),
  fotos text[] not null default '{}' check (cardinality(fotos) <= 6)
);
create table public.barber_assinaturas (
  empresa_id uuid primary key references public.barber_perfis on delete cascade,
  plano text not null default 'Barbearia' check (length(trim(plano)) between 1 and 80),
  ativa boolean not null default false,
  vence_em date
);
create table public.barber_profissionais (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.barber_perfis on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 100),
  ativo boolean not null default true,
  unique (empresa_id, id)
);
create table public.barber_servicos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.barber_perfis on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 100),
  preco numeric(10,2) not null check (preco between 0 and 999999),
  minutos integer not null check (minutos between 5 and 480),
  ativo boolean not null default true,
  unique (empresa_id, id)
);
create table public.barber_expedientes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  profissional_id uuid not null,
  dia integer not null check (dia between 0 and 6),
  inicio time not null,
  fim time not null check (fim > inicio),
  tipo text not null default 'expediente' check (tipo in ('expediente','almoco','intervalo')),
  foreign key (empresa_id, profissional_id) references public.barber_profissionais(empresa_id,id) on delete cascade,
  unique (profissional_id,dia,inicio,fim,tipo)
);
create table public.barber_ausencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  profissional_id uuid not null,
  primeiro_dia date not null,
  ultimo_dia date not null check (ultimo_dia >= primeiro_dia),
  tipo text not null check (tipo in ('folga','ferias')),
  foreign key (empresa_id, profissional_id) references public.barber_profissionais(empresa_id,id) on delete cascade
);
create table public.barber_agendamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  profissional_id uuid not null,
  servico_id uuid not null,
  inicio timestamptz not null,
  fim timestamptz not null check (fim > inicio),
  cliente text not null check (length(trim(cliente)) between 2 and 100),
  telefone text not null check (telefone ~ '^[1-9][0-9]{9,14}$'),
  preco numeric(10,2) not null,
  pagamento text not null default 'pendente' check (pagamento in ('pendente','confirmado')),
  cancelado boolean not null default false,
  criado_em timestamptz not null default now(),
  foreign key (empresa_id, profissional_id) references public.barber_profissionais(empresa_id,id),
  foreign key (empresa_id, servico_id) references public.barber_servicos(empresa_id,id),
  exclude using gist (profissional_id with =, tstzrange(inicio,fim,'[)') with &&) where (not cancelado)
);
create index on public.barber_agendamentos (empresa_id,inicio);
create index on public.barber_ausencias (profissional_id,primeiro_dia,ultimo_dia);

create function business_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from business_private.administradores where usuario = (select auth.uid())) $$;

create function business_private.owns(p_empresa uuid) returns boolean
language sql stable set search_path = ''
as $$ select exists(select 1 from public.empresas where id = p_empresa and proprietario_id = (select auth.uid()) and segmento = 'barbearia') $$;

do $policies$
declare t text;
begin
  foreach t in array array['barber_perfis','barber_assinaturas','barber_profissionais','barber_servicos','barber_expedientes','barber_ausencias','barber_agendamentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy proprietario_consulta on public.%I for select to authenticated using (business_private.owns(empresa_id))', t);
  end loop;
  foreach t in array array['barber_profissionais','barber_servicos','barber_expedientes','barber_ausencias'] loop
    execute format('grant insert, update on public.%I to authenticated', t);
    execute format('create policy proprietario_escrita on public.%I for all to authenticated using (business_private.owns(empresa_id)) with check (business_private.owns(empresa_id))', t);
  end loop;
  foreach t in array array['barber_expedientes','barber_ausencias'] loop
    execute format('grant delete on public.%I to authenticated', t);
  end loop;
end $policies$;
grant update (whatsapp,pix,logo,fotos) on public.barber_perfis to authenticated;
create policy proprietario_perfil on public.barber_perfis for update to authenticated
using (business_private.owns(empresa_id)) with check (business_private.owns(empresa_id));
grant update (pagamento,cancelado) on public.barber_agendamentos to authenticated;
create policy proprietario_agenda on public.barber_agendamentos for update to authenticated
using (business_private.owns(empresa_id)) with check (business_private.owns(empresa_id));

create function business_private.cadastrar(p_nome text,p_slug text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare empresa uuid;
begin
  if auth.uid() is null or length(trim(coalesce(p_nome,''))) not between 2 and 150 then
    raise exception 'Informe um nome válido e entre na sua conta.';
  end if;
  insert into public.empresas (proprietario_id,nome,segmento)
  values (auth.uid(),trim(p_nome),'barbearia') returning id into empresa;
  insert into public.barber_perfis (empresa_id,slug) values (empresa,p_slug);
  insert into public.barber_assinaturas (empresa_id) values (empresa);
  return empresa;
end $$;
create function public.barber_cadastrar(p_nome text,p_slug text) returns uuid
language sql set search_path = '' as $$ select business_private.cadastrar(p_nome,p_slug) $$;

create function business_private.admin_listar() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from (
    select e.id,e.nome,p.slug,a.plano,a.ativa,a.vence_em
    from public.barber_assinaturas a join public.barber_perfis p using (empresa_id)
    join public.empresas e on e.id=a.empresa_id
  ) x),'[]');
end $$;
create function public.barber_admin_listar() returns jsonb
language sql stable set search_path = '' as $$ select business_private.admin_listar() $$;

create function business_private.admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode = '42501'; end if;
  update public.barber_assinaturas set plano=trim(p_plano),ativa=p_ativa,vence_em=p_vence_em where empresa_id=p_empresa;
  if not found then raise exception 'Barbearia não encontrada.'; end if;
end $$;
create function public.barber_admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void
language sql set search_path = '' as $$ select business_private.admin_salvar(p_empresa,p_plano,p_ativa,p_vence_em) $$;

create function business_private.publicavel(p_ativa boolean, p_vence_em date) returns boolean
language sql stable set search_path = ''
as $$ select p_ativa and (p_vence_em is null or p_vence_em >= (now() at time zone 'America/Sao_Paulo')::date) $$;

create function business_private.vitrine(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('nome', e.nome,'whatsapp',p.whatsapp,'logo',p.logo,'fotos',p.fotos,
    'profissionais',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'nome',r.nome) order by r.nome)
      from public.barber_profissionais r where r.empresa_id=e.id and r.ativo),'[]'),
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'nome',s.nome,'preco',s.preco,'minutos',s.minutos) order by s.nome)
      from public.barber_servicos s where s.empresa_id=e.id and s.ativo),'[]'))
  from public.barber_perfis p join public.barber_assinaturas a using (empresa_id)
  join public.empresas e on e.id=p.empresa_id
  where p.slug=p_slug and e.segmento='barbearia' and business_private.publicavel(a.ativa,a.vence_em)
$$;
create function public.barber_vitrine(p_slug text) returns jsonb
language sql stable set search_path = '' as $$ select business_private.vitrine(p_slug) $$;

create function business_private.horarios(p_slug text,p_profissional uuid,p_servico uuid,p_dia date)
returns table (inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = ''
as $$
  select distinct candidato.inicio, candidato.inicio + duracao.valor
  from public.barber_perfis p join public.barber_assinaturas a using (empresa_id)
  join public.empresas e on e.id=p.empresa_id and e.segmento='barbearia'
  join public.barber_profissionais r on r.empresa_id=p.empresa_id and r.id=p_profissional and r.ativo
  join public.barber_servicos s on s.empresa_id=p.empresa_id and s.id=p_servico and s.ativo
  join public.barber_expedientes d on d.profissional_id=r.id and d.dia=extract(dow from p_dia) and d.tipo='expediente'
  cross join lateral (select make_interval(mins => s.minutos) valor) duracao
  cross join lateral generate_series(
    (p_dia+d.inicio) at time zone 'America/Sao_Paulo',
    ((p_dia+d.fim) at time zone 'America/Sao_Paulo')-duracao.valor,
    interval '5 minutes') candidato(inicio)
  where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em)
    and p_dia between (now() at time zone 'America/Sao_Paulo')::date and (now() at time zone 'America/Sao_Paulo')::date + 60
    and candidato.inicio > now()
    and not exists (select 1 from public.barber_expedientes pausa where pausa.profissional_id=r.id
      and pausa.dia=d.dia and pausa.tipo<>'expediente'
      and candidato.inicio < ((p_dia+pausa.fim) at time zone 'America/Sao_Paulo')
      and candidato.inicio+duracao.valor > ((p_dia+pausa.inicio) at time zone 'America/Sao_Paulo'))
    and not exists (select 1 from public.barber_ausencias f where f.profissional_id=r.id and p_dia between f.primeiro_dia and f.ultimo_dia)
    and not exists (select 1 from public.barber_agendamentos ag where ag.profissional_id=r.id and not ag.cancelado
      and tstzrange(ag.inicio,ag.fim,'[)') && tstzrange(candidato.inicio,candidato.inicio+duracao.valor,'[)'))
  order by 1
$$;
create function public.barber_horarios(p_slug text,p_profissional uuid,p_servico uuid,p_dia date)
returns table (inicio timestamptz, fim timestamptz)
language sql stable set search_path = '' as $$ select * from business_private.horarios(p_slug,p_profissional,p_servico,p_dia) $$;

create function business_private.reservar(p_slug text,p_profissional uuid,p_servico uuid,p_inicio timestamptz,p_cliente text,p_telefone text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare reserva public.barber_agendamentos; pix_chave text; telefone_loja text;
begin
  if length(trim(coalesce(p_cliente,''))) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' then
    raise exception 'Informe nome e telefone com DDI e DDD.';
  end if;
  -- Serialize competing requests and cap repeated anonymous reservations for one phone/shop.
  perform pg_advisory_xact_lock(hashtextextended(p_slug || ':' || p_telefone, 0));
  if (select count(*) from public.barber_agendamentos ag join public.barber_perfis p using (empresa_id)
      where p.slug=p_slug and ag.telefone=p_telefone and ag.criado_em > now()-interval '1 hour') >= 5 then
    raise exception 'Limite de reservas atingido. Entre em contato com a barbearia.';
  end if;
  insert into public.barber_agendamentos (empresa_id,profissional_id,servico_id,inicio,fim,cliente,telefone,preco)
  select s.empresa_id,p_profissional,s.id,h.inicio,h.fim,trim(p_cliente),p_telefone,s.preco
  from business_private.horarios(p_slug,p_profissional,p_servico,(p_inicio at time zone 'America/Sao_Paulo')::date) h
  join public.barber_servicos s on s.id=p_servico where h.inicio=p_inicio
  returning * into reserva;
  if not found then raise exception 'Este horário não está mais disponível.'; end if;
  select pix,whatsapp into pix_chave,telefone_loja from public.barber_perfis where empresa_id=reserva.empresa_id;
  return jsonb_build_object('id',reserva.id,'inicio',reserva.inicio,'preco',reserva.preco,'pix',pix_chave,'whatsapp',telefone_loja);
exception when exclusion_violation then
  raise exception 'Este horário não está mais disponível.';
end $$;
create function public.barber_reservar(p_slug text,p_profissional uuid,p_servico uuid,p_inicio timestamptz,p_cliente text,p_telefone text)
returns jsonb language sql set search_path = '' as $$
  select business_private.reservar(p_slug,p_profissional,p_servico,p_inicio,p_cliente,p_telefone)
$$;

revoke execute on all functions in schema business_private from public,anon,authenticated;
grant execute on function business_private.owns(uuid) to authenticated;
grant execute on function business_private.cadastrar(text,text),business_private.admin_listar(),
  business_private.admin_salvar(uuid,text,boolean,date) to authenticated;
grant execute on function business_private.vitrine(text),business_private.horarios(text,uuid,uuid,date),
  business_private.reservar(text,uuid,uuid,timestamptz,text,text) to anon,authenticated;

revoke execute on function public.barber_cadastrar(text,text),public.barber_admin_listar(),
  public.barber_admin_salvar(uuid,text,boolean,date),public.barber_vitrine(text),
  public.barber_horarios(text,uuid,uuid,date),public.barber_reservar(text,uuid,uuid,timestamptz,text,text)
  from public,anon,authenticated;
grant execute on function public.barber_cadastrar(text,text),public.barber_admin_listar(),
  public.barber_admin_salvar(uuid,text,boolean,date) to authenticated;
grant execute on function public.barber_vitrine(text),public.barber_horarios(text,uuid,uuid,date),
  public.barber_reservar(text,uuid,uuid,timestamptz,text,text) to anon,authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('barbearia-midia','barbearia-midia',true,3145728,array['image/jpeg','image/png','image/webp','image/avif']);
create policy barber_upload on storage.objects for insert to authenticated with check (
  bucket_id='barbearia-midia' and exists (
    select 1 from public.barber_perfis p where p.empresa_id::text=(storage.foldername(name))[1]
  )
);
create policy barber_midia_consulta on storage.objects for select to authenticated using (
  bucket_id='barbearia-midia' and exists (
    select 1 from public.barber_perfis p where p.empresa_id::text=(storage.foldername(name))[1]
  )
);
create policy barber_midia_exclusao on storage.objects for delete to authenticated using (
  bucket_id='barbearia-midia' and exists (
    select 1 from public.barber_perfis p where p.empresa_id::text=(storage.foldername(name))[1]
  )
);

alter table public.clinic_agendamentos add column codigo_gestao_hash bytea unique;

create table clinic_private.confirmacoes (
  id bigint generated always as identity primary key,
  reserva_id uuid not null references public.clinic_agendamentos(id) on delete cascade,
  empresa_id uuid not null,
  evento text not null check (evento in ('reserva','reagendamento')),
  inicio timestamptz not null,
  codigo_gestao text not null,
  criado_em timestamptz not null default now()
);
alter table clinic_private.confirmacoes enable row level security;
revoke all on clinic_private.confirmacoes from public, anon, authenticated;

CREATE OR REPLACE FUNCTION clinic_private.reservar(p_slug text, p_profissional uuid, p_servico uuid, p_inicio timestamp with time zone, p_cliente text, p_telefone text, p_forma_pagamento text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare reserva public.clinic_agendamentos; pix_chave text; telefone_loja text;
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
  if (select count(*) from public.clinic_agendamentos ag join public.clinic_perfis p using (empresa_id)
      where p.slug=p_slug and ag.telefone=p_telefone and ag.criado_em > now()-interval '1 hour') >= 5 then
    raise exception 'Limite de reservas atingido. Entre em contato com a clinica.';
  end if;
  insert into public.clinic_agendamentos (empresa_id,profissional_id,servico_id,inicio,fim,cliente,telefone,preco,forma_pagamento,codigo_gestao_hash)
  select s.empresa_id,p_profissional,s.id,h.inicio,h.fim,trim(p_cliente),p_telefone,s.preco,p_forma_pagamento,sha256(convert_to(codigo,'UTF8'))
  from clinic_private.horarios(p_slug,p_profissional,p_servico,(p_inicio at time zone 'America/Sao_Paulo')::date) h
  join public.clinic_servicos s on s.id=p_servico where h.inicio=p_inicio
  returning * into reserva;
  if not found then raise exception 'Este horário não está mais disponível.'; end if;
  select pix,whatsapp into pix_chave,telefone_loja from public.clinic_perfis where empresa_id=reserva.empresa_id;
  if p_forma_pagamento = 'pix' and (nullif(trim(pix_chave), '') is null or reserva.preco <= 0) then
    raise exception 'Pix indisponível para este atendimento. Selecione pagamento no estabelecimento.';
  end if;
  insert into clinic_private.confirmacoes (reserva_id, empresa_id, evento, inicio, codigo_gestao)
  values (reserva.id,reserva.empresa_id,'reserva',reserva.inicio,codigo);
  return jsonb_build_object('id',reserva.id,'codigo_gestao',codigo,'inicio',reserva.inicio,'preco',reserva.preco,'forma_pagamento',reserva.forma_pagamento,'pix',case when p_forma_pagamento = 'pix' then pix_chave end,'whatsapp',telefone_loja);
exception when exclusion_violation then
  raise exception 'Este horário não está mais disponível.';
end $function$;

create function clinic_private.gerenciar_reserva(p_codigo text,p_dia date,p_inicio timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  reserva public.clinic_agendamentos;
  slug_loja text;
  nome_servico text;
  novo_fim timestamptz;
begin
  if p_codigo is null or p_codigo !~ '^[a-f0-9]{64}$' then
    raise exception 'Link de agendamento indisponível.';
  end if;
  select ag.* into reserva from public.clinic_agendamentos ag
  where ag.codigo_gestao_hash=sha256(convert_to(p_codigo,'UTF8'))
    and not ag.cancelado and ag.inicio>now()
  for update;
  if not found then raise exception 'Link de agendamento indisponível.'; end if;

  select p.slug,s.nome into slug_loja,nome_servico
  from public.clinic_perfis p join public.clinic_servicos s using (empresa_id)
  where p.empresa_id=reserva.empresa_id and s.id=reserva.servico_id;

  if p_inicio is not null and p_inicio is distinct from reserva.inicio then
    select h.fim into novo_fim from clinic_private.horarios(
      slug_loja,reserva.profissional_id,reserva.servico_id,
      (p_inicio at time zone 'America/Sao_Paulo')::date
    ) h where h.inicio=p_inicio;
    if not found then raise exception 'Este horário não está mais disponível.'; end if;
    update public.clinic_agendamentos
      set inicio=p_inicio,fim=novo_fim
      where id=reserva.id returning * into reserva;
    insert into clinic_private.confirmacoes (reserva_id, empresa_id, evento, inicio, codigo_gestao)
      values (reserva.id,reserva.empresa_id,'reagendamento',reserva.inicio,p_codigo);
  end if;

  return jsonb_build_object('inicio',reserva.inicio,'servico',nome_servico,
    'horarios',case when p_dia is null then '[]'::jsonb else coalesce((
      select jsonb_agg(h.inicio order by h.inicio)
      from clinic_private.horarios(slug_loja,reserva.profissional_id,reserva.servico_id,p_dia) h
    ),'[]'::jsonb) end);
exception when exclusion_violation then
  raise exception 'Este horário não está mais disponível.';
end
$$;

create function public.clinic_gerenciar_reserva(p_codigo text,p_dia date,p_inicio timestamptz)
returns jsonb language sql set search_path to '' as $$
  select clinic_private.gerenciar_reserva(p_codigo,p_dia,p_inicio)
$$;

revoke execute on function clinic_private.gerenciar_reserva(text,date,timestamptz),
  public.clinic_gerenciar_reserva(text,date,timestamptz) from public;
grant execute on function clinic_private.gerenciar_reserva(text,date,timestamptz),
  public.clinic_gerenciar_reserva(text,date,timestamptz) to anon, authenticated;

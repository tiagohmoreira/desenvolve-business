CREATE OR REPLACE FUNCTION clinic_private.reservar(p_slug text, p_profissional uuid, p_servico uuid, p_inicio timestamp with time zone, p_cliente text, p_telefone text, p_forma_pagamento text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare reserva public.clinic_agendamentos; pix_chave text; telefone_loja text;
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
  insert into public.clinic_agendamentos (empresa_id,profissional_id,servico_id,inicio,fim,cliente,telefone,preco,forma_pagamento)
  select s.empresa_id,p_profissional,s.id,h.inicio,h.fim,trim(p_cliente),p_telefone,s.preco,p_forma_pagamento
  from clinic_private.horarios(p_slug,p_profissional,p_servico,(p_inicio at time zone 'America/Sao_Paulo')::date) h
  join public.clinic_servicos s on s.id=p_servico where h.inicio=p_inicio
  returning * into reserva;
  if not found then raise exception 'Este horário não está mais disponível.'; end if;
  select pix,whatsapp into pix_chave,telefone_loja from public.clinic_perfis where empresa_id=reserva.empresa_id;
  if p_forma_pagamento = 'pix' and (nullif(trim(pix_chave), '') is null or reserva.preco <= 0) then
    raise exception 'Pix indisponível para este atendimento. Selecione pagamento no estabelecimento.';
  end if;
  return jsonb_build_object('id',reserva.id,'inicio',reserva.inicio,'preco',reserva.preco,'forma_pagamento',reserva.forma_pagamento,'pix',case when p_forma_pagamento = 'pix' then pix_chave end,'whatsapp',telefone_loja);
exception when exclusion_violation then
  raise exception 'Este horário não está mais disponível.';
end $function$;

CREATE OR REPLACE FUNCTION public.clinic_reservar(p_slug text, p_profissional uuid, p_servico uuid, p_inicio timestamp with time zone, p_cliente text, p_telefone text, p_forma_pagamento text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select clinic_private.reservar(p_slug,p_profissional,p_servico,p_inicio,p_cliente,p_telefone,p_forma_pagamento)
$function$;

CREATE OR REPLACE FUNCTION clinic_private.vitrine(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('nome', e.nome,'whatsapp',p.whatsapp,'logo',p.logo,'fotos',p.fotos,
    'aceita_pix',nullif(trim(p.pix), '') is not null,
    'profissionais',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'nome',r.nome) order by r.nome)
      from public.clinic_profissionais r where r.empresa_id=e.id and r.ativo),'[]'),
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'nome',s.nome,'preco',s.preco,'minutos',s.minutos) order by s.nome)
      from public.clinic_servicos s where s.empresa_id=e.id and s.ativo),'[]'))
  from public.clinic_perfis p join public.clinic_assinaturas a using (empresa_id)
  join public.empresas e on e.id=p.empresa_id
  where p.slug=p_slug and e.segmento='clinica' and clinic_private.publicavel(a.ativa,a.vence_em)
$function$;

revoke execute on function clinic_private.reservar(text,uuid,uuid,timestamptz,text,text,text) from public;

grant execute on function clinic_private.reservar(text,uuid,uuid,timestamptz,text,text,text) to anon, authenticated;

revoke execute on function public.clinic_reservar(text,uuid,uuid,timestamptz,text,text,text) from public;

grant execute on function public.clinic_reservar(text,uuid,uuid,timestamptz,text,text,text) to anon, authenticated;

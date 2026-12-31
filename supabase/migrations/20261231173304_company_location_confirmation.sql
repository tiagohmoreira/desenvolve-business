alter table public.clinic_perfis add column endereco text not null default '' constraint clinic_endereco_tamanho check (length(endereco)<=500), add column latitude double precision, add column longitude double precision, add constraint clinic_localizacao_valida check ((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180));

alter table public.barber_perfis add column endereco text not null default '' constraint barber_endereco_tamanho check (length(endereco)<=500), add column latitude double precision, add column longitude double precision, add constraint barber_localizacao_valida check ((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180));

alter table public.food_perfis add column endereco text not null default '' constraint food_endereco_tamanho check (length(endereco)<=500), add column latitude double precision, add column longitude double precision, add constraint food_localizacao_valida check ((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180));

alter table public.auto_perfis add column endereco text not null default '' constraint auto_endereco_tamanho check (length(endereco)<=500), add column latitude double precision, add column longitude double precision, add constraint auto_localizacao_valida check ((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180));

CREATE OR REPLACE FUNCTION business_private.vitrine(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('nome', e.nome,'whatsapp',p.whatsapp,'endereco',p.endereco,'latitude',p.latitude,'longitude',p.longitude,'logo',p.logo,'fotos',p.fotos,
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

CREATE OR REPLACE FUNCTION clinic_private.vitrine(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('nome', e.nome,'whatsapp',p.whatsapp,'endereco',p.endereco,'latitude',p.latitude,'longitude',p.longitude,'logo',p.logo,'fotos',p.fotos,
    'aceita_pix',nullif(trim(p.pix), '') is not null,
    'profissionais',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'nome',r.nome) order by r.nome)
      from public.clinic_profissionais r where r.empresa_id=e.id and r.ativo),'[]'),
    'servicos',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'nome',s.nome,'preco',s.preco,'minutos',s.minutos) order by s.nome)
      from public.clinic_servicos s where s.empresa_id=e.id and s.ativo),'[]'))
  from public.clinic_perfis p join public.clinic_assinaturas a using (empresa_id)
  join public.empresas e on e.id=p.empresa_id
  where p.slug=p_slug and e.segmento='clinica' and clinic_private.publicavel(a.ativa,a.vence_em)
$function$
;

CREATE OR REPLACE FUNCTION food_private.cardapio(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('modalidade',p.modalidade,'nome',e.nome,'logo',p.logo,'whatsapp',p.whatsapp,'endereco',p.endereco,'latitude',p.latitude,'longitude',p.longitude,
 'taxa_entrega',p.taxa_entrega,'aberto',p.aberto,'entrega',p.entrega,'retirada',p.retirada,
 'aceita_pix',nullif(trim(p.pix),'') is not null,'pagamento_local',p.pagamento_local,
 'itens',coalesce((select jsonb_agg(to_jsonb(i)-'empresa_id' order by i.categoria,i.nome) from public.food_itens i where i.empresa_id=p.empresa_id and i.ativo and food_private.tipo_permitido(p.modalidade,i.tipo)),'[]'),
 'adicionais',coalesce((select jsonb_agg(to_jsonb(x)-'empresa_id' order by x.nome) from public.food_adicionais x where x.empresa_id=p.empresa_id and x.ativo),'[]'))
 from public.food_perfis p join public.empresas e on e.id=p.empresa_id and e.segmento='alimentacao'
 join public.food_assinaturas a using(empresa_id)
 where p.slug=p_slug and p.modalidade is not null and business_private.publicavel(a.ativa,a.vence_em)
$function$
;

CREATE OR REPLACE FUNCTION auto_private.vitrine(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('nome',e.nome,'slug',p.slug,'whatsapp',p.whatsapp,'endereco',p.endereco,'latitude',p.latitude,'longitude',p.longitude,'cidade',p.cidade,'logo',p.logo,
 'locacao_liberada',a.plano in ('profissional','premium'),'recebe_interesse',growth_private.nivel(p.empresa_id)>=2,
 'veiculos',coalesce((select jsonb_agg((to_jsonb(v)-'empresa_id'-'vendido_em')||case when a.plano in ('profissional','premium') then '{}'::jsonb else jsonb_build_object('aluguel_ativo',false,'diaria',null) end order by v.criado_em desc,v.id) from public.auto_veiculos v where v.empresa_id=p.empresa_id and v.publicado and v.status='disponivel' and (v.venda_ativa or (a.plano in ('profissional','premium') and v.aluguel_ativo))),'[]'))
 from public.auto_perfis p join public.auto_assinaturas a using(empresa_id) join public.empresas e on e.id=p.empresa_id and e.segmento='automotivo'
 where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em)
$function$
;

grant update (endereco,latitude,longitude) on public.clinic_perfis to authenticated;
grant update (endereco,latitude,longitude) on public.barber_perfis to authenticated;
grant update (endereco,latitude,longitude) on public.food_perfis to authenticated;
grant update (endereco,latitude,longitude) on public.auto_perfis to authenticated;

create function public.auto_ig_validar_fotos(p_empresa uuid,p_fotos text[]) returns boolean language sql stable security invoker set search_path='' as $$
select cardinality(p_fotos) between 1 and 4 and array_position(p_fotos,null) is null and
(select count(distinct path) from unnest(p_fotos) path where path ~ ('^'||p_empresa::text||'/[a-f0-9-]{36}$') and exists(select 1 from storage.objects o where o.bucket_id='automotivo-midia' and o.name=path and o.metadata->>'mimetype'='image/jpeg' and (o.metadata->>'size')::bigint<=2000000))=cardinality(p_fotos)
$$;
revoke all on function public.auto_ig_validar_fotos(uuid,text[]) from public,anon,authenticated;
grant execute on function public.auto_ig_validar_fotos(uuid,text[]) to service_role;
create or replace function auto_private.vitrine(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('nome',e.nome,'slug',p.slug,'whatsapp',p.whatsapp,'cidade',p.cidade,'logo',p.logo,
 'locacao_liberada',a.plano in ('profissional','premium'),
 'veiculos',coalesce((select jsonb_agg((to_jsonb(v)-'empresa_id'-'vendido_em')||case when a.plano in ('profissional','premium') then '{}'::jsonb else jsonb_build_object('aluguel_ativo',false,'diaria',null) end order by v.criado_em desc,v.id) from public.auto_veiculos v where v.empresa_id=p.empresa_id and v.publicado and v.status='disponivel' and (v.venda_ativa or (a.plano in ('profissional','premium') and v.aluguel_ativo))),'[]'))
 from public.auto_perfis p join public.auto_assinaturas a using(empresa_id) join public.empresas e on e.id=p.empresa_id and e.segmento='automotivo'
 where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em)
$$;

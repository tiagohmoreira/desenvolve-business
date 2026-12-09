create schema auto_private;
grant usage on schema auto_private to anon,authenticated;
create function auto_private.owns(p_empresa uuid) returns boolean language sql stable set search_path='' as $$
select exists(select 1 from public.empresas where id=p_empresa and proprietario_id=(select auth.uid()) and segmento='automotivo') $$;
revoke execute on function auto_private.owns(uuid) from public,anon;
grant execute on function auto_private.owns(uuid) to authenticated;
create table public.auto_perfis(
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 slug text unique not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^[1-9][0-9]{9,14}$'),
 cidade text not null default '' check(length(cidade)<=100),logo text
);
create table public.auto_assinaturas(
 empresa_id uuid primary key references public.auto_perfis(empresa_id) on delete cascade,
 plano text not null default 'essencial' check(plano in ('essencial','profissional','premium')),
 ativa boolean not null default false,vence_em date
);
create table public.auto_veiculos(
 id uuid primary key default gen_random_uuid(),empresa_id uuid not null references public.auto_perfis(empresa_id) on delete cascade,
 marca text not null check(length(trim(marca)) between 1 and 60),
 modelo text not null check(length(trim(modelo)) between 1 and 80),
 versao text not null default '' check(length(versao)<=100),
 ano_fabricacao integer not null check(ano_fabricacao between 1900 and 2100),
 ano_modelo integer not null check(ano_modelo between ano_fabricacao and ano_fabricacao+2),
 km integer not null check(km between 0 and 9999999),
 preco numeric(12,2) not null check(preco>0 and preco<=999999999),
 cambio text not null check(cambio in ('manual','automatico','automatizado','cvt')),
 combustivel text not null check(combustivel in ('flex','gasolina','etanol','diesel','eletrico','hibrido','gnv')),
 cor text not null default '' check(length(cor)<=40),
 completo boolean not null default false,
 equipamentos text[] not null default '{}' check(cardinality(equipamentos)<=30 and array_position(equipamentos,null) is null),
 descricao text not null default '' check(length(descricao)<=2000),
 fotos text[] not null check(cardinality(fotos) between 1 and 4 and array_position(fotos,null) is null),
 status text not null default 'disponivel' check(status in ('disponivel','vendido')),
 publicado boolean not null default true,vendido_em timestamptz,
 criado_em timestamptz not null default now(),atualizado_em timestamptz not null default now()
);
create index auto_veiculos_empresa_idx on public.auto_veiculos(empresa_id,criado_em desc,id);
alter table public.auto_perfis enable row level security;
alter table public.auto_assinaturas enable row level security;
alter table public.auto_veiculos enable row level security;
revoke all on public.auto_perfis,public.auto_assinaturas,public.auto_veiculos from public,anon,authenticated;
grant select on public.auto_perfis,public.auto_assinaturas,public.auto_veiculos to authenticated;
grant update(whatsapp,cidade,logo) on public.auto_perfis to authenticated;
grant insert(empresa_id,marca,modelo,versao,ano_fabricacao,ano_modelo,km,preco,cambio,combustivel,cor,completo,equipamentos,descricao,fotos,publicado),update(marca,modelo,versao,ano_fabricacao,ano_modelo,km,preco,cambio,combustivel,cor,completo,equipamentos,descricao,fotos,publicado,status) on public.auto_veiculos to authenticated;
create policy auto_perfil_leitura on public.auto_perfis for select to authenticated using(auto_private.owns(empresa_id));
create policy auto_perfil_edicao on public.auto_perfis for update to authenticated using(auto_private.owns(empresa_id)) with check(auto_private.owns(empresa_id));
create policy auto_assinatura_leitura on public.auto_assinaturas for select to authenticated using(auto_private.owns(empresa_id));
create policy auto_veiculo_leitura on public.auto_veiculos for select to authenticated using(auto_private.owns(empresa_id));
create policy auto_veiculo_inserir on public.auto_veiculos for insert to authenticated with check(auto_private.owns(empresa_id));
create policy auto_veiculo_editar on public.auto_veiculos for update to authenticated using(auto_private.owns(empresa_id)) with check(auto_private.owns(empresa_id));
create function auto_private.cadastrar(p_nome text,p_slug text) returns uuid language plpgsql security definer set search_path='' as $$
declare empresa uuid;
begin
 if auth.uid() is null or length(trim(coalesce(p_nome,''))) not between 2 and 150 then raise exception 'Entre na conta e informe o nome da loja.';end if;
 insert into public.empresas(proprietario_id,nome,segmento) values(auth.uid(),trim(p_nome),'automotivo') returning id into empresa;
 insert into public.auto_perfis(empresa_id,slug) values(empresa,p_slug);
 insert into public.auto_assinaturas(empresa_id) values(empresa);
 return empresa;
end $$;
create function public.auto_cadastrar(p_nome text,p_slug text) returns uuid language sql set search_path='' as $$ select auto_private.cadastrar(p_nome,p_slug) $$;
create function auto_private.admin_listar() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from(select e.id,e.nome,p.slug,a.plano,a.ativa,a.vence_em from public.auto_perfis p join public.auto_assinaturas a using(empresa_id) join public.empresas e on e.id=p.empresa_id) x),'[]');
end $$;
create function public.auto_admin_listar() returns jsonb language sql stable set search_path='' as $$ select auto_private.admin_listar() $$;
create function auto_private.admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void language plpgsql security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 update public.auto_assinaturas set plano=p_plano,ativa=p_ativa,vence_em=p_vence_em where empresa_id=p_empresa;
 if not found then raise exception 'Loja não encontrada.';end if;
end $$;
create function public.auto_admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void language sql set search_path='' as $$ select auto_private.admin_salvar(p_empresa,p_plano,p_ativa,p_vence_em) $$;
create function public.auto_vendido(p_empresa uuid,p_veiculo uuid,p_vendido boolean) returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_vendido is null then raise exception 'Informe a situação do veículo.';end if;
 update public.auto_veiculos set status=case when p_vendido then 'vendido' else 'disponivel' end where empresa_id=p_empresa and id=p_veiculo;
 if not found then raise exception 'Veículo não encontrado nesta loja.' using errcode='42501';end if;
end $$;
create function auto_private.vitrine(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('nome',e.nome,'slug',p.slug,'whatsapp',p.whatsapp,'cidade',p.cidade,'logo',p.logo,
 'veiculos',coalesce((select jsonb_agg(to_jsonb(v)-'empresa_id'-'vendido_em' order by v.criado_em desc,v.id) from public.auto_veiculos v where v.empresa_id=p.empresa_id and v.publicado and v.status='disponivel'),'[]'))
 from public.auto_perfis p join public.auto_assinaturas a using(empresa_id) join public.empresas e on e.id=p.empresa_id and e.segmento='automotivo'
 where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em)
$$;
create function public.auto_vitrine(p_slug text) returns jsonb language sql stable set search_path='' as $$ select auto_private.vitrine(p_slug) $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('automotivo-midia','automotivo-midia',true,2000000,array['image/jpeg','image/png','image/webp','image/avif']);
create policy auto_midia_leitura on storage.objects for select to authenticated using(bucket_id='automotivo-midia' and exists(select 1 from public.empresas where id::text=split_part(name,'/',1) and proprietario_id=(select auth.uid()) and segmento='automotivo'));
create policy auto_midia_inserir on storage.objects for insert to authenticated with check(bucket_id='automotivo-midia' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}$' and exists(select 1 from public.empresas where id::text=split_part(name,'/',1) and proprietario_id=(select auth.uid()) and segmento='automotivo'));
create policy auto_midia_apagar on storage.objects for delete to authenticated using(bucket_id='automotivo-midia' and exists(select 1 from public.empresas where id::text=split_part(name,'/',1) and proprietario_id=(select auth.uid()) and segmento='automotivo'));
create function auto_private.validar_veiculo() returns trigger language plpgsql security invoker set search_path='' as $$
declare foto text;
begin
 foreach foto in array new.fotos loop
  if foto !~ ('^'||new.empresa_id::text||'/[a-f0-9-]{36}$') or not exists(select 1 from storage.objects where bucket_id='automotivo-midia' and name=foto and (metadata->>'size')::bigint<=2000000) then
   raise exception 'Use fotos enviadas para esta loja, com até 2 MB cada.';
  end if;
 end loop;
 if (select count(distinct x) from unnest(new.fotos) x)<>cardinality(new.fotos) then raise exception 'Não repita a mesma foto.';end if;
 if exists(select 1 from unnest(new.equipamentos) x where x not in ('ar_condicionado','direcao_hidraulica','direcao_eletrica','vidros_eletricos','travas_eletricas','airbag','abs','alarme','multimidia','camera_re','sensor_estacionamento','bancos_couro','rodas_liga','teto_solar','piloto_automatico','controle_estabilidade')) then raise exception 'Confira os equipamentos.';end if;
 new.atualizado_em:=now();
 if new.status='vendido' then new.vendido_em:=coalesce(new.vendido_em,now());else new.vendido_em:=null;end if;
 return new;
end $$;
create trigger auto_veiculo_validar before insert or update on public.auto_veiculos for each row execute function auto_private.validar_veiculo();
revoke execute on function auto_private.validar_veiculo() from public,anon,authenticated;
revoke execute on function auto_private.cadastrar(text,text),public.auto_cadastrar(text,text),auto_private.admin_listar(),public.auto_admin_listar(),auto_private.admin_salvar(uuid,text,boolean,date),public.auto_admin_salvar(uuid,text,boolean,date),public.auto_vendido(uuid,uuid,boolean) from public,anon;
grant execute on function auto_private.cadastrar(text,text),public.auto_cadastrar(text,text),auto_private.admin_listar(),public.auto_admin_listar(),auto_private.admin_salvar(uuid,text,boolean,date),public.auto_admin_salvar(uuid,text,boolean,date),public.auto_vendido(uuid,uuid,boolean) to authenticated;
revoke execute on function auto_private.vitrine(text),public.auto_vitrine(text) from public;
grant execute on function auto_private.vitrine(text),public.auto_vitrine(text) to anon,authenticated;


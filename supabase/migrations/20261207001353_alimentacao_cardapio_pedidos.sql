create schema food_private;
grant usage on schema food_private to anon, authenticated;

create function food_private.owns(p_empresa uuid)
returns boolean language sql stable set search_path to '' as $$
 select exists(select from public.empresas where id=p_empresa and proprietario_id=(select auth.uid()) and segmento='alimentacao')
$$;
revoke execute on function food_private.owns(uuid) from public;
grant execute on function food_private.owns(uuid) to authenticated;

create table public.food_perfis (
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
 whatsapp text not null default '' check (whatsapp='' or whatsapp ~ '^[1-9][0-9]{9,14}$'),
 pix text not null default '' check (length(pix)<=150),
 logo text,
 taxa_entrega numeric(10,2) not null default 0 check (taxa_entrega between 0 and 999),
 aberto boolean not null default false,
 entrega boolean not null default true,
 retirada boolean not null default true,
 pagamento_local boolean not null default true
);
create table public.food_assinaturas (
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 plano text not null default 'essencial' check (length(plano) between 1 and 80),
 ativa boolean not null default false,
 vence_em date
);
create table public.food_adicionais (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.food_perfis(empresa_id) on delete cascade,
 nome text not null check (length(trim(nome)) between 1 and 100),
 preco numeric(10,2) not null check (preco between 0 and 9999),
 ativo boolean not null default true,
 unique(empresa_id,id)
);
create table public.food_itens (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.food_perfis(empresa_id) on delete cascade,
 nome text not null check (length(trim(nome)) between 2 and 150),
 descricao text not null default '' check(length(descricao)<=1000),
 categoria text not null default 'Lanches' check(length(categoria) between 1 and 80),
 preco numeric(10,2) not null check(preco between 0 and 9999),
 foto text,
 adicionais uuid[] not null default '{}' check(cardinality(adicionais)<=20),
 ativo boolean not null default true,
 unique(empresa_id,id)
);
create table public.food_pedidos (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.food_perfis(empresa_id),
 codigo_hash bytea not null unique,
 cliente text not null check(length(trim(cliente)) between 2 and 100),
 telefone text not null check(telefone ~ '^[1-9][0-9]{9,14}$'),
 modalidade text not null check(modalidade in ('entrega','retirada')),
 endereco text not null default '' check(length(endereco)<=500),
 observacao text not null default '' check(length(observacao)<=500),
 pix_chave text,
 forma_pagamento text not null check(forma_pagamento in ('pix','na_entrega','na_retirada')),
 pagamento text not null default 'pendente' check(pagamento in ('pendente','confirmado')),
 status text not null default 'recebido' check(status in ('recebido','preparando','saiu_entrega','pronto_retirada','entregue','cancelado')),
 itens jsonb not null,
 subtotal numeric(12,2) not null,
 taxa_entrega numeric(10,2) not null,
 total numeric(12,2) not null check(total=subtotal+taxa_entrega),
 criado_em timestamptz not null default now(),
 atualizado_em timestamptz not null default now()
);
create index food_pedidos_empresa_data_idx on public.food_pedidos(empresa_id,criado_em desc);
create index food_pedidos_telefone_data_idx on public.food_pedidos(empresa_id,telefone,criado_em desc);
create index food_itens_empresa_idx on public.food_itens(empresa_id);
create index food_adicionais_empresa_idx on public.food_adicionais(empresa_id);

alter table public.food_perfis enable row level security;
alter table public.food_assinaturas enable row level security;
alter table public.food_adicionais enable row level security;
alter table public.food_itens enable row level security;
alter table public.food_pedidos enable row level security;
revoke all on public.food_perfis,public.food_assinaturas,public.food_adicionais,public.food_itens,public.food_pedidos from public,anon,authenticated;
grant select on public.food_perfis,public.food_assinaturas,public.food_adicionais,public.food_itens,public.food_pedidos to authenticated;
grant update(whatsapp,pix,logo,taxa_entrega,aberto,entrega,retirada,pagamento_local) on public.food_perfis to authenticated;
grant insert(empresa_id,nome,preco,ativo),update(nome,preco,ativo) on public.food_adicionais to authenticated;
grant insert(empresa_id,nome,descricao,categoria,preco,foto,adicionais,ativo),update(nome,descricao,categoria,preco,foto,adicionais,ativo) on public.food_itens to authenticated;
grant update(status,pagamento) on public.food_pedidos to authenticated;

create policy food_perfil_consulta on public.food_perfis for select to authenticated using(food_private.owns(empresa_id));
create policy food_perfil_edicao on public.food_perfis for update to authenticated using(food_private.owns(empresa_id)) with check(food_private.owns(empresa_id));
create policy food_assinatura_consulta on public.food_assinaturas for select to authenticated using(food_private.owns(empresa_id));
create policy food_adicionais_consulta on public.food_adicionais for select to authenticated using(food_private.owns(empresa_id));
create policy food_adicionais_inserir on public.food_adicionais for insert to authenticated with check(food_private.owns(empresa_id));
create policy food_adicionais_editar on public.food_adicionais for update to authenticated using(food_private.owns(empresa_id)) with check(food_private.owns(empresa_id));
create policy food_itens_consulta on public.food_itens for select to authenticated using(food_private.owns(empresa_id));
create policy food_itens_inserir on public.food_itens for insert to authenticated with check(food_private.owns(empresa_id));
create policy food_itens_editar on public.food_itens for update to authenticated using(food_private.owns(empresa_id)) with check(food_private.owns(empresa_id));
create policy food_pedidos_consulta on public.food_pedidos for select to authenticated using(food_private.owns(empresa_id));
create policy food_pedidos_editar on public.food_pedidos for update to authenticated using(food_private.owns(empresa_id)) with check(food_private.owns(empresa_id));

create function food_private.cadastrar(p_nome text,p_slug text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare empresa uuid;
begin
 if auth.uid() is null or length(trim(coalesce(p_nome,''))) not between 2 and 150 then
  raise exception 'Informe um nome válido e entre na sua conta.';
 end if;
 insert into public.empresas(proprietario_id,nome,segmento) values(auth.uid(),trim(p_nome),'alimentacao') returning id into empresa;
 insert into public.food_perfis(empresa_id,slug) values(empresa,p_slug);
 insert into public.food_assinaturas(empresa_id) values(empresa);
 return empresa;
end $$;
create function public.food_cadastrar(p_nome text,p_slug text)
returns uuid language sql set search_path to '' as $$ select food_private.cadastrar(p_nome,p_slug) $$;

create function food_private.admin_listar()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from (
 select e.id,e.nome,p.slug,a.plano,a.ativa,a.vence_em from public.food_assinaturas a
 join public.food_perfis p using(empresa_id) join public.empresas e on e.id=p.empresa_id
 ) x),'[]');
end $$;
create function public.food_admin_listar()
returns jsonb language sql stable set search_path to '' as $$ select food_private.admin_listar() $$;
create function food_private.admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date)
returns void language plpgsql security definer set search_path to '' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 update public.food_assinaturas set plano=trim(p_plano),ativa=p_ativa,vence_em=p_vence_em where empresa_id=p_empresa;
 if not found then raise exception 'Estabelecimento não encontrado.';end if;
end $$;
create function public.food_admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date)
returns void language sql set search_path to '' as $$ select food_private.admin_salvar(p_empresa,p_plano,p_ativa,p_vence_em) $$;

create function food_private.cardapio(p_slug text)
returns jsonb language sql stable security definer set search_path to '' as $$
 select jsonb_build_object('nome',e.nome,'logo',p.logo,'whatsapp',p.whatsapp,
 'taxa_entrega',p.taxa_entrega,'aberto',p.aberto,'entrega',p.entrega,'retirada',p.retirada,
 'aceita_pix',nullif(trim(p.pix),'') is not null,'pagamento_local',p.pagamento_local,
 'itens',coalesce((select jsonb_agg(to_jsonb(i)-'empresa_id' order by i.categoria,i.nome) from public.food_itens i where i.empresa_id=p.empresa_id and i.ativo),'[]'),
 'adicionais',coalesce((select jsonb_agg(to_jsonb(x)-'empresa_id' order by x.nome) from public.food_adicionais x where x.empresa_id=p.empresa_id and x.ativo),'[]'))
 from public.food_perfis p join public.empresas e on e.id=p.empresa_id and e.segmento='alimentacao'
 join public.food_assinaturas a using(empresa_id)
 where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em)
$$;
create function public.food_cardapio(p_slug text)
returns jsonb language sql stable set search_path to '' as $$ select food_private.cardapio(p_slug) $$;

create function food_private.acompanhar(p_codigo text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare resultado jsonb;
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Link do pedido indisponível.';end if;
 select jsonb_build_object('id',o.id,'status',o.status,'modalidade',o.modalidade,
 'itens',o.itens,'subtotal',o.subtotal,'taxa_entrega',o.taxa_entrega,'total',o.total,
 'forma_pagamento',o.forma_pagamento,'pagamento',o.pagamento,'criado_em',o.criado_em,
 'nome_loja',e.nome,'whatsapp',p.whatsapp,'pix',case when o.forma_pagamento='pix' then o.pix_chave else null end)
 into resultado from public.food_pedidos o join public.food_perfis p using(empresa_id)
 join public.empresas e on e.id=o.empresa_id
 where o.codigo_hash=sha256(convert_to(p_codigo,'UTF8'));
 if resultado is null then raise exception 'Link do pedido indisponível.';end if;
 return resultado;
end $$;
create function public.food_acompanhar(p_codigo text)
returns jsonb language sql stable set search_path to '' as $$ select food_private.acompanhar(p_codigo) $$;

create function food_private.pedir(p_slug text,p_cliente text,p_telefone text,p_modalidade text,
 p_endereco text,p_pagamento text,p_itens jsonb,p_codigo text,p_total numeric,p_observacao text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
 loja public.food_perfis;
 assinatura public.food_assinaturas;
 linha jsonb;
 item public.food_itens;
 adicional public.food_adicionais;
 adicional_id uuid;
 quantidade integer;
 unitario numeric:=0;
 subtotal numeric:=0;
 taxa numeric:=0;
 extras jsonb;
 snapshot jsonb:='[]';
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Atualize a página e tente novamente.';end if;
 perform pg_advisory_xact_lock(hashtextextended('food-pedido:'||p_codigo,0));
 if exists(select from public.food_pedidos where codigo_hash=sha256(convert_to(p_codigo,'UTF8'))) then
  return food_private.acompanhar(p_codigo);
 end if;
 if length(trim(coalesce(p_cliente,''))) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' then
  raise exception 'Informe nome e WhatsApp com DDI e DDD.';
 end if;
 if p_itens is null or jsonb_typeof(p_itens)<>'array' then raise exception 'Adicione itens ao pedido.';end if;
 if jsonb_array_length(p_itens) not between 1 and 40 then raise exception 'Revise a quantidade de itens no pedido.';end if;
 if p_modalidade is null or p_modalidade not in ('entrega','retirada') then raise exception 'Escolha entrega ou retirada.';end if;
 if length(coalesce(p_observacao,''))>500 or length(coalesce(p_endereco,''))>500 then raise exception 'Endereço ou observação muito longo.';end if;
 select * into loja from public.food_perfis where slug=p_slug for share;
 if not found or not exists(select from public.empresas where id=loja.empresa_id and segmento='alimentacao') then raise exception 'Cardápio indisponível.';end if;
 select * into assinatura from public.food_assinaturas where empresa_id=loja.empresa_id for share;
 if not business_private.publicavel(assinatura.ativa,assinatura.vence_em) or not loja.aberto then
  raise exception 'O estabelecimento está fechado para novos pedidos.';
 end if;
 if (p_modalidade='entrega' and not loja.entrega) or (p_modalidade='retirada' and not loja.retirada) then
  raise exception 'Essa modalidade está indisponível.';
 end if;
 if p_modalidade='entrega' and length(trim(coalesce(p_endereco,'')))<10 then raise exception 'Informe o endereço completo para entrega.';end if;
 if p_pagamento is null or not (
  (p_pagamento='pix' and nullif(trim(loja.pix),'') is not null)
  or (loja.pagamento_local and p_pagamento='na_entrega' and p_modalidade='entrega')
  or (loja.pagamento_local and p_pagamento='na_retirada' and p_modalidade='retirada')
 ) then raise exception 'Escolha uma forma de pagamento disponível.';end if;
 perform pg_advisory_xact_lock(hashtextextended('food-limite:'||loja.empresa_id::text||':'||p_telefone,0));
 if (select count(*) from public.food_pedidos where empresa_id=loja.empresa_id and telefone=p_telefone and criado_em>now()-interval '1 hour')>=5 then
  raise exception 'Limite de pedidos atingido. Entre em contato com o estabelecimento.';
 end if;
 for linha in select value from jsonb_array_elements(p_itens) loop
  quantidade:=(linha->>'quantidade')::integer;
  if quantidade is null or quantidade not between 1 and 20 then raise exception 'Revise a quantidade dos itens.';end if;
  select * into item from public.food_itens where id=(linha->>'id')::uuid and empresa_id=loja.empresa_id and ativo for share;
  if not found then raise exception 'Um item está indisponível. Atualize o cardápio.';end if;
  unitario:=item.preco;
  extras:='[]';
  if jsonb_typeof(linha->'adicionais') is distinct from 'array' then raise exception 'Revise os adicionais.';end if;
  if jsonb_array_length(linha->'adicionais')>20 or
    (select count(*) from jsonb_array_elements_text(linha->'adicionais')) <>
    (select count(distinct value) from jsonb_array_elements_text(linha->'adicionais')) then raise exception 'Revise os adicionais.';end if;
  for adicional_id in select value::uuid from jsonb_array_elements_text(linha->'adicionais') loop
   if not adicional_id=any(item.adicionais) then raise exception 'Adicional indisponível para este item.';end if;
   select * into adicional from public.food_adicionais where id=adicional_id and empresa_id=loja.empresa_id and ativo for share;
   if not found then raise exception 'Adicional indisponível.';end if;
   unitario:=unitario+adicional.preco;
   extras:=extras||jsonb_build_array(jsonb_build_object('nome',adicional.nome,'preco',adicional.preco));
  end loop;
  subtotal:=subtotal+unitario*quantidade;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('nome',item.nome,'quantidade',quantidade,'preco_unitario',unitario,'adicionais',extras));
 end loop;
 taxa:=case when p_modalidade='entrega' then loja.taxa_entrega else 0 end;
 if p_total is null or p_total<>subtotal+taxa then raise exception 'O preço ou a taxa mudou. Atualize o cardápio antes de confirmar.';end if;
 if subtotal+taxa>50000 then raise exception 'Entre em contato para pedidos desse valor.';end if;
 insert into public.food_pedidos(empresa_id,codigo_hash,cliente,telefone,modalidade,endereco,observacao,pix_chave,forma_pagamento,itens,subtotal,taxa_entrega,total)
 values(loja.empresa_id,sha256(convert_to(p_codigo,'UTF8')),trim(p_cliente),p_telefone,p_modalidade,
 case when p_modalidade='entrega' then trim(p_endereco) else '' end,coalesce(p_observacao,''),case when p_pagamento='pix' then loja.pix else null end,p_pagamento,snapshot,subtotal,taxa,subtotal+taxa);
 return food_private.acompanhar(p_codigo);
exception when invalid_text_representation or numeric_value_out_of_range then
 raise exception 'Revise os itens e as quantidades do pedido.';
end $$;
create function public.food_pedir(p_slug text,p_cliente text,p_telefone text,p_modalidade text,p_endereco text,
 p_pagamento text,p_itens jsonb,p_codigo text,p_total numeric,p_observacao text)
returns jsonb language sql set search_path to '' as $$
 select food_private.pedir(p_slug,p_cliente,p_telefone,p_modalidade,p_endereco,p_pagamento,p_itens,p_codigo,p_total,p_observacao)
$$;

create function food_private.validar_status()
returns trigger language plpgsql set search_path to '' as $$
begin
 if new.status<>old.status and not (
  (old.status='recebido' and new.status in ('preparando','cancelado')) or
  (old.status='preparando' and (new.status='cancelado' or
    (new.status='saiu_entrega' and old.modalidade='entrega') or
    (new.status='pronto_retirada' and old.modalidade='retirada'))) or
  (old.status in ('saiu_entrega','pronto_retirada') and new.status='entregue')
 ) then raise exception 'Atualize o painel e confira a situação atual do pedido.';end if;
 if old.pagamento='confirmado' and new.pagamento<>'confirmado' then raise exception 'O pagamento já foi confirmado.';end if;
 new.atualizado_em:=now();
 return new;
end $$;
create trigger food_pedido_status before update on public.food_pedidos for each row execute function food_private.validar_status();

create function public.food_atualizar_pedido(p_empresa uuid,p_pedido uuid,p_status text,p_pagamento text)
returns void language plpgsql security invoker set search_path to '' as $$
begin
 update public.food_pedidos set status=coalesce(p_status,status),pagamento=coalesce(p_pagamento,pagamento)
 where empresa_id=p_empresa and id=p_pedido;
 if not found then raise exception 'Pedido indisponível para esta conta.';end if;
end $$;

revoke execute on function food_private.cadastrar(text,text),public.food_cadastrar(text,text),
 food_private.admin_listar(),public.food_admin_listar(),
 food_private.admin_salvar(uuid,text,boolean,date),public.food_admin_salvar(uuid,text,boolean,date),
 public.food_atualizar_pedido(uuid,uuid,text,text) from public,anon;
grant execute on function food_private.cadastrar(text,text),public.food_cadastrar(text,text),
 food_private.admin_listar(),public.food_admin_listar(),
 food_private.admin_salvar(uuid,text,boolean,date),public.food_admin_salvar(uuid,text,boolean,date),
 public.food_atualizar_pedido(uuid,uuid,text,text) to authenticated;
revoke execute on function food_private.cardapio(text),public.food_cardapio(text),
 food_private.acompanhar(text),public.food_acompanhar(text),
 food_private.pedir(text,text,text,text,text,text,jsonb,text,numeric,text),
 public.food_pedir(text,text,text,text,text,text,jsonb,text,numeric,text) from public;
grant execute on function food_private.cardapio(text),public.food_cardapio(text),
 food_private.acompanhar(text),public.food_acompanhar(text),
 food_private.pedir(text,text,text,text,text,text,jsonb,text,numeric,text),
 public.food_pedir(text,text,text,text,text,text,jsonb,text,numeric,text) to anon,authenticated;

alter policy upgrade_consulta on public.business_upgrade_solicitacoes
 using(business_private.owns(empresa_id) or clinic_private.owns(empresa_id) or food_private.owns(empresa_id) or business_private.is_admin());
alter policy upgrade_inserir on public.business_upgrade_solicitacoes
 with check(business_private.owns(empresa_id) or clinic_private.owns(empresa_id) or food_private.owns(empresa_id));
alter policy upgrade_atualizar on public.business_upgrade_solicitacoes
 using(business_private.owns(empresa_id) or clinic_private.owns(empresa_id) or food_private.owns(empresa_id))
 with check(business_private.owns(empresa_id) or clinic_private.owns(empresa_id) or food_private.owns(empresa_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('alimentacao-midia','alimentacao-midia',true,3145728,array['image/jpeg','image/png','image/webp','image/avif']);
create policy food_midia_consulta on storage.objects for select to authenticated
 using(bucket_id='alimentacao-midia' and exists(select from public.empresas where id::text=split_part(name,'/',1) and proprietario_id=auth.uid() and segmento='alimentacao'));
create policy food_midia_inserir on storage.objects for insert to authenticated
 with check(bucket_id='alimentacao-midia' and exists(select from public.empresas where id::text=split_part(name,'/',1) and proprietario_id=auth.uid() and segmento='alimentacao'));
create policy food_midia_apagar on storage.objects for delete to authenticated
 using(bucket_id='alimentacao-midia' and exists(select from public.empresas where id::text=split_part(name,'/',1) and proprietario_id=auth.uid() and segmento='alimentacao'));

revoke execute on function food_private.validar_status() from public,anon,authenticated;

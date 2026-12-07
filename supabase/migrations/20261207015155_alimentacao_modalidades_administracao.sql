
alter table public.food_perfis add column modalidade text check(modalidade in ('lanchonete','restaurante','marmitaria'));
alter table public.food_itens add column tipo text not null default 'lanche' check(tipo in ('lanche','prato','marmita','porcao','bebida','sobremesa'));
alter table public.food_itens alter column tipo drop default;
alter table public.food_itens add column tamanho text not null default '' check(length(tamanho)<=40 and (tipo='marmita' or tamanho=''));
grant insert(tipo,tamanho), update(tipo,tamanho) on public.food_itens to authenticated;

create function food_private.tipo_permitido(p_modalidade text,p_tipo text)
returns boolean language sql immutable set search_path to '' as $$
 select coalesce(case p_modalidade
 when 'lanchonete' then p_tipo=any(array['lanche','porcao','bebida','sobremesa'])
 when 'restaurante' then p_tipo=any(array['prato','porcao','bebida','sobremesa'])
 when 'marmitaria' then p_tipo=any(array['marmita','bebida','sobremesa'])
 else false end,false)
$$;
revoke execute on function food_private.tipo_permitido(text,text) from public;
grant execute on function food_private.tipo_permitido(text,text) to anon,authenticated;

create function food_private.validar_tipo()
returns trigger language plpgsql security invoker set search_path to '' as $$
declare modo text;
begin
 select modalidade into modo from public.food_perfis where empresa_id=new.empresa_id for share;
 if not food_private.tipo_permitido(modo,new.tipo) then
  raise exception 'Tipo de produto não liberado para este estabelecimento. Consulte a administração.' using errcode='42501';
 end if;
 return new;
end $$;
revoke execute on function food_private.validar_tipo() from public,anon,authenticated;
create trigger food_item_modalidade before insert or update on public.food_itens
for each row execute function food_private.validar_tipo();

create function food_private.admin_modalidade(p_empresa uuid,p_modalidade text)
returns void language plpgsql security definer set search_path to '' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 if p_modalidade is null or p_modalidade not in ('lanchonete','restaurante','marmitaria') then
  raise exception 'Escolha Lanchonete, Restaurante ou Marmitaria.' using errcode='22023';
 end if;
 perform 1 from public.food_perfis where empresa_id=p_empresa for update;
 if not found then raise exception 'Estabelecimento não encontrado.';end if;
 -- Preserve old catalogues. Incompatible products are filtered at read and checkout;
 -- changing the mode does not delete products or alter availability flags.
 update public.food_perfis set modalidade=p_modalidade where empresa_id=p_empresa;
end $$;
create function public.food_admin_modalidade(p_empresa uuid,p_modalidade text)
returns void language sql security invoker set search_path to '' as $$
 select food_private.admin_modalidade(p_empresa,p_modalidade)
$$;
revoke execute on function food_private.admin_modalidade(uuid,text),public.food_admin_modalidade(uuid,text) from public,anon;
grant execute on function food_private.admin_modalidade(uuid,text),public.food_admin_modalidade(uuid,text) to authenticated;

create or replace function food_private.admin_listar()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from (
 select e.id,e.nome,p.slug,p.modalidade,a.plano,a.ativa,a.vence_em from public.food_assinaturas a
 join public.food_perfis p using(empresa_id) join public.empresas e on e.id=p.empresa_id
 ) x),'[]');
end $$;

create or replace function food_private.cardapio(p_slug text)
returns jsonb language sql stable security definer set search_path to '' as $$
 select jsonb_build_object('modalidade',p.modalidade,'nome',e.nome,'logo',p.logo,'whatsapp',p.whatsapp,
 'taxa_entrega',p.taxa_entrega,'aberto',p.aberto,'entrega',p.entrega,'retirada',p.retirada,
 'aceita_pix',nullif(trim(p.pix),'') is not null,'pagamento_local',p.pagamento_local,
 'itens',coalesce((select jsonb_agg(to_jsonb(i)-'empresa_id' order by i.categoria,i.nome) from public.food_itens i where i.empresa_id=p.empresa_id and i.ativo and food_private.tipo_permitido(p.modalidade,i.tipo)),'[]'),
 'adicionais',coalesce((select jsonb_agg(to_jsonb(x)-'empresa_id' order by x.nome) from public.food_adicionais x where x.empresa_id=p.empresa_id and x.ativo),'[]'))
 from public.food_perfis p join public.empresas e on e.id=p.empresa_id and e.segmento='alimentacao'
 join public.food_assinaturas a using(empresa_id)
 where p.slug=p_slug and p.modalidade is not null and business_private.publicavel(a.ativa,a.vence_em)
$$;

create or replace function food_private.pedir(p_slug text,p_cliente text,p_telefone text,p_modalidade text,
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
 if loja.modalidade is null then raise exception 'A administração ainda não liberou a modalidade deste estabelecimento.';end if;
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
  if not found or not food_private.tipo_permitido(loja.modalidade,item.tipo) then raise exception 'Um item está indisponível. Atualize o cardápio.';end if;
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
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('nome',item.nome,'tipo',item.tipo,'tamanho',item.tamanho,'quantidade',quantidade,'preco_unitario',unitario,'adicionais',extras));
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

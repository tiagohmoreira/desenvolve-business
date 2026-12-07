begin;
do $test$
declare
 owner1 uuid:=gen_random_uuid(); owner2 uuid:=gen_random_uuid(); admin_id uuid;
 shop1 uuid; shop2 uuid; burger uuid; meal uuid; box uuid;
 result jsonb; affected integer; code text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 select usuario into admin_id from business_private.administradores limit 1;
 if admin_id is null then raise exception 'Missing administrator fixture';end if;
 insert into auth.users(id,email) values(owner1,owner1::text||'@example.invalid'),(owner2,owner2::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 execute 'set local role authenticated';
 shop1:=public.food_cadastrar('Teste modalidade 1','teste-modo-'||replace(owner1::text,'-',''));
 begin
  perform public.food_admin_modalidade(shop1,'lanchonete');
  raise exception 'FAIL: merchant changed mode';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.food_itens(empresa_id,nome,categoria,preco,tipo) values(shop1,'Produto pendente','Lanches',10,'lanche');
  raise exception 'FAIL: products allowed before release';
 exception when insufficient_privilege then null;end;

 perform set_config('request.jwt.claim.sub',owner2::text,true);
 shop2:=public.food_cadastrar('Teste modalidade 2','teste-modo-'||replace(owner2::text,'-',''));
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform public.food_admin_modalidade(shop1,'lanchonete');
 perform public.food_admin_modalidade(shop2,'restaurante');
 begin
  perform public.food_admin_modalidade(shop1,'outra');
  raise exception 'FAIL: unknown modality accepted';
 exception when invalid_parameter_value then null;end;

 perform set_config('request.jwt.claim.sub',owner1::text,true);
 insert into public.food_itens(empresa_id,nome,categoria,preco,tipo) values(shop1,'Burger teste','Lanches',10,'lanche') returning id into burger;
 begin
  insert into public.food_itens(empresa_id,nome,categoria,preco,tipo) values(shop1,'Prato proibido','Pratos',20,'prato');
  raise exception 'FAIL: meal accepted in burger shop';
 exception when insufficient_privilege then null;end;
 begin
  update public.food_perfis set modalidade='marmitaria' where empresa_id=shop1;
  raise exception 'FAIL: direct mode mutation accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.food_itens(empresa_id,nome,categoria,preco,tipo) values(shop2,'Outro negocio','Pratos',20,'prato');
  raise exception 'FAIL: cross-tenant insertion accepted';
 exception when insufficient_privilege then null;end;
 if exists(select from public.food_perfis where empresa_id=shop2) then raise exception 'FAIL: cross-tenant profile visible';end if;

 perform set_config('request.jwt.claim.sub',owner2::text,true);
 insert into public.food_itens(empresa_id,nome,categoria,preco,tipo) values(shop2,'Prato teste','Pratos',20,'prato') returning id into meal;
 begin
  insert into public.food_itens(empresa_id,nome,categoria,preco,tipo) values(shop2,'Burger proibido','Lanches',10,'lanche');
  raise exception 'FAIL: burger accepted in restaurant';
 exception when insufficient_privilege then null;end;

 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform public.food_admin_modalidade(shop1,'marmitaria');
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 if not exists(select from public.food_itens where id=burger) then raise exception 'FAIL: mode change deleted prior products';end if;
 insert into public.food_itens(empresa_id,nome,categoria,preco,tipo,tamanho) values(shop1,'Marmita teste','Marmitas',25,'marmita','G') returning id into box;
 execute 'reset role';
 update public.food_perfis set aberto=true where empresa_id in (shop1,shop2);
 update public.food_assinaturas set ativa=true where empresa_id in (shop1,shop2);
 perform set_config('request.jwt.claim.sub','',true);
 execute 'set local role anon';
 result:=public.food_cardapio('teste-modo-'||replace(owner1::text,'-',''));
 if result->>'modalidade'<>'marmitaria' or jsonb_array_length(result->'itens')<>1 or result->'itens'->0->>'tipo'<>'marmita' then
  raise exception 'FAIL: incompatible item leaked in public menu';end if;
 begin
  perform public.food_admin_modalidade(shop1,'restaurante');
  raise exception 'FAIL: anonymous admin mutation accepted';
 exception when insufficient_privilege then null;end;
 begin
  perform public.food_pedir('teste-modo-'||replace(owner1::text,'-',''),'Teste pedido','5511999999999','retirada','','na_retirada',
    jsonb_build_array(jsonb_build_object('id',burger,'quantidade',1,'adicionais','[]'::jsonb)),code,10,'');
  raise exception 'FAIL: checkout accepted prior modality item';
 exception when raise_exception then
  if sqlerrm like 'FAIL:%' then raise;end if;
  if sqlerrm not like 'Um item está indisponível%' then raise;end if;
 end;
 result:=public.food_pedir('teste-modo-'||replace(owner1::text,'-',''),'Teste pedido','5511999999999','retirada','','na_retirada',
   jsonb_build_array(jsonb_build_object('id',box,'quantidade',1,'adicionais','[]'::jsonb)),code,25,'');
 if result->'itens'->0->>'tamanho'<>'G' or (result->>'total')::numeric<>25 then raise exception 'FAIL: marmita order size or total incorrect';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 execute 'set local role authenticated';
 perform public.food_admin_modalidade(shop1,'lanchonete');
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 execute 'set local role anon';
 result:=public.food_cardapio('teste-modo-'||replace(owner1::text,'-',''));
 if jsonb_array_length(result->'itens')<>1 or result->'itens'->0->>'tipo'<>'lanche' then raise exception 'FAIL: switching back did not preserve original burger';end if;
 execute 'reset role';
end $test$;
rollback;
select 'PASS: admin-only selection, pending release, permitted product types, tenant isolation, direct API denial, menu filtering, stale cart rejection, marmita size checkout and reversible mode switch; fixtures rolled back.' result;

begin;
do $test$
declare
 owner1 uuid:=gen_random_uuid(); owner2 uuid:=gen_random_uuid(); admin_id uuid;
 shop1 uuid; shop2 uuid; burger uuid; pedido1 uuid; pedido2 uuid;
 result jsonb; forecast jsonb; movement uuid:=gen_random_uuid(); closing uuid:=gen_random_uuid();
 code1 text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 code2 text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 select usuario into admin_id from business_private.administradores limit 1;
 if admin_id is null then raise exception 'Missing administrator fixture';end if;
 insert into auth.users(id,email) values(owner1,owner1::text||'@example.invalid'),(owner2,owner2::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 execute 'set local role authenticated';
 shop1:=public.food_cadastrar('Gestao teste 1','teste-gestao-'||replace(owner1::text,'-',''));
 begin
  perform public.food_admin_gestao(shop1,true);raise exception 'FAIL: owner released own management';
 exception when insufficient_privilege then null;end;
 begin
  update public.food_assinaturas set gestao_liberada=true where empresa_id=shop1;raise exception 'FAIL: direct release';
 exception when insufficient_privilege then null;end;
 begin
  perform public.food_gestao(shop1);raise exception 'FAIL: essential accessed management';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',owner2::text,true);
 shop2:=public.food_cadastrar('Gestao teste 2','teste-gestao-'||replace(owner2::text,'-',''));
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform public.food_admin_modalidade(shop1,'lanchonete');
 perform public.food_admin_gestao(shop1,true);
 perform public.food_admin_salvar(shop1,'essencial',true,null);
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 begin
  perform public.food_gestao(shop1);raise exception 'FAIL: essential bypassed plan requirement';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform public.food_admin_salvar(shop1,'profissional',true,null);
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 result:=public.food_gestao(shop1,'configurar','{"minutos":30,"capacidade":4}');
 if (result->'config'->>'minutos')::integer<>30 then raise exception 'FAIL: config';end if;
 update public.food_perfis set aberto=true where empresa_id=shop1;
 insert into public.food_itens(empresa_id,nome,preco,tipo) values(shop1,'Burger teste',10,'lanche') returning id into burger;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub','',true);
 execute 'set local role anon';
 result:=public.food_pedir('teste-gestao-'||replace(owner1::text,'-',''),'Cliente teste','5511999999999','retirada','','na_retirada',
  jsonb_build_array(jsonb_build_object('id',burger,'quantidade',4,'adicionais','[]'::jsonb)),code1,40,'');
 pedido1:=(result->>'id')::uuid;
 if (result->'previsao'->>'minimo')::integer<>30 then raise exception 'FAIL: first batch ETA %',result;end if;
 if result ? 'cliente' or result ? 'endereco' or result ? 'telefone' or result->'previsao' ? 'id' then raise exception 'FAIL: tracking leaked private information';end if;
 result:=public.food_pedir('teste-gestao-'||replace(owner1::text,'-',''),'Cliente teste','5511999999998','retirada','','na_retirada',
  jsonb_build_array(jsonb_build_object('id',burger,'quantidade',4,'adicionais','[]'::jsonb)),code2,40,'');
 pedido2:=(result->>'id')::uuid;
 -- now() is fixed within this test transaction; use explicit creation times to enforce FIFO.
 execute 'reset role';
 update public.food_pedidos set criado_em=now()-interval '1 minute' where id=pedido1;
 execute 'set local role anon';
 result:=public.food_acompanhar(code2);
 if (result->'previsao'->>'minimo')::integer<>60 then raise exception 'FAIL: queue and capacity ETA %',result;end if;
 begin
  perform public.food_gestao(shop1);raise exception 'FAIL: anonymous accessed cash';
 exception when insufficient_privilege then null;end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 execute 'set local role authenticated';
 result:=public.food_gestao(shop1);
 if (result->'vendas'->>'vendas')::numeric<>80 or (result->'totais'->>'recebido')::numeric<>0 then raise exception 'FAIL: sales treated as receipts';end if;
 perform public.food_atualizar_pedido(shop1,pedido1,'preparando','confirmado');
 perform public.food_atualizar_pedido(shop1,pedido1,null,'confirmado');
 result:=public.food_gestao(shop1);
 if (result->'totais'->>'recebido')::numeric<>40 then raise exception 'FAIL: duplicate receipt';end if;
 begin
  perform public.food_gestao(shop1,'estorno',jsonb_build_object('id',gen_random_uuid(),'pedido',pedido1,'valor',41,'descricao','Teste'));
  raise exception 'FAIL: over refund';
 exception when raise_exception then if sqlerrm not like 'Estorno maior%' then raise;end if;end;
 perform public.food_gestao(shop1,'abertura',jsonb_build_object('id',gen_random_uuid(),'valor',100,'descricao','Inicial'));
 perform public.food_gestao(shop1,'despesa',jsonb_build_object('id',movement,'valor',10,'descricao','Despesa teste'));
 perform public.food_gestao(shop1,'despesa',jsonb_build_object('id',movement,'valor',10,'descricao','Despesa teste'));
 result:=public.food_gestao(shop1,'estorno',jsonb_build_object('id',gen_random_uuid(),'pedido',pedido1,'valor',20,'descricao','Devolvido teste'));
 if (result->'totais'->>'saldo')::numeric<>110 then raise exception 'FAIL: balance %',result;end if;
 result:=public.food_gestao(shop1,'conferir',jsonb_build_object('id',closing,'valor',108));
 if (result->'conferencia'->>'esperado')::numeric<>110 or (result->'conferencia'->>'informado')::numeric<>108 then raise exception 'FAIL: reconciliation';end if;
 perform public.food_gestao(shop1,'despesa',jsonb_build_object('id',gen_random_uuid(),'valor',1,'descricao','Depois da conferencia'));
 result:=public.food_gestao(shop1);
 if not (result->>'apos_conferencia')::boolean then raise exception 'FAIL: late movement hidden';end if;
 perform public.food_atualizar_pedido(shop1,pedido1,'cancelado',null);
 result:=public.food_gestao(shop1);
 if (result->'totais'->>'recebido')::numeric<>40 or (result->'totais'->>'estornos')::numeric<>20 then raise exception 'FAIL: cancel silently refunded';end if;
 perform set_config('request.jwt.claim.sub',owner2::text,true);
 begin
  perform public.food_gestao(shop1);raise exception 'FAIL: tenant leak';
 exception when insufficient_privilege then null;end;
 begin
  perform food_private.previsoes(shop1);raise exception 'FAIL: private queue callable';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform public.food_admin_salvar(shop1,'profissional',true,(now() at time zone 'America/Sao_Paulo')::date-1);
 perform set_config('request.jwt.claim.sub',owner1::text,true);
 begin
  perform public.food_gestao(shop1);raise exception 'FAIL: expired plan';
 exception when insufficient_privilege then null;end;
 -- Essential/manual actions and tracking still work after the premium feature expires.
 perform public.food_atualizar_pedido(shop1,pedido2,'preparando',null);
 result:=public.food_acompanhar(code2);
 if result->'previsao'<>'null'::jsonb or result->>'status'<>'preparando' then raise exception 'FAIL: feature gate/manual regression';end if;
 execute 'reset role';
 if not exists(select from public.food_pedidos where id=pedido2 and preparo_iniciado_em is not null) then raise exception 'FAIL: prep timestamp';end if;
end $test$;
rollback;
select 'PASS: gating, tenant isolation, queue, receipts, refunds, reconciliation and manual status' as result;

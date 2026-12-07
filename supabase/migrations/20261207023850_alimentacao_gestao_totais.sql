create or replace function food_private.gestao(p_empresa uuid,p_acao text,p_dados jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 dia date:=coalesce((p_dados->>'data')::date,(now() at time zone 'America/Sao_Paulo')::date);
 hoje date:=(now() at time zone 'America/Sao_Paulo')::date;
 valor numeric; pedido public.food_pedidos; recebido numeric; devolvido numeric; ident uuid;
 totais jsonb; vendas jsonb; resumo jsonb; config jsonb; conferencia jsonb;
begin
 if auth.uid() is null or not food_private.owns(p_empresa) or not food_private.gestao_ativa(p_empresa) then
  raise exception 'Gestão Profissional não liberada para esta conta.' using errcode='42501';end if;
 if p_acao not in ('ler','configurar','despesa','estorno','abertura','conferir') or p_acao is null then
  raise exception 'Operação inválida.';end if;
 if dia>hoje then raise exception 'Selecione uma data até hoje.';end if;
 if p_acao<>'ler' then
  perform pg_advisory_xact_lock(hashtextextended('food-caixa:'||p_empresa::text,0));
 end if;
 if p_acao='configurar' then
  insert into food_private.gestao_config(empresa_id,minutos,capacidade)
   values(p_empresa,(p_dados->>'minutos')::integer,(p_dados->>'capacidade')::integer)
   on conflict(empresa_id) do update set minutos=excluded.minutos,capacidade=excluded.capacidade;
 elsif p_acao in ('despesa','estorno','abertura','conferir') then
  if dia<>hoje then raise exception 'Registre movimentações e conferências na data de hoje.';end if;
  valor:=(p_dados->>'valor')::numeric;
  if valor is null or valor<0 or valor>9999999 or valor<>round(valor,2) or (valor=0 and p_acao in ('despesa','estorno')) then
   raise exception 'Informe um valor válido com até duas casas decimais.';end if;
  ident:=(p_dados->>'id')::uuid;
  if ident is null then raise exception 'Atualize a página e tente novamente.';end if;
  -- Idempotent retries return the saved result, never a duplicate financial movement.
  if exists(select from food_private.movimentos where id=ident and empresa_id=p_empresa) or
    exists(select from food_private.conferencias where id=ident and empresa_id=p_empresa) then
   return food_private.gestao(p_empresa,'ler',jsonb_build_object('data',dia));
  end if;
  if p_acao='estorno' then
   select * into pedido from public.food_pedidos where id=(p_dados->>'pedido')::uuid and empresa_id=p_empresa;
   if not found then raise exception 'Pedido indisponível para esta conta.';end if;
   select coalesce(sum(m.valor) filter(where m.tipo='recebimento'),0),coalesce(sum(m.valor) filter(where m.tipo='estorno'),0)
    into recebido,devolvido from food_private.movimentos m where m.pedido_id=pedido.id;
   if valor>recebido-devolvido then raise exception 'Estorno maior que o saldo recebido deste pedido.';end if;
  end if;
  if p_acao<>'conferir' then
   if length(trim(coalesce(p_dados->>'descricao',''))) not between 1 and 250 then raise exception 'Informe a descrição do movimento.';end if;
   insert into food_private.movimentos(id,empresa_id,pedido_id,tipo,valor,descricao,autor)
    values(ident,p_empresa,case when p_acao='estorno' then pedido.id else null end,p_acao,valor,trim(p_dados->>'descricao'),auth.uid());
  end if;
 end if;
 select jsonb_build_object('abertura',coalesce(sum(m.valor) filter(where m.tipo='abertura'),0),
  'recebido',coalesce(sum(m.valor) filter(where m.tipo='recebimento'),0),'despesas',coalesce(sum(m.valor) filter(where m.tipo='despesa'),0),
  'estornos',coalesce(sum(m.valor) filter(where m.tipo='estorno'),0),
  'abertura_registrada',count(*) filter(where m.tipo='abertura')>0,
  'historico_aproximado',count(*) filter(where m.historico)>0)
  into totais from food_private.movimentos m where m.empresa_id=p_empresa and m.data=dia;
 totais:=totais||jsonb_build_object('saldo',(totais->>'abertura')::numeric+(totais->>'recebido')::numeric-(totais->>'despesas')::numeric-(totais->>'estornos')::numeric);
 if p_acao='conferir' then
  insert into food_private.conferencias(id,empresa_id,data,esperado,informado,autor)
   values(ident,p_empresa,dia,(totais->>'saldo')::numeric,valor,auth.uid());
 end if;
 select jsonb_build_object('vendas',coalesce(sum(total) filter(where status<>'cancelado'),0),
  'pendente',coalesce(sum(total) filter(where pagamento='pendente' and status<>'cancelado'),0),
  'pedidos',count(*) filter(where status<>'cancelado'),'cancelados',count(*) filter(where status='cancelado'))
  into vendas from public.food_pedidos where empresa_id=p_empresa
  and criado_em>=dia::timestamp at time zone 'America/Sao_Paulo' and criado_em<(dia+1)::timestamp at time zone 'America/Sao_Paulo';
 select to_jsonb(c)-'empresa_id' into config from food_private.gestao_config c where empresa_id=p_empresa;
 select to_jsonb(c)-'empresa_id'-'autor' into conferencia from food_private.conferencias c where empresa_id=p_empresa and data=dia order by criado_em desc limit 1;
 return jsonb_build_object('data',dia,'totais',totais,'vendas',vendas,'config',coalesce(config,'{"minutos":30,"capacidade":4}'::jsonb),
  'previsoes',food_private.previsoes(p_empresa),'conferencia',conferencia,
  'apos_conferencia',exists(select from food_private.movimentos m where m.empresa_id=p_empresa and m.data=dia and m.criado_em>(conferencia->>'criado_em')::timestamptz),
  'movimentos',coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em desc) from (
   select m.id,m.pedido_id,m.tipo,m.valor,m.descricao,m.criado_em,m.historico from food_private.movimentos m where m.empresa_id=p_empresa and m.data=dia order by m.criado_em desc limit 100) x),'[]'::jsonb),
  'quantidade_movimentos',(select count(*) from food_private.movimentos where empresa_id=p_empresa and data=dia));
end $$;

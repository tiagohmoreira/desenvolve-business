-- Professional management is explicitly released by the chief administrator.
alter table public.food_assinaturas add column gestao_liberada boolean not null default false;
alter table public.food_pedidos add column preparo_iniciado_em timestamptz;

create table food_private.gestao_config (
 empresa_id uuid primary key references public.food_perfis(empresa_id),
 minutos integer not null default 30 check(minutos between 1 and 240),
 capacidade integer not null default 4 check(capacidade between 1 and 50)
);
create table food_private.movimentos (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.food_perfis(empresa_id),
 pedido_id uuid references public.food_pedidos(id),
 tipo text not null check(tipo in ('recebimento','despesa','estorno','abertura')),
 valor numeric(12,2) not null check(valor between 0 and 9999999),
 descricao text not null check(length(descricao) between 1 and 250),
 criado_em timestamptz not null default clock_timestamp(),
 data date not null default (now() at time zone 'America/Sao_Paulo')::date,
 historico boolean not null default false,
 autor uuid
);
create unique index food_recebimento_unico on food_private.movimentos(pedido_id) where tipo='recebimento';
create unique index food_abertura_unica on food_private.movimentos(empresa_id,data) where tipo='abertura';
create index food_movimentos_empresa_data on food_private.movimentos(empresa_id,data,criado_em);
create table food_private.conferencias (
 id uuid primary key,
 empresa_id uuid not null references public.food_perfis(empresa_id),
 data date not null,
 esperado numeric(12,2) not null,
 informado numeric(12,2) not null check(informado between 0 and 9999999),
 criado_em timestamptz not null default clock_timestamp(),
 autor uuid not null
);
create index food_conferencias_empresa_data on food_private.conferencias(empresa_id,data,criado_em desc);
alter table food_private.gestao_config enable row level security;
alter table food_private.movimentos enable row level security;
alter table food_private.conferencias enable row level security;
revoke all on food_private.gestao_config,food_private.movimentos,food_private.conferencias from public,anon,authenticated;

create function food_private.gestao_ativa(p_empresa uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.food_assinaturas where empresa_id=p_empresa and gestao_liberada
 and plano in ('profissional','premium') and business_private.publicavel(ativa,vence_em))
$$;

-- The trigger also records Essential receipts, so a later upgrade has a consistent ledger.
create function food_private.registrar_recebimento() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='preparando' and old.status<>'preparando' then new.preparo_iniciado_em:=now();end if;
 if new.pagamento='confirmado' and old.pagamento<>'confirmado' then
  if new.status='cancelado' then raise exception 'Não é possível receber um pedido cancelado.';end if;
  perform pg_advisory_xact_lock(hashtextextended('food-caixa:'||new.empresa_id::text,0));
  insert into food_private.movimentos(empresa_id,pedido_id,tipo,valor,descricao,autor)
   values(new.empresa_id,new.id,'recebimento',new.total,'Recebimento do pedido '||left(new.id::text,8),auth.uid())
   on conflict do nothing;
 end if;
 return new;
end $$;
create trigger food_recebimento before update on public.food_pedidos for each row execute function food_private.registrar_recebimento();
-- Existing confirmations have no separate payment timestamp: explicitly mark their approximate date.
insert into food_private.movimentos(empresa_id,pedido_id,tipo,valor,descricao,criado_em,data,historico)
select empresa_id,id,'recebimento',total,'Recebimento anterior: data aproximada',atualizado_em,
 (atualizado_em at time zone 'America/Sao_Paulo')::date,true from public.food_pedidos where pagamento='confirmado';

create function food_private.previsoes(p_empresa uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 minutos integer:=30; capacidade integer:=4; pistas numeric[]; pedido record; quantidade integer;
 unidade integer; pista integer; i integer; duracao numeric; fim numeric; resultado jsonb:='[]'; pos integer:=0;
begin
 if not food_private.gestao_ativa(p_empresa) then return '[]'::jsonb;end if;
 select c.minutos,c.capacidade into minutos,capacidade from food_private.gestao_config c where empresa_id=p_empresa;
 minutos:=coalesce(minutos,30);capacidade:=coalesce(capacidade,4);
 pistas:=array_fill(0::numeric,array[capacidade]);
 for pedido in select * from public.food_pedidos where empresa_id=p_empresa and status in ('recebido','preparando')
  order by (status='preparando') desc,criado_em,id loop
  pos:=pos+1;
  select greatest(1,coalesce(sum((item->>'quantidade')::integer) filter(where coalesce(item->>'tipo','lanche') not in ('bebida','sobremesa')),0))
   into quantidade from jsonb_array_elements(pedido.itens) item;
  duracao:=minutos;
  if pedido.status='preparando' then
   duracao:=greatest(5,minutos-extract(epoch from(now()-coalesce(pedido.preparo_iniciado_em,pedido.atualizado_em)))/60);
  end if;
  fim:=0;
  for unidade in 1..quantidade loop
   pista:=1;
   for i in 1..capacidade loop if pistas[i]<pistas[pista] then pista:=i;end if;end loop;
   pistas[pista]:=pistas[pista]+duracao;fim:=greatest(fim,pistas[pista]);
  end loop;
  resultado:=resultado||jsonb_build_array(jsonb_build_object('id',pedido.id,'posicao',pos,'unidades',quantidade,
   'minimo',ceil(fim),'maximo',ceil(fim*1.25+5)));
 end loop;
 return resultado;
end $$;

create function food_private.gestao(p_empresa uuid,p_acao text,p_dados jsonb) returns jsonb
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
   select coalesce(sum(m.valor) filter(where tipo='recebimento'),0),coalesce(sum(m.valor) filter(where tipo='estorno'),0)
    into recebido,devolvido from food_private.movimentos m where m.pedido_id=pedido.id;
   if valor>recebido-devolvido then raise exception 'Estorno maior que o saldo recebido deste pedido.';end if;
  end if;
  if p_acao<>'conferir' then
   if length(trim(coalesce(p_dados->>'descricao',''))) not between 1 and 250 then raise exception 'Informe a descrição do movimento.';end if;
   insert into food_private.movimentos(id,empresa_id,pedido_id,tipo,valor,descricao,autor)
    values(ident,p_empresa,case when p_acao='estorno' then pedido.id else null end,p_acao,valor,trim(p_dados->>'descricao'),auth.uid());
  end if;
 end if;
 select jsonb_build_object('abertura',coalesce(sum(valor) filter(where tipo='abertura'),0),
  'recebido',coalesce(sum(valor) filter(where tipo='recebimento'),0),'despesas',coalesce(sum(valor) filter(where tipo='despesa'),0),
  'estornos',coalesce(sum(valor) filter(where tipo='estorno'),0),
  'abertura_registrada',count(*) filter(where tipo='abertura')>0,
  'historico_aproximado',count(*) filter(where historico)>0)
  into totais from food_private.movimentos where empresa_id=p_empresa and data=dia;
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
   select id,pedido_id,tipo,valor,descricao,criado_em,historico from food_private.movimentos where empresa_id=p_empresa and data=dia order by criado_em desc limit 100) x),'[]'::jsonb),
  'quantidade_movimentos',(select count(*) from food_private.movimentos where empresa_id=p_empresa and data=dia));
end $$;
create function public.food_gestao(p_empresa uuid,p_acao text default 'ler',p_dados jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select food_private.gestao(p_empresa,p_acao,p_dados) $$;

create function food_private.admin_gestao(p_empresa uuid,p_liberada boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 update public.food_assinaturas set gestao_liberada=p_liberada where empresa_id=p_empresa;
 if not found then raise exception 'Estabelecimento não encontrado.';end if;
end $$;
create function public.food_admin_gestao(p_empresa uuid,p_liberada boolean) returns void
language sql security invoker set search_path='' as $$ select food_private.admin_gestao(p_empresa,p_liberada) $$;

create or replace function food_private.admin_listar() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.nome) from (
 select e.id,e.nome,p.slug,p.modalidade,a.plano,a.ativa,a.vence_em,a.gestao_liberada from public.food_assinaturas a
 join public.food_perfis p using(empresa_id) join public.empresas e on e.id=p.empresa_id) x),'[]');
end $$;

create or replace function food_private.acompanhar(p_codigo text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare resultado jsonb; empresa uuid; previsao jsonb;
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Link do pedido indisponível.';end if;
 select jsonb_build_object('id',o.id,'status',o.status,'modalidade',o.modalidade,
 'itens',o.itens,'subtotal',o.subtotal,'taxa_entrega',o.taxa_entrega,'total',o.total,
 'forma_pagamento',o.forma_pagamento,'pagamento',o.pagamento,'criado_em',o.criado_em,
 'nome_loja',e.nome,'whatsapp',p.whatsapp,'pix',case when o.forma_pagamento='pix' then o.pix_chave else null end),o.empresa_id
 into resultado,empresa from public.food_pedidos o join public.food_perfis p using(empresa_id)
 join public.empresas e on e.id=o.empresa_id where o.codigo_hash=sha256(convert_to(p_codigo,'UTF8'));
 if resultado is null then raise exception 'Link do pedido indisponível.';end if;
 if resultado->>'status' in ('recebido','preparando') then
  select x-'id' into previsao from jsonb_array_elements(food_private.previsoes(empresa)) x where x->>'id'=resultado->>'id';
 end if;
 return resultado||jsonb_build_object('previsao',previsao);
end $$;

revoke execute on function food_private.gestao_ativa(uuid),food_private.registrar_recebimento(),food_private.previsoes(uuid),
 food_private.gestao(uuid,text,jsonb),public.food_gestao(uuid,text,jsonb),
 food_private.admin_gestao(uuid,boolean),public.food_admin_gestao(uuid,boolean) from public,anon,authenticated;
grant execute on function food_private.gestao(uuid,text,jsonb),public.food_gestao(uuid,text,jsonb),
 food_private.admin_gestao(uuid,boolean),public.food_admin_gestao(uuid,boolean) to authenticated;
notify pgrst,'reload schema';

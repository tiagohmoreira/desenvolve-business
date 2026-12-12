create schema growth_private;
grant usage on schema growth_private to anon, authenticated;

create function growth_private.nivel(p_empresa uuid) returns integer
language sql stable security definer set search_path='' as $$
 select coalesce((select case when a.ativa and (a.vence_em is null or a.vence_em >= (now() at time zone 'America/Sao_Paulo')::date)
 then case lower(trim(a.plano)) when 'premium' then 3 when 'profissional' then 2 when 'essencial' then 1
 when 'clinica' then 1 when 'clínica' then 1 when 'barbearia' then 1 when 'alimentacao' then 1 when 'alimentação' then 1 else 0 end else 0 end
 from (select empresa_id,plano,ativa,vence_em from public.food_assinaturas union all
 select empresa_id,plano,ativa,vence_em from public.clinic_assinaturas union all
 select empresa_id,plano,ativa,vence_em from public.barber_assinaturas union all
 select empresa_id,plano,ativa,vence_em from public.auto_assinaturas) a where a.empresa_id=p_empresa limit 1),0)
$$;
create function growth_private.owner_has(p_empresa uuid,p_nivel integer) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select from public.empresas e where e.id=p_empresa and e.proprietario_id=auth.uid())
 and growth_private.nivel(p_empresa)>=p_nivel
$$;

create table growth_private.config (
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 retorno_dias integer not null default 30 check(retorno_dias between 1 and 365),
 fidelidade_ativa boolean not null default false,
 fidelidade_iniciada boolean not null default false,
 fidelidade_meta integer not null default 10 check(fidelidade_meta between 2 and 100),
 fidelidade_premio text not null default '' check(length(fidelidade_premio)<=200),
 fidelidade_desde timestamptz not null default now()
);
create table growth_private.contatos (
 id uuid primary key default gen_random_uuid(), empresa_id uuid not null references public.empresas(id) on delete cascade,
 cliente text not null check(length(trim(cliente)) between 2 and 100), telefone text not null check(telefone ~ '^[1-9][0-9]{9,14}$'),
 interesse text not null default '' check(length(interesse)<=250), finalidade text not null default 'compra' check(finalidade in ('compra','locacao')),
 status text not null default 'novo' check(status in ('novo','contato','negociacao','ganho','perdido')),
 nota text not null default '' check(length(nota)<=1000), retorno_em date, ultimo_contato timestamptz,
 criado_em timestamptz not null default now()
);
create index growth_contatos_empresa on growth_private.contatos(empresa_id,status,retorno_em);
create table growth_private.espera (
 id uuid primary key default gen_random_uuid(), empresa_id uuid not null references public.empresas(id) on delete cascade,
 cliente text not null check(length(trim(cliente)) between 2 and 100),telefone text not null check(telefone ~ '^[1-9][0-9]{9,14}$'),
 servico_id uuid not null, profissional_id uuid not null, dia date not null,
 status text not null default 'aguardando' check(status in ('aguardando','contatado','agendado','cancelado')),
 criado_em timestamptz not null default now()
);
create index growth_espera_empresa on growth_private.espera(empresa_id,status,dia);
create table growth_private.consentimentos (
 empresa_id uuid not null references public.empresas(id) on delete cascade, telefone text not null,
 aceito boolean not null, atualizado_em timestamptz not null default now(), primary key(empresa_id,telefone)
);
create table growth_private.resgates (
 id uuid primary key default gen_random_uuid(),empresa_id uuid not null references public.empresas(id) on delete cascade,
 telefone text not null, meta integer not null, premio text not null, criado_em timestamptz not null default now()
);
create index growth_resgates_empresa on growth_private.resgates(empresa_id,telefone);
create table growth_private.movimentos (
 id uuid primary key,empresa_id uuid not null references public.empresas(id) on delete cascade,
 tipo text not null check(tipo in ('entrada','despesa')),descricao text not null check(length(trim(descricao)) between 2 and 250),
 valor numeric(12,2) not null check(valor>0 and valor<=999999999),data date not null,criado_em timestamptz not null default now()
);
create index growth_movimentos_empresa on growth_private.movimentos(empresa_id,data);
create table growth_private.rastreios (
 pedido_id uuid primary key references public.food_pedidos(id) on delete cascade, empresa_id uuid not null references public.empresas(id),
 codigo_hash bytea not null unique, expira_em timestamptz not null default now()+interval '24 hours',
 latitude double precision,longitude double precision,precisao double precision,atualizado_em timestamptz
);
alter table growth_private.config enable row level security;
alter table growth_private.contatos enable row level security;
alter table growth_private.espera enable row level security;
alter table growth_private.consentimentos enable row level security;
alter table growth_private.resgates enable row level security;
alter table growth_private.movimentos enable row level security;
alter table growth_private.rastreios enable row level security;
revoke all on all tables in schema growth_private from public,anon,authenticated;

alter table public.clinic_agendamentos add column confirmado_em timestamptz;
alter table public.barber_agendamentos add column confirmado_em timestamptz;
create function growth_private.reset_confirmation() returns trigger language plpgsql set search_path='' as $$
begin if new.inicio is distinct from old.inicio or new.cancelado then new.confirmado_em:=null;end if;return new;end $$;
create trigger growth_clinic_confirmation before update on public.clinic_agendamentos for each row execute function growth_private.reset_confirmation();
create trigger growth_barber_confirmation before update on public.barber_agendamentos for each row execute function growth_private.reset_confirmation();

create function growth_private.contexto(p_empresa uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not exists(select from public.empresas where id=p_empresa and proprietario_id=auth.uid()) then raise exception 'Acesso reservado ao proprietário.' using errcode='42501';end if;
 n:=growth_private.nivel(p_empresa);
 return jsonb_build_object('nivel',n,'profissional',n>=2,'premium',n>=3,'whatsapp_automatico',false);
end $$;
create function public.business_beneficios(p_empresa uuid) returns jsonb language sql stable set search_path='' as $$ select growth_private.contexto(p_empresa) $$;

create function growth_private.aceitar_retorno(p_segmento text,p_codigo text,p_aceito boolean) returns void
language plpgsql security definer set search_path='' as $$
declare empresa uuid; phone text;
begin
 if p_aceito is null or coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Link inválido.';end if;
 if p_segmento='alimentacao' then select empresa_id,telefone into empresa,phone from public.food_pedidos where codigo_hash=sha256(convert_to(p_codigo,'UTF8'));
 elsif p_segmento='clinica' then select empresa_id,telefone into empresa,phone from public.clinic_agendamentos where codigo_gestao_hash=sha256(convert_to(p_codigo,'UTF8'));
 elsif p_segmento='barbearia' then select empresa_id,telefone into empresa,phone from public.barber_agendamentos where codigo_gestao_hash=sha256(convert_to(p_codigo,'UTF8'));
 else raise exception 'Segmento inválido.';end if;
 if empresa is null then raise exception 'Link inválido.';end if;
 insert into growth_private.consentimentos(empresa_id,telefone,aceito) values(empresa,phone,p_aceito)
 on conflict(empresa_id,telefone) do update set aceito=excluded.aceito,atualizado_em=now();
end $$;
create function public.business_aceitar_retorno(p_segmento text,p_codigo text,p_aceito boolean) returns void language sql set search_path='' as $$ select growth_private.aceitar_retorno(p_segmento,p_codigo,p_aceito) $$;

create function growth_private.confirmar(p_segmento text,p_codigo text) returns void language plpgsql security definer set search_path='' as $$
declare ag record;
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Link inválido.';end if;
 if p_segmento='clinica' then
 update public.clinic_agendamentos set confirmado_em=now() where codigo_gestao_hash=sha256(convert_to(p_codigo,'UTF8')) and not cancelado and realizado_em is null and inicio>now() and growth_private.nivel(empresa_id)>0 returning id into ag;
 elsif p_segmento='barbearia' then
 update public.barber_agendamentos set confirmado_em=now() where codigo_gestao_hash=sha256(convert_to(p_codigo,'UTF8')) and not cancelado and realizado_em is null and inicio>now() and growth_private.nivel(empresa_id)>0 returning id into ag;
 else raise exception 'Segmento inválido.';end if;
 if not found then raise exception 'Esta reserva não pode mais ser confirmada.';end if;
end $$;
create function public.business_confirmar_reserva(p_segmento text,p_codigo text) returns void language sql set search_path='' as $$ select growth_private.confirmar(p_segmento,p_codigo) $$;

create function growth_private.entrar_espera(p_segmento text,p_slug text,p_cliente text,p_telefone text,p_servico uuid,p_profissional uuid,p_dia date,p_aceito boolean) returns void
language plpgsql security definer set search_path='' as $$
declare empresa uuid;
begin
 if not coalesce(p_aceito,false) or length(trim(coalesce(p_cliente,''))) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' then raise exception 'Informe nome, WhatsApp e autorize o aviso sobre a vaga.';end if;
 if p_dia is null or p_dia not between (now() at time zone 'America/Sao_Paulo')::date and (now() at time zone 'America/Sao_Paulo')::date+60 then raise exception 'Escolha um dia nos próximos 60 dias.';end if;
 if p_segmento='clinica' then
 select p.empresa_id into empresa from public.clinic_perfis p join public.clinic_servicos s on s.empresa_id=p.empresa_id and s.id=p_servico and s.ativo join public.clinic_profissionais r on r.empresa_id=p.empresa_id and r.id=p_profissional and r.ativo where p.slug=p_slug;
 elsif p_segmento='barbearia' then
 select p.empresa_id into empresa from public.barber_perfis p join public.barber_servicos s on s.empresa_id=p.empresa_id and s.id=p_servico and s.ativo join public.barber_profissionais r on r.empresa_id=p.empresa_id and r.id=p_profissional and r.ativo where p.slug=p_slug;
 else raise exception 'Segmento inválido.';end if;
 if empresa is null or growth_private.nivel(empresa)<2 then raise exception 'Lista de espera indisponível.';end if;
 perform pg_advisory_xact_lock(hashtextextended(empresa::text||p_telefone,11));
 if exists(select from growth_private.espera where empresa_id=empresa and telefone=p_telefone and servico_id=p_servico and profissional_id=p_profissional and dia=p_dia and status='aguardando') then return;end if;
 if (select count(*) from growth_private.espera where empresa_id=empresa and telefone=p_telefone and criado_em>now()-interval '1 day')>=5 then raise exception 'Limite de solicitações atingido. Fale com o estabelecimento.';end if;
 insert into growth_private.espera(empresa_id,cliente,telefone,servico_id,profissional_id,dia) values(empresa,trim(p_cliente),p_telefone,p_servico,p_profissional,p_dia);
end $$;
create function public.business_entrar_espera(p_segmento text,p_slug text,p_cliente text,p_telefone text,p_servico uuid,p_profissional uuid,p_dia date,p_aceito boolean) returns void language sql set search_path='' as $$ select growth_private.entrar_espera(p_segmento,p_slug,p_cliente,p_telefone,p_servico,p_profissional,p_dia,p_aceito) $$;
create function growth_private.espera_disponivel(p_segmento text,p_slug text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select growth_private.nivel(empresa_id)>=2 from (select empresa_id,slug,'clinica'::text segmento from public.clinic_perfis union all select empresa_id,slug,'barbearia' from public.barber_perfis) p where p.segmento=p_segmento and p.slug=p_slug),false)
$$;
create function public.business_espera_disponivel(p_segmento text,p_slug text) returns boolean language sql stable set search_path='' as $$ select growth_private.espera_disponivel(p_segmento,p_slug) $$;

create function growth_private.novo_interessado(p_slug text,p_veiculo uuid,p_cliente text,p_telefone text,p_finalidade text,p_aceito boolean) returns void language plpgsql security definer set search_path='' as $$
declare empresa uuid; carro text;
begin
 if not coalesce(p_aceito,false) or length(trim(coalesce(p_cliente,''))) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' or p_finalidade is null or p_finalidade not in ('compra','locacao') then raise exception 'Informe seus dados e autorize o contato sobre este veículo.';end if;
 select p.empresa_id,concat_ws(' ',v.marca,v.modelo,v.versao,v.ano_modelo) into empresa,carro from public.auto_perfis p join public.auto_veiculos v on v.empresa_id=p.empresa_id
 where p.slug=p_slug and v.id=p_veiculo and v.publicado and v.status='disponivel' and ((p_finalidade='compra' and v.venda_ativa) or (p_finalidade='locacao' and v.aluguel_ativo));
 if empresa is null or growth_private.nivel(empresa)<2 then raise exception 'Solicitação indisponível. Consulte a loja pelo WhatsApp.';end if;
 perform pg_advisory_xact_lock(hashtextextended(empresa::text||p_telefone,12));
 if (select count(*) from growth_private.contatos where empresa_id=empresa and telefone=p_telefone and criado_em>now()-interval '1 hour')>=5 then raise exception 'Limite de solicitações atingido.';end if;
 insert into growth_private.contatos(empresa_id,cliente,telefone,interesse,finalidade) values(empresa,trim(p_cliente),p_telefone,left(carro,250),p_finalidade);
end $$;
create function public.business_auto_interesse(p_slug text,p_veiculo uuid,p_cliente text,p_telefone text,p_finalidade text,p_aceito boolean) returns void language sql set search_path='' as $$ select growth_private.novo_interessado(p_slug,p_veiculo,p_cliente,p_telefone,p_finalidade,p_aceito) $$;

create function growth_private.fidelidade(p_empresa uuid,p_telefone text,p_resgatar boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare c growth_private.config; total integer; usados integer; pontos integer;
begin
 if not growth_private.owner_has(p_empresa,2) then raise exception 'Requer assinatura Profissional ativa.' using errcode='42501';end if;
 if coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' then raise exception 'Informe o WhatsApp com DDI e DDD.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_empresa::text||p_telefone,13));
 select * into c from growth_private.config where empresa_id=p_empresa;
 if not found or not c.fidelidade_ativa then raise exception 'Configure e ative a fidelidade primeiro.';end if;
 select count(*) into total from public.food_pedidos o where o.empresa_id=p_empresa and o.telefone=p_telefone and o.status='entregue' and o.pagamento='confirmado' and o.criado_em>=c.fidelidade_desde
 and not exists(select from food_private.movimentos m where m.pedido_id=o.id and m.tipo='estorno');
 select coalesce(sum(meta),0) into usados from growth_private.resgates where empresa_id=p_empresa and telefone=p_telefone;
 pontos:=greatest(total-usados,0);
 if p_resgatar then
 if pontos<c.fidelidade_meta then raise exception 'Ainda não há pedidos suficientes para resgate.';end if;
 insert into growth_private.resgates(empresa_id,telefone,meta,premio) values(p_empresa,p_telefone,c.fidelidade_meta,c.fidelidade_premio);
 pontos:=pontos-c.fidelidade_meta;
 end if;
 return jsonb_build_object('pontos',pontos,'meta',c.fidelidade_meta,'premio',c.fidelidade_premio,'resgates',coalesce((select jsonb_agg(to_jsonb(r)-'empresa_id'-'telefone' order by criado_em desc) from (select * from growth_private.resgates where empresa_id=p_empresa and telefone=p_telefone order by criado_em desc limit 20) r),'[]'));
end $$;
create function public.business_fidelidade(p_empresa uuid,p_telefone text,p_resgatar boolean default false) returns jsonb language sql set search_path='' as $$ select growth_private.fidelidade(p_empresa,p_telefone,p_resgatar) $$;

create function growth_private.painel(p_empresa uuid,p_acao text default 'consultar',p_dados jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare segmento text;cfg growth_private.config; v_inicio date; v_fim date; historico jsonb; clientes jsonb; lembretes jsonb:='[]'; fila jsonb:='[]'; contatos jsonb:='[]';
 feitos integer:=0;cancelados integer:=0;recebido numeric:=0;devolvido numeric:=0;despesas numeric:=0; anteriores integer:=0; ranking jsonb:='[]';v_id uuid;
begin
 if not growth_private.owner_has(p_empresa,2) then raise exception 'Requer assinatura Profissional ativa.' using errcode='42501';end if;
 select e.segmento into segmento from public.empresas e where e.id=p_empresa;
 insert into growth_private.config(empresa_id) values(p_empresa) on conflict do nothing;
 select * into cfg from growth_private.config where empresa_id=p_empresa for update;
 if p_acao='configurar' then
 if coalesce((p_dados->>'fidelidade_ativa')::boolean,false) and (segmento<>'alimentacao' or length(trim(coalesce(p_dados->>'fidelidade_premio','')))<2) then raise exception 'Descreva o benefício da fidelidade.';end if;
 update growth_private.config set fidelidade_desde=case when not fidelidade_iniciada and coalesce((p_dados->>'fidelidade_ativa')::boolean,false) then now() else fidelidade_desde end,fidelidade_iniciada=fidelidade_iniciada or coalesce((p_dados->>'fidelidade_ativa')::boolean,false),retorno_dias=coalesce((p_dados->>'retorno_dias')::integer,retorno_dias),fidelidade_ativa=coalesce((p_dados->>'fidelidade_ativa')::boolean,fidelidade_ativa),fidelidade_meta=coalesce((p_dados->>'fidelidade_meta')::integer,fidelidade_meta),fidelidade_premio=coalesce(p_dados->>'fidelidade_premio',fidelidade_premio) where empresa_id=p_empresa;
 elsif p_acao='contato' then
 if segmento<>'automotivo' then raise exception 'Recurso reservado ao automotivo.';end if;
 v_id:=nullif(p_dados->>'id','')::uuid;
 if v_id is null then insert into growth_private.contatos(empresa_id,cliente,telefone,interesse,finalidade,retorno_em,nota) values(p_empresa,trim(p_dados->>'cliente'),p_dados->>'telefone',coalesce(p_dados->>'interesse',''),coalesce(p_dados->>'finalidade','compra'),nullif(p_dados->>'retorno_em','')::date,coalesce(p_dados->>'nota',''));
 else update growth_private.contatos set status=coalesce(p_dados->>'status',status),nota=coalesce(p_dados->>'nota',nota),retorno_em=nullif(p_dados->>'retorno_em','')::date,ultimo_contato=case when (p_dados->>'contatado')::boolean then now() else ultimo_contato end where empresa_id=p_empresa and contatos.id=v_id;
 if not found then raise exception 'Interessado não encontrado.';end if;end if;
 elsif p_acao='espera' then
 update growth_private.espera set status=p_dados->>'status' where empresa_id=p_empresa and espera.id=(p_dados->>'id')::uuid;
 if not found then raise exception 'Solicitação não encontrada.';end if;
 elsif p_acao='movimento' then
 if segmento='alimentacao' then raise exception 'Use o caixa de alimentação para registrar movimentos.';end if;
 if segmento<>'automotivo' and p_dados->>'tipo'='entrada' then raise exception 'Confirme o pagamento na agenda para registrar recebimentos.';end if;
 insert into growth_private.movimentos(id,empresa_id,tipo,descricao,valor,data) values((p_dados->>'id')::uuid,p_empresa,p_dados->>'tipo',trim(p_dados->>'descricao'),(p_dados->>'valor')::numeric,(p_dados->>'data')::date) on conflict(id) do nothing;
 elsif p_acao<>'consultar' then raise exception 'Ação inválida.';end if;
 v_inicio:=coalesce(nullif(p_dados->>'inicio','')::date,date_trunc('month',now() at time zone 'America/Sao_Paulo')::date);
 v_fim:=coalesce(nullif(p_dados->>'fim','')::date,(now() at time zone 'America/Sao_Paulo')::date);
 if v_fim<v_inicio or v_fim-v_inicio>365 then raise exception 'Selecione um período de até 366 dias.';end if;
 select * into cfg from growth_private.config where empresa_id=p_empresa;
 if segmento='alimentacao' then
 select coalesce(jsonb_agg(jsonb_build_object('cliente',cliente,'telefone',telefone,'data',criado_em,'feito',status='entregue','cancelado',status='cancelado','valor',total,'pago',pagamento='confirmado')),'[]') into historico from public.food_pedidos where empresa_id=p_empresa;
 select coalesce(sum(valor) filter(where tipo='recebimento'),0),coalesce(sum(valor) filter(where tipo='estorno'),0),coalesce(sum(valor) filter(where tipo='despesa'),0) into recebido,devolvido,despesas from food_private.movimentos where empresa_id=p_empresa and data between v_inicio and v_fim;
 elsif segmento='clinica' then
 select coalesce(jsonb_agg(jsonb_build_object('cliente',cliente,'telefone',telefone,'data',inicio,'feito',realizado_em is not null,'cancelado',cancelado,'valor',preco,'pago',pagamento='confirmado')),'[]') into historico from public.clinic_agendamentos where empresa_id=p_empresa;
 select coalesce(jsonb_agg(to_jsonb(a)-'codigo_gestao_hash' order by a.inicio),'[]') into lembretes from public.clinic_agendamentos a where empresa_id=p_empresa and not cancelado and realizado_em is null and a.inicio>now() and a.inicio<=now()+interval '48 hours';
 else
 if segmento='barbearia' then
 select coalesce(jsonb_agg(jsonb_build_object('cliente',cliente,'telefone',telefone,'data',inicio,'feito',realizado_em is not null,'cancelado',cancelado,'valor',preco,'pago',pagamento='confirmado')),'[]') into historico from public.barber_agendamentos where empresa_id=p_empresa;
 select coalesce(jsonb_agg(to_jsonb(a)-'codigo_gestao_hash' order by a.inicio),'[]') into lembretes from public.barber_agendamentos a where empresa_id=p_empresa and not cancelado and realizado_em is null and a.inicio>now() and a.inicio<=now()+interval '48 hours';
 else historico:='[]';end if;end if;
 select count(*) filter(where (x->>'feito')::boolean),count(*) filter(where (x->>'cancelado')::boolean) into feitos,cancelados from jsonb_array_elements(historico) x where ((x->>'data')::timestamptz at time zone 'America/Sao_Paulo')::date between v_inicio and v_fim;
 select count(*) into anteriores from jsonb_array_elements(historico) x where (x->>'feito')::boolean and ((x->>'data')::timestamptz at time zone 'America/Sao_Paulo')::date between v_inicio-(v_fim-v_inicio+1) and v_inicio-1;
 if segmento in ('clinica','barbearia') then select coalesce(sum((x->>'valor')::numeric),0) into recebido from jsonb_array_elements(historico) x where (x->>'pago')::boolean and not (x->>'cancelado')::boolean and ((x->>'data')::timestamptz at time zone 'America/Sao_Paulo')::date between v_inicio and v_fim;end if;
 if segmento<>'alimentacao' then
 select coalesce(sum(valor) filter(where tipo='despesa'),0) into despesas from growth_private.movimentos where empresa_id=p_empresa and data between v_inicio and v_fim;
 if segmento='automotivo' then select coalesce(sum(valor),0) into recebido from growth_private.movimentos where empresa_id=p_empresa and tipo='entrada' and data between v_inicio and v_fim;end if;end if;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.ultimo),'[]') into clientes from (
 select distinct on(x->>'telefone') x->>'telefone' telefone,x->>'cliente' cliente,(x->>'data')::timestamptz ultimo,
 (select count(*) from jsonb_array_elements(historico) y where y->>'telefone'=x->>'telefone' and (y->>'feito')::boolean) visitas,
 coalesce((select aceito from growth_private.consentimentos z where z.empresa_id=p_empresa and z.telefone=x->>'telefone'),false) autorizado
 from jsonb_array_elements(historico) x where (x->>'feito')::boolean order by x->>'telefone',(x->>'data')::timestamptz desc) c;
 select coalesce(jsonb_agg(to_jsonb(w) order by w.dia,w.criado_em),'[]') into fila from (select * from growth_private.espera where empresa_id=p_empresa and status in ('aguardando','contatado') order by dia,criado_em limit 100) w;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.retorno_em nulls last,c.criado_em),'[]') into contatos from (select * from growth_private.contatos where empresa_id=p_empresa order by retorno_em nulls last,criado_em limit 100) c;
 return jsonb_build_object('config',to_jsonb(cfg)-'empresa_id','inicio',v_inicio,'fim',v_fim,'feitos',feitos,'cancelados',cancelados,'recebido',recebido,'devolvido',devolvido,'despesas',despesas,
 'clientes',clientes,'lembretes',lembretes,'espera',fila,'contatos',contatos,
 'espera_total',(select count(*) from growth_private.espera where empresa_id=p_empresa and status in ('aguardando','contatado')),
 'contatos_total',(select count(*) from growth_private.contatos where empresa_id=p_empresa),
 'funil',case when growth_private.nivel(p_empresa)>=3 then (select coalesce(jsonb_object_agg(status,total),'{}') from (select status,count(*) total from growth_private.contatos where empresa_id=p_empresa group by status) x) end,
 'comparativo',case when growth_private.nivel(p_empresa)>=3 then jsonb_build_object('anteriores',anteriores,'atual',feitos,'inicio_anterior',v_inicio-(v_fim-v_inicio+1),'fim_anterior',v_inicio-1) end);
end $$;
create function public.business_crescimento(p_empresa uuid,p_acao text default 'consultar',p_dados jsonb default '{}') returns jsonb language sql set search_path='' as $$ select growth_private.painel(p_empresa,p_acao,p_dados) $$;

create function growth_private.repetir(p_codigo text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.food_pedidos; slug text;
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Link inválido.';end if;
 select * into o from public.food_pedidos where codigo_hash=sha256(convert_to(p_codigo,'UTF8'));
 if not found or growth_private.nivel(o.empresa_id)<1 then raise exception 'Pedido indisponível.';end if;
 select p.slug into slug from public.food_perfis p where p.empresa_id=o.empresa_id;
 return jsonb_build_object('slug',slug,'itens',o.itens);
end $$;
create function public.food_repetir_pedido(p_codigo text) returns jsonb language sql stable set search_path='' as $$ select growth_private.repetir(p_codigo) $$;

create function growth_private.rastreio_link(p_empresa uuid,p_pedido uuid) returns text language plpgsql security definer set search_path='' as $$
declare codigo text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
 if not growth_private.owner_has(p_empresa,3) then raise exception 'Requer assinatura Premium ativa.' using errcode='42501';end if;
 if not exists(select from public.food_pedidos where id=p_pedido and empresa_id=p_empresa and status='saiu_entrega' and modalidade='entrega') then raise exception 'O pedido precisa estar em entrega.';end if;
 insert into growth_private.rastreios(pedido_id,empresa_id,codigo_hash) values(p_pedido,p_empresa,sha256(convert_to(codigo,'UTF8')))
 on conflict(pedido_id) do update set codigo_hash=excluded.codigo_hash,expira_em=now()+interval '24 hours',latitude=null,longitude=null,precisao=null,atualizado_em=null;
 return codigo;
end $$;
create function public.food_rastreio_link(p_empresa uuid,p_pedido uuid) returns text language sql set search_path='' as $$ select growth_private.rastreio_link(p_empresa,p_pedido) $$;
create function growth_private.rastreio_enviar(p_codigo text,p_lat double precision,p_lng double precision,p_precisao double precision) returns void language plpgsql security definer set search_path='' as $$
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' or p_lat is null or p_lng is null or p_precisao is null or not(p_lat between -90 and 90) or not(p_lng between -180 and 180) or not(p_precisao between 0 and 100000) then raise exception 'Localização inválida.';end if;
 update growth_private.rastreios r set latitude=p_lat,longitude=p_lng,precisao=p_precisao,atualizado_em=now()
 where codigo_hash=sha256(convert_to(p_codigo,'UTF8')) and expira_em>now() and growth_private.nivel(empresa_id)>=3 and exists(select from public.food_pedidos o where o.id=r.pedido_id and o.status='saiu_entrega');
 if not found then raise exception 'Compartilhamento encerrado ou link expirado.';end if;
end $$;
create function public.food_rastreio_enviar(p_codigo text,p_lat double precision,p_lng double precision,p_precisao double precision) returns void language sql set search_path='' as $$ select growth_private.rastreio_enviar(p_codigo,p_lat,p_lng,p_precisao) $$;
create function growth_private.rastreio_ver(p_codigo text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('latitude',r.latitude,'longitude',r.longitude,'precisao',r.precisao,'atualizado_em',r.atualizado_em) from growth_private.rastreios r join public.food_pedidos o on o.id=r.pedido_id
 where coalesce(p_codigo,'') ~ '^[a-f0-9]{64}$' and o.codigo_hash=sha256(convert_to(p_codigo,'UTF8')) and o.status='saiu_entrega' and r.expira_em>now() and growth_private.nivel(r.empresa_id)>=3 and r.atualizado_em>now()-interval '10 minutes'
$$;
create function public.food_rastreio_ver(p_codigo text) returns jsonb language sql stable set search_path='' as $$ select growth_private.rastreio_ver(p_codigo) $$;

create or replace function food_private.admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void language plpgsql security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501';end if;
 update public.food_assinaturas set plano=trim(p_plano),ativa=p_ativa,vence_em=p_vence_em,gestao_liberada=trim(p_plano) in ('profissional','premium') where empresa_id=p_empresa;
 if not found then raise exception 'Estabelecimento não encontrado.';end if;
end $$;

revoke execute on all functions in schema growth_private from public,anon,authenticated;
grant execute on function growth_private.contexto(uuid),growth_private.painel(uuid,text,jsonb),growth_private.fidelidade(uuid,text,boolean),growth_private.rastreio_link(uuid,uuid) to authenticated;
grant execute on function growth_private.aceitar_retorno(text,text,boolean),growth_private.confirmar(text,text),growth_private.entrar_espera(text,text,text,text,uuid,uuid,date,boolean),growth_private.espera_disponivel(text,text),growth_private.novo_interessado(text,uuid,text,text,text,boolean),growth_private.repetir(text),growth_private.rastreio_enviar(text,double precision,double precision,double precision),growth_private.rastreio_ver(text) to anon,authenticated;
revoke all on function public.business_beneficios(uuid),public.business_crescimento(uuid,text,jsonb),public.business_fidelidade(uuid,text,boolean),public.food_rastreio_link(uuid,uuid) from public,anon;
grant execute on function public.business_beneficios(uuid),public.business_crescimento(uuid,text,jsonb),public.business_fidelidade(uuid,text,boolean),public.food_rastreio_link(uuid,uuid) to authenticated;
revoke all on function public.business_aceitar_retorno(text,text,boolean),public.business_confirmar_reserva(text,text),public.business_entrar_espera(text,text,text,text,uuid,uuid,date,boolean),public.business_espera_disponivel(text,text),public.business_auto_interesse(text,uuid,text,text,text,boolean),public.food_repetir_pedido(text),public.food_rastreio_enviar(text,double precision,double precision,double precision),public.food_rastreio_ver(text) from public;
grant execute on function public.business_aceitar_retorno(text,text,boolean),public.business_confirmar_reserva(text,text),public.business_entrar_espera(text,text,text,text,uuid,uuid,date,boolean),public.business_espera_disponivel(text,text),public.business_auto_interesse(text,uuid,text,text,text,boolean),public.food_repetir_pedido(text),public.food_rastreio_enviar(text,double precision,double precision,double precision),public.food_rastreio_ver(text) to anon,authenticated;
CREATE OR REPLACE FUNCTION food_private.pedir(p_slug text, p_cliente text, p_telefone text, p_modalidade text, p_endereco text, p_pagamento text, p_itens jsonb, p_codigo text, p_total numeric, p_observacao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   extras:=extras||jsonb_build_array(jsonb_build_object('id',adicional.id,'nome',adicional.nome,'preco',adicional.preco));
  end loop;
  subtotal:=subtotal+unitario*quantidade;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('id',item.id,'nome',item.nome,'tipo',item.tipo,'tamanho',item.tamanho,'quantidade',quantidade,'preco_unitario',unitario,'adicionais',extras));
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
end $function$

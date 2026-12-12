alter table growth_private.contatos add column concluido_em timestamptz;
create or replace function growth_private.painel(p_empresa uuid,p_acao text default 'consultar',p_dados jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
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
 else update growth_private.contatos set status=coalesce(p_dados->>'status',status),nota=coalesce(p_dados->>'nota',nota),retorno_em=nullif(p_dados->>'retorno_em','')::date,concluido_em=case when p_dados->>'status'='ganho' then coalesce(concluido_em,now()) when p_dados ? 'status' then null else concluido_em end,ultimo_contato=case when (p_dados->>'contatado')::boolean then now() else ultimo_contato end where empresa_id=p_empresa and contatos.id=v_id;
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
 else select coalesce(jsonb_agg(jsonb_build_object('cliente',cliente,'telefone',telefone,'data',coalesce(concluido_em,criado_em),'feito',status='ganho','cancelado',status='perdido','valor',0,'pago',false)),'[]') into historico from growth_private.contatos where empresa_id=p_empresa;end if;end if;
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
 select coalesce(jsonb_agg(to_jsonb(w) order by w.dia,w.criado_em),'[]') into fila from (select w.*,case when segmento='clinica' then (select s.nome from public.clinic_servicos s where s.id=w.servico_id and s.empresa_id=p_empresa) else (select s.nome from public.barber_servicos s where s.id=w.servico_id and s.empresa_id=p_empresa) end servico_nome,case when segmento='clinica' then (select s.nome from public.clinic_profissionais s where s.id=w.profissional_id and s.empresa_id=p_empresa) else (select s.nome from public.barber_profissionais s where s.id=w.profissional_id and s.empresa_id=p_empresa) end profissional_nome from growth_private.espera w where empresa_id=p_empresa and status in ('aguardando','contatado') order by dia,criado_em limit 100) w;
 select coalesce(jsonb_agg(to_jsonb(c) order by c.retorno_em nulls last,c.criado_em),'[]') into contatos from (select * from growth_private.contatos where empresa_id=p_empresa order by retorno_em nulls last,criado_em limit 100) c;
 return jsonb_build_object('config',to_jsonb(cfg)-'empresa_id','inicio',v_inicio,'fim',v_fim,'feitos',feitos,'cancelados',cancelados,'recebido',recebido,'devolvido',devolvido,'despesas',despesas,
 'clientes',clientes,'lembretes',lembretes,'espera',fila,'contatos',contatos,
 'espera_total',(select count(*) from growth_private.espera where empresa_id=p_empresa and status in ('aguardando','contatado')),
 'contatos_total',(select count(*) from growth_private.contatos where empresa_id=p_empresa),
 'funil',case when growth_private.nivel(p_empresa)>=3 then (select coalesce(jsonb_object_agg(status,total),'{}') from (select status,count(*) total from growth_private.contatos where empresa_id=p_empresa group by status) x) end,
 'comparativo',case when growth_private.nivel(p_empresa)>=3 then jsonb_build_object('anteriores',anteriores,'atual',feitos,'inicio_anterior',v_inicio-(v_fim-v_inicio+1),'fim_anterior',v_inicio-1) end);
end $$;

create function growth_private.rastreio_parar(p_codigo text) returns void language plpgsql security definer set search_path='' as $$
begin
 if coalesce(p_codigo,'') !~ '^[a-f0-9]{64}$' then raise exception 'Link inválido.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_codigo,14));
 update growth_private.rastreios set latitude=null,longitude=null,precisao=null,atualizado_em=null where codigo_hash=sha256(convert_to(p_codigo,'UTF8')) and expira_em>now();
 if not found then raise exception 'Link expirado.';end if;
end $$;
create function public.food_rastreio_parar(p_codigo text) returns void language sql set search_path='' as $$ select growth_private.rastreio_parar(p_codigo) $$;
revoke all on function growth_private.rastreio_parar(text),public.food_rastreio_parar(text) from public;
grant execute on function growth_private.rastreio_parar(text),public.food_rastreio_parar(text) to anon,authenticated;

CREATE OR REPLACE FUNCTION auto_private.vitrine(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('nome',e.nome,'slug',p.slug,'whatsapp',p.whatsapp,'cidade',p.cidade,'logo',p.logo,
 'locacao_liberada',a.plano in ('profissional','premium'),'recebe_interesse',growth_private.nivel(p.empresa_id)>=2,
 'veiculos',coalesce((select jsonb_agg((to_jsonb(v)-'empresa_id'-'vendido_em')||case when a.plano in ('profissional','premium') then '{}'::jsonb else jsonb_build_object('aluguel_ativo',false,'diaria',null) end order by v.criado_em desc,v.id) from public.auto_veiculos v where v.empresa_id=p.empresa_id and v.publicado and v.status='disponivel' and (v.venda_ativa or (a.plano in ('profissional','premium') and v.aluguel_ativo))),'[]'))
 from public.auto_perfis p join public.auto_assinaturas a using(empresa_id) join public.empresas e on e.id=p.empresa_id and e.segmento='automotivo'
 where p.slug=p_slug and business_private.publicavel(a.ativa,a.vence_em)
$function$

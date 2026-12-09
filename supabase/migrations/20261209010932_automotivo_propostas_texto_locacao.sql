alter table public.auto_perfis add column locacao_texto text not null default '' check(length(locacao_texto)<=20000),add column locacao_texto_versao integer not null default 1;
grant update(locacao_texto) on public.auto_perfis to authenticated;
create function auto_private.versionar_texto() returns trigger language plpgsql set search_path='' as $$
begin
 if new.locacao_texto is distinct from old.locacao_texto then new.locacao_texto_versao:=old.locacao_texto_versao+1;end if;
 return new;
end $$;
create trigger auto_texto_versao before update of locacao_texto on public.auto_perfis for each row execute function auto_private.versionar_texto();
revoke all on function auto_private.versionar_texto() from public,anon,authenticated;
create table public.auto_locacao_propostas(
 id uuid primary key default gen_random_uuid(),empresa_id uuid not null references public.auto_perfis(empresa_id),
 veiculo_id uuid not null references public.auto_veiculos(id),codigo_hash bytea not null unique,
 cliente text not null check(length(trim(cliente)) between 2 and 100),telefone text not null check(telefone ~ '^[1-9][0-9]{9,14}$'),
 endereco text not null check(length(endereco) between 10 and 500),
 retirada date not null,diarias integer not null check(diarias between 1 and 365),
 devolucao date not null check(devolucao=retirada+diarias),diaria numeric(10,2) not null check(diaria>0),
 total numeric(12,2) not null check(total=diaria*diarias),veiculo jsonb not null,
 loja_nome text not null,loja_whatsapp text not null,texto_padrao text not null,texto_versao integer not null,
 status text not null default 'simulacao' check(status in ('simulacao','aprovada','recusada','cancelada')),
 pagamento text not null default 'pendente' check(pagamento in ('pendente','confirmado')),
 criado_em timestamptz not null default now(),aprovada_em timestamptz
);
create index auto_locacao_empresa_idx on public.auto_locacao_propostas(empresa_id,criado_em desc);
create index auto_locacao_veiculo_idx on public.auto_locacao_propostas(veiculo_id,retirada,devolucao);
alter table public.auto_locacao_propostas enable row level security;
revoke all on public.auto_locacao_propostas from public,anon,authenticated;
grant select on public.auto_locacao_propostas to authenticated;
create policy auto_locacao_leitura on public.auto_locacao_propostas for select to authenticated using(auto_private.owns(empresa_id));
create function auto_private.locacao_consultar(p_codigo text) returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(p)-'codigo_hash'-'empresa_id' from public.auto_locacao_propostas p
 where p.codigo_hash=sha256(convert_to(p_codigo,'UTF8')) and p_codigo ~ '^[a-f0-9]{64}$'
$$;
create function public.auto_locacao_consultar(p_codigo text) returns jsonb language sql stable set search_path='' as $$ select auto_private.locacao_consultar(p_codigo) $$;
create function auto_private.locacao_solicitar(p_slug text,p_veiculo uuid,p_cliente text,p_telefone text,p_endereco text,p_retirada date,p_diarias integer,p_codigo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare loja public.auto_perfis;carro public.auto_veiculos;nome_loja text;texto text;
begin
 if p_codigo is null or p_codigo !~ '^[a-f0-9]{64}$' then raise exception 'Atualize a página e tente novamente.';end if;
 perform pg_advisory_xact_lock(hashtextextended('auto-locacao:'||p_codigo,0));
 if exists(select 1 from public.auto_locacao_propostas where codigo_hash=sha256(convert_to(p_codigo,'UTF8'))) then return auto_private.locacao_consultar(p_codigo);end if;
 if length(trim(coalesce(p_cliente,''))) not between 2 and 100 or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,14}$' or length(trim(coalesce(p_endereco,''))) not between 10 and 500 then raise exception 'Confira nome, WhatsApp e endereço.';end if;
 if p_retirada is null or p_retirada<(now() at time zone 'America/Sao_Paulo')::date or p_retirada>(now() at time zone 'America/Sao_Paulo')::date+365 or p_diarias is null or p_diarias not between 1 and 365 then raise exception 'Confira a retirada e a quantidade de diárias.';end if;
 select * into loja from public.auto_perfis where slug=p_slug for share;
 if not found or not exists(select 1 from public.auto_assinaturas a where a.empresa_id=loja.empresa_id and a.plano in ('profissional','premium') and business_private.publicavel(a.ativa,a.vence_em)) then raise exception 'A locação online está indisponível nesta loja.';end if;
 select * into carro from public.auto_veiculos where id=p_veiculo and empresa_id=loja.empresa_id and publicado and status='disponivel' and aluguel_ativo for share;
 if not found then raise exception 'Veículo indisponível para locação.';end if;
 perform pg_advisory_xact_lock(hashtextextended('auto-locacao-limite:'||loja.empresa_id::text||p_telefone,0));
 if (select count(*) from public.auto_locacao_propostas where empresa_id=loja.empresa_id and telefone=p_telefone and criado_em>now()-interval '1 hour')>=5 then raise exception 'Você já enviou solicitações recentemente. Fale com a loja.';end if;
 select nome into nome_loja from public.empresas where id=loja.empresa_id and segmento='automotivo';
 if nome_loja is null then raise exception 'Loja indisponível.';end if;
 texto:=loja.locacao_texto;
 insert into public.auto_locacao_propostas(empresa_id,veiculo_id,codigo_hash,cliente,telefone,endereco,retirada,diarias,devolucao,diaria,total,veiculo,loja_nome,loja_whatsapp,texto_padrao,texto_versao)
 values(loja.empresa_id,carro.id,sha256(convert_to(p_codigo,'UTF8')),trim(p_cliente),p_telefone,trim(p_endereco),p_retirada,p_diarias,p_retirada+p_diarias,carro.diaria,carro.diaria*p_diarias,
 jsonb_build_object('marca',carro.marca,'modelo',carro.modelo,'versao',carro.versao,'ano_fabricacao',carro.ano_fabricacao,'ano_modelo',carro.ano_modelo,'cor',carro.cor),nome_loja,loja.whatsapp,texto,loja.locacao_texto_versao);
 return auto_private.locacao_consultar(p_codigo);
end $$;
create function public.auto_locacao_solicitar(p_slug text,p_veiculo uuid,p_cliente text,p_telefone text,p_endereco text,p_retirada date,p_diarias integer,p_codigo text)
returns jsonb language sql set search_path='' as $$ select auto_private.locacao_solicitar(p_slug,p_veiculo,p_cliente,p_telefone,p_endereco,p_retirada,p_diarias,p_codigo) $$;
create function auto_private.locacao_decidir(p_empresa uuid,p_proposta uuid,p_acao text) returns void language plpgsql security definer set search_path='' as $$
declare registro public.auto_locacao_propostas;
begin
 if auth.uid() is null or not auto_private.owns(p_empresa) then raise exception 'Sem acesso à loja.' using errcode='42501';end if;
 if not exists(select 1 from public.auto_assinaturas a where a.empresa_id=p_empresa and a.plano in ('profissional','premium') and business_private.publicavel(a.ativa,a.vence_em)) then raise exception 'Requer plano Profissional ou Premium ativo.';end if;
 select * into registro from public.auto_locacao_propostas where id=p_proposta and empresa_id=p_empresa for update;
 if not found then raise exception 'Proposta não encontrada.';end if;
 if p_acao='aprovar' and registro.status='simulacao' then
  perform pg_advisory_xact_lock(hashtextextended('auto-locacao-veiculo:'||registro.veiculo_id::text,0));
  if not exists(select 1 from public.auto_veiculos where id=registro.veiculo_id and empresa_id=p_empresa and status='disponivel' and aluguel_ativo) then raise exception 'Veículo indisponível.';end if;
  if exists(select 1 from public.auto_locacao_propostas where veiculo_id=registro.veiculo_id and status='aprovada' and retirada<registro.devolucao and devolucao>registro.retirada) then raise exception 'Já há uma proposta aprovada para este carro nesse período.';end if;
  update public.auto_locacao_propostas set status='aprovada',aprovada_em=now() where id=registro.id;
 elsif p_acao='recusar' and registro.status='simulacao' then update public.auto_locacao_propostas set status='recusada' where id=registro.id;
 elsif p_acao='cancelar' and registro.status in ('simulacao','aprovada') then update public.auto_locacao_propostas set status='cancelada' where id=registro.id;
 elsif p_acao='confirmar_pagamento' and registro.status='aprovada' then update public.auto_locacao_propostas set pagamento='confirmado' where id=registro.id;
 else raise exception 'Ação indisponível. Atualize as propostas.';end if;
end $$;
create function public.auto_locacao_decidir(p_empresa uuid,p_proposta uuid,p_acao text) returns void language sql set search_path='' as $$ select auto_private.locacao_decidir(p_empresa,p_proposta,p_acao) $$;
revoke execute on function auto_private.locacao_consultar(text),public.auto_locacao_consultar(text),auto_private.locacao_solicitar(text,uuid,text,text,text,date,integer,text),public.auto_locacao_solicitar(text,uuid,text,text,text,date,integer,text) from public;
grant execute on function auto_private.locacao_consultar(text),public.auto_locacao_consultar(text),auto_private.locacao_solicitar(text,uuid,text,text,text,date,integer,text),public.auto_locacao_solicitar(text,uuid,text,text,text,date,integer,text) to anon,authenticated;
revoke execute on function auto_private.locacao_decidir(uuid,uuid,text),public.auto_locacao_decidir(uuid,uuid,text) from public,anon;
grant execute on function auto_private.locacao_decidir(uuid,uuid,text),public.auto_locacao_decidir(uuid,uuid,text) to authenticated;


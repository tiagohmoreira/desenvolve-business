create schema fitness_private;
revoke all on schema fitness_private from public;
grant usage on schema fitness_private to authenticated;
alter table public.empresas drop constraint empresas_segmento_check;
alter table public.empresas add constraint empresas_segmento_check check(segmento in ('automotivo','alimentacao','barbearia','clinica','fitness'));

create table public.fitness_perfis(
 empresa_id uuid primary key references public.empresas(id), slug text unique not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
 whatsapp text not null default '', logo text, endereco text not null default '' check(length(endereco)<=500)
);
create table public.fitness_assinaturas(
 empresa_id uuid primary key references public.fitness_perfis(empresa_id),
 plano text not null default 'essencial' check(plano in ('essencial','profissional','premium')),
 ativa boolean not null default false, vence_em date
);
create table public.fitness_alunos(
 id uuid primary key default gen_random_uuid(), empresa_id uuid not null references public.fitness_perfis(empresa_id),
 nome text not null check(length(trim(nome)) between 2 and 150),
 email text not null check(email=lower(trim(email)) and length(email)<=254 and email ~ '^[^ @]+@[^ @]+\\.[^ @]+$'),
 telefone text not null default '', ativo boolean not null default true,
 aulas_contratadas integer not null default 0 check(aulas_contratadas between 0 and 10000),
 renova_em date, criado_em timestamptz not null default now(), unique(empresa_id,email)
);
create index fitness_alunos_email on public.fitness_alunos(email);
create index fitness_alunos_empresa on public.fitness_alunos(empresa_id);
create function fitness_private.owns(id uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.empresas where empresas.id=$1 and proprietario_id=(select auth.uid()) and segmento='fitness')
$$;
create function fitness_private.active(id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.fitness_assinaturas where empresa_id=$1 and business_private.publicavel(ativa,vence_em))
$$;
create function fitness_private.student(id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.fitness_alunos where fitness_alunos.id=$1 and ativo
 and email=lower(auth.jwt()->>'email') and fitness_private.active(empresa_id))
$$;
create function fitness_private.valid_exercises(items jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare x jsonb;
begin
 if jsonb_typeof(items)<>'array' or jsonb_array_length(items)>40 then return false; end if;
 for x in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(x)<>'object' or length(trim(coalesce(x->>'nome',''))) not between 2 and 120
   or coalesce(x->>'series','') !~ '^[1-9][0-9]?$'
   or length(coalesce(x->>'repeticoes','')) not between 1 and 40
   or coalesce(x->>'descanso','') !~ '^[0-9]{1,4}$'
   or coalesce(x->>'imagem','') not in ('agachamento','supino','remada','puxada','rosca','prancha','desenvolvimento','legpress','abdominal','caminhada')
   or length(coalesce(x->>'observacao',''))>500 then return false; end if;
 end loop;
 return true;
end $$;
create table public.fitness_treinos(
 id uuid primary key default gen_random_uuid(), aluno_id uuid not null references public.fitness_alunos(id),
 dia integer not null check(dia between 0 and 6), grupo text not null check(length(trim(grupo)) between 2 and 120),
 exercicios jsonb not null default '[]' check(fitness_private.valid_exercises(exercicios)), unique(aluno_id,dia)
);
create table public.fitness_sessoes(
 id uuid primary key default gen_random_uuid(), aluno_id uuid not null references public.fitness_alunos(id),
 dia integer not null check(dia between 0 and 6), treino jsonb not null,
 status text not null default 'treinando' check(status in ('treinando','pausado','concluido')),
 iniciado_em timestamptz not null default now(), retomado_em timestamptz default now(), finalizado_em timestamptz,
 segundos bigint not null default 0 check(segundos>=0), concluidos jsonb not null default '[]', cargas jsonb not null default '{}'
);
create unique index fitness_sessao_aberta on public.fitness_sessoes(aluno_id) where status<>'concluido';
create index fitness_sessoes_historico on public.fitness_sessoes(aluno_id,iniciado_em desc);
alter table public.fitness_perfis enable row level security;
alter table public.fitness_assinaturas enable row level security;
alter table public.fitness_alunos enable row level security;
alter table public.fitness_treinos enable row level security;
alter table public.fitness_sessoes enable row level security;
revoke all on public.fitness_perfis,public.fitness_assinaturas,public.fitness_alunos,public.fitness_treinos,public.fitness_sessoes from anon,authenticated;
grant select on public.fitness_perfis,public.fitness_assinaturas,public.fitness_alunos,public.fitness_treinos,public.fitness_sessoes to authenticated;
grant update(whatsapp,logo,endereco) on public.fitness_perfis to authenticated;
grant insert,update on public.fitness_alunos,public.fitness_treinos to authenticated;
create policy fitness_perfil on public.fitness_perfis for select to authenticated using(fitness_private.owns(empresa_id));
create policy fitness_perfil_editar on public.fitness_perfis for update to authenticated using(fitness_private.owns(empresa_id)) with check(fitness_private.owns(empresa_id));
create policy fitness_assinatura on public.fitness_assinaturas for select to authenticated using(fitness_private.owns(empresa_id));
create policy fitness_aluno_ler on public.fitness_alunos for select to authenticated using(fitness_private.owns(empresa_id));
create policy fitness_aluno_criar on public.fitness_alunos for insert to authenticated with check(fitness_private.owns(empresa_id));
create policy fitness_aluno_editar on public.fitness_alunos for update to authenticated using(fitness_private.owns(empresa_id)) with check(fitness_private.owns(empresa_id));
create policy fitness_treino_ler on public.fitness_treinos for select to authenticated using(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));
create policy fitness_treino_criar on public.fitness_treinos for insert to authenticated with check(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));
create policy fitness_treino_editar on public.fitness_treinos for update to authenticated using(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id))) with check(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));
create policy fitness_sessao_ler on public.fitness_sessoes for select to authenticated using(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));

create function fitness_private.cadastrar(p_nome text,p_slug text) returns uuid language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
 if auth.uid() is null or length(trim(p_nome)) not between 2 and 150 then raise exception 'Entre na sua conta e informe o nome.'; end if;
 insert into public.empresas(proprietario_id,nome,segmento) values(auth.uid(),trim(p_nome),'fitness') returning empresas.id into id;
 insert into public.fitness_perfis(empresa_id,slug) values(id,p_slug);
 insert into public.fitness_assinaturas(empresa_id) values(id);
 return id;
end $$;
create function fitness_private.admin_listar() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x)) from(select e.id,e.nome,p.slug,a.plano,a.ativa,a.vence_em from public.empresas e join public.fitness_perfis p on p.empresa_id=e.id join public.fitness_assinaturas a on a.empresa_id=e.id)x),'[]');
end $$;
create function fitness_private.admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void language plpgsql security definer set search_path='' as $$
begin
 if not business_private.is_admin() then raise exception 'Acesso reservado à administração geral.' using errcode='42501'; end if;
 update public.fitness_assinaturas set plano=p_plano,ativa=p_ativa,vence_em=p_vence_em where empresa_id=p_empresa;
 if not found then raise exception 'Empresa não encontrada.'; end if;
end $$;
create function fitness_private.aluno() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'nome',a.nome,'empresa',e.nome,'slug',p.slug,
 'treinos',coalesce((select jsonb_agg(to_jsonb(t)) from public.fitness_treinos t where t.aluno_id=a.id),'[]'),
 'sessoes',coalesce((select jsonb_agg(to_jsonb(x)) from(select * from public.fitness_sessoes s where s.aluno_id=a.id order by s.iniciado_em desc limit 60)x),'[]')))
 from public.fitness_alunos a join public.empresas e on e.id=a.empresa_id join public.fitness_perfis p on p.empresa_id=e.id
 where fitness_private.student(a.id)),'[]');
end $$;
create function fitness_private.sessao(p_aluno uuid,p_acao text,p_dia integer,p_sessao uuid,p_concluidos jsonb,p_cargas jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.fitness_alunos; s public.fitness_sessoes; t public.fitness_treinos; n integer; i jsonb; k text; v jsonb;
begin
 if not fitness_private.student(p_aluno) then raise exception 'Acesso indisponível para este aluno.' using errcode='42501'; end if;
 select * into a from public.fitness_alunos where id=p_aluno for update;
 select * into s from public.fitness_sessoes where aluno_id=p_aluno and status<>'concluido' for update;
 if p_acao='iniciar' then
  if s.id is not null then return to_jsonb(s); end if;
  select * into t from public.fitness_treinos where aluno_id=p_aluno and dia=p_dia;
  if t.id is null or jsonb_array_length(t.exercicios)=0 then raise exception 'O profissional ainda não cadastrou este treino.'; end if;
  insert into public.fitness_sessoes(aluno_id,dia,treino) values(p_aluno,p_dia,to_jsonb(t)) returning * into s;
 else
  if s.id is null or s.id is distinct from p_sessao then
   if p_acao='finalizar' then
    select * into s from public.fitness_sessoes where id=p_sessao and aluno_id=p_aluno and status='concluido';
    if s.id is not null then return to_jsonb(s); end if;
   end if;
   raise exception 'Sessão alterada. Atualize a página.';
  end if;
  if jsonb_typeof(p_concluidos)<>'array' or jsonb_typeof(p_cargas)<>'object' then raise exception 'Confira o registro dos exercícios.'; end if;
  n=jsonb_array_length(s.treino->'exercicios');
  for i in select value from jsonb_array_elements(p_concluidos) loop
   if i::text !~ '^[0-9]+$' or (i::text)::integer>=n then raise exception 'Exercício inválido.'; end if;
  end loop;
  for k,v in select * from jsonb_each(p_cargas) loop
   if k !~ '^[0-9]{1,2}$' or k::integer>=n or jsonb_typeof(v)<>'string' or length(v#>>'{}')>40 then raise exception 'Carga inválida.'; end if;
  end loop;
  if p_acao not in ('salvar','pausar','continuar','finalizar') then raise exception 'Ação inválida.'; end if;
  if s.status='treinando' then s.segundos=s.segundos+greatest(0,floor(extract(epoch from(now()-s.retomado_em)))::bigint); end if;
  s.status=case when p_acao='finalizar' then 'concluido' when p_acao='pausar' then 'pausado' when p_acao='continuar' then 'treinando' else s.status end;
  update public.fitness_sessoes set segundos=s.segundos,status=s.status,retomado_em=case when s.status='treinando' then now() else null end,
   finalizado_em=case when s.status='concluido' then now() else null end,concluidos=p_concluidos,cargas=p_cargas where id=s.id returning * into s;
 end if;
 return to_jsonb(s);
end $$;

create function public.fitness_cadastrar(p_nome text,p_slug text) returns uuid language sql set search_path='' as $$ select fitness_private.cadastrar(p_nome,p_slug) $$;
create function public.fitness_admin_listar() returns jsonb language sql stable set search_path='' as $$ select fitness_private.admin_listar() $$;
create function public.fitness_admin_salvar(p_empresa uuid,p_plano text,p_ativa boolean,p_vence_em date) returns void language sql set search_path='' as $$ select fitness_private.admin_salvar(p_empresa,p_plano,p_ativa,p_vence_em) $$;
create function public.fitness_aluno() returns jsonb language sql stable set search_path='' as $$ select fitness_private.aluno() $$;
create function public.fitness_sessao(p_aluno uuid,p_acao text,p_dia integer default null,p_sessao uuid default null,p_concluidos jsonb default '[]',p_cargas jsonb default '{}')
 returns jsonb language sql set search_path='' as $$ select fitness_private.sessao(p_aluno,p_acao,p_dia,p_sessao,p_concluidos,p_cargas) $$;
revoke all on all functions in schema fitness_private from public,anon;
grant execute on all functions in schema fitness_private to authenticated;
revoke all on function public.fitness_cadastrar(text,text),public.fitness_admin_listar(),public.fitness_admin_salvar(uuid,text,boolean,date),public.fitness_aluno(),public.fitness_sessao(uuid,text,integer,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.fitness_cadastrar(text,text),public.fitness_admin_listar(),public.fitness_admin_salvar(uuid,text,boolean,date),public.fitness_aluno(),public.fitness_sessao(uuid,text,integer,uuid,jsonb,jsonb) to authenticated;


create policy fitness_logo_upload on storage.objects for insert to authenticated with check(bucket_id='barbearia-midia' and exists(select 1 from public.empresas e where e.id::text=split_part(name,'/',1) and e.proprietario_id=(select auth.uid()) and e.segmento='fitness'));

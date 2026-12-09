create table public.auto_instagram_conexoes(
 empresa_id uuid primary key references public.auto_perfis(empresa_id) on delete cascade,
 usuario_id uuid not null references auth.users(id),
 ig_user_id text not null check(ig_user_id ~ '^[0-9]+$'),username text not null,
 token_enc text not null,expira_em timestamptz not null,atualizado_em timestamptz not null default now()
);
create table public.auto_instagram_estados(
 id text primary key check(id ~ '^[a-f0-9]{64}$'),empresa_id uuid not null references public.auto_perfis(empresa_id) on delete cascade,
 usuario_id uuid not null references auth.users(id),expira_em timestamptz not null
);
create table public.auto_instagram_publicacoes(
 id uuid primary key,empresa_id uuid not null references public.auto_perfis(empresa_id) on delete cascade,
 veiculo_id uuid not null references public.auto_veiculos(id),legenda text not null check(length(legenda)<=2200),
 fotos text[] not null check(cardinality(fotos) between 1 and 4),
 status text not null default 'preparando' check(status in ('preparando','aguardando','publicando','publicado','erro','incerto')),
 container_id text,media_id text,permalink text,erro text,
 lease_ate timestamptz not null default now()+interval '90 seconds',
 criado_em timestamptz not null default now(),atualizado_em timestamptz not null default now()
);
create index auto_ig_publicacoes_empresa on public.auto_instagram_publicacoes(empresa_id,criado_em desc);
alter table public.auto_instagram_conexoes enable row level security;
alter table public.auto_instagram_estados enable row level security;
alter table public.auto_instagram_publicacoes enable row level security;
revoke all on public.auto_instagram_conexoes,public.auto_instagram_estados,public.auto_instagram_publicacoes from public,anon,authenticated;
grant all on public.auto_instagram_conexoes,public.auto_instagram_estados,public.auto_instagram_publicacoes to service_role;
create function public.auto_ig_reservar(p_id uuid,p_empresa uuid,p_veiculo uuid,p_legenda text,p_fotos text[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare registro public.auto_instagram_publicacoes; inserido boolean:=false;
begin
 insert into public.auto_instagram_publicacoes(id,empresa_id,veiculo_id,legenda,fotos)
 values(p_id,p_empresa,p_veiculo,p_legenda,p_fotos) on conflict(id) do nothing;
 inserido:=found;
 select * into strict registro from public.auto_instagram_publicacoes where id=p_id for update;
 if registro.empresa_id<>p_empresa or registro.veiculo_id<>p_veiculo or registro.legenda<>p_legenda or registro.fotos<>p_fotos then
  raise exception 'A solicitação não corresponde à prévia.';
 end if;
 if not inserido and (registro.status in ('publicando','publicado','incerto','erro') or registro.lease_ate>now()) then
  return jsonb_build_object('executar',false,'publicacao',to_jsonb(registro));
 end if;
 update public.auto_instagram_publicacoes set lease_ate=now()+interval '90 seconds',atualizado_em=now() where id=p_id;
 return jsonb_build_object('executar',true,'publicacao',to_jsonb(registro));
end $$;
revoke all on function public.auto_ig_reservar(uuid,uuid,uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.auto_ig_reservar(uuid,uuid,uuid,text,text[]) to service_role;

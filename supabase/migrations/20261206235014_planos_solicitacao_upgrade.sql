create table public.business_upgrade_solicitacoes (
 empresa_id uuid primary key references public.empresas(id) on delete cascade,
 plano text not null check (plano in ('profissional','premium')),
 criado_em timestamptz not null default now()
);
alter table public.business_upgrade_solicitacoes enable row level security;
revoke all on public.business_upgrade_solicitacoes from public,anon,authenticated;
grant select,delete on public.business_upgrade_solicitacoes to authenticated;
grant insert (empresa_id,plano),update (plano,criado_em) on public.business_upgrade_solicitacoes to authenticated;
create policy upgrade_consulta on public.business_upgrade_solicitacoes for select to authenticated
 using (business_private.owns(empresa_id) or clinic_private.owns(empresa_id) or business_private.is_admin());
create policy upgrade_inserir on public.business_upgrade_solicitacoes for insert to authenticated
 with check (business_private.owns(empresa_id) or clinic_private.owns(empresa_id));
create policy upgrade_atualizar on public.business_upgrade_solicitacoes for update to authenticated
 using (business_private.owns(empresa_id) or clinic_private.owns(empresa_id))
 with check (business_private.owns(empresa_id) or clinic_private.owns(empresa_id));
create policy upgrade_encerrar on public.business_upgrade_solicitacoes for delete to authenticated
 using (business_private.is_admin());

create function public.business_solicitar_upgrade(p_empresa uuid,p_plano text)
returns void language plpgsql security invoker set search_path to '' as $$
begin
 insert into public.business_upgrade_solicitacoes(empresa_id,plano)
 values(p_empresa,p_plano)
 on conflict(empresa_id) do update set plano=excluded.plano,criado_em=now();
end
$$;
revoke execute on function public.business_solicitar_upgrade(uuid,text) from public,anon;
grant execute on function public.business_solicitar_upgrade(uuid,text) to authenticated;
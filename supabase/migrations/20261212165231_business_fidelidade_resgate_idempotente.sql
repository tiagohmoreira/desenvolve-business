create function growth_private.fidelidade(p_empresa uuid,p_telefone text,p_resgatar boolean,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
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
 if p_resgatar and p_id is null then raise exception 'Atualize o painel antes de resgatar.';end if;
 if p_resgatar and exists(select from growth_private.resgates where resgates.id=p_id) then
  if not exists(select from growth_private.resgates where resgates.id=p_id and empresa_id=p_empresa and telefone=p_telefone) then raise exception 'Resgate inválido.';end if;
  p_resgatar:=false;
 end if;
 if p_resgatar then
 if pontos<c.fidelidade_meta then raise exception 'Ainda não há pedidos suficientes para resgate.';end if;
 insert into growth_private.resgates(id,empresa_id,telefone,meta,premio) values(p_id,p_empresa,p_telefone,c.fidelidade_meta,c.fidelidade_premio);
 pontos:=pontos-c.fidelidade_meta;
 end if;
 return jsonb_build_object('pontos',pontos,'meta',c.fidelidade_meta,'premio',c.fidelidade_premio,'resgates',coalesce((select jsonb_agg(to_jsonb(r)-'empresa_id'-'telefone' order by criado_em desc) from (select * from growth_private.resgates where empresa_id=p_empresa and telefone=p_telefone order by criado_em desc limit 20) r),'[]'));
end $$;

create or replace function public.business_fidelidade(p_empresa uuid,p_telefone text,p_resgatar boolean default false) returns jsonb language sql set search_path='' as $$ select growth_private.fidelidade(p_empresa,p_telefone,p_resgatar,null) $$;
create function public.business_fidelidade(p_empresa uuid,p_telefone text,p_resgatar boolean,p_id uuid) returns jsonb language sql set search_path='' as $$ select growth_private.fidelidade(p_empresa,p_telefone,p_resgatar,p_id) $$;
revoke all on function growth_private.fidelidade(uuid,text,boolean) from authenticated;
revoke all on function growth_private.fidelidade(uuid,text,boolean,uuid),public.business_fidelidade(uuid,text,boolean,uuid) from public,anon;
grant execute on function growth_private.fidelidade(uuid,text,boolean,uuid),public.business_fidelidade(uuid,text,boolean,uuid) to authenticated;

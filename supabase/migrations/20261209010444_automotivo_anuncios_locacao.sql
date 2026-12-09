alter table public.auto_veiculos add column venda_ativa boolean not null default true, add column aluguel_ativo boolean not null default false, add column diaria numeric(10,2);
alter table public.auto_veiculos alter column preco drop not null;
alter table public.auto_veiculos add constraint auto_veiculos_finalidade_check check((venda_ativa or aluguel_ativo) and (not venda_ativa or preco is not null) and (not aluguel_ativo or (diaria is not null and diaria>0 and diaria<=999999)));
grant insert(venda_ativa,aluguel_ativo,diaria),update(venda_ativa,aluguel_ativo,diaria) on public.auto_veiculos to authenticated;

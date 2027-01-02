create table public.fitness_aulas(
 id uuid primary key default gen_random_uuid(), aluno_id uuid not null references public.fitness_alunos(id),
 inicio timestamptz not null, minutos integer not null check(minutos between 5 and 480),
 status text not null default 'agendada' check(status in ('agendada','realizada','cancelada'))
);
create index fitness_aulas_aluno on public.fitness_aulas(aluno_id,inicio);
alter table public.fitness_aulas enable row level security;
revoke all on public.fitness_aulas from anon,authenticated;
grant select,insert,update on public.fitness_aulas to authenticated;
create policy fitness_aula_ler on public.fitness_aulas for select to authenticated using(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));
create policy fitness_aula_criar on public.fitness_aulas for insert to authenticated with check(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));
create policy fitness_aula_editar on public.fitness_aulas for update to authenticated using(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id))) with check(exists(select 1 from public.fitness_alunos a where a.id=aluno_id and fitness_private.owns(a.empresa_id)));
create or replace function fitness_private.aluno() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'nome',a.nome,'empresa',e.nome,'slug',p.slug,'renova_em',a.renova_em,
 'aulas',coalesce((select jsonb_agg(to_jsonb(l) order by l.inicio desc) from public.fitness_aulas l where l.aluno_id=a.id),'[]'),
 'treinos',coalesce((select jsonb_agg(to_jsonb(t)) from public.fitness_treinos t where t.aluno_id=a.id),'[]'),
 'sessoes',coalesce((select jsonb_agg(to_jsonb(x)) from(select * from public.fitness_sessoes s where s.aluno_id=a.id order by s.iniciado_em desc limit 60)x),'[]')))
 from public.fitness_alunos a join public.empresas e on e.id=a.empresa_id join public.fitness_perfis p on p.empresa_id=e.id
 where fitness_private.student(a.id)),'[]');
end $$;


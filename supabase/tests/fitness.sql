begin;
insert into auth.users(id,email) values('11111111-0000-4000-8000-000000000001','fitness-owner-a@example.invalid'),('11111111-0000-4000-8000-000000000002','fitness-owner-b@example.invalid'),('11111111-0000-4000-8000-000000000003','fitness-student@example.invalid');
select set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000001","email":"fitness-owner-a@example.invalid","role":"authenticated"}',true);
set local role authenticated;
select set_config('test.company',public.fitness_cadastrar('Fitness Test','fitness-test-'||substr(gen_random_uuid()::text,1,8))::text,true);
insert into public.fitness_alunos(empresa_id,nome,email) values(current_setting('test.company')::uuid,'Aluno teste','fitness-student@example.invalid');
select set_config('test.student',(select id::text from public.fitness_alunos where empresa_id=current_setting('test.company')::uuid),true);
insert into public.fitness_treinos(aluno_id,dia,grupo,exercicios) values(current_setting('test.student')::uuid,1,'Grupo de teste','[{"nome":"Exercício de teste","series":"3","repeticoes":"12","descanso":"60","imagem":"agachamento"}]');
insert into public.fitness_aulas(aluno_id,inicio,minutos) values(current_setting('test.student')::uuid,now()+interval '1 day',60);
do $$begin
 begin perform public.fitness_admin_listar(); raise exception 'FAIL admin access'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000002","email":"fitness-owner-b@example.invalid","role":"authenticated"}',true);
set local role authenticated;
do $$begin
 if exists(select 1 from public.fitness_alunos where id=current_setting('test.student')::uuid) then raise exception 'FAIL cross-tenant read';end if;
 begin insert into public.fitness_alunos(empresa_id,nome,email) values(current_setting('test.company')::uuid,'Invader','invader@example.invalid');raise exception 'FAIL cross-tenant insert';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.fitness_aulas) then raise exception 'FAIL lesson isolation';end if;
 if public.fitness_aluno()<>'[]'::jsonb then raise exception 'FAIL student access'; end if;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"11111111-0000-4000-8000-000000000003","email":"fitness-student@example.invalid","role":"authenticated"}',true);
set local role authenticated;
do $$begin
 if public.fitness_aluno()<>'[]'::jsonb then raise exception 'FAIL inactive subscription';end if;
end $$;
reset role;
update public.fitness_assinaturas set ativa=true where empresa_id=current_setting('test.company')::uuid;
set local role authenticated;
do $$begin
 if jsonb_array_length(public.fitness_aluno())<>1 then raise exception 'FAIL student view';end if;
 if jsonb_array_length(public.fitness_aluno()->0->'aulas')<>1 then raise exception 'FAIL student lessons';end if;
 begin insert into public.fitness_aulas(aluno_id,inicio,minutos) values(current_setting('test.student')::uuid,now(),60);raise exception 'FAIL student lesson write';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.fitness_alunos) then raise exception 'FAIL direct roster read';end if;
end $$;
select set_config('test.session',(public.fitness_sessao(current_setting('test.student')::uuid,'iniciar',1)->>'id'),true);
do $$begin
 if public.fitness_sessao(current_setting('test.student')::uuid,'iniciar',1)->>'id'<>current_setting('test.session') then raise exception 'FAIL duplicate start';end if;
end $$;
reset role;
update public.fitness_sessoes set retomado_em=now()-interval '125 seconds' where id=current_setting('test.session')::uuid;
set local role authenticated;
do $$declare result jsonb;begin
 result=public.fitness_sessao(current_setting('test.student')::uuid,'pausar',null,current_setting('test.session')::uuid,'[0]','{"0":"10 kg"}');
 if (result->>'segundos')::integer<>125 or result->>'status'<>'pausado' then raise exception 'FAIL paused clock';end if;
 result=public.fitness_sessao(current_setting('test.student')::uuid,'continuar',null,current_setting('test.session')::uuid,'[0]','{"0":"10 kg"}');
 if result->>'status'<>'treinando' then raise exception 'FAIL resume';end if;
 result=public.fitness_sessao(current_setting('test.student')::uuid,'finalizar',null,current_setting('test.session')::uuid,'[0]','{"0":"10 kg"}');
 if result->>'status'<>'concluido' or result->'concluidos'<>'[0]'::jsonb then raise exception 'FAIL finish';end if;
 result=public.fitness_sessao(current_setting('test.student')::uuid,'finalizar',null,current_setting('test.session')::uuid,'[0]','{"0":"10 kg"}');
 if result->>'status'<>'concluido' then raise exception 'FAIL finish retry';end if;
end $$;
reset role;
set local role anon;
do $$begin
 begin perform public.fitness_aluno();raise exception 'FAIL unauthenticated access';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'PASS: tenant isolation, subscription gate, student isolation, timer start/pause/resume/finish, retry, anonymous denial; test data rolled back.' as result;

-- Run in a transaction on a Supabase database with the module migration applied.
begin;
insert into auth.users (id,email) values
  ('10000000-0000-0000-0000-000000000001','barber-test-owner@example.invalid'),
  ('10000000-0000-0000-0000-000000000002','barber-test-other@example.invalid'),
  ('10000000-0000-0000-0000-000000000003','barber-test-admin@example.invalid');
insert into business_private.administradores(usuario) values ('10000000-0000-0000-0000-000000000003');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select set_config('barber.test_company',public.barber_cadastrar('Barbearia de teste','barber-rollback-test')::text,true);
insert into public.barber_profissionais (id,empresa_id,nome) values
  ('20000000-0000-0000-0000-000000000001',current_setting('barber.test_company')::uuid,'Profissional A');
insert into public.barber_servicos (id,empresa_id,nome,preco,minutos) values
  ('30000000-0000-0000-0000-000000000001',current_setting('barber.test_company')::uuid,'Corte',55,30);
insert into public.barber_expedientes (empresa_id,profissional_id,dia,inicio,fim,tipo)
select current_setting('barber.test_company')::uuid,'20000000-0000-0000-0000-000000000001',
  extract(dow from (now() at time zone 'America/Sao_Paulo')::date + 1),x.inicio,x.fim,x.tipo
from (values (time '09:00',time '16:00','expediente'),(time '12:00',time '13:00','almoco'),
  (time '14:00',time '14:15','intervalo')) x(inicio,fim,tipo);
update public.barber_perfis set pix='pix-teste@example.invalid' where empresa_id=current_setting('barber.test_company')::uuid;
do $$
begin
  if public.barber_vitrine('barber-rollback-test') is not null then
    raise exception 'Vitrine inativa está visível';
  end if;
  begin
    perform public.barber_admin_listar();
    raise exception 'Proprietário recebeu acesso administrativo geral';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$
begin
  if exists(select 1 from public.barber_perfis where empresa_id=current_setting('barber.test_company')::uuid) then
    raise exception 'Uma empresa conseguiu acessar outra';
  end if;
  begin
    insert into public.barber_profissionais (empresa_id,nome) values (current_setting('barber.test_company')::uuid,'Outra empresa');
    raise exception 'Uma empresa conseguiu alterar outra';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select public.barber_admin_salvar(current_setting('barber.test_company')::uuid,'Teste',true,
  (now() at time zone 'America/Sao_Paulo')::date - 1);
do $$
begin
  if public.barber_vitrine('barber-rollback-test') is not null then
    raise exception 'Assinatura vencida ficou disponível';
  end if;
end $$;
select public.barber_admin_salvar(current_setting('barber.test_company')::uuid,'Teste',true,null);

set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$
declare
  dia date := (now() at time zone 'America/Sao_Paulo')::date + 1;
  profissional uuid := '20000000-0000-0000-0000-000000000001';
  servico uuid := '30000000-0000-0000-0000-000000000001';
  horario_inicial timestamptz := (dia + time '09:00') at time zone 'America/Sao_Paulo';
  reserva jsonb;
  vitrine jsonb := public.barber_vitrine('barber-rollback-test');
begin
  if vitrine is null or vitrine ? 'pix' or vitrine ? 'empresa_id' then
    raise exception 'Vitrine pública incorreta';
  end if;
  if not exists (select 1 from public.barber_horarios('barber-rollback-test',profissional,servico,dia) h where h.inicio=horario_inicial) then
    raise exception 'Expediente sem horários';
  end if;
  if exists (select 1 from public.barber_horarios('barber-rollback-test',profissional,servico,dia) h
    where (h.inicio at time zone 'America/Sao_Paulo')::time in ('11:55','12:00','13:55','14:00')) then
    raise exception 'Horário aceito durante almoço ou intervalo';
  end if;
  reserva := public.barber_reservar('barber-rollback-test',profissional,servico,horario_inicial,'Cliente Teste','5511999999999');
  if reserva->>'pix' <> 'pix-teste@example.invalid' or (reserva->>'preco')::numeric <> 55 then
    raise exception 'Resposta Pix inválida';
  end if;
  begin
    perform public.barber_reservar('barber-rollback-test',profissional,servico,horario_inicial+interval '5 minutes','Outro Cliente','5511888888888');
    raise exception 'Sobreposição aceita';
  exception when raise_exception then
    if sqlerrm <> 'Este horário não está mais disponível.' then raise; end if;
  end;
  begin
    perform * from public.barber_agendamentos;
    raise exception 'Cliente conseguiu acessar dados privados';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
update public.barber_agendamentos set pagamento='confirmado' where empresa_id=current_setting('barber.test_company')::uuid;
do $$
begin
  if not exists(select 1 from public.barber_agendamentos where empresa_id=current_setting('barber.test_company')::uuid and pagamento='confirmado') then
    raise exception 'Confirmação manual não persistiu';
  end if;
end $$;
update public.barber_agendamentos set cancelado=true where empresa_id=current_setting('barber.test_company')::uuid;
do $$
declare dia date := (now() at time zone 'America/Sao_Paulo')::date + 1;
begin
  if not exists(select 1 from public.barber_horarios('barber-rollback-test','20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',dia) h where h.inicio=(dia+time '09:00') at time zone 'America/Sao_Paulo') then
    raise exception 'Cancelamento não liberou o horário';
  end if;
end $$;
insert into public.barber_ausencias (empresa_id,profissional_id,primeiro_dia,ultimo_dia,tipo)
values (current_setting('barber.test_company')::uuid,'20000000-0000-0000-0000-000000000001',
  (now() at time zone 'America/Sao_Paulo')::date+1,(now() at time zone 'America/Sao_Paulo')::date+2,'ferias');
do $$
begin
  if exists(select 1 from public.barber_horarios('barber-rollback-test','20000000-0000-0000-0000-000000000001',
    '30000000-0000-0000-0000-000000000001',(now() at time zone 'America/Sao_Paulo')::date+1)) then
    raise exception 'Horário aceito durante férias';
  end if;
end $$;
rollback;
select 'OK: autenticação, isolamento, assinatura, expediente, reserva, sobreposição, Pix e férias' as resultado;

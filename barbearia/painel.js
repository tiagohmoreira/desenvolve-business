import { locationControls, locationValues } from '../core/localizacao.js?v=20261231-final';
import { companyHeader, logoPreview } from '../core/identidade.js?v=20261229-refino';
import { growthPanel } from '../core/crescimento.js?v=20261212-beneficios';
import { db } from '../core/supabase.js?v=melhorias-20261206';
import {
  app, button, currency, dateKey, dateTime, digits, el, field, form,
  input, notify, run, section, select, whatsapp,
} from '../core/ui.js';
import { planHeader, planCards } from '../core/planos.js?v=20261212-beneficios';
import { access } from './acesso.js';

const weekdays = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map((name, index) => [String(index), name]);
const shiftTypes = [['expediente', 'Expediente'], ['almoco', 'Almoço'], ['intervalo', 'Intervalo']];
const absenceTypes = [['folga', 'Folga'], ['ferias', 'Férias']];
const imageTypes = 'image/jpeg,image/png,image/webp,image/avif';
const displayDate = value => value.split('-').reverse().join('/');
let selectedCompany = new URLSearchParams(location.search).get('empresa');
let agendaDate = dateKey(new Date());

function editor(title, controls, save) {
  return el('details', {}, el('summary', {}, title), form('Salvar', controls, save));
}

async function render() {
  const [companies, profiles] = await Promise.all([
    db.list('empresas', { select: 'id,nome', segmento: 'eq.barbearia', order: 'nome' }),
    db.list('barber_perfis', { select: 'empresa_id,slug' }),
  ]);
  const owned = companies.filter(company => profiles.some(profile => profile.empresa_id === company.id));
  const company = owned.find(row => row.id === selectedCompany) || owned[0];
  selectedCompany = company?.id;
  const container = el('div', { id: 'painel', class: 'hero painel-profissional' },
    company ? null : el('h1', {}, 'Painel da barbearia'));
  const create = form('Cadastrar barbearia', [
    field('Nome da barbearia', input('nome', { required: true, minlength: 2, maxlength: 150 })),
    field('Endereço de agendamento', input('slug', {
      required: true, minlength: 3, maxlength: 60, pattern: '[a-z0-9]+(-[a-z0-9]+)*',
      placeholder: 'minha-barbearia',
    })),
  ], async data => {
    selectedCompany = await db.rpc('barber_cadastrar', { p_nome: data.nome, p_slug: data.slug });
    await render();
    notify('Barbearia cadastrada. A administração geral pode ativar a assinatura.');
  });
  const registration = owned.length
    ? el('details', {}, el('summary', {}, 'Cadastrar outra barbearia'), create)
    : section('Cadastre sua barbearia', create);

  if (company) {
    if (owned.length > 1) {
      const chooser = select('empresa', owned.map(row => [row.id, row.nome]), company.id);
      chooser.addEventListener('change', () => run(async () => {
        selectedCompany = chooser.value;
        await render();
      }));
      container.prepend(field('Barbearia', chooser));
    }
    await companyPanel(container, company);
  }
  container.append(registration);
  app.querySelector('#painel')?.remove();
  app.append(container);
}

async function companyPanel(container, company) {
  const tenant = { empresa_id: 'eq.' + company.id };
  const list = (table, order) => db.list('barber_' + table, { ...tenant, order });
  const [profiles, subscriptions, staff, services, shifts, absences] = await Promise.all([
    list('perfis', 'slug'), list('assinaturas', 'empresa_id'), list('profissionais', 'nome'),
    list('servicos', 'nome'), list('expedientes', 'dia,inicio'), list('ausencias', 'primeiro_dia'),
  ]);
  const profile = profiles[0];
  companyHeader('barbearia', company, db.media(profile.logo), true);
  const logoSrc = db.media(profile.logo);
  const subscription = subscriptions[0];
  const active = subscription.ativa && (!subscription.vence_em || subscription.vence_em >= dateKey(new Date()));
  const logo = logoSrc ? el('img', { src: logoSrc, alt: 'Logomarca de ' + company.nome, class: 'logo' }) : null;
  container.prepend(planHeader(company, subscription, active, logo));
  const requests = await db.list('business_upgrade_solicitacoes', { ...tenant });
  const plansSection = section('Escolha seu plano', planCards(subscription, requests[0], db, company.id));
  plansSection.id = 'planos';
  plansSection.className = 'painel-planos';
  const publicLink = new URL('index.html', location.href);
  publicLink.searchParams.set('loja', profile.slug);
  const save = async (table, data, id) => {
    await db.mutate('barber_' + table, id ? 'PATCH' : 'POST', id ? { ...tenant, id: 'eq.' + id } : {},
      id ? data : { ...data, empresa_id: company.id });
    await render();
    notify('Alterações salvas.');
  };
  const remove = (table, id) => run(async () => {
    await db.mutate('barber_' + table, 'DELETE', { ...tenant, id: 'eq.' + id });
    await render();
    notify('Registro removido.');
  });

  const publicPage = el('div', { class: 'painel-link-publico linha' },
    el('a', { href: publicLink.href, target: '_blank', rel: 'noopener' }, 'Abrir página de agendamento'),
    subscription.vence_em ? el('small', {}, 'Vencimento em ' + displayDate(subscription.vence_em)) : null);

  function profileControls() {
    return [
      ...locationControls(profile),
      field('Nome', input('nome', { value: company.nome, required: true, minlength: 2, maxlength: 150 })),
      field('WhatsApp com DDI e DDD', input('whatsapp', { value: profile.whatsapp, type: 'tel', placeholder: '5511999999999' })),
      field('Chave Pix da barbearia', input('pix', {
        value: profile.pix, maxlength: 150, 'aria-describedby': 'instrucoes-pix',
      })),
      el('div', { id: 'instrucoes-pix' },
        el('p', {}, profile.pix?.trim() ? 'Chave Pix cadastrada.' : 'Chave Pix ainda não cadastrada.'),
        el('p', {}, 'Copie no aplicativo do banco a chave Pix da conta da barbearia, cole no campo acima e clique em Salvar perfil.'),
        el('p', {}, 'Ao salvar a chave, a opção Pagar agora via Pix aparece automaticamente nos agendamentos de serviços com valor. Confira o recebimento no banco e clique em Confirmar Pix no agendamento.'),
        el('p', {}, 'Para desativar a opção Pix, apague a chave e salve o perfil.')),
      field('Novo logotipo (até 3 MB)', input('logo', { type: 'file', accept: imageTypes })),
      profile.logo ? field('Remover logotipo', input('remover_logo', { type: 'checkbox' })) : null,
      field('Adicionar fotos (até seis no total, 3 MB cada)', input('fotos', { type: 'file', accept: imageTypes, multiple: true })),
      ...profile.fotos.map((path, index) => el('div', { class: 'linha' },
        el('a', { href: db.media(path), target: '_blank', rel: 'noopener' }, 'Foto ' + (index + 1)),
        field('Remover', input('remover_' + index, { type: 'checkbox' })))),
    ];
  }

  const branding = section('Identidade e pagamentos', form('Salvar perfil', profileControls(), async (data, node) => {
    const local = locationValues(data);
    const phone = digits(data.whatsapp);
    if (phone && !/^[1-9]\d{9,14}$/.test(phone)) throw new Error('Informe o WhatsApp com DDI e DDD.');
    const photos = profile.fotos.filter((_, index) => !data['remover_' + index]);
    const uploads = Array.from(node.elements.fotos.files);
    if (photos.length + uploads.length > 6) throw new Error('Selecione até seis fotos no total.');
    const newLogo = node.elements.logo.files[0];
    for (const file of [...uploads, ...(newLogo ? [newLogo] : [])]) {
      if (!imageTypes.split(',').includes(file.type) || file.size > 3145728) {
        throw new Error('Use JPG, PNG, WebP ou AVIF de até 3 MB.');
      }
    }
    const logo = newLogo ? await db.upload(company.id, newLogo) : data.remover_logo ? null : profile.logo;
    for (const file of uploads) photos.push(await db.upload(company.id, file));
    await db.mutate('barber_perfis', 'PATCH', tenant, { ...local, whatsapp: phone, pix: data.pix.trim(), logo, fotos: photos });
    if (data.nome.trim() !== company.nome) await db.mutate('empresas', 'PATCH', { id: 'eq.' + company.id }, { nome: data.nome.trim() });
    await render();
    notify('Perfil salvo.');
  }));

  branding.id = 'identidade';
  logoPreview(branding.querySelector('input[name=logo]'), db.media(profile.logo), 'barbearia', company.nome);
  const staffFields = row => [
    field('Nome', input('nome', { required: true, minlength: 2, maxlength: 100, value: row?.nome })),
    field('Disponível para agendamento', input('ativo', { type: 'checkbox', checked: row?.ativo ?? true })),
  ];
  const saveStaff = (data, id) => save('profissionais', { nome: data.nome.trim(), ativo: !!data.ativo }, id);
  const people = section('Profissionais',
    editor('Cadastrar profissional', staffFields(), data => saveStaff(data)),
    staff.map(row => editor(row.nome + (row.ativo ? '' : ' · Inativo'), staffFields(row), data => saveStaff(data, row.id))));

  const serviceFields = row => [
    field('Serviço', input('nome', { value: row?.nome, required: true, minlength: 2, maxlength: 100 })),
    field('Preço em reais', input('preco', { type: 'number', min: 0, max: 999999, step: '.01', required: true, value: row?.preco })),
    field('Duração em minutos', input('minutos', { type: 'number', min: 5, max: 480, required: true, value: row?.minutos })),
    field('Disponível para agendamento', input('ativo', { type: 'checkbox', checked: row?.ativo ?? true })),
  ];
  const saveService = (data, id) => save('servicos', {
    nome: data.nome.trim(), preco: Number(data.preco), minutos: Number(data.minutos), ativo: !!data.ativo,
  }, id);
  const catalog = section('Serviços',
    editor('Cadastrar serviço', serviceFields(), data => saveService(data)),
    services.map(row => editor(row.nome + ' · ' + currency(row.preco) + (row.ativo ? '' : ' · Inativo'),
      serviceFields(row), data => saveService(data, row.id))));

  const shiftFields = row => [
    field('Dia', select('dia', weekdays, String(row?.dia ?? 1))),
    field('Tipo', select('tipo', shiftTypes, row?.tipo)),
    field('Início', input('inicio', { type: 'time', required: true, value: row?.inicio.slice(0, 5) })),
    field('Fim', input('fim', { type: 'time', required: true, value: row?.fim.slice(0, 5) })),
  ];
  function weeklyFields() {
    const checks=weekdays.map(([value,label])=>el('label',{},input('dia_'+value,{type:'checkbox',checked:value==='1'}),label));
    const group=el('div',{class:'dias-semana'},checks);
    return [el('div',{},el('p',{},'Selecione os dias da semana'),group,button('Selecionar todos',()=>group.querySelectorAll('input').forEach(c=>c.checked=true),'secundario')), ...shiftFields().slice(1)];
  }
  const absenceFields = row => [
    field('Tipo', select('tipo', absenceTypes, row?.tipo)),
    field('Primeiro dia', input('primeiro_dia', { type: 'date', required: true, value: row?.primeiro_dia })),
    field('Último dia', input('ultimo_dia', { type: 'date', required: true, value: row?.ultimo_dia })),
  ];
  const schedule = section('Expediente, intervalos e ausências',
    el('p', {}, 'Horário de Brasília. Selecione um ou vários dias de trabalho de uma vez. Almoço e intervalos bloqueiam horários dentro do expediente.'),
    staff.length ? staff.map(person => el('details', {}, el('summary', {}, person.nome),
      form('Adicionar horário semanal', weeklyFields(), async data => {
        const days=weekdays.filter(([value])=>data['dia_'+value]).map(([value])=>Number(value));
        if(!days.length) throw new Error('Selecione pelo menos um dia.');
        if(data.inicio>=data.fim) throw new Error('O fim deve ser posterior ao início.');
        const rows=days.filter(dia=>!shifts.some(r=>r.profissional_id===person.id&&r.dia===dia&&r.tipo===data.tipo&&r.inicio.slice(0,5)===data.inicio&&r.fim.slice(0,5)===data.fim)).map(dia=>({dia,tipo:data.tipo,inicio:data.inicio,fim:data.fim,profissional_id:person.id,empresa_id:company.id}));
        if(rows.length) await db.mutate('barber_expedientes','POST',{},rows);
        await render();notify('Horários salvos.');
      }),
      shifts.filter(row => row.profissional_id === person.id).map(row => el('div', { class: 'item' },
        editor(weekdays[row.dia][1] + ' · ' + shiftTypes.find(([type]) => type === row.tipo)[1] +
          ' · ' + row.inicio.slice(0, 5) + ' – ' + row.fim.slice(0, 5), shiftFields(row),
        data => save('expedientes', data, row.id)),
        button('Remover horário', () => remove('expedientes', row.id), 'secundario'))),
      form('Adicionar folga ou férias', absenceFields(), data => save('ausencias', { ...data, profissional_id: person.id })),
      absences.filter(row => row.profissional_id === person.id).map(row => el('div', { class: 'item' },
        editor(absenceTypes.find(([type]) => type === row.tipo)[1] + ' · ' + displayDate(row.primeiro_dia) +
          ' – ' + displayDate(row.ultimo_dia), absenceFields(row), data => save('ausencias', data, row.id)),
        button('Remover ausência', () => remove('ausencias', row.id), 'secundario'))))) : el('p', {}, 'Cadastre um profissional para configurar a agenda.'));

  const agenda = section('Agendamentos');
  agenda.className = 'painel-agenda';
  const day = input('data', { type: 'date', required: true, value: agendaDate });
  const appointments = el('div');
  const calendar = el('div', { class: 'calendario-agenda' });
  let agendaRequest = 0;
  async function refreshCalendar(request) {
    const month = day.value.slice(0, 7);
    const first = new Date(month + '-01T12:00:00-03:00');
    const nextMonth = new Date(first);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const counts = new Map();
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const rows = await db.list('barber_agendamentos', {
        ...tenant, select: 'id,inicio', cancelado: 'eq.false', order: 'inicio,id',
        and: '(inicio.gte.' + month + '-01T00:00:00-03:00,inicio.lt.' + dateKey(nextMonth) + 'T00:00:00-03:00)',
        limit: pageSize, offset,
      });
      if (request !== agendaRequest) return;
      for (const row of rows) {
        const key = dateKey(new Date(row.inicio));
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      if (rows.length < pageSize) break;
    }
    const title = new Intl.DateTimeFormat('pt-BR', {
      month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo',
    }).format(first);
    const moveMonth = direction => {
      const target = new Date(first);
      target.setUTCMonth(target.getUTCMonth() + direction);
      day.value = dateKey(target);
      day.dispatchEvent(new Event('change'));
    };
    const grid = el('div', { class: 'horarios-visuais' });
    for (const [key, count] of [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const date = new Date(key + 'T12:00:00-03:00');
      const weekday = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short', timeZone: 'America/Sao_Paulo',
      }).format(date);
      grid.append(el('button', {
        type: 'button', class: 'escolha calendario-dia com-atendimentos',
        'aria-pressed': String(day.value === key),
        'aria-label': displayDate(key) + ', ' + count + (count === 1 ? ' atendimento' : ' atendimentos'),
        onclick: () => {
          day.value = key;
          day.dispatchEvent(new Event('change'));
        },
      }, el('small', {}, weekday), el('strong', {}, key.slice(8)),
      el('small', {}, count + (count === 1 ? ' atendimento' : ' atendimentos'))));
    }
    if (!counts.size) grid.append(el('p', {}, 'Nenhum atendimento agendado neste mês.'));
    calendar.replaceChildren(el('div', { class: 'linha' },
      button('Mês anterior', () => moveMonth(-1), 'secundario'),
      el('strong', { role: 'status' }, title),
      button('Próximo mês', () => moveMonth(1), 'secundario')),
      el('p', {}, 'Toque em uma data para ver os horários dos atendimentos.'), grid);
  }
  const refreshAgenda = async () => {
    const request = ++agendaRequest;
    appointments.replaceChildren(el('p', { role: 'status' }, 'Consultando agendamentos…'));
    await refreshCalendar(request);
    if (request !== agendaRequest) return;
    const next = new Date(day.value + 'T12:00:00-03:00');
    next.setUTCDate(next.getUTCDate() + 1);
    const rows = await db.list('barber_agendamentos', {
      ...tenant, order: 'inicio', and: '(inicio.gte.' + day.value + 'T00:00:00-03:00,inicio.lt.' + dateKey(next) + 'T00:00:00-03:00)',
    });
    if (request !== agendaRequest) return;
    appointments.replaceChildren(...(rows.length ? rows.map(row => {
      const service = services.find(item => item.id === row.servico_id)?.nome;
      const person = staff.find(item => item.id === row.profissional_id)?.nome;
      const paymentMethod = {
        pix: 'Pix',
        no_dia: 'No estabelecimento',
      }[row.forma_pagamento] ?? 'Forma de pagamento não registrada';
      const appointmentStatus = row.cancelado ? 'Cancelado' : row.realizado_em ? 'Realizado' : 'Agendado';
      const canComplete = !row.cancelado && !row.realizado_em && Date.parse(row.inicio) <= Date.now();
      return el('article', { class: 'item' },
        el('h3', {}, dateTime(row.inicio) + ' · ' + row.cliente),
        el('p', {}, service + ' · ' + person + ' · ' + currency(row.preco)),
        el('p', {}, appointmentStatus + ' · ' + paymentMethod + ' · Pagamento ' + row.pagamento),
        el('div', { class: 'linha' },
          whatsapp(row.telefone, 'Olá, ' + row.cliente + '! Aqui é da ' + company.nome + '.', 'WhatsApp do cliente'),
          row.cancelado || row.pagamento === 'confirmado' ? null : button(row.forma_pagamento === 'no_dia' ? 'Confirmar pagamento no local' : 'Confirmar Pix', () => run(async () => {
            await db.mutate('barber_agendamentos', 'PATCH', { ...tenant, id: 'eq.' + row.id }, { pagamento: 'confirmado' });
            await refreshAgenda();
            notify('Pagamento confirmado.');
          })),
          canComplete ? button('Marcar como realizado', event => run(async () => {
            const action = event.currentTarget;
            action.disabled = true;
            try {
              await db.rpc('barber_marcar_realizado', { p_empresa: company.id, p_agendamento: row.id });
              await refreshAgenda();
              notify('Atendimento marcado como realizado.');
            } finally {
              action.disabled = false;
            }
          })) : null,
          row.cancelado || row.realizado_em ? null : button('Cancelar atendimento', () => run(async () => {
            if (!confirm('Cancelar este atendimento e liberar o horário?')) return;
            await db.mutate('barber_agendamentos', 'PATCH', { ...tenant, id: 'eq.' + row.id }, { cancelado: true });
            await refreshAgenda();
            notify('Atendimento cancelado.');
          }), 'secundario')));
    }) : [el('p', {}, 'Nenhum agendamento para esta data.')]));
  };
  day.addEventListener('change', () => {
    if (!day.value) return;
    agendaDate = day.value;
    run(refreshAgenda);
  });
  agenda.append(calendar, el('div', { class: 'agenda-controles' }, field('Data', day),
    button('Atualizar agenda', () => run(refreshAgenda), 'secundario')), appointments);
  container.append(publicPage, agenda, plansSection,
    el('div', { class: 'grid' }, people, catalog), schedule, branding);
  container.append(section('WhatsApp Business',
    el('p', {}, 'Número cadastrado: ' + (profile.whatsapp || 'Não informado')),
    el('p', {}, 'Para receber mensagens dos clientes, informe o WhatsApp da barbearia com DDI e DDD em Identidade e pagamentos e clique em Salvar perfil.'),
    el('p', {}, 'O cliente pode abrir Gerenciar meu agendamento na tela de confirmação para escolher outro dia ou horário.'),
    el('p', {}, 'Envio automático de confirmações: aguardando conexão com a plataforma oficial do WhatsApp Business. Salvar o número habilita o botão de contato da barbearia. O disparo automático depende dessa conexão.'),
    el('button', {type:'button', disabled:true}, 'Conectar WhatsApp Business'),
    el('button', {type:'button', disabled:true}, 'Enviar mensagem de teste')));
  container.append(await growthPanel(db, company, 'barbearia', publicLink.href));
  await refreshAgenda();
}

access('Painel da barbearia', render, true);



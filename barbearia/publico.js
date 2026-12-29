import { guidedBooking, dayLabel, dayCardContent } from '../core/agendamento-guiado.js?v=20261229-cartoes';
import { companyHeader, logoPreview } from '../core/identidade.js?v=20261229-refino';
import { returnConsent, attendanceConfirmation, waitingList } from '../core/cliente-retorno.js?v=20261212-beneficios';
import { db } from '../core/supabase.js?v=melhorias-20261206';
import { app, button, currency, dateKey, dateTime, digits, el, field, form, input, notify, run, section, select, time, whatsapp } from '../core/ui.js';

const slug = new URLSearchParams(location.search).get('loja');
const image = (path, alt, className) => {
  const src = db.media(path);
  return src ? el('img', { src, alt, class: className, loading: className === 'logo' ? 'eager' : 'lazy' }) : null;
};

const managementCode = new URLSearchParams(location.hash.slice(1)).get('reserva');

async function manageReservation(code) {
  const query = (day = null, start = null) => db.rpc('barber_gerenciar_reserva', {
    p_codigo: code, p_dia: day, p_inicio: start,
  }, false);
  const initial = await query();
  const current = el('p', {}, initial.servico + ' · ' + dateTime(initial.inicio));
  const day = input('data', {
    type: 'date', min: dateKey(new Date()), max: dateKey(new Date(Date.now() + 60 * 86400000)),
    value: dateKey(new Date(initial.inicio)), required: true,
  });
  const slots = select('horario', [['', 'Consultando horários…']]);
  let request = 0;
  async function refresh() {
    const version = ++request;
    slots.replaceChildren(el('option', { value: '' }, 'Consultando horários…'));
    if (!day.value || !day.validity.valid) return;
    const reservation = await query(day.value);
    if (version !== request) return;
    slots.replaceChildren(el('option', { value: '' }, reservation.horarios.length
      ? 'Selecione o novo horário' : 'Sem horários disponíveis'), ...reservation.horarios.map(start =>
      el('option', { value: start }, time(start))));
  }
  const bookingForm = form('Confirmar novo horário', [
    field('Novo dia', day), field('Novo horário', slots),
  ], async data => {
    const updated = await query(null, data.horario);
    current.textContent = updated.servico + ' · ' + dateTime(updated.inicio);
    bookingForm.remove();
    notify('Agendamento alterado.');
  });
  day.addEventListener('change', () => run(refresh));
  app.replaceChildren(section('Gerenciar meu agendamento', current, attendanceConfirmation(db, 'barbearia', code), returnConsent(db, 'barbearia', code), bookingForm));
  await refresh();
}

function showHistory(shop) {
  const back = el('a', { href: './index.html?loja=' + encodeURIComponent(slug) }, 'Voltar para a agenda');
  const content = el('div');
  app.replaceChildren(section('Meus atendimentos', el('p', {}, shop.nome), back, content));
  content.append(form('Enviar código', [
    el('p', {}, 'Informe o mesmo WhatsApp que você usou no agendamento.'),
    field('Seu WhatsApp com DDI e DDD', input('telefone', {
      type: 'tel', required: true, autocomplete: 'tel', placeholder: '5511999999999',
    })),
  ], async data => {
    const phone = digits(data.telefone);
    if (!/^[1-9]\d{9,14}$/.test(phone)) throw new Error('Confira o WhatsApp com DDI e DDD.');
    const { desafio } = await db.requestHistoryCode(slug, phone);
    content.replaceChildren(form('Ver atendimentos', [
      el('p', {}, 'Se houver agendamentos para esse número, você receberá um código pelo WhatsApp.'),
      field('Código de seis dígitos', input('codigo', {
        required: true, pattern: '[0-9]{6}', maxlength: 6, inputmode: 'numeric', autocomplete: 'one-time-code',
      })),
      button('Solicitar outro código', () => showHistory(shop), 'secundario'),
    ], async data => {
      const rows = await db.rpc('barber_historico_verificar', { p_desafio: desafio, p_codigo: data.codigo }, false);
      if (!rows) throw new Error('Código incorreto ou vencido. Confira o código ou solicite outro.');
      content.replaceChildren(rows.length ? el('ul', {}, rows.map(row =>
        el('li', {}, row.servico + ' · ' + dateTime(row.inicio) + ' · ' + row.status)))
        : el('p', {}, 'Nenhum atendimento encontrado.'));
      if (rows.length === 100) content.append(el('p', {}, 'Mostrando os 100 registros mais recentes.'));
    }));
  }));
}

async function open() {
  if (managementCode !== null) {
    await manageReservation(managementCode);
    return;
  }
  if (!slug) {
    app.replaceChildren(el('div', { class: 'hero acesso' }, el('h1', {}, 'Agende seu atendimento'),
      section('Encontre sua barbearia',
        form('Abrir agenda', [field('Endereço da barbearia', input('loja', {
          required: true, pattern: '[a-z0-9]+(-[a-z0-9]+)*', minlength: 3, maxlength: 60,
        }))], data => { location.search = new URLSearchParams(data).toString(); }))));
    return;
  }

  const shop = await db.rpc('barber_vitrine', { p_slug: slug }, false);
  if (!shop) {
    app.replaceChildren(el('div', { class: 'hero' }, el('h1', {}, 'Agenda indisponível'),
      el('p', {}, 'Confira o endereço com a barbearia.')));
    return;
  }
  if (new URLSearchParams(location.search).has('historico')) {
    document.title = shop.nome + ' | Meus atendimentos';
    showHistory(shop);
    return;
  }
  companyHeader('barbearia', shop, db.media(shop.logo));
  document.title = shop.nome + ' | Agendamento';
  app.replaceChildren(el('div', { class: 'hero' }, image(shop.logo, 'Logotipo de ' + shop.nome, 'logo'),
    el('h1', {}, shop.nome),
    el('a', { href: '?loja=' + encodeURIComponent(slug) + '&historico' }, 'Meus atendimentos'),
    whatsapp(shop.whatsapp, 'Olá! Gostaria de saber mais sobre os atendimentos.', 'Fale com a barbearia no WhatsApp')));
  if (shop.fotos.length) app.append(el('div', { class: 'galeria' },
    shop.fotos.map(path => image(path, 'Foto da barbearia ' + shop.nome))));
  if (!shop.profissionais.length || !shop.servicos.length) {
    app.append(section('Agendamento online', el('p', {}, 'Nenhum serviço disponível para agendamento no momento.')));
    return;
  }

  const service = select('servico', shop.servicos.map(row => [row.id, row.nome + ' · ' + currency(row.preco) + ' · ' + row.minutos + ' min']));
  const person = select('profissional', shop.profissionais.map(row => [row.id, row.nome]));
  const day = input('data', { type: 'date', min: dateKey(new Date()), max: dateKey(new Date(Date.now() + 60 * 86400000)),
    value: dateKey(new Date()), required: true });
  const slot = select('horario', [['', 'Carregando horários…']]);
  const availability = el('p', { role: 'status' });
  const dates = el('div', {class:'datas-visuais'});
  const slots = el('div', {class:'horarios-visuais business-times'});
  const total = el('div', {class:'total-reserva', role:'status'});
  const payment = select('forma_pagamento', []);
  payment.required = true;
  let acceptsPix = null;
  let guide;
  for (const control of [service, person, day]) control.value = '';
  for (const control of [service, person]) control.prepend(el('option', {value:''}, 'Selecione'));
  service.value = ''; person.value = '';

  const serviceCards = el('div', {class:'horarios-visuais business-services', role:'group', 'aria-label':'Escolha um serviço'});
  service.classList.add('business-native-select');
  person.classList.add('business-native-select');
  const personCards = el('div', {class:'horarios-visuais'});
  function choices(container, control, options) {
    container.replaceChildren(...options.map(([value,label]) => {
      const row = control === service ? shop.servicos.find(item => item.id === value) : null;
      const content = row ? [
        el('span', {class:'business-service-check','aria-hidden':'true'}, '✓'),
        el('span', {class:'business-service-copy'}, el('span', {class:'business-service-name'}, row.nome), el('span', {class:'business-service-duration'}, row.minutos + ' min')),
        el('span', {class:'business-service-price'}, currency(row.preco)),
      ] : [label];
      return el('button', {type:'button',class:row?'escolha business-service':'escolha', 'aria-label':label, 'aria-pressed':String(control.value===value),
        onclick:()=>{control.value=value;control.dispatchEvent(new Event('change'));}}, ...content);
    }));
  }
  function paint() {
    choices(serviceCards,service,shop.servicos.map(r=>[r.id,r.nome+' · '+currency(r.preco)+' · '+r.minutos+' min']));
    choices(personCards,person,shop.profissionais.map(r=>[r.id,r.nome]));
    const selected=shop.servicos.find(r=>r.id===service.value);
    const pixAvailable = Boolean(shop.aceita_pix && Number(selected?.preco) > 0);
    if (pixAvailable !== acceptsPix) {
      const chosen = payment.value;
      const options = [['', 'Selecione a forma de pagamento']];
      if (pixAvailable) options.push(['pix', 'Pagar agora via Pix']);
      options.push(['no_dia', 'Pagar no estabelecimento']);
      payment.replaceChildren(...options.map(([value, label]) => el('option', { value }, label)));
      payment.value = chosen === 'pix' && !pixAvailable ? '' : chosen;
      acceptsPix = pixAvailable;
    }
    total.textContent=selected?'Total: '+currency(selected.preco)+' · '+selected.minutos+' min':'';
    for(const b of dates.children) b.setAttribute('aria-pressed',String(b.dataset.date===day.value));
    guide?.renderTimes();
  }
  for(let i=0;i<=60;i++){
    const d=new Date(Date.now()+i*86400000), key=dateKey(d);
    const b=el('button',{type:'button',class:'escolha dia-visual','data-date':key,'aria-label':dayLabel(key),onclick:()=>{day.value=key;day.dispatchEvent(new Event('change'));}},...dayCardContent(key));
    dates.append(b);
  }
  for(const c of [service,person,day,slot]) c.hidden=true;
  slot.addEventListener('change',paint);
  let generation = 0;
  let timer;
  let saving = false;

  async function refreshSlots({ changed = false } = {}) {
    if (changed) {
      slot.replaceChildren(el('option', { value: '' }, 'Carregando horários…'));
      slot.disabled = true;
      availability.textContent = 'Consultando horários…';
      paint();
    }
    const request = ++generation;
    if (!service.value || !person.value || !day.value || !day.validity.valid) {
      slot.disabled = true;
      availability.textContent = 'Selecione uma data dentro do período disponível.';
      return;
    }
    try {
      const rows = await db.rpc('barber_horarios', {
        p_slug: slug, p_profissional: person.value, p_servico: service.value, p_dia: day.value,
      }, false);
      if (request !== generation) return;
      const selected = slot.value;
      const options = [['', rows.length ? 'Selecione um horário' : 'Sem horários disponíveis'], ...rows.map(row => [row.inicio, time(row.inicio)])];
      const unchanged = options.length === slot.options.length && options.every(([value], index) => value === slot.options[index].value);
      if (!unchanged) slot.replaceChildren(...options.map(([value, label]) => el('option', { value }, label)));
      slot.value = rows.some(row => row.inicio === selected) ? selected : '';
      slot.disabled = false;
      paint();
      availability.textContent = rows.length ? 'Horário de Brasília.' : 'Tente outra data ou profissional.';
    } catch (error) {
      if (request !== generation) return;
      slot.replaceChildren(el('option', { value: '' }, 'Horários indisponíveis'));
      slot.disabled = true;
      paint();
      availability.textContent = 'Falha ao consultar horários. Tente atualizar.';
      throw error;
    }
  }

  const booking = section('Agendamento online',
    form('Reservar horário', [
      el('h3',{},'1. Escolha o serviço'), service, serviceCards,
      el('h3',{},'Escolha o profissional'), person, personCards,
      el('h3',{},'2. Escolha o dia'), day, dates,
      el('h3',{},'Escolha o horário'), slot, slots, availability,
      el('h3',{},'3. Seus dados'),
      button('Atualizar horários', () => run(() => refreshSlots()), 'secundario'),
      field('Seu nome', input('nome', { required: true, minlength: 2, maxlength: 100, autocomplete: 'name' })),
      field('Seu WhatsApp com DDI e DDD', input('telefone', {
        type: 'tel', required: true, autocomplete: 'tel', placeholder: '5511999999999',
      })),
      total,
      field('Forma de pagamento', payment),
    ], async data => {
      if (!data.horario) throw new Error('Selecione um horário disponível.');
      saving = true;
      try {
        const reservation = await db.rpc('barber_reservar', {
          p_slug: slug, p_profissional: data.profissional, p_servico: data.servico,
          p_inicio: data.horario, p_cliente: data.nome, p_telefone: digits(data.telefone),
          p_forma_pagamento: data.forma_pagamento,
        }, false);
        clearInterval(timer);
        generation++;
        booking.replaceWith(section('Tá marcado',
          el('span', {class:'business-final-check', 'aria-label':'Agendamento confirmado'}, '✓'),
          el('p', {}, shop.servicos.find(row=>row.id===data.servico)?.nome + ' · com ' + shop.profissionais.find(row=>row.id===data.profissional)?.nome),
          el('p', {}, 'Para ' + data.nome),
          el('p', {}, dateTime(reservation.inicio) + ' · ' + currency(reservation.preco)),
          el('p', {}, 'Código da reserva: ' + reservation.id),
          reservation.codigo_gestao ? attendanceConfirmation(db, 'barbearia', reservation.codigo_gestao) : null,
          reservation.codigo_gestao ? returnConsent(db, 'barbearia', reservation.codigo_gestao) : null,
          reservation.codigo_gestao ? el('a', {
            href: './index.html#reserva=' + encodeURIComponent(reservation.codigo_gestao),
            onclick: event => {
              event.preventDefault();
              location.href = event.currentTarget.href;
              location.reload();
            },
          }, 'Gerenciar meu agendamento') : null,
          reservation.forma_pagamento === 'no_dia' ? el('p', {}, 'Pagamento no estabelecimento.') : null,
          reservation.pix ? el('div', {},
            el('p', {}, 'Transfira o valor para a chave Pix da barbearia. A equipe confirma o pagamento após conferir o recebimento.'),
            el('p', { class: 'pix' }, reservation.pix),
            button('Copiar chave Pix', () => run(async () => {
              await navigator.clipboard.writeText(reservation.pix);
              notify('Chave Pix copiada.');
            }), 'secundario')) : null,
          whatsapp(reservation.whatsapp, 'Olá! Minha reserva é ' + reservation.id + ', em ' + dateTime(reservation.inicio) + '.',
            'Enviar mensagem sobre a reserva')));
      } catch (error) {
        await refreshSlots().catch(() => {});
        throw error;
      } finally {
        saving = false;
      }
    }));
  booking.classList.add('business-booking');
  app.append(booking);
  guide = guidedBooking(booking.querySelector('form'), {service, person, day, slot, slots, availability});
  const waiting = await waitingList(db, 'barbearia', slug, shop).catch(() => null);
  if (waiting) app.append(waiting);
  paint();
  for (const control of [service, person, day]) {
    control.addEventListener('change', () => run(() => refreshSlots({ changed: true })));
  }
  timer = setInterval(() => {
    if (!document.hidden && !saving) refreshSlots().catch(() => {});
  }, 10000);
  await refreshSlots({ changed: true });
}

run(open).then(ok => {
  if (!ok && app.firstElementChild?.textContent === 'Carregando…') {
    app.replaceChildren(section('Agenda temporariamente indisponível', button('Tentar novamente', () => location.reload())));
  }
});


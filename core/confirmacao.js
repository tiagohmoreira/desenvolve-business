import { el, currency, time, button, notify } from './ui.js';
import { icon } from './cliente-acoes.js?v=20261231-final';
import { mapAction } from './localizacao.js?v=20261231-final';

const calendarEscape = value => String(value ?? '').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
const stamp = value => new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
export function calendarFile({reservation,company,service,now = new Date()}) {
  const start = new Date(reservation.inicio);
  const duration = Number(service.minutos);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(duration) || duration<=0)
    throw new Error('Não foi possível preparar a agenda deste atendimento.');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Desenvolve Business//Agendamentos//PT-BR','CALSCALE:GREGORIAN',
    'BEGIN:VEVENT','UID:'+calendarEscape(reservation.id)+'@desenvolve-business',
    'DTSTAMP:'+stamp(now),'DTSTART:'+stamp(start),'DTEND:'+stamp(start.getTime()+duration*60000),
    'SUMMARY:'+calendarEscape(service.nome+' · '+company.nome),
    'LOCATION:'+calendarEscape(company.endereco || ''),
    'DESCRIPTION:'+calendarEscape('Atendimento em '+company.nome+'. Código: '+reservation.id),
    'BEGIN:VALARM','TRIGGER:-PT30M','ACTION:DISPLAY','DESCRIPTION:Lembrete de atendimento','END:VALARM',
    'END:VEVENT','END:VCALENDAR'];
  // RFC 5545: fold at 75 octets without splitting a UTF-8 character.
  const encoder = new TextEncoder();
  return lines.map(line => {
    let result='', count=0;
    for (const char of line) {
      const size=encoder.encode(char).length;
      if (count+size>75) {result+='\r\n '; count=1;}
      result+=char; count+=size;
    }
    return result;
  }).join('\r\n')+'\r\n';
}
export function bookingSummary({reservation,company,service,professional,customer}) {
  const date = new Date(reservation.inicio);
  const dateLabel = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit'}).format(date);
  const weekday = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',weekday:'long'}).format(date);
  const add = button('', () => {
    try {
      const blob = new Blob([calendarFile({reservation,company,service})], {type:'text/calendar;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const link = el('a', {href:url,download:'agendamento.ics'});
      document.body.append(link); link.click(); link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    } catch (error) { notify(error.message,true); }
  }, 'business-confirm-action');
  add.append(icon('calendar'), el('strong',{},'Adicionar à agenda'),el('small',{},'Baixe e abra no calendário'));
  const map = mapAction(company);
  if (map) {
    map.className='business-confirm-action';
    map.querySelector('span').replaceWith(el('strong',{},'Como chegar'));
    map.append(el('small',{},'Abrir rota no mapa'));
  }
  return el('div', {class:'business-confirmation'},
    el('div',{class:'business-confirm-heading'},
      el('span',{class:'business-final-check','aria-label':'Agendamento confirmado'},'✓'),
      el('p',{},'Te esperamos na '+company.nome+'.')),
    el('div',{class:'business-confirm-card'},
      el('div',{class:'business-confirm-details'},
        el('small',{class:'business-confirm-weekday'},weekday),
        el('strong',{class:'business-confirm-date'},dateLabel+' · '+time(reservation.inicio)),
        el('p',{},service.nome+' · com '+professional),
        el('strong',{},'Para '+customer)),
      el('div',{class:'business-confirm-row'},el('span',{},'Valor'),el('strong',{},currency(reservation.preco))),
      el('div',{class:'business-confirm-row'},el('span',{},'Onde'),
        el('strong',{},company.endereco || 'Endereço ainda não informado pela empresa.'))),
    el('div',{class:'business-confirm-actions'},add,map));
}


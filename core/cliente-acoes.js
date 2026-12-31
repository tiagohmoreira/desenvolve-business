import { el, whatsapp } from './ui.js';

export function icon(name) {
  const paths = {
    calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2',
    pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    whatsapp: 'M21 11.5a9 9 0 0 1-13.4 7.8L3 21l1.7-4.6A9 9 0 1 1 21 11.5ZM8 7c-1 2 2 6 5 7l2-1-2-2-1 1-2-2 1-1-2-2Z',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'})) svg.setAttribute(key,value);
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name] || paths.calendar);
  svg.append(path);
  return svg;
}
export function actionLink(label, name, attrs = {}) {
  return el('a', { ...attrs, class: 'business-client-button ' + (attrs.class || '') }, icon(name), el('span', {}, label));
}
export function contactAction(phone, text) {
  const link = whatsapp(phone, text, 'Contato');
  if (!link) return null;
  link.className = 'business-client-button business-contact-button';
  link.setAttribute('aria-label', 'Contato da empresa pelo WhatsApp');
  link.replaceChildren(icon('whatsapp'), el('span', {}, 'Contato'));
  return link;
}
export function clientActions(historyURL, phone, text) {
  return el('nav', {class:'business-client-actions','aria-label':'Atalhos do cliente'},
    historyURL ? actionLink('Meus atendimentos', 'calendar', {href:historyURL}) : null,
    contactAction(phone, text));
}


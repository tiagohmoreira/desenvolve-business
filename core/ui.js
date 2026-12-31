export const app = document.querySelector('main');
const message = document.querySelector('#mensagem');
export const currency = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
export const zone = 'America/Sao_Paulo';
export const dateKey = value => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(value);
export const dateTime = value => new Intl.DateTimeFormat('pt-BR', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
export const time = value => new Intl.DateTimeFormat('pt-BR', { timeZone: zone, timeStyle: 'short' }).format(new Date(value));
export const digits = value => String(value).replace(/\D/g, '');

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter(child => child != null));
  return node;
}

export const section = (title, ...content) => el('section', {}, el('h2', {}, title), ...content);
export const input = (name, attrs = {}) => el('input', { name, ...attrs });
let fieldCount = 0;
export function field(title, control) {
  control.id ||= 'campo-' + ++fieldCount;
  return el('div', { class: 'campo' }, el('label', { for: control.id }, title), control);
}
export const button = (title, onclick, className) => el('button', { type: 'button', onclick, class: className }, title);

export function select(name, options, selected) {
  return el('select', { name, required: true }, options.map(([value, label]) =>
    el('option', { value, selected: value === selected }, label)));
}

export function notify(text = '', error = false) {
  message.textContent = text;
  message.classList.toggle('erro', error);
}

export function errorMessage(error) {
  return {
    '23505': 'Esse endereço ou registro já está em uso.',
    '23514': 'Revise os valores informados e tente novamente.',
    invalid_credentials: 'E-mail ou senha inválidos.',
    email_not_confirmed: 'Confirme o cadastro pelo e-mail antes de entrar.',
  }[error.code] || error.message;
}

export async function run(action) {
  notify();
  try {
    await action();
    return true;
  } catch (error) {
    notify(errorMessage(error), true);
    return false;
  }
}

export function form(title, controls, submit) {
  const submitButton = el('button', { type: 'submit' }, title);
  const node = el('form', { onsubmit: async event => {
    event.preventDefault();
    submitButton.disabled = true;
    try {
      await run(() => submit(Object.fromEntries(new FormData(node)), node));
    } finally {
      submitButton.disabled = false;
    }
  } }, ...controls, submitButton);
  return node;
}

export function whatsapp(phone, text, label) {
  return /^[1-9]\d{9,14}$/.test(phone)
    ? el('a', { href: 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener' }, label)
    : null;
}


import { el, field, input } from '../core/ui.js';

export const postalDigits = value => String(value || '').replace(/\D/g, '');

export async function lookupPostalCode(value, { signal, fetcher = fetch } = {}) {
  const cep = postalDigits(value);
  if (!/^[0-9]{8}$/.test(cep)) throw new Error('Informe um CEP com 8 números.');
  const response = await fetcher('https://viacep.com.br/ws/' + cep + '/json/', {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('Consulta de CEP indisponível.');
  const data = await response.json();
  if (data.erro) throw new Error('CEP não encontrado.');
  return { rua: String(data.logradouro || ''), bairro: String(data.bairro || ''),
    cidade: String(data.localidade || ''), uf: String(data.uf || '') };
}

export function createRentalAddress() {
  const cep = input('cep', { inputmode: 'numeric', autocomplete: 'billing postal-code', maxlength: 9, pattern: '[0-9]{5}-?[0-9]{3}', placeholder: '00000-000' });
  const controls = {
    rua: input('rua', { autocomplete: 'billing address-line1', maxlength: 100 }),
    numero: input('numero', { maxlength: 15, placeholder: 'Número ou s/n' }),
    bairro: input('bairro', { maxlength: 60 }),
    cidade: input('cidade', { autocomplete: 'billing address-level2', maxlength: 60 }),
    uf: input('uf', { autocomplete: 'billing address-level1', minlength: 2, maxlength: 2, pattern: '[A-Za-z]{2}', placeholder: 'SP' }),
    complemento: input('complemento', { autocomplete: 'billing address-line2', maxlength: 60 }),
    referencia: input('referencia', { maxlength: 60 }),
  };
  const status = el('p', { role: 'status', 'aria-live': 'polite' });
  const node = el('div', { class: 'auto-endereco' },
    field('CEP', cep), status,
    field('Rua / avenida', controls.rua), field('Número', controls.numero),
    field('Bairro', controls.bairro), field('Cidade', controls.cidade), field('Estado (UF)', controls.uf),
    field('Complemento (opcional)', controls.complemento), field('Referência (opcional)', controls.referencia));
  let enabled = false, requestVersion = 0, timer, controller;
  const revisions = {}, automatic = {};
  for (const [name, control] of Object.entries(controls)) {
    revisions[name] = 0;
    control.addEventListener('input', () => { revisions[name]++; });
  }
  async function search(version) {
    const requested = postalDigits(cep.value);
    if (!enabled || requested.length !== 8 || version !== requestVersion) return;
    const snapshot = { ...revisions };
    controller = new AbortController();
    const activeController = controller;
    const timeout = setTimeout(() => activeController.abort(), 6000);
    status.textContent = 'Buscando endereço pelo CEP…';
    try {
      const result = await lookupPostalCode(requested, { signal: activeController.signal });
      if (!enabled || version !== requestVersion || requested !== postalDigits(cep.value)) return;
      for (const [name, value] of Object.entries(result)) {
        if (revisions[name] === snapshot[name]) {
          controls[name].value = value;
          automatic[name] = value;
        }
      }
      status.textContent = 'Confira o endereço e complete o número e os campos que faltarem.';
    } catch (error) {
      if (enabled && version === requestVersion) {
        status.textContent = (error.name === 'AbortError' ? 'A consulta demorou a responder.' : error.message) + ' Preencha o endereço manualmente.';
      }
    } finally { clearTimeout(timeout); }
  }
  cep.addEventListener('input', () => {
    requestVersion++;
    clearTimeout(timer);
    controller?.abort();
    for (const name of Object.keys(automatic)) {
      if (controls[name].value === automatic[name]) { controls[name].value = ''; revisions[name]++; }
      delete automatic[name];
    }
    const digits = postalDigits(cep.value);
    status.textContent = digits.length === 8 ? 'Consultando CEP…' : 'Digite os 8 números do CEP ou preencha o endereço manualmente.';
    if (digits.length === 8) {
      cep.value = digits.slice(0, 5) + '-' + digits.slice(5);
      const version = requestVersion;
      timer = setTimeout(() => search(version), 300);
    }
  });
  return {
    node,
    setDelivery(value) {
      enabled = value;
      node.hidden = !value;
      for (const [name, control] of Object.entries({ cep, ...controls })) {
        control.disabled = !value;
        control.required = value && !['complemento', 'referencia'].includes(name);
      }
      if (!value) { requestVersion++; clearTimeout(timer); controller?.abort(); }
    },
    value() {
      if (!enabled) return '';
      const values = Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value.trim()]));
      if (postalDigits(cep.value).length !== 8 || !values.rua || !values.numero || !values.bairro || !values.cidade || !/^[A-Za-z]{2}$/.test(values.uf)) {
        throw new Error('Complete o CEP, a rua, o número, o bairro, a cidade e o estado para a proposta de locação.');
      }
      const text = values.rua + ', ' + values.numero + ' · ' + values.bairro + ' · ' + values.cidade + '/' + values.uf.toUpperCase() +
        ' · CEP ' + postalDigits(cep.value).replace(/^(.....)(...)$/, '$1-$2') +
        (values.complemento ? ' · Complemento: ' + values.complemento : '') +
        (values.referencia ? ' · Referência: ' + values.referencia : '');
      if (text.length > 500) throw new Error('Resuma o complemento ou a referência do endereço.');
      return text;
    },
  };
}

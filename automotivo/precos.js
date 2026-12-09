import { el, field, input, currency } from '../core/ui.js';
import { parseReais, editableReais } from './dinheiro.js?v=precos-20261209';
import { saleActive, rentalActive } from './modelo.js?v=precos-20261209';

export function reaisInput(name, value, max) {
  const control = input(name, { type: 'text', inputmode: 'numeric', autocomplete: 'off',
    value: value == null || value === '' ? '' : editableReais(value), maxlength: 24, placeholder: 'Ex.: 100000' });
  const preview = el('small', { class: 'preco-confirmacao', 'aria-live': 'polite' });
  function paint() {
    let error = '';
    preview.textContent = 'Digite só números em reais. Os separadores são automáticos.';
    if (control.value) {
      try {
        const amount = parseReais(control.value);
        if (amount <= 0 || amount > max) throw new Error('Informe um valor maior que zero e dentro do limite permitido.');
        preview.textContent = currency(amount);
      } catch (e) { error = e.message; preview.textContent = error; }
    }
    control.setCustomValidity(error);
  }
  control.addEventListener('beforeinput', event => {
    if (event.inputType === 'insertText' && event.data && /[^0-9]/.test(event.data)) event.preventDefault();
  });
  control.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text');
    if (text == null) return;
    event.preventDefault();
    try { control.value = editableReais(text); paint(); }
    catch { control.setCustomValidity('Cole um valor válido em reais.'); preview.textContent = 'Cole um valor válido em reais.'; }
  });
  control.addEventListener('input', () => {
    const raw = control.value, position = control.selectionStart ?? raw.length;
    const before = (raw.slice(0, position).match(/\d/g) || []).length;
    // Preserve cents on existing records; typing a new integer never divides it by 100.
    const plain = raw.replace(/[.\s\u00a0]/g, '');
    try {
      if (plain && /^\d+(?:,\d{1,2})?$/.test(plain)) {
        const formatted = editableReais(plain); control.value = formatted;
        let seen = 0, caret = 0;
        for (; caret < formatted.length; caret++) {
          if (/\d/.test(formatted[caret])) seen++;
          if (seen >= before) { caret++; break; }
        }
        control.setSelectionRange?.(before ? caret : 0, before ? caret : 0);
      }
    } catch { /* paint reports invalid values */ }
    paint();
  });
  control.addEventListener('focus', () => {
    try { if (control.value) control.value = editableReais(control.value); } catch { /* preserve invalid input */ }
  });
  control.addEventListener('blur', () => {
    try { if (control.value) control.value = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(parseReais(control.value)); } catch { /* paint reports invalid values */ }
    paint();
  });
  paint();
  return { control, field: title => el('div', { class: 'preco-campo' }, field(title, control), preview) };
}

export function priceBlock(car) {
  return el('div', { class: 'precos-veiculo' },
    saleActive(car) ? el('p', { class: 'veiculo-preco preco-venda' }, currency(car.preco)) : null,
    rentalActive(car) ? el('div', { class: 'preco-locacao' },
      el('span', { class: 'selo-locacao' }, 'Locação'),
      el('span', { class: 'valor-diaria' }, currency(car.diaria)), el('span', { class: 'unidade-diaria' }, '/ diária')) : null);
}

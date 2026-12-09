// Values without punctuation are whole reais, never cents.
export function parseReais(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) throw new Error('Informe um valor válido em reais.');
    return value;
  }
  const text = String(value ?? '').trim().replace(/^R\$\s*/i, '').replace(/[\s\u00a0\u202f]/g, '');
  let whole, fraction = '';
  if (/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(text)) {
    [whole, fraction] = text.split(','); whole = whole.replace(/\./g, '');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) whole = text.replace(/\./g, '');
  else if (/^\d+(?:\.\d{1,2})?$/.test(text)) [whole, fraction = ''] = text.split('.');
  else throw new Error('Informe um valor válido em reais.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new Error('Valor fora do limite permitido.');
  return cents / 100;
}

export const editableReais = value => new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(parseReais(value));

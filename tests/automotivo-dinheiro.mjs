import assert from 'node:assert/strict';
import { parseReais, editableReais } from '../automotivo/dinheiro.js';
for (const [value, expected] of [[100000,100000], ['100000',100000], ['100.000',100000], ['100.000,00',100000], ['R$ 100.000,00',100000], ['100',100], ['600',600], ['600,50',600.5], ['100000.50',100000.5], ['1.000.000,99',1000000.99], ['0,01',.01]]) assert.equal(parseReais(value), expected, String(value));
for (const value of ['', '-100', '1e5', 'cem mil', '1.00.000', '100,000', '100.000,001', Infinity, NaN]) assert.throws(() => parseReais(value), undefined, String(value));
assert.equal(editableReais(100000), '100.000');
assert.equal(editableReais(600.5), '600,5');
console.log('PASS: whole reais, BRL grouping, pasted decimal values, preserved cents and invalid values rejected.');

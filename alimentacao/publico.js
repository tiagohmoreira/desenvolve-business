import { db } from './supabase.js';
import { app, button, currency, dateTime, digits, el, field, form, input, notify, run, section, select, whatsapp } from '../core/ui.js';

import { foodModes, foodTypes, permittedType } from './modalidades.js?v=20261207-modalidades';

const slug = new URLSearchParams(location.search).get('loja');
const trackingCode = new URLSearchParams(location.hash.slice(1)).get('pedido');
const cartKey = 'food-cart:' + slug;
const pendingKey = 'food-pending:' + slug;
const labels = {
  recebido: 'Pedido recebido', preparando: 'Em preparação',
  saiu_entrega: 'Saiu para entrega', pronto_retirada: 'Pronto para retirada',
  entregue: 'Entregue', cancelado: 'Cancelado',
};
let timer;
let cart = [];
try {
  const saved = JSON.parse(sessionStorage.getItem(cartKey));
  if (Array.isArray(saved)) cart = saved.filter(line => typeof line.id === 'string' &&
    Number.isInteger(line.quantidade) && line.quantidade >= 1 && line.quantidade <= 20 &&
    Array.isArray(line.adicionais) && line.adicionais.every(id => typeof id === 'string')).slice(0, 40);
} catch { sessionStorage.removeItem(cartKey); }

function saveCart() {
  sessionStorage.setItem(cartKey, JSON.stringify(cart));
}

function totalLines(order) {
  return el('div', { class: 'food-totais' },
    el('p', {}, 'Produtos e adicionais', el('strong', {}, currency(order.subtotal))),
    el('p', {}, 'Entrega', el('strong', {}, currency(order.taxa_entrega))),
    el('p', { class: 'food-total' }, 'Total', el('strong', {}, currency(order.total))));
}

async function track(code) {
  clearInterval(timer);
  async function refresh() {
    const order = await db.rpc('food_acompanhar', { p_codigo: code }, false);
    const stages = ['recebido', 'preparando', order.modalidade === 'entrega' ? 'saiu_entrega' : 'pronto_retirada', 'entregue'];
    const stage = stages.indexOf(order.status);
    app.replaceChildren(el('div', { class: 'hero painel-profissional food-publico' },
      el('h1', {}, order.nome_loja),
      section('Seu pedido',
        el('p', {}, 'Pedido ' + order.id.slice(0, 8) + ' · ' + dateTime(order.criado_em)),
        el('h2', { class: 'food-status', role: 'status' }, labels[order.status]),
        order.status === 'cancelado' ? null : el('ol', { class: 'food-etapas' }, stages.map((status, index) =>
          el('li', { class: index <= stage ? 'concluida' : '', 'aria-current': index === stage ? 'step' : null }, labels[status]))),
        ...order.itens.map(item => el('article', { class: 'item' },
          el('h3', {}, item.quantidade + ' × ' + item.nome),
          item.adicionais.length ? el('p', {}, item.adicionais.map(extra => extra.nome).join(', ')) : null,
          item.tamanho ? el('p', {}, 'Tamanho: ' + item.tamanho) : null,
          el('p', {}, currency(item.preco_unitario) + ' por unidade'))),
        totalLines(order),
        el('p', {}, (order.forma_pagamento === 'pix' ? 'Pix' :
          order.forma_pagamento === 'na_entrega' ? 'Pagamento na entrega' : 'Pagamento na retirada') +
          ' · ' + (order.pagamento === 'confirmado' ? 'Recebimento confirmado' : 'Aguardando confirmação do recebimento')),
        order.pix ? el('div', {}, el('p', {}, 'Chave Pix do estabelecimento'),
          el('p', { class: 'pix' }, order.pix),
          button('Copiar chave Pix', () => run(async () => {
            await navigator.clipboard.writeText(order.pix);
            notify('Chave Pix copiada.');
          }), 'secundario')) : null,
        el('p', {}, 'Guarde este link para acompanhar seu pedido. A situação é atualizada automaticamente.'),
        el('div', { class: 'linha' }, button('Copiar link do pedido', () => run(async () => {
          await navigator.clipboard.writeText(location.href);
          notify('Link copiado.');
        }), 'secundario'),
        whatsapp(order.whatsapp, 'Olá! Gostaria de falar sobre meu pedido ' + order.id.slice(0, 8) + '.', 'Falar com o estabelecimento'),
        slug ? el('a', { href: '?loja=' + encodeURIComponent(slug), class: 'botao-planos' }, 'Fazer outro pedido') : null))));
  }
  await refresh();
  timer = setInterval(() => { if (!document.hidden) run(refresh); }, 10000);
}

function foodIllustration(type) {
  const info = foodTypes[type] || { icon: '🍽️', label: 'Alimento' };
  return el('div', { class: 'food-ilustracao', role: 'img', 'aria-label': info.label + ' — ilustração do tipo de produto' }, info.icon);
}

async function open() {
  if (trackingCode !== null) {
    await track(trackingCode);
    return;
  }
  if (!slug) {
    app.replaceChildren(section('Encontre seu cardápio', form('Abrir cardápio', [
      field('Endereço do estabelecimento', input('loja', { required: true, pattern: '[a-z0-9]+(-[a-z0-9]+)*', minlength: 3, maxlength: 60 })),
    ], data => { location.search = new URLSearchParams(data).toString(); })));
    return;
  }
  const shop = await db.rpc('food_cardapio', { p_slug: slug }, false);
  if (!shop) {
    app.replaceChildren(section('Cardápio indisponível', el('p', {}, 'Confira o endereço com o estabelecimento.')));
    return;
  }
  const modeConfig = foodModes[shop.modalidade];
  if (!modeConfig) {
    app.replaceChildren(section('Cardápio indisponível', el('p', {}, 'A modalidade deste estabelecimento ainda não foi liberada.')));
    return;
  }
  shop.itens = shop.itens.filter(item => permittedType(shop.modalidade, item.tipo));
  document.title = shop.nome + ' | Cardápio';
  const logo = db.media(shop.logo);
  const content = el('div', { class: 'hero painel-profissional food-publico' },
    el('div', { class: 'painel-identidade' },
      el('div', { class: 'painel-empresa' }, logo ? el('img', { src: logo, alt: shop.nome, class: 'logo' }) : null,
        el('div', {}, el('h1', {}, shop.nome), el('p', {}, modeConfig.label), el('p', {}, shop.aberto ? 'Aberto para pedidos' : 'Fechado para novos pedidos'))),
      whatsapp(shop.whatsapp, 'Olá! Gostaria de saber mais sobre o cardápio.', 'Falar com o estabelecimento')));
  const menu = section('Cardápio', el('p', { class: 'food-aviso-ilustracoes' }, 'Os ícones são ilustrativos. Confira a descrição de cada produto.'));
  const basket = section('Seu pedido');
  basket.id = 'carrinho';
  const lines = el('div');
  const summary = el('div');
  const mode = select('modalidade', [
    ...(shop.entrega ? [['entrega', 'Entrega']] : []),
    ...(shop.retirada ? [['retirada', 'Retirada no estabelecimento']] : []),
  ]);
  const address = input('endereco', { autocomplete: 'street-address', maxlength: 500 });
  const addressField = field('Endereço completo, número, bairro e referência', address);
  const payment = select('pagamento', []);
  let sending = false;

  function resolve(line) {
    const item = shop.itens.find(row => row.id === line.id);
    if (!item) return null;
    const extras = line.adicionais.map(id => shop.adicionais.find(row => row.id === id && item.adicionais.includes(id)));
    if (extras.some(extra => !extra)) return null;
    return { item, extras, unit: Number(item.preco) + extras.reduce((sum, extra) => sum + Number(extra.preco), 0) };
  }
  function totals() {
    const subtotal = cart.reduce((sum, line) => sum + (resolve(line)?.unit || 0) * line.quantidade, 0);
    const taxa = mode.value === 'entrega' ? Number(shop.taxa_entrega) : 0;
    return { subtotal, taxa_entrega: taxa, total: Math.round((subtotal + taxa) * 100) / 100 };
  }
  function paintBasket() {
    lines.replaceChildren(...cart.map((line, index) => {
      const resolved = resolve(line);
      const quantity = input('quantidade', { type: 'number', min: 1, max: 20, value: line.quantidade, required: true });
      quantity.onchange = () => {
        if (sending) { quantity.value = line.quantidade; return; }
        if (!quantity.validity.valid) return;
        line.quantidade = Number(quantity.value);
        saveCart();
        paintBasket();
      };
      return el('article', { class: 'item' },
        el('h3', {}, resolved?.item.nome || 'Item indisponível — remova para continuar'),
        resolved?.item.tamanho ? el('p', {}, 'Tamanho: ' + resolved.item.tamanho) : null,
        resolved ? el('p', {}, resolved.extras.map(extra => extra.nome).join(', ')) : null,
        resolved ? el('p', {}, currency(resolved.unit * line.quantidade)) : null,
        field('Quantidade', quantity),
        button('Remover item', () => {
          if (sending) return;
          cart.splice(index, 1);
          saveCart();
          paintBasket();
        }, 'secundario'));
    }));
    if (!cart.length) lines.append(el('p', {}, 'Seu carrinho está vazio.'));
    summary.replaceChildren(totalLines(totals()));
    const submit = checkout.querySelector('[type=submit]');
    submit.disabled = !shop.aberto || !mode.options.length || !cart.length || cart.some(line => !resolve(line));
  }
  function updateMode() {
    const oldPayment = payment.value;
    const options = [['', 'Selecione como pagar']];
    if (shop.aceita_pix) options.push(['pix', 'Pagar via Pix']);
    if (shop.pagamento_local) options.push(mode.value === 'entrega'
      ? ['na_entrega', 'Pagar na entrega'] : ['na_retirada', 'Pagar na retirada']);
    payment.replaceChildren(...options.map(([value, label]) => el('option', { value }, label)));
    payment.value = options.some(([value]) => value === oldPayment) ? oldPayment : '';
    addressField.hidden = mode.value !== 'entrega';
    address.required = mode.value === 'entrega';
    address.minLength = mode.value === 'entrega' ? 10 : 0;
    paintBasket();
  }
  const checkout = form('Confirmar pedido', [
    field('Seu nome', input('nome', { required: true, minlength: 2, maxlength: 100, autocomplete: 'name' })),
    field('Seu WhatsApp com DDI e DDD', input('telefone', { type: 'tel', required: true, autocomplete: 'tel', placeholder: '5511999999999' })),
    field('Como receber', mode), addressField, field('Forma de pagamento', payment),
    field('Observações do pedido', el('textarea', { name: 'observacao', maxlength: 500, rows: 3 })),
    summary,
  ], async data => {
    if (!cart.length || cart.some(line => !resolve(line))) throw new Error('Revise os itens do carrinho.');
    const phone = digits(data.telefone);
    if (!/^[1-9][0-9]{9,14}$/.test(phone)) throw new Error('Informe o WhatsApp com DDI e DDD.');
    let code = sessionStorage.getItem(pendingKey);
    if (!/^[a-f0-9]{64}$/.test(code || '')) {
      code = (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '');
      sessionStorage.setItem(pendingKey, code);
    }
    sending = true;
    try {
      await db.rpc('food_pedir', {
        p_slug: slug, p_cliente: data.nome, p_telefone: phone, p_modalidade: data.modalidade,
        p_endereco: data.endereco || '', p_pagamento: data.pagamento,
        p_itens: cart.map(line => ({ id: line.id, quantidade: line.quantidade, adicionais: line.adicionais })),
        p_codigo: code, p_total: totals().total, p_observacao: data.observacao,
      }, false);
      cart = [];
      saveCart();
      sessionStorage.removeItem(pendingKey);
      history.replaceState(null, '', location.pathname + location.search + '#pedido=' + code);
      await track(code);
    } finally { sending = false; }
  });
  mode.addEventListener('change', updateMode);
  const categories = [...new Set(shop.itens.map(item => item.categoria))];
  for (const category of categories) {
    const grid = el('div', { class: 'grid food-cardapio' });
    for (const item of shop.itens.filter(row => row.categoria === category)) {
      const photo = db.media(item.foto);
      const extras = shop.adicionais.filter(extra => item.adicionais.includes(extra.id));
      const choices = extras.map(extra => field(extra.nome + ' · + ' + currency(extra.preco),
        input('adicionais', { type: 'checkbox', value: extra.id })));
      grid.append(el('article', { class: 'food-produto' },
        photo ? el('img', { src: photo, alt: item.nome, loading: 'lazy' }) : foodIllustration(item.tipo),
        el('h3', {}, item.nome), item.tamanho ? el('p', {}, 'Tamanho: ' + item.tamanho) : null, el('p', {}, item.descricao), el('strong', {}, currency(item.preco)),
        form('Adicionar ao pedido', choices, (_, node) => {
          if (sending) return;
          if (cart.length >= 40) throw new Error('Seu pedido já tem 40 itens.');
          cart.push({ id: item.id, quantidade: 1, adicionais: new FormData(node).getAll('adicionais') });
          saveCart();
          paintBasket();
          notify(item.nome + ' adicionado ao pedido.');
        })));
    }
    menu.append(el('h3', {}, category), grid);
  }
  if (!shop.itens.length) menu.append(el('p', {}, 'Nenhum item disponível neste momento.'));
  if (!shop.aberto) basket.append(el('p', {}, 'O estabelecimento está fechado para novos pedidos.'));
  basket.append(lines, checkout);
  content.append(el('a', { class: 'botao-planos', href: '#carrinho' }, 'Ver meu pedido'), menu, basket);
  app.replaceChildren(content);
  updateMode();
}

run(open).then(ok => {
  if (!ok && app.firstElementChild?.textContent === 'Carregando…') {
    app.replaceChildren(section('Não foi possível abrir esta página',
      button('Tentar novamente', () => location.reload(), 'secundario')));
  }
});

import { clientActions } from '../core/cliente-acoes.js?v=20261231-final';
import { mapAction } from '../core/localizacao.js?v=20261231-final';
import { companyHeader, logoPreview } from '../core/identidade.js?v=20261229-refino';
import { repeatLines } from './recompra.js?v=20261212-beneficios';
import { returnConsent } from '../core/cliente-retorno.js?v=20261212-beneficios';
import { deliveryPosition } from './rastreio.js?v=20261212-beneficios';
import { outlineSource } from './fotos.js?v=20261212-fotos';
import { db } from './supabase.js';
import { app, button, currency, dateTime, digits, el, field, form, input, notify, run, section, select, whatsapp } from '../core/ui.js';

import { foodModes, foodTypes, permittedType } from './modalidades.js?v=20261207-modalidades';

import { forecastText } from './previsao.js?v=20261207-gestao';

import { menuSteps } from './fluxo.js?v=20261207-sequencia';
import { createDeliveryAddress } from './endereco.js?v=20261207-sequencia';

const slug = new URLSearchParams(location.search).get('loja');
const trackingCode = new URLSearchParams(location.hash.slice(1)).get('pedido');
const cartKey = 'food-cart:' + slug;
const pendingKey = 'food-pending:' + slug;
const lastOrderKey = 'food-last-order:' + slug;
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
  const preferences = returnConsent(db, 'alimentacao', code);
  async function refresh() {
    const order = await db.rpc('food_acompanhar', { p_codigo: code }, false);
    const position = order.status === 'saiu_entrega' ? await db.rpc('food_rastreio_ver', { p_codigo: code }, false).catch(() => null) : null;
    const stages = ['recebido', 'preparando', order.modalidade === 'entrega' ? 'saiu_entrega' : 'pronto_retirada', 'entregue'];
    const stage = stages.indexOf(order.status);
    app.replaceChildren(el('div', { class: 'hero painel-profissional food-publico' },
      el('h1', {}, order.nome_loja),
      section('Seu pedido',
        el('p', {}, 'Pedido ' + order.id.slice(0, 8) + ' · ' + dateTime(order.criado_em)),
        el('h2', { class: 'food-status', role: 'status' }, labels[order.status]),
        order.status === 'saiu_entrega' ? deliveryPosition(position) : null,
        preferences,
        slug ? el('a', { href: '?loja=' + encodeURIComponent(slug) + '&repetir=' + encodeURIComponent(code), class: 'botao-planos' }, 'Repetir este pedido') : null,
        order.previsao ? el('div', { class: 'food-previsao' },
          el('strong', {}, forecastText(order.previsao)),
          el('p', {}, 'Estimativa atualizada pela fila e pela capacidade da cozinha. Pode variar. Não inclui o tempo de entrega.'),
          el('small', {}, 'O estabelecimento confirma quando ficar pronto ou sair para entrega.')) : null,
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
  return el('div', { class: 'food-ilustracao' }, el('img', { src: outlineSource(type), alt: info.label + ' — contorno ilustrativo' }));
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
  companyHeader('alimentacao', shop, db.media(shop.logo));
  const logo = db.media(shop.logo);
  const content = el('div', { class: 'hero painel-profissional food-publico' },
    el('div', { class: 'painel-identidade' },
      el('div', { class: 'painel-empresa' }, logo ? el('img', { src: logo, alt: shop.nome, class: 'logo' }) : null,
        el('div', {}, el('h1', {}, shop.nome), el('p', {}, modeConfig.label), el('p', {}, shop.aberto ? 'Aberto para pedidos' : 'Fechado para novos pedidos'))),
      clientActions(null,shop.whatsapp,'Olá! Gostaria de saber mais sobre o cardápio.'),mapAction(shop)));
  const menu = section('Cardápio');
  menu.classList.add('food-sequencia');
  const basket = section('Seu pedido');
  basket.id = 'carrinho';
  const lines = el('div');
  const summary = el('div');
  const mode = select('modalidade', [
    ...(shop.entrega ? [['entrega', 'Entrega']] : []),
    ...(shop.retirada ? [['retirada', 'Retirada no estabelecimento']] : []),
  ]);
  const address = createDeliveryAddress();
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
      const remove = button(el('span', { 'aria-hidden': 'true' }, '🗑️'), () => {
        if (sending) return;
        cart.splice(index, 1);
        saveCart();
        paintBasket();
      }, 'secundario food-remover');
      remove.setAttribute('aria-label', 'Remover ' + (resolved?.item.nome || 'item indisponível'));
      remove.setAttribute('title', 'Remover item');
      return el('article', { class: 'item food-carrinho-item' },
        el('div', { class: 'food-carrinho-descricao' },
          el('h3', {}, resolved?.item.nome || 'Item indisponível — remova para continuar'),
          resolved?.item.tamanho ? el('p', {}, 'Tamanho: ' + resolved.item.tamanho) : null,
          resolved?.extras.length ? el('p', {}, resolved.extras.map(extra => extra.nome).join(', ')) : null),
        el('div', { class: 'food-carrinho-controles' },
          field('Qtd.', quantity),
          resolved ? el('strong', {}, currency(resolved.unit * line.quantidade)) : null,
          remove));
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
    address.setDelivery(mode.value === 'entrega');
    paintBasket();
  }
  const checkout = form('Confirmar pedido', [
    field('Seu nome', input('nome', { required: true, minlength: 2, maxlength: 100, autocomplete: 'name' })),
    field('Seu WhatsApp com DDI e DDD', input('telefone', { type: 'tel', required: true, autocomplete: 'tel', placeholder: '5511999999999' })),
    field('Como receber', mode), address.node, field('Forma de pagamento', payment),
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
        p_endereco: address.value(), p_pagamento: data.pagamento,
        p_itens: cart.map(line => ({ id: line.id, quantidade: line.quantidade, adicionais: line.adicionais })),
        p_codigo: code, p_total: totals().total, p_observacao: data.observacao,
      }, false);
      sessionStorage.setItem(lastOrderKey, code);
      cart = [];
      saveCart();
      sessionStorage.removeItem(pendingKey);
      history.replaceState(null, '', location.pathname + location.search + '#pedido=' + code);
      await track(code);
    } finally { sending = false; }
  });
  mode.addEventListener('change', updateMode);
  const steps = menuSteps(shop.itens, shop.modalidade);
  let stepIndex = 0;
  let addingMore = false;
  function focusSection(node) {
    const heading = node.querySelector('h2');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
    node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function showSummary() {
    if (sending) return;
    addingMore = false;
    menu.hidden = true;
    basket.hidden = false;
    paintBasket();
    focusSection(basket);
  }
  function showStep(index, choosing = false, focus = true) {
    if (sending) return;
    if (!steps.length) {
      menu.hidden = false;
      basket.hidden = true;
      menu.replaceChildren(el('h2', {}, 'Cardápio'), el('p', {}, 'Nenhum item disponível neste momento.'));
      return;
    }
    if (index >= steps.length) { showSummary(); return; }
    stepIndex = Math.max(0, index);
    const step = steps[stepIndex];
    basket.hidden = true;
    menu.hidden = false;
    menu.replaceChildren(el('h2', {}, step?.title || 'Cardápio'));
    if (!step) {
      menu.replaceChildren(el('h2', {}, 'Cardápio'), el('p', {}, 'Nenhum item disponível neste momento.'));
      return;
    }
    const progress = el('ol', { class: 'food-progresso', 'aria-label': 'Etapas do pedido' },
      [...steps.map(row => row.title), 'Revisão'].map((title, position) => el('li',
        { class: position < stepIndex ? 'business-food-done' : '', 'aria-current': position === stepIndex ? 'step' : null }, title)));
    if (!addingMore) menu.append(progress);
    const back = () => {
      if (addingMore) menu.append(button('Voltar ao pedido', showSummary, 'secundario'));
      else if (stepIndex > 0) menu.append(button('Voltar', () => showStep(stepIndex - 1), 'secundario'));
    };
    if (step.question && !choosing) {
      menu.append(el('h3', {}, step.question),
        el('p', {}, 'Esta escolha é opcional.'),
        el('div', { class: 'linha' },
          button('Sim, escolher ' + step.title.toLocaleLowerCase('pt-BR'), () => showStep(stepIndex, true)),
          button('Não, continuar', () => showStep(stepIndex + 1), 'secundario')));
      back();
      if (focus) focusSection(menu);
      return;
    }
    menu.append(el('p', { class: 'food-aviso-ilustracoes' }, 'Os ícones são ilustrativos. Confira a descrição de cada produto.'));
    const categories = [...new Set(step.items.map(item => item.categoria))];
    for (const category of categories) {
      const grid = el('div', { class: 'grid food-cardapio' });
      for (const item of step.items.filter(row => row.categoria === category)) {
        const photo = db.media(item.foto);
        const choose = button('Escolher ' + item.nome, () => configure(item));
        choose.disabled = !shop.aberto;
        grid.append(el('article', { class: 'food-produto' },
          photo ? el('img', { src: photo, alt: item.nome, loading: 'lazy' }) : foodIllustration(item.tipo),
          el('h3', {}, item.nome),
          item.tamanho ? el('p', {}, 'Tamanho: ' + item.tamanho) : null,
          el('p', {}, item.descricao), el('strong', {}, currency(item.preco)), choose));
      }
      // Types, rather than category text, separate drinks from main dishes.
      if (categories.length > 1) menu.append(el('h3', {}, category));
      menu.append(grid);
    }
    if (step.question && !addingMore) menu.append(button('Continuar sem adicionar', () => showStep(stepIndex + 1), 'secundario'));
    back();
    if (focus) focusSection(menu);
  }
  function configure(item) {
    if (sending) return;
    const extras = shop.adicionais.filter(extra => item.adicionais.includes(extra.id));
    const quantity = input('quantidade', { type: 'number', min: 1, max: 20, value: 1, required: true });
    const extraControls = extras.map(extra => input('adicionais', { type: 'checkbox', value: extra.id }));
    const itemTotal = el('p', { class: 'food-status', 'aria-live': 'polite' });
    function updatePrice() {
      const additional = extras.reduce((sum, extra, index) => sum + (extraControls[index].checked ? Number(extra.preco) : 0), 0);
      itemTotal.textContent = 'Total deste item: ' + currency((Number(item.preco) + additional) * Number(quantity.value || 1));
    }
    quantity.addEventListener('input', updatePrice);
    extraControls.forEach(control => control.addEventListener('change', updatePrice));
    const nextTitle = addingMore ? 'seu pedido' : steps[stepIndex + 1]?.title || 'Revisão';
    const configuration = form('Adicionar e continuar para ' + nextTitle.toLocaleLowerCase('pt-BR'), [
      item.tamanho ? el('p', {}, 'Tamanho: ' + item.tamanho) : null,
      el('p', {}, item.descricao),
      el('h3', {}, 'Adicionais de ' + item.nome),
      extras.length ? el('p', {}, 'Escolha os adicionais que desejar.') : el('p', {}, 'Este produto não possui adicionais.'),
      ...extras.map((extra, index) => field(extra.nome + ' · + ' + currency(extra.preco), extraControls[index])),
      field('Quantidade', quantity), itemTotal,
    ], (data, node) => {
      if (sending) return;
      if (!shop.aberto) throw new Error('O estabelecimento está fechado para novos pedidos.');
      if (cart.length >= 40) throw new Error('Seu pedido já tem 40 itens.');
      const amount = Number(data.quantidade);
      if (!Number.isInteger(amount) || amount < 1 || amount > 20) throw new Error('Escolha uma quantidade de 1 a 20.');
      cart.push({ id: item.id, quantidade: amount, adicionais: new FormData(node).getAll('adicionais') });
      saveCart();
      paintBasket();
      if (addingMore) showSummary();
      else showStep(stepIndex + 1);
      notify(item.nome + ' adicionado ao pedido.');
    });
    menu.replaceChildren(el('h2', {}, item.nome), configuration,
      button('Voltar às opções de ' + steps[stepIndex].title.toLocaleLowerCase('pt-BR'), () => showStep(stepIndex, true), 'secundario'));
    updatePrice();
    focusSection(menu);
  }
  if (!shop.aberto) basket.append(el('p', {}, 'O estabelecimento está fechado para novos pedidos.'));
  const moreChoices = el('div', { class: 'food-mais-opcoes', id: 'food-mais-opcoes', hidden: true },
    el('p', {}, 'O que deseja adicionar?'));
  const moreButton = button('Adicionar mais produtos', () => {
    moreChoices.hidden = !moreChoices.hidden;
    moreButton.setAttribute('aria-expanded', String(!moreChoices.hidden));
  }, 'secundario food-adicionar-mais');
  moreButton.setAttribute('aria-expanded', 'false');
  moreButton.setAttribute('aria-controls', 'food-mais-opcoes');
  moreChoices.append(el('div', { class: 'food-mais-botoes' }, ...steps.map((step, index) =>
    button('Mais ' + step.title.toLocaleLowerCase('pt-BR'), () => {
      moreChoices.hidden = true;
      moreButton.setAttribute('aria-expanded', 'false');
      addingMore = true;
      showStep(index, true);
    }, 'secundario'))));
  basket.append(lines, moreButton, moreChoices, checkout);
  content.append(button('Ver meu pedido', showSummary, 'secundario'), menu, basket);
  const lastCode = sessionStorage.getItem(lastOrderKey);
  if (/^[a-f0-9]{64}$/.test(lastCode || '')) content.prepend(el('a', { href: '?loja=' + encodeURIComponent(slug) + '&repetir=' + encodeURIComponent(lastCode), class: 'botao-planos' }, 'Repetir último pedido desta sessão'));
  app.replaceChildren(content);
  const repeatCode = new URLSearchParams(location.search).get('repetir');
  if (repeatCode) {
    try {
      if (!/^[a-f0-9]{64}$/.test(repeatCode)) throw new Error('Link de pedido inválido.');
      const previous = await db.rpc('food_repetir_pedido', { p_codigo: repeatCode }, false);
      if (previous.slug !== slug) throw new Error('Este pedido pertence a outro estabelecimento.');
      const rebuilt = repeatLines(previous.itens, shop.itens, shop.adicionais);
      if (cart.length && !confirm('Substituir o carrinho atual pelos produtos do pedido anterior?')) throw new Error('Carrinho atual preservado.');
      cart = rebuilt.lines;
      saveCart();
      content.prepend(el('p', { role: 'status' }, 'Pedido anterior carregado para revisão com os preços e a taxa atuais. Nenhum pedido foi enviado.' + (rebuilt.skipped ? ' ' + rebuilt.skipped + ' item(ns) indisponível(is) não foram incluídos.' : '')));
    } catch (error) { notify(error.message, true); }
    history.replaceState(null, '', location.pathname + '?loja=' + encodeURIComponent(slug));
  }
  updateMode();
  if (cart.length) showSummary();
  else showStep(0, false, false);
}

run(open).then(ok => {
  if (!ok && app.firstElementChild?.textContent === 'Carregando…') {
    app.replaceChildren(section('Não foi possível abrir esta página',
      button('Tentar novamente', () => location.reload(), 'secundario')));
  }
});



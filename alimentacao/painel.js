import { locationControls, locationValues } from '../core/localizacao.js?v=20261231-final';
import { companyHeader, logoPreview } from '../core/identidade.js?v=20261229-refino';
import { deliveryShare } from './rastreio.js?v=20261212-beneficios';
import { growthPanel } from '../core/crescimento.js?v=20261212-beneficios';
import { outlineSource, validateItemPhoto } from './fotos.js?v=20261212-fotos';
import { db } from './supabase.js';
import { access } from './acesso.js';
import { app, button, currency, dateKey, dateTime, digits, el, field, form, input, notify, run, section, select, whatsapp } from '../core/ui.js';
import { planHeader, planCards } from '../core/planos.js?v=20261212-beneficios';

import { managementPanel } from './gestao.js?v=20261207-gestao';
import { forecastText } from './previsao.js?v=20261207-gestao';

import { foodModes, foodTypes, permittedType } from './modalidades.js?v=20261207-modalidades';

let selectedCompany = new URLSearchParams(location.search).get('empresa');
let ordersDate = dateKey(new Date());
let timer;
let screenVersion = 0;
const statusLabels = {
  recebido: 'Recebido', preparando: 'Em preparação', saiu_entrega: 'Saiu para entrega',
  pronto_retirada: 'Pronto para retirada', entregue: 'Entregue', cancelado: 'Cancelado',
};
const imageTypes = 'image/jpeg,image/png,image/webp,image/avif';

function imageControl(title, name = 'foto') {
  return field(title, input(name, { type: 'file', accept: imageTypes }));
}
async function upload(file, companyId, product = false) {
  if (!file?.size) return null;
  if (!imageTypes.split(',').includes(file.type) || file.size > 3145728) throw new Error('Use uma imagem JPG, PNG, WebP ou AVIF de até 3 MB.');
  if (product) validateItemPhoto(file);
  return db.upload(companyId, file);
}
function editor(title, controls, save) {
  return el('details', {}, el('summary', {}, title), form('Salvar', controls, save));
}

async function render() {
  clearInterval(timer);
  const version = ++screenVersion;
  const [companies, profiles] = await Promise.all([
    db.list('empresas', { select: 'id,nome', segmento: 'eq.alimentacao', order: 'nome' }),
    db.list('food_perfis', { select: 'empresa_id,slug' }),
  ]);
  if (version !== screenVersion) return;
  const owned = companies.filter(company => profiles.some(profile => profile.empresa_id === company.id));
  const company = owned.find(row => row.id === selectedCompany) || owned[0];
  selectedCompany = company?.id;
  const container = el('div', { id: 'painel', class: 'hero painel-profissional food-painel' });
  if (!company) container.append(el('h1', {}, 'Seu negócio de alimentação'));
  if (owned.length > 1) {
    const chooser = select('empresa', owned.map(row => [row.id, row.nome]), company.id);
    chooser.onchange = () => run(async () => { selectedCompany = chooser.value; await render(); });
    container.append(field('Estabelecimento', chooser));
  }
  if (company) await companyPanel(container, company, version);
  const registration = form('Cadastrar estabelecimento', [
    field('Nome do estabelecimento', input('nome', { required: true, minlength: 2, maxlength: 150 })),
    field('Endereço do cardápio', input('slug', { required: true, minlength: 3, maxlength: 60, pattern: '[a-z0-9]+(-[a-z0-9]+)*', placeholder: 'meu-estabelecimento' })),
  ], async data => {
    selectedCompany = await db.rpc('food_cadastrar', { p_nome: data.nome, p_slug: data.slug });
    await render();
    notify('Estabelecimento cadastrado. A administração geral pode liberar a assinatura ou um período de teste.');
  });
  container.append(company ? el('details', {}, el('summary', {}, 'Cadastrar outro estabelecimento'), registration)
    : section('Comece pelo cadastro', registration));
  if (version !== screenVersion) return;
  app.querySelector('#painel')?.remove();
  app.append(container);
}

async function companyPanel(container, company, version) {
  const tenant = { empresa_id: 'eq.' + company.id };
  const [profiles, subscriptions, items, extras, requests] = await Promise.all([
    db.list('food_perfis', tenant), db.list('food_assinaturas', tenant),
    db.list('food_itens', { ...tenant, order: 'categoria,nome' }),
    db.list('food_adicionais', { ...tenant, order: 'nome' }),
    db.list('business_upgrade_solicitacoes', tenant),
  ]);
  const profile = profiles[0], subscription = subscriptions[0];
  const mode = foodModes[profile.modalidade];
  const active = subscription.ativa && (!subscription.vence_em || subscription.vence_em >= dateKey(new Date()));
  companyHeader('alimentacao', company, db.media(profile.logo), true);
  const logo = db.media(profile.logo);
  container.append(planHeader(company, subscription, active, logo ? el('img', { src: logo, class: 'logo', alt: company.nome }) : null));
  container.append(el('p', { class: 'food-status' }, mode
    ? 'Modalidade liberada: ' + mode.label + ' · Alterações de modalidade são feitas pela administração.'
    : 'Aguardando a administração liberar Lanchonete, Restaurante ou Marmitaria para este estabelecimento.'));
  const publicLink = new URL('index.html', location.href);
  publicLink.searchParams.set('loja', profile.slug);
  container.append(el('div', { class: 'painel-link-publico linha' },
    el('a', { href: publicLink.href, target: '_blank', rel: 'noopener' }, 'Abrir cardápio dos clientes'),
    el('span', {}, profile.aberto ? 'Recebendo pedidos' : 'Fechado para novos pedidos'),
    button('Copiar link do cardápio', () => run(async () => {
      await navigator.clipboard.writeText(publicLink.href);
      notify('Link do cardápio copiado.');
    }), 'secundario')));
  if (!active) container.append(el('p', {}, 'A administração precisa ativar a assinatura ou o teste para liberar o cardápio público.'));

  const professional = active && subscription.gestao_liberada && ['profissional', 'premium'].includes(subscription.plano);
  let management;
  let forecasts = [];
  if (professional) {
    const initial = await db.rpc('food_gestao', { p_empresa: company.id });
    management = managementPanel(db, company.id, initial, () => version === screenVersion);
    container.append(el('nav', { class: 'food-painel-nav', 'aria-label': 'Áreas do painel' },
      ...[['pedidos', 'Pedidos e fila'], ['caixa', 'Caixa'], ['previsao', 'Previsão'], ['cardapio', 'Cardápio']]
        .map(([id, title]) => el('a', { href: '#' + id, class: 'botao-planos' }, title))));
  } else {
    container.append(el('p', {}, 'Gestão Profissional: previsão de preparo e caixa disponíveis por R$ 59,90/mês, com liberação pela administração.'));
  }
  const orders = section('Pedidos e fila');
  orders.id = 'pedidos';
  orders.className = 'painel-agenda';
  const day = input('data', { type: 'date', required: true, value: ordersDate });
  const filter = select('status', [...(professional ? [['fila', 'Fila de preparo · todos os dias']] : []), ['', 'Todos os pedidos da data'], ...Object.entries(statusLabels)], professional ? 'fila' : '');
  day.disabled = professional;
  filter.required = false;
  const overview = el('div', { class: 'food-resumo' });
  const orderList = el('div');
  const deliveryControls = new Map();
  const deliveryControl = id => {
    if (!deliveryControls.has(id)) deliveryControls.set(id, deliveryShare(db, company.id, id));
    return deliveryControls.get(id);
  };
  let request = 0;
  async function refreshOrders() {
    const current = ++request;
    if (!day.value || !day.validity.valid) return;
    const next = new Date(day.value + 'T12:00:00-03:00');
    next.setUTCDate(next.getUTCDate() + 1);
    const queueOnly = filter.value === 'fila';
    const [rows, currentProfiles, currentSubscriptions, metrics] = await Promise.all([db.list('food_pedidos', {
      ...tenant, limit: 200, order: queueOnly ? 'criado_em,id' : 'criado_em.desc',
      ...(queueOnly ? { status: 'in.(recebido,preparando)' } : {
        and: '(criado_em.gte.' + day.value + 'T00:00:00-03:00,criado_em.lt.' + dateKey(next) + 'T00:00:00-03:00)',
      }),
    }), db.list('food_perfis', { ...tenant, select: 'modalidade' }),
      db.list('food_assinaturas', tenant),
      professional ? db.rpc('food_gestao', { p_empresa: company.id }).catch(error => { if (error.code === '42501') return null; throw error; }) : Promise.resolve(null)]);
    if (current !== request || version !== screenVersion) return;
    if (currentProfiles[0]?.modalidade !== profile.modalidade || JSON.stringify(currentSubscriptions[0]) !== JSON.stringify(subscription) || (professional && !metrics)) {
      await render();
      notify('Configuração atualizada pela administração.');
      return;
    }
    forecasts = metrics?.previsoes || [];
    overview.replaceChildren(...[
      ['Recebidos', rows.filter(row => row.status === 'recebido').length],
      ['Em preparação', rows.filter(row => row.status === 'preparando').length],
      ['Em entrega ou retirada', rows.filter(row => ['saiu_entrega', 'pronto_retirada'].includes(row.status)).length],
    ].map(([title, count]) => el('div', { class: 'food-contador' }, el('small', {}, title), el('strong', {}, String(count)))));
    if (metrics) overview.append(el('div', { class: 'food-contador' },
      el('small', {}, 'Fila atual · inclui dias anteriores'),
      el('strong', {}, forecasts.length + ' pedidos'),
      el('small', {}, forecasts.reduce((sum, f) => sum + f.unidades, 0) + ' unidades para preparo')));
    const visible = rows.filter(row => queueOnly || !filter.value || row.status === filter.value);
    if (queueOnly) visible.sort((a, b) => (forecasts.find(f => f.id === a.id)?.posicao || Infinity) - (forecasts.find(f => f.id === b.id)?.posicao || Infinity));
    orderList.replaceChildren(...visible.map(row => {
      const nextStatus = {
        recebido: 'preparando',
        preparando: row.modalidade === 'entrega' ? 'saiu_entrega' : 'pronto_retirada',
        saiu_entrega: 'entregue', pronto_retirada: 'entregue',
      }[row.status];
      async function change(status, payment = null) {
        await db.rpc('food_atualizar_pedido', {
          p_empresa: company.id, p_pedido: row.id, p_status: status, p_pagamento: payment,
        });
        await refreshOrders();
        if (management) await management.refresh();
        notify('Pedido atualizado.');
      }
      const forecast = forecasts.find(f => f.id === row.id);
      return el('article', { class: 'item' },
        el('h3', {}, row.id.slice(0, 8) + ' · ' + row.cliente),
        el('p', {}, dateTime(row.criado_em) + ' · ' + statusLabels[row.status]),
        row.status === 'saiu_entrega' && active && subscription.plano === 'premium' ? deliveryControl(row.id) : null,
        forecast ? el('p', { class: 'food-status' }, 'Fila ' + forecast.posicao + ' · ' + forecastText(forecast)) : null,
        el('p', {}, row.modalidade === 'entrega' ? 'Entrega · ' + row.endereco : 'Retirada no estabelecimento'),
        ...row.itens.map(item => el('p', {}, item.quantidade + ' × ' + item.nome + (item.tamanho ? ' · ' + item.tamanho : '') +
          (item.adicionais.length ? ' + ' + item.adicionais.map(extra => extra.nome).join(', ') : '') +
          ' · ' + currency(item.quantidade * item.preco_unitario))),
        row.observacao ? el('p', {}, 'Observação · ' + row.observacao) : null,
        el('p', {}, 'Produtos ' + currency(row.subtotal) + ' · Entrega ' + currency(row.taxa_entrega)),
        el('h3', {}, 'Total ' + currency(row.total)),
        el('p', {}, (row.forma_pagamento === 'pix' ? 'Pix' : row.forma_pagamento === 'na_entrega' ? 'Pagamento na entrega' : 'Pagamento na retirada') +
          ' · ' + (row.pagamento === 'confirmado' ? 'Recebimento confirmado' : 'Recebimento pendente')),
        el('div', { class: 'linha' },
          professional && row.pagamento === 'confirmado' ? button('Registrar devolução', () => run(() => management.refund(row)), 'secundario') : null,
          nextStatus ? button(statusLabels[nextStatus], () => run(() => change(nextStatus))) : null,
          row.pagamento !== 'confirmado' && row.status !== 'cancelado'
            ? button('Confirmar recebimento', () => run(() => change(null, 'confirmado')), 'secundario') : null,
          ['recebido', 'preparando'].includes(row.status) ? button('Cancelar pedido', () => run(async () => {
            if (confirm(row.pagamento === 'confirmado' ? 'Cancelar este pedido? O pagamento já foi recebido. Registre uma devolução após devolver o valor ao cliente.' : 'Cancelar este pedido?')) await change('cancelado');
          }), 'secundario') : null,
          whatsapp(row.telefone, 'Olá, ' + row.cliente + '! Aqui é da ' + company.nome + ', sobre seu pedido ' + row.id.slice(0, 8) + '.', 'WhatsApp do cliente')));
    }));
    if (!visible.length) orderList.append(el('p', {}, 'Nenhum pedido para este filtro.'));
    if (rows.length === 200) orderList.append(el('p', {}, 'Mostrando até 200 pedidos deste filtro. Os totais de caixa e a previsão incluem todos.'));
  }
  day.onchange = () => { if (day.value) { ordersDate = day.value; run(refreshOrders); } };
  filter.onchange = () => { day.disabled = filter.value === 'fila'; run(refreshOrders); };
  orders.append(overview, el('div', { class: 'agenda-controles' }, field('Data dos pedidos', day),
    button('Atualizar pedidos', () => run(refreshOrders), 'secundario')), field('Situação', filter), orderList);
  container.append(orders);
  if (management) container.append(management.cash, management.settings);

  const plansSection = section('Escolha seu plano', planCards(subscription, requests[0], db, company.id, 'food'));
  plansSection.id = 'planos';
  plansSection.className = 'painel-planos';
  container.append(plansSection);
  async function save(table, data, id) {
    await db.mutate(table, id ? 'PATCH' : 'POST',
      id ? { ...tenant, id: 'eq.' + id } : {}, id ? data : { ...data, empresa_id: company.id });
    await render();
    notify('Alterações salvas.');
  }
  function itemFields(item = {}) {
    const type = select('tipo', mode.types.map(key => [key, foodTypes[key].label]), item.tipo || mode.types[0]);
    const size = input('tamanho', { value: item.tamanho || '', maxlength: 40, placeholder: 'P, M, G ou 500 g' });
    const sizeField = field('Tamanho da marmita', size);
    const photoInput = input('foto', { type: 'file', accept: imageTypes });
    const remove = item.foto ? input('remover_foto', { type: 'checkbox' }) : null;
    const preview = el('img', { class: 'food-foto-preview' });
    let previewVersion = 0;
    function updateType() {
      const info = foodTypes[type.value];
      const source = photoInput.dataset?.preview || (!remove?.checked && db.media(item.foto));
      preview.src = source || outlineSource(type.value);
      preview.alt = source ? (item.nome || 'Foto do produto') : info.label + ' — contorno ilustrativo';
      preview.classList.toggle('food-contorno', !source);
      sizeField.hidden = type.value !== 'marmita';
      size.disabled = type.value !== 'marmita';
    }
    type.onchange = updateType;
    photoInput.onchange = async () => {
      const current = ++previewVersion;
      photoInput.setCustomValidity('');
      delete photoInput.dataset.preview;
      const file = photoInput.files[0];
      try {
        validateItemPhoto(file);
        if (file) {
          const reader = new FileReader();
          const source = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
            reader.readAsDataURL(file);
          });
          if (current !== previewVersion) return;
          photoInput.dataset.preview = source;
          if (remove) remove.checked = false;
        }
      } catch (error) {
        if (current !== previewVersion) return;
        photoInput.setCustomValidity(error.message);
        photoInput.reportValidity();
      }
      updateType();
    };
    if (remove) remove.onchange = () => {
      ++previewVersion;
      if (remove.checked) {
        photoInput.value = '';
        delete photoInput.dataset.preview;
        photoInput.setCustomValidity('');
      }
      updateType();
    };
    updateType();
    return [
      field('Tipo de produto', type), preview,
      field('Nome do produto', input('nome', { value: item.nome, required: true, minlength: 2, maxlength: 150 })),
      sizeField,
      field(mode.description, el('textarea', { name: 'descricao', maxlength: 1000, rows: 3 }, item.descricao || '')),
      field('Categoria', input('categoria', { value: item.categoria || mode.categories[0], list: 'food-categorias', required: true, maxlength: 80 })),
      field('Preço (R$)', input('preco', { type: 'number', min: 0, max: 9999, step: '.01', value: item.preco, required: true })),
      field('Foto do produto (opcional · uma imagem de até 2 MB)', photoInput),
      remove ? field('Remover foto', remove) : null,
      el('div', {}, el('p', {}, mode.extras + ' permitidos'),
        ...extras.map(extra => field(extra.nome + ' · ' + currency(extra.preco) + (extra.ativo ? '' : ' · Indisponível'),
          input('adicionais', { type: 'checkbox', value: extra.id, checked: item.adicionais?.includes(extra.id) })))),
      field('Disponível no cardápio', input('ativo', { type: 'checkbox', checked: item.ativo !== false })),
    ];
  }
  const saveItem = item => async (data, node) => {
    const photo = await upload(node.elements.foto.files[0], company.id, true);
    await save('food_itens', {
      nome: data.nome.trim(), descricao: data.descricao.trim(), categoria: data.categoria.trim(),
      tipo: data.tipo, tamanho: data.tipo === 'marmita' ? (data.tamanho || '').trim() : '',
      preco: Number(data.preco), ativo: !!data.ativo,
      adicionais: new FormData(node).getAll('adicionais'),
      foto: photo || (data.remover_foto ? null : item?.foto || null),
    }, item?.id);
  };
  const visibleItems = items.filter(item => permittedType(profile.modalidade, item.tipo));
  const catalog = mode ? section('Meu cardápio · ' + mode.label,
    el('p', {}, 'Cada estabelecimento administra seu próprio cardápio e seus pedidos.'),
    el('p', {}, 'Cada produto aceita uma única foto opcional de até 2 MB. Sem foto, aparece um contorno minimalista do tipo de produto. Você pode trocar ou remover a foto.'),
    el('datalist', { id: 'food-categorias' }, mode.categories.map(value => el('option', { value }))),
    editor('Adicionar produto', itemFields(), saveItem()),
    ...visibleItems.map(item => editor(item.nome + ' · ' + currency(item.preco) + (item.ativo ? '' : ' · Esgotado'), itemFields(item), saveItem(item))),
    items.length > visibleItems.length ? el('p', {}, 'Há produtos de outra modalidade preservados e fora deste cardápio. Consulte a administração para mudar a modalidade.') : null)
    : section('Meu cardápio', el('p', {}, 'A administração precisa definir sua modalidade antes do cadastro de produtos.'));
  catalog.id = 'cardapio';
  const extrasPanel = section(mode?.extras || 'Adicionais',
    form('Cadastrar adicional', [
      field('Nome', input('nome', { required: true, maxlength: 100 })),
      field('Preço (R$)', input('preco', { type: 'number', min: 0, max: 9999, step: '.01', required: true })),
    ], data => save('food_adicionais', { nome: data.nome.trim(), preco: Number(data.preco), ativo: true })),
    ...extras.map(extra => editor(extra.nome + ' · ' + currency(extra.preco), [
      field('Nome', input('nome', { value: extra.nome, required: true, maxlength: 100 })),
      field('Preço (R$)', input('preco', { type: 'number', min: 0, max: 9999, step: '.01', value: extra.preco, required: true })),
      field('Disponível', input('ativo', { type: 'checkbox', checked: extra.ativo })),
    ], data => save('food_adicionais', { nome: data.nome.trim(), preco: Number(data.preco), ativo: !!data.ativo }, extra.id))));
  const settings = section('Identidade, entrega e pagamentos',
    form('Salvar configurações', [
      ...locationControls(profile),
      field('Nome do estabelecimento', input('nome', { value: company.nome, required: true, minlength: 2, maxlength: 150 })),
      imageControl('Logomarca (até 3 MB)', 'logo'),
      profile.logo ? field('Remover logomarca', input('remover_logo', { type: 'checkbox' })) : null,
      field('WhatsApp com DDI e DDD', input('whatsapp', { type: 'tel', value: profile.whatsapp })),
      field('Chave Pix', input('pix', { value: profile.pix, maxlength: 150 })),
      el('p', {}, 'Copie a chave Pix do banco e salve para oferecer Pix aos clientes. Confira o recebimento no banco antes de confirmar no pedido.'),
      field('Taxa fixa de entrega (R$)', input('taxa_entrega', { type: 'number', min: 0, max: 999, step: '.01', value: profile.taxa_entrega, required: true })),
      field('Aceitar entrega', input('entrega', { type: 'checkbox', checked: profile.entrega })),
      field('Aceitar retirada', input('retirada', { type: 'checkbox', checked: profile.retirada })),
      field('Aceitar pagamento na entrega ou retirada', input('pagamento_local', { type: 'checkbox', checked: profile.pagamento_local })),
      field('Aberto para novos pedidos', input('aberto', { type: 'checkbox', checked: profile.aberto })),
    ], async (data, node) => {
      const phone = digits(data.whatsapp);
      if (phone && !/^[1-9][0-9]{9,14}$/.test(phone)) throw new Error('Informe o WhatsApp com DDI e DDD.');
      const local = locationValues(data);
      const image = await upload(node.elements.logo.files[0], company.id);
      await db.mutate('food_perfis', 'PATCH', tenant, {
        ...local, whatsapp: phone, pix: data.pix.trim(), taxa_entrega: Number(data.taxa_entrega),
        entrega: !!data.entrega, retirada: !!data.retirada, pagamento_local: !!data.pagamento_local, aberto: !!data.aberto,
        logo: image || (data.remover_logo ? null : profile.logo),
      });
      if (data.nome.trim() !== company.nome) await db.mutate('empresas', 'PATCH', { id: 'eq.' + company.id }, { nome: data.nome.trim() });
      await render();
      notify('Configurações salvas.');
    }));
  settings.id = 'identidade';
  logoPreview(settings.querySelector('input[name=logo]'), db.media(profile.logo), 'alimentacao', company.nome);
  container.append(el('div', { class: 'grid' }, catalog, mode ? extrasPanel : null), settings);
  container.append(await growthPanel(db, company, 'alimentacao', publicLink.href));
  await refreshOrders();
  if (version === screenVersion) timer = setInterval(() => { if (db.session && !document.hidden) run(async () => { await refreshOrders(); if (management && version === screenVersion) await management.refresh(); }); }, 10000);
}
access('Painel de alimentação', render, true);



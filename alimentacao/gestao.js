import { button, currency, dateKey, dateTime, el, field, form, input, notify, section } from '../core/ui.js';

// Keep forms mounted while polling so mobile users do not lose entered values.
export function managementPanel(db, companyId, initial, isCurrent) {
  let day = dateKey(new Date());
  let data = initial;
  let latest = 0;
  const totals = el('div', { class: 'food-gestao-resumo' });
  const movements = el('div');
  const closing = el('div');
  const opening = el('details');
  const todayOnly = el('div');
  const date = input('data_caixa', { type: 'date', value: day, max: day, required: true });
  const status = el('p', { role: 'status' });
  const refundOrder = input('pedido', { type: 'hidden', required: true });
  const refundName = el('p', {}, 'Selecione um pedido com recebimento confirmado na área Pedidos e fila.');
  const refundValue = money();
  const refundDetails = el('details', {}, el('summary', {}, 'Registrar devolução de pagamento'));
  const cash = section('Caixa e recebimentos',
    el('p', {}, 'Os recebimentos aparecem quando você confirma o pagamento. Este controle reúne Pix e pagamentos no local; o saldo não representa apenas dinheiro em espécie.'),
    field('Data do caixa', date), button('Atualizar caixa', () => read().catch(error => notify(error.message, true)), 'secundario'), status, totals, closing, opening, todayOnly,
    el('details', {}, el('summary', {}, 'Movimentações do dia'), movements));
  cash.id = 'caixa';
  async function read() {
    date.max = dateKey(new Date());
    const revision = ++latest;
    const selected = date.value;
    const next = await db.rpc('food_gestao', { p_empresa: companyId, p_dados: { data: selected } });
    if (!isCurrent() || revision !== latest) return;
    day = selected;
    data = next;
    draw();
  }
  date.onchange = async () => {
    if (!date.validity.valid || !date.value) return;
    status.textContent = 'Carregando caixa…';
    todayOnly.hidden = true; opening.hidden = true;
    try { await read(); } catch (error) { status.textContent = error.message; }
  };
  function money(name = 'valor') {
    return input(name, { type: 'number', min: 0, max: 9999999, step: '.01', required: true });
  }
  function movementForm(title, action, controls) {
    let id = crypto.randomUUID();
    const node = form(title, controls, async (values, node) => {
      await db.rpc('food_gestao', { p_empresa: companyId, p_acao: action,
        p_dados: { ...values, id, data: dateKey(new Date()) } });
      id = crypto.randomUUID();
      node.reset();
      if (action === 'estorno') { refundName.textContent = 'Selecione outro pedido na área Pedidos e fila.'; refundDetails.open = false; }
      await read();
      notify('Registro salvo.');
    });
    return node;
  }
  opening.append(el('summary', {}, 'Informar saldo inicial do dia'),
    movementForm('Registrar saldo inicial', 'abertura', [
      el('p', {}, 'Informe uma única vez o valor inicial deste controle. O saldo anterior não é transferido automaticamente.'),
      field('Saldo inicial (R$)', money()),
      field('Descrição', input('descricao', { value: 'Saldo inicial', required: true, maxlength: 250 })),
    ]));
  todayOnly.append(
    el('details', {}, el('summary', {}, 'Registrar despesa'), movementForm('Salvar despesa', 'despesa', [
      field('Valor (R$)', money()), field('Descrição', input('descricao', { required: true, maxlength: 250 })),
    ])),
    refundDetails,
    el('details', {}, el('summary', {}, 'Conferir caixa do dia'), movementForm('Salvar conferência', 'conferir', [
      el('p', {}, 'Confira os valores em dinheiro, Pix e outros recebimentos. A conferência fica registrada; novas movimentações permitem outra conferência.'),
      field('Saldo total conferido (R$)', money()),
    ])));
  const refundForm = movementForm('Registrar devolução', 'estorno', [
    el('p', {}, 'Faça a devolução ao cliente antes de registrar. Cancelar o pedido não devolve o pagamento automaticamente.'),
    refundName, refundOrder, field('Valor devolvido (R$)', refundValue),
    field('Motivo', input('descricao', { required: true, maxlength: 250 })),
  ]);
  refundDetails.append(refundForm);
  function draw() {
    const t = data.totais, v = data.vendas;
    status.textContent = 'Caixa de ' + day.split('-').reverse().join('/') + '. Vendas se referem aos pedidos desta data; recebimentos, ao dia da confirmação.';
    totals.replaceChildren(...[
      ['Vendas do dia', v.vendas], ['A receber dos pedidos do dia', v.pendente],
      ['Recebido no dia', t.recebido], ['Saldo inicial', t.abertura], ['Despesas', t.despesas],
      ['Devoluções', t.estornos], ['Saldo calculado', t.saldo],
    ].map(([title, value]) => el('div', { class: 'food-contador' }, el('small', {}, title), el('strong', {}, currency(value)))));
    if (t.historico_aproximado) totals.append(el('p', {}, 'Recebimentos anteriores à atualização usam uma data aproximada, baseada na última alteração do pedido.'));
    opening.hidden = t.abertura_registrada || day !== dateKey(new Date());
    todayOnly.hidden = day !== dateKey(new Date());
    const c = data.conferencia;
    closing.replaceChildren(c ? el('p', {}, 'Última conferência · ' + dateTime(c.criado_em) +
      ' · Saldo calculado ' + currency(c.esperado) + ' · Informado ' + currency(c.informado) +
      ' · Diferença ' + currency(c.informado - c.esperado) +
      (data.apos_conferencia ? ' · Há movimentações posteriores. Confira novamente.' : '')) : el('p', {}, 'Sem conferência registrada nesta data.'));
    movements.replaceChildren(...data.movimentos.map(m => el('article', { class: 'item' },
      el('strong', {}, m.descricao + ' · ' + currency(m.valor)), el('p', {}, dateTime(m.criado_em)))));
    if (!data.movimentos.length) movements.append(el('p', {}, 'Nenhuma movimentação nesta data.'));
    if (data.quantidade_movimentos > 100) movements.append(el('p', {}, 'Mostrando as 100 movimentações mais recentes. Os totais incluem todas.'));
  }
  const settings = section('Previsão de preparo', el('p', {}, 'Defina o tempo por unidade e quantas unidades a cozinha prepara ao mesmo tempo. Bebidas e sobremesas não aumentam a carga de preparo. A previsão não inclui o trajeto da entrega.'),
    form('Salvar previsão', [
      field('Tempo por unidade (minutos)', input('minutos', { type: 'number', min: 1, max: 240, value: initial.config.minutos, required: true })),
      field('Unidades preparadas ao mesmo tempo', input('capacidade', { type: 'number', min: 1, max: 50, value: initial.config.capacidade, required: true })),
    ], async values => {
      await db.rpc('food_gestao', { p_empresa: companyId, p_acao: 'configurar', p_dados: values });
      await read();
      notify('Previsão atualizada. Os clientes verão a estimativa no acompanhamento.');
    }));
  settings.id = 'previsao';
  draw();
  return { cash, settings, refresh: read, async refund(order) {
    date.value = dateKey(new Date());
    await read();
    refundOrder.value = order.id;
    refundName.textContent = 'Pedido ' + order.id.slice(0, 8) + ' · ' + order.cliente;
    refundValue.value = order.total;
    refundDetails.open = true;
    refundDetails.scrollIntoView({ behavior: 'smooth', block: 'start' });
    refundValue.focus({ preventScroll: true });
  } };

}

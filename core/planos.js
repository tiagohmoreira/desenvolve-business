import { el, button, currency, run, notify } from './ui.js';

export const plans = [
  {
    id: 'essencial', name: 'Essencial', price: 29.90,
    description: 'Agenda online, Pix, reagendamento e histórico do cliente.',
    detail: 'O acesso ao histórico pelo WhatsApp depende da configuração do número oficial.',
  },
  {
    id: 'profissional', name: 'Profissional', price: 59.90,
    description: 'Tudo do Essencial, mais clientes, gestão e resultados.',
    detail: 'Recursos de gestão e relacionamento conforme o segmento.',
  },
  {
    id: 'premium', name: 'Premium', price: 99.90,
    description: 'Tudo do Profissional, mais comparativos avançados.',
    detail: 'Automações aguardam integração oficial. Franquia e custos a definir.',
  },
];

export function currentPlan(value) {
  const key = String(value || '').trim().toLocaleLowerCase('pt-BR');
  if (['clínica', 'clinica', 'barbearia', 'alimentação', 'alimentacao'].includes(key)) return plans[0];
  return plans.find(plan => plan.id === key);
}

export function planOptions(value) {
  const selected = currentPlan(value);
  const options = plans.map(plan => [plan.id, plan.name + ' · ' + currency(plan.price) + '/mês']);
  if (!selected && value) options.unshift([value, value + ' · Plano atual']);
  return { options, selected: selected?.id || value || 'essencial' };
}

export function planHeader(company, subscription, active, logo) {
  const plan = currentPlan(subscription.plano);
  const expired = subscription.ativa && subscription.vence_em &&
    subscription.vence_em < new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  return el('div', { class: 'painel-identidade' },
    el('div', { class: 'painel-empresa' }, logo ||
      el('a', { href: '#identidade', class: 'logo-espaco', 'aria-label': 'Adicionar logomarca da empresa' }, 'Sua logo'),
      el('div', {}, el('h1', {}, company.nome),
        el('a', { href: '#identidade', class: 'personalizar-marca' }, 'Personalizar marca'))),
    el('div', { class: 'painel-assinatura' },
      el('div', { class: 'assinatura-selos' },
        el('span', { class: 'assinatura-status' + (active ? ' ativa' : '') },
          el('span', { class: 'assinatura-ponto', 'aria-hidden': 'true' }),
          active ? 'Ativo' : expired ? 'Vencido' : 'Inativo'),
        el('span', { class: 'assinatura-plano' }, 'Plano ' + (plan?.name || subscription.plano || 'a definir'))),
      plan ? el('p', { class: 'assinatura-preco' }, el('strong', {}, currency(plan.price)),
        el('span', {}, ' / mês')) : null,
      el('a', { class: 'botao-planos', href: '#planos' }, 'Conhecer outros planos')));
}

export function planCards(subscription, requested, db, companyId, segment = 'appointments') {
  const current = currentPlan(subscription.plano);
  const cards = el('div', { class: 'planos-cards' });
  for (const plan of plans) {
    const selected = current?.id === plan.id;
    const canUpgrade = !selected && plan.id !== 'essencial' &&
      (!current || plans.indexOf(plan) > plans.indexOf(current));
    let action;
    if (selected) action = el('span', { class: 'plano-atual' }, 'Seu plano contratado · consulte a situação da assinatura');
    else if (requested?.plano === plan.id) action = el('span', { class: 'plano-atual' }, 'Solicitação enviada');
    else if (canUpgrade) action = button('Solicitar upgrade', event => run(async () => {
      const node = event.currentTarget;
      node.disabled = true;
      try {
        await db.rpc('business_solicitar_upgrade', { p_empresa: companyId, p_plano: plan.id });
        requested = { plano: plan.id };
        const next = planCards(subscription, requested, db, companyId, segment);
        cards.replaceWith(next);
        notify('Upgrade solicitado. A administração precisa ativar o novo plano para liberar os benefícios. Esta solicitação não realiza cobrança.');
      } finally {
        node.disabled = false;
      }
    }), 'secundario');
    const catalog = planFeatures(segment);
    const description = catalog[plan.id].summary;
    const detail = catalog[plan.id].detail;
    cards.append(el('article', { class: 'plano-card' + (selected ? ' atual' : '') },
      plan.id === 'premium' ? el('span', { class: 'plano-desenvolvimento' }, 'Automações aguardam integração') : null,
      el('h3', {}, plan.name),
      el('p', { class: 'plano-preco' }, el('strong', {}, currency(plan.price)), el('span', {}, '/mês')),
      el('p', {}, description), el('small', {}, detail), el('ul', {}, catalog[plan.id].features.map(text => el('li', {}, text))), action));
  }
  return cards;
}

export function planFeatures(segment = 'appointments') {
  const food = segment === 'food', auto = segment === 'auto';
  return {
    essencial: {
      summary: food ? 'Cardápio e pedidos online para o dia a dia.' : auto ? 'Sua vitrine de veículos na internet.' : 'Agenda online para operar seu negócio.',
      detail: 'Disponível com assinatura ou teste ativo.',
      features: food ? ['Uma foto opcional de até 2 MB por produto', 'Adicionais, repetir pedido, Pix e status de entrega'] : auto ? ['Até quatro fotos por carro, equipamentos e histórico de vendidos', 'Contato por WhatsApp'] : ['Agenda, Pix e pagamento no estabelecimento', 'Reagendamento e confirmação de presença pelo cliente', 'Histórico com verificação do cliente'],
    },
    profissional: {
      summary: 'Tudo do Essencial, mais gestão e relacionamento com clientes.',
      detail: 'Benefícios liberados após ativação do plano. Contatos pelo WhatsApp são preparados para envio manual.',
      features: food ? ['Fidelidade configurável e resgates registrados', 'Clientes sem retorno e relatórios', 'Caixa e previsão de preparo'] : auto ? ['Acompanhamento de interessados e próximos contatos', 'Locação, propostas e PDF', 'Registros financeiros e resultados'] : ['Lista de espera por serviço, profissional e dia', 'Lembretes manuais e convites de retorno autorizados', 'Indicadores de atendimentos e despesas'],
    },
    premium: {
      summary: 'Tudo do Profissional, mais comparativos avançados.',
      detail: 'Envio automático pelo WhatsApp: aguardando integração oficial; franquia e custos serão definidos antes da contratação desse recurso.',
      features: food ? ['Comparação de pedidos concluídos entre períodos', 'Rastreamento iniciado pelo entregador, com a página aberta', 'Automações: aguardando integração'] : auto ? ['Comparação de períodos e totais do funil de interessados', 'Automações: aguardando integração'] : ['Comparação de atendimentos concluídos entre períodos', 'Lembretes e confirmações automáticos: aguardando integração'],
    },
  };
}

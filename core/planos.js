import { el, button, currency, run, notify } from './ui.js';

export const plans = [
  {
    id: 'essencial', name: 'Essencial', price: 29.90,
    description: 'Agenda online, Pix, reagendamento e histórico do cliente.',
    detail: 'O acesso ao histórico pelo WhatsApp depende da configuração do número oficial.',
  },
  {
    id: 'profissional', name: 'Profissional', price: 59.90,
    description: 'Tudo do Essencial, mais relatórios e sugestões de IA.',
    detail: 'Relatórios e IA em desenvolvimento.', developing: true,
  },
  {
    id: 'premium', name: 'Premium', price: 99.90,
    description: 'Tudo do Profissional, mais assistente no WhatsApp.',
    detail: 'Assistente em desenvolvimento. Franquia de uso a definir.', developing: true,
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
    if (selected) action = el('span', { class: 'plano-atual' }, '✓ Seu plano atual');
    else if (requested?.plano === plan.id) action = el('span', { class: 'plano-atual' }, 'Solicitação enviada');
    else if (canUpgrade) action = button('Solicitar upgrade', event => run(async () => {
      const node = event.currentTarget;
      node.disabled = true;
      try {
        await db.rpc('business_solicitar_upgrade', { p_empresa: companyId, p_plano: plan.id });
        requested = { plano: plan.id };
        const next = planCards(subscription, requested, db, companyId, segment);
        cards.replaceWith(next);
        notify('Interesse no upgrade registrado. A administração acompanhará a solicitação.');
      } finally {
        node.disabled = false;
      }
    }), 'secundario');
    const description = segment === 'food' ? {
      essencial: 'Cardápio online, pedidos, Pix, entrega e acompanhamento por status.',
      profissional: 'Tudo do Essencial, mais previsão de preparo e controle de caixa.',
      premium: 'Tudo do Profissional, mais rastreamento do entregador.',
    }[plan.id] : segment === 'auto' ? {essencial:'Vitrine de veículos, quatro fotos por carro, equipamentos e histórico de vendidos.',profissional:'Tudo do Essencial, mais locação com simulação, propostas e PDF. Publicação no Instagram em preparação.',premium:plan.description}[plan.id] : plan.description;
    const detail = segment === 'food' ? {
      essencial: 'O estabelecimento confirma os recebimentos e atualiza os pedidos pelo painel.',
      profissional: 'Liberação pela administração. Inclui fila, recebimentos, despesas, devoluções e conferência.',
      premium: 'Rastreamento em desenvolvimento. Requer localização compartilhada pelo entregador.',
    }[plan.id] : segment === 'auto' ? {essencial:'Cadastro por marca e modelo, catálogo individual e contato por WhatsApp.',profissional:'Publicação direta em preparação. Depende de conta profissional conectada e aprovação da integração pela Meta.',premium:plan.detail}[plan.id] : plan.detail;
    cards.append(el('article', { class: 'plano-card' + (selected ? ' atual' : '') },
      (plan.developing && !(segment === 'food' && plan.id === 'profissional')) ? el('span', { class: 'plano-desenvolvimento' }, 'Em desenvolvimento') : null,
      el('h3', {}, plan.name),
      el('p', { class: 'plano-preco' }, el('strong', {}, currency(plan.price)), el('span', {}, '/mês')),
      el('p', {}, description), el('small', {}, detail), action));
  }
  return cards;
}

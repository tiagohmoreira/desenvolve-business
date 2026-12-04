import { db } from '../core/supabase.js';
import { app, dateKey, el, field, form, input, notify, section } from '../core/ui.js';
import { access } from './acesso.js';

async function render() {
  const list = await db.rpc('barber_admin_listar');
  const today = dateKey(new Date());
  const cards = list.map(company => {
    const status = !company.ativa ? 'Inativa' : company.vence_em && company.vence_em < today ? 'Vencida' : 'Ativa';
    return section(company.nome, el('p', {}, status + ' · ' + company.slug),
      form('Salvar assinatura', [
        field('Plano', input('plano', { required: true, maxlength: 80, value: company.plano })),
        field('Vencimento', input('vence_em', { type: 'date', value: company.vence_em })),
        field('Ativar agendamento público', input('ativa', { type: 'checkbox', checked: company.ativa })),
      ], async data => {
        await db.rpc('barber_admin_salvar', {
          p_empresa: company.id, p_plano: data.plano, p_ativa: !!data.ativa, p_vence_em: data.vence_em || null,
        });
        await render();
        notify('Assinatura atualizada.');
      }));
  });
  app.querySelector('#assinaturas')?.remove();
  app.append(el('div', { id: 'assinaturas', class: 'hero' },
    el('h1', {}, 'Administração geral'),
    el('p', {}, 'Assinaturas e ativação das barbearias.'),
    cards.length ? el('div', { class: 'grid' }, cards) : el('p', {}, 'Nenhuma barbearia cadastrada.')));
}
access('Administração geral', render);

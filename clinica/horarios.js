import { el, field, form, input, section } from '../core/ui.js';

const days = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const hhmm = value => value?.slice(0, 5) || '';
const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

export function scheduleValues(data, day) {
  const selected = [day, ...days.map((_, index) => index).filter(index => index !== day && data['copiar_' + index])];
  if (!data.trabalha) return { p_dias: selected, p_inicio: null, p_fim: null, p_almoco_inicio: null, p_almoco_fim: null };
  if (!data.inicio || !data.fim || data.inicio >= data.fim) {
    throw new Error('Informe o início e o fim do horário de trabalho. O fim precisa ser depois do início.');
  }
  if (data.tem_almoco && (!data.almoco_inicio || !data.almoco_fim || data.almoco_inicio >= data.almoco_fim ||
    data.almoco_inicio < data.inicio || data.almoco_fim > data.fim ||
    (data.almoco_inicio === data.inicio && data.almoco_fim === data.fim))) {
    throw new Error('O almoço precisa ter início e fim dentro do horário de trabalho e deixar tempo para atendimento.');
  }
  return { p_dias: selected, p_inicio: data.inicio, p_fim: data.fim,
    p_almoco_inicio: data.tem_almoco ? data.almoco_inicio : null,
    p_almoco_fim: data.tem_almoco ? data.almoco_fim : null };
}

export function weeklySchedule({ staff, shifts, services, save }) {
  return section('Horário de trabalho e almoço',
    el('p', {}, 'Escolha o profissional e o dia. Informe o horário de trabalho e, se houver, o almoço. Salve os dois juntos. Horário de Brasília.'),
    staff.length ? staff.map(person => el('details', {}, el('summary', {}, person.nome),
      days.map((name, day) => {
        const rows = shifts.filter(row => row.profissional_id === person.id && row.dia === day);
        const work = rows.filter(row => row.tipo === 'expediente');
        const lunch = rows.filter(row => row.tipo === 'almoco');
        const pauses = rows.filter(row => row.tipo === 'intervalo');
        const range = row => hhmm(row.inicio) + ' às ' + hhmm(row.fim);
        const working = input('trabalha', { type: 'checkbox', checked: work.length > 0 });
        const start = input('inicio', { type: 'time', value: hhmm(work[0]?.inicio) });
        const end = input('fim', { type: 'time', value: hhmm(work.at(-1)?.fim) });
        const hasLunch = input('tem_almoco', { type: 'checkbox', checked: lunch.length > 0 });
        const lunchStart = input('almoco_inicio', { type: 'time', value: hhmm(lunch[0]?.inicio) });
        const lunchEnd = input('almoco_fim', { type: 'time', value: hhmm(lunch.at(-1)?.fim) });
        const summary = el('p', { role: 'status' });
        function update() {
          start.disabled = end.disabled = hasLunch.disabled = !working.checked;
          start.required = end.required = working.checked;
          lunchStart.disabled = lunchEnd.disabled = !working.checked || !hasLunch.checked;
          lunchStart.required = lunchEnd.required = working.checked && hasLunch.checked;
          summary.textContent = !working.checked ? 'Sem atendimento neste dia.' :
            'Trabalho: ' + (start.value || 'defina o início') + ' às ' + (end.value || 'defina o fim') +
            (hasLunch.checked ? ' · Almoço: ' + (lunchStart.value || 'defina o início') + ' às ' + (lunchEnd.value || 'defina o fim') : ' · Sem pausa de almoço.');
        }
        for (const control of [working, start, end, hasLunch, lunchStart, lunchEnd]) control.addEventListener('change', update);
        update();
        const copy = el('details', {}, el('summary', {}, 'Usar estes horários em outros dias'),
          el('p', {}, 'Os horários de trabalho e almoço dos dias marcados serão substituídos ao salvar.'),
          el('div', { class: 'dias-semana' }, days.map((label, index) => index === day ? null :
            field(label, input('copiar_' + index, { type: 'checkbox' })))));
        const bookingWindows = work.flatMap(row => {
          let windows = [[minutes(hhmm(row.inicio)), minutes(hhmm(row.fim))]];
          for (const pause of [...lunch, ...pauses]) {
            const a = minutes(hhmm(pause.inicio)), b = minutes(hhmm(pause.fim));
            windows = windows.flatMap(([x, y]) => b <= x || a >= y ? [[x, y]] : [[x, Math.max(x, a)], [Math.min(y, b), y]]);
          }
          return windows;
        });
        const longest = Math.max(0, ...bookingWindows.map(([a, b]) => b - a));
        const tooLong = services.filter(service => service.ativo && service.minutos > longest);
        return el('details', { class: 'item' }, el('summary', {}, name + ' · ' + (work.length ? work.map(range).join(', ') : 'Sem horário de trabalho')),
          work.length ? el('p', {}, 'Trabalho salvo: ' + work.map(range).join(', ')) : null,
          lunch.length ? el('p', {}, 'Almoço salvo: ' + lunch.map(range).join(', ')) : null,
          !work.length && lunch.length ? el('p', { role: 'status' }, 'Atenção: só o almoço está cadastrado. Defina o horário de trabalho para liberar agendamentos.') : null,
          work.length && tooLong.length ? el('p', { role: 'status' }, 'Não cabem nos períodos livres deste dia: ' + tooLong.map(s => s.nome + ' (' + s.minutos + ' min)').join(', ') + '. Confira a duração do serviço ou o horário de trabalho.') : null,
          work.length > 1 || lunch.length > 1 ? el('p', {}, 'Há vários períodos salvos. Ao salvar, eles serão substituídos pelo horário de trabalho e almoço abaixo.') : null,
          pauses.length ? el('p', {}, 'Outras pausas já cadastradas: ' + pauses.map(range).join(', ') + '. Elas continuam bloqueando a agenda.') : null,
          form('Salvar horários', [field('Trabalha neste dia', working),
            el('h3', {}, 'Horário de trabalho'), field('Começa às', start), field('Termina às', end),
            field('Tem horário de almoço', hasLunch), field('Almoço começa às', lunchStart), field('Almoço termina às', lunchEnd),
            summary, copy,
            el('p', {}, 'Desmarque Trabalha neste dia para encerrar o atendimento semanal deste dia. Reservas existentes serão mantidas.'),
          ], data => save(person.id, scheduleValues(data, day))));
      }))) : el('p', {}, 'Cadastre um profissional para configurar os horários.'));
}

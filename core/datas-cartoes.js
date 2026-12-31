import { el, button, dateKey } from './ui.js';
import { dayLabel, dayCardContent } from './agendamento-guiado.js?v=20261229-cartoes';

const shift = (key, days) => {
  const value = new Date(key+'T12:00:00Z');
  value.setUTCDate(value.getUTCDate()+days);
  return value.toISOString().slice(0,10);
};
export function dateCards(control) {
  const minimum = control.min || dateKey(new Date());
  let first = control.value && control.value>=minimum ? control.value : minimum;
  const grid = el('div',{class:'datas-visuais business-rental-days',role:'group','aria-label':'Datas de retirada'});
  const label = el('span',{role:'status',class:'business-date-range'});
  const prev = button('← Anteriores',()=>{first=shift(first,-7);if(first<minimum)first=minimum;paint();},'secundario');
  const next = button('Próximas →',()=>{first=shift(first,7);paint();},'secundario');
  function paint() {
    const last=shift(first,6);
    label.textContent=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(first+'T12:00:00Z'));
    prev.disabled=first<=minimum;
    grid.replaceChildren(...Array.from({length:7},(_,offset)=>{
      const key=shift(first,offset);
      return el('button',{type:'button',class:'escolha dia-visual'+(control.value===key?' ativo':''),
        'aria-label':dayLabel(key),'aria-pressed':control.value===key?'true':'false',
        onclick:()=>{control.value=key;control.dispatchEvent(new Event('change',{bubbles:true}));}},
        ...dayCardContent(key));
    }));
  }
  control.addEventListener('change',()=>{
    if(control.value && (control.value<first || control.value>shift(first,6)))first=control.value>=minimum?control.value:minimum;
    paint();
  });
  paint();
  return el('div',{class:'business-date-picker'},label,grid,
    el('div',{class:'business-date-navigation'},prev,next),
    el('small',{},'Ou escolha outra data no calendário abaixo.'));
}


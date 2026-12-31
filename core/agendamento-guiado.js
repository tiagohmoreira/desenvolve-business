import { el, time } from './ui.js';

export function dayLabel(key) {
  const date = new Date(key+'T12:00:00-03:00');
  const weekday = new Intl.DateTimeFormat('pt-BR',{weekday:'long',timeZone:'America/Sao_Paulo'}).format(date).replace('-feira','');
  const month = new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'America/Sao_Paulo'}).format(date);
  const upper = text => text[0].toLocaleUpperCase('pt-BR')+text.slice(1);
  return upper(weekday)+', '+Number(key.slice(8))+' de '+upper(month);
}

export function dayCardContent(key) {
  const date = new Date(key+'T12:00:00-03:00');
  const weekday = new Intl.DateTimeFormat('pt-BR',{weekday:'long',timeZone:'America/Sao_Paulo'}).format(date).replace('-feira','');
  const month = new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'America/Sao_Paulo'}).format(date);
  const upper = value => value[0].toLocaleUpperCase('pt-BR')+value.slice(1);
  return [el('small',{class:'business-day-week'},upper(weekday)),el('strong',{class:'business-day-number'},String(Number(key.slice(8)))),el('small',{class:'business-day-month'},upper(month))];
}

export function guidedBooking(form, {service, person, day, slot, slots, availability}) {
  const controls = [service, person, day, slot];
  const headings = Array.from(form.children).filter(node => node.tagName === 'H3');
  const submit = form.querySelector('button[type=submit]');
  const sections = headings.map((heading, index) => {
    const body = el('div',{class:'business-step-content'});
    let next = heading.nextSibling;
    while (next && next !== headings[index+1] && next !== submit) {
      const item = next; next = next.nextSibling; body.append(item);
    }
    const title = ['Serviço','Profissional','Dia','Horário','Seus dados e pagamento'][index];
    const summary = el('span',{class:'business-step-summary'});
    const check = el('span',{class:'business-step-check','aria-hidden':'true'},'✓');
    const edit = el('button',{type:'button',class:'secundario business-step-edit',onclick:()=>show(index,true)},'Alterar');
    const node = el('div',{class:'business-step',hidden:index>0},el('div',{class:'business-step-heading'},check,el('h3',{},(index+1)+'. '+title),summary,edit),body);
    heading.replaceWith(node);
    return {node,body,summary,check,edit};
  });
  const periods = [['Manhã',0,12],['Tarde',12,18],['Noite',18,24]];
  const periodButtons = el('div',{class:'business-periods',role:'group','aria-label':'Escolha o período'});
  sections[3].body.prepend(el('p',{},'Escolha o período para ver os horários disponíveis.'),periodButtons);
  const status = el('p',{class:'business-step-status',role:'status','aria-live':'polite'});
  form.prepend(status);
  let period = '', current = 0, focusTimer;
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(index, focus=false) {
    current=index;
    sections.forEach((step,i)=>{
      step.body.hidden = i!==index;
      step.edit.hidden = i===index || i===4 || !controls[i]?.value;
    });
    submit.hidden=index!==4;
    if(focus) {
      clearTimeout(focusTimer);
      focusTimer=setTimeout(()=>{
        const target=sections[index].node;
        target.scrollIntoView({behavior:reduceMotion()?'auto':'smooth',block:'start'});
        const heading=target.querySelector('h3');heading.tabIndex=-1;heading.focus({preventScroll:true});
      },reduceMotion()?0:250);
    }
  }
  function sync() {
    const labels = [service.selectedOptions[0]?.textContent,person.selectedOptions[0]?.textContent,day.value?dayLabel(day.value):'',slot.value?time(slot.value):''];
    for(let i=0;i<4;i++) {
      const done=Boolean(controls[i].value);
      sections[i].node.classList.toggle('business-step-done',done);
      sections[i].summary.textContent=done?labels[i]:'';
      sections[i].node.hidden=i>0&&!controls.slice(0,i).every(control=>control.value);
    }
    sections[4].node.hidden=!slot.value;
    submit.disabled=!slot.value;
    if(!slot.value&&current===4)show(3);
    if(sections[current].node.hidden)show(controls.findIndex(control=>!control.value));
  }
  function renderTimes() {
    const options=Array.from(slot.options).filter(option=>option.value);
    periodButtons.replaceChildren(...periods.map(([label,min,max])=>{
      const available=options.some(option=>{const hour=Number(time(option.value).split(':')[0]);return hour>=min&&hour<max;});
      return el('button',{type:'button',class:'escolha',disabled:!available,'aria-pressed':String(period===label),onclick:()=>{
        if(period!==label) {period=label;slot.value='';}
        renderTimes();sync();
      }},label,available?'':' · sem horários');
    }));
    slots.replaceChildren();
    const selected=periods.find(([label])=>label===period);
    if(selected) {
      const [,min,max]=selected;
      const matches=options.filter(option=>{const hour=Number(time(option.value).split(':')[0]);return hour>=min&&hour<max;});
      if(!matches.length)slots.append(el('p',{},'Sem horários neste período. Escolha outro período ou dia.'));
      slots.append(...matches.map(option=>el('button',{type:'button',class:'escolha business-time','aria-pressed':String(slot.value===option.value),onclick:()=>{
        slot.value=option.value;slot.dispatchEvent(new Event('change'));
      }},option.textContent)));
    }
    sync();
  }
  controls.forEach((control,index)=>control.addEventListener('change',()=>{
    if(index<3) {
      controls.slice(index+1).forEach(next=>{next.value='';});period='';
    }
    const step=sections[index];
    step.check.classList.remove('business-check-play');
    if(control.value) {
      void step.check.offsetWidth;
      step.check.classList.add('business-check-play');
      status.textContent=['Serviço','Profissional','Dia','Horário'][index]+' selecionado.';
    }
    sync();renderTimes();
    if(control.value)show(index+1,true);
  }));
  show(0);sync();renderTimes();
  return {sync,renderTimes};
}


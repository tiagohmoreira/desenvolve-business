import {db} from '../core/supabase.js?v=melhorias-20261206';
import {access} from './acesso.js?v=20270102-status';
import {app,el,section,button,field,input,notify,run,dateTime} from '../core/ui.js';
import {days,illustrations,elapsed,clock} from './modelo.js';
let ticker,generation=0;const wanted=new URLSearchParams(location.search).get('academia');
async function render(){
 const version=++generation;clearInterval(ticker);const students=await db.rpc('fitness_aluno');
 if(version!==generation)return;
 const list=students.filter(x=>!wanted||x.slug===wanted);
 app.querySelector('#fitness-student')?.remove();const root=el('div',{id:'fitness-student',class:'hero'});app.append(root);
 root.append(el('h1',{},'Fitness · Meus treinos'));
 if(!list.length)root.append(section('Seu acesso',el('p',{},'Acesso aos treinos indisponível para esta conta. Fale com seu profissional para conferir sua liberação. Confira também se você entrou com o e-mail cadastrado por ele.')));
 const timers=[];
 for(const student of list){
  const open=student.sessoes.find(x=>x.status!=='concluido');
  root.append(section(student.empresa,el('p',{},student.nome)));
  const week=el('div',{class:'fitness-week'});
  for(const dia of [1,2,3,4,5,6,0]){
   const t=student.treinos.find(x=>x.dia===dia);const available=t?.exercicios.length;
   week.append(el('div',{class:'fitness-day'},el('h3',{},days[dia]),el('p',{},t?.grupo||'Descanso'),el('small',{},available?available+' exercícios':'Sem exercícios programados'),
    available?button(open?(open.dia===dia?'Treino em andamento':'Conclua o treino em andamento'):'Iniciar treino',()=>run(async()=>{await db.rpc('fitness_sessao',{p_aluno:student.id,p_acao:'iniciar',p_dia:dia});await render();}),open?'secundario':undefined):null));
  }
  root.append(section('Minha semana',week));
  if(open){
   let current=open;const completed=new Set(open.concluidos);const loads={...open.cargas};let queue=Promise.resolve();
   const timer=el('strong',{class:'fitness-clock','aria-label':'Tempo total de treino'},clock(elapsed(current)));
   timers.push(()=>{timer.textContent=clock(elapsed(current));});
   const status=el('p',{role:'status'},current.status==='pausado'?'Treino pausado':'Treino em andamento');
   const actions=el('div',{class:'linha'});
   const persist=(action)=>{
    const done=[...completed],cargas={...loads};
    const request=queue.then(()=>db.rpc('fitness_sessao',{p_aluno:student.id,p_sessao:current.id,p_acao:action,p_concluidos:done,p_cargas:cargas}));
    queue=request.then(s=>{current=s;status.textContent='Progresso salvo.';},()=>{status.textContent='Não foi possível salvar. Tente novamente.';});
    return request;
   };
   const action=(name,verb)=>button(name,()=>run(async()=>{for(const b of actions.querySelectorAll('button'))b.disabled=true;try{await persist(verb);await render();}finally{for(const b of actions.querySelectorAll('button'))b.disabled=false;}}),'secundario');
   actions.append(action(current.status==='pausado'?'Continuar':'Pausar',current.status==='pausado'?'continuar':'pausar'),action('Salvar progresso','salvar'),action('Finalizar treino','finalizar'));
   const exercises=el('div',{class:'fitness-exercises'});
   current.treino.exercicios.forEach((x,i)=>{
    const check=input('feito-'+i,{type:'checkbox',checked:completed.has(i)});
    const load=input('carga-'+i,{value:loads[i]||'',maxlength:40,placeholder:'Ex.: 10 kg',autocomplete:'off'});
    check.onchange=()=>{if(check.checked)completed.add(i);else completed.delete(i);run(()=>persist('salvar'));};
    load.onchange=()=>{loads[i]=load.value.trim();run(()=>persist('salvar'));};
    exercises.append(el('article',{class:'fitness-exercise'},el('img',{src:'exercicios/'+x.imagem+'.svg',alt:'Ilustração: '+illustrations[x.imagem],loading:'lazy'}),
     el('div',{},el('h3',{},x.nome),el('p',{},x.series+' séries · '+x.repeticoes+' · descanso '+x.descanso+' s'),
      x.observacao?el('p',{},x.observacao):null,field('Carga utilizada',load),field('Exercício concluído',check))));
   });
   root.append(section(days[current.dia]+' · '+current.treino.grupo,timer,status,actions,exercises));
  }
  root.append(section('Minhas aulas',...(student.aulas||[]).map(a=>el('p',{},dateTime(a.inicio)+' · '+a.minutos+' min · '+a.status)),student.renova_em?el('p',{},'Renovação: '+student.renova_em.split('-').reverse().join('/')):null));
  const history=student.sessoes.filter(x=>x.status==='concluido');
  root.append(section('Meu histórico',history.length?null:el('p',{},'Nenhum treino finalizado.'),...history.map(s=>el('details',{},el('summary',{},dateTime(s.iniciado_em)+' · '+days[s.dia]+' · '+clock(s.segundos)),el('p',{},s.concluidos.length+' exercícios concluídos'),...s.treino.exercicios.map((x,i)=>el('p',{},(s.concluidos.includes(i)?'✓ ':'○ ')+x.nome+(s.cargas[i]?' · '+s.cargas[i]:'')))))));
 }
 ticker=setInterval(()=>timers.forEach(t=>t()),1000);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)run(render);});
access('Fitness · Área do aluno',render,true);

import {el,button,dateKey} from '../core/ui.js';
import {days,clock} from './modelo.js';
function drawing(rest){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 120 90',fill:'none','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);
 const path=document.createElementNS(svg.namespaceURI,'path');
 path.setAttribute('d',rest?'M77 15a30 30 0 1 0 18 49A31 31 0 0 1 77 15ZM25 19v10m-5-5h10M99 13v12m-6-6h12':'M26 28v34M36 19v52M84 19v52M94 28v34M36 45h48M20 34v22m80-22v22');
 path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','5');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);return svg;
}
export function trainingCards(student,onStart){
 const current=student.sessoes.find(s=>s.status!=='concluido');
 const today=dateKey(new Date()),monday=new Date(today+'T12:00:00Z');monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 const first=monday.toISOString().slice(0,10);
 const week=el('div',{class:'fitness-week fitness-student-week'});
 for(const dia of [1,2,3,4,5,6,0]){
  const plan=student.treinos.find(x=>x.dia===dia),count=plan?.exercicios.length||0;
  const resting=!count&&plan?.grupo?.trim().toLocaleLowerCase('pt-BR')==='descanso';
  const active=current?.dia===dia;
  const completed=student.sessoes.find(s=>s.dia===dia&&s.status==='concluido'&&dateKey(new Date(s.iniciado_em))>=first);
  const done=!!completed;
  const status=active?(current.status==='pausado'?'Pausado':'Em andamento'):done?'Concluído nesta semana':count?'Treino disponível':resting?'Descanso':'Aguardando treino';
  const action=count?button(current?(active?(current.status==='pausado'?'Abrir treino pausado':'Abrir treino em andamento'):'Ir ao treino em andamento'):done?'Treinar novamente':'Iniciar treino',()=>onStart(current?current.dia:dia),'fitness-start-training'):null;
  const card=el('article',{class:'fitness-day fitness-training-card '+(active?'em-andamento':done?'concluido':count?'disponivel':'sem-treino')},
   el('div',{class:'fitness-card-top'},el('span',{class:'fitness-card-weekday'},days[dia]),el('span',{class:'fitness-card-badge'},done&&!active?el('span',{class:'fitness-done-check','aria-label':'Treino concluído'},'✓'):null,status)),
   el('div',{class:'fitness-card-art'},drawing(resting)),
   el('h3',{},count?plan.grupo:resting?'Recuperar também faz parte':plan?.grupo||'Seu próximo treino'),
   el('p',{class:'fitness-card-description'},count?'Exercícios e orientações do seu profissional.':resting?'Dia reservado para descanso.':'O profissional ainda precisa cadastrar os exercícios deste dia.'),
   el('div',{class:'fitness-card-bottom'},done&&!active?el('span',{class:'fitness-done-duration'},'Tempo registrado · '+clock(completed.segundos)):null,el('span',{},count?count+(count===1?' exercício':' exercícios'):resting?'Dia livre':'Sem exercícios programados'),action));
  week.append(card);
 }
 return week;
}


export function studentIdentity(student){
 return el('section',{class:'fitness-student-identity'},el('small',{},'ÁREA DO ALUNO'),el('h1',{},student.nome),el('p',{},'Profissional: ',el('strong',{},student.empresa)));
}

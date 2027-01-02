import {db} from '../core/supabase.js?v=melhorias-20261206';
import {access} from './acesso.js';
import {app,el,section,form,field,input,select,button,notify,run,whatsapp,dateKey,dateTime} from '../core/ui.js';
import {companyHeader,logoPreview} from '../core/identidade.js?v=20270102-fitness';
import {planHeader,plans} from '../core/planos.js?v=20261212-beneficios';
import {days,illustrations,validateExercise,clock,elapsed} from './modelo.js';
let selected;
const controls = row=>[
 field('Nome do aluno',input('nome',{required:true,maxlength:150,minlength:2,value:row?.nome||''})),
 field('E-mail usado no acesso do aluno',input('email',{type:'email',required:true,maxlength:254,value:row?.email||'',autocomplete:'email'})),
 field('WhatsApp com DDI e DDD',input('telefone',{type:'tel',value:row?.telefone||'',pattern:'[1-9][0-9]{9,14}',placeholder:'5514999999999'})),
 field('Aulas contratadas',input('aulas_contratadas',{type:'number',min:0,max:10000,value:row?.aulas_contratadas||0,required:true})),
 field('Data de renovação',input('renova_em',{type:'date',value:row?.renova_em||''})),
 field('Aluno ativo',input('ativo',{type:'checkbox',checked:row?.ativo??true}))];
const values=data=>({nome:data.nome.trim(),email:data.email.trim().toLowerCase(),telefone:data.telefone.replace(/\D/g,''),aulas_contratadas:Number(data.aulas_contratadas),renova_em:data.renova_em||null,ativo:!!data.ativo});
async function render(){
 const companies=await db.list('empresas',{segmento:'eq.fitness',order:'nome'});
 const company=companies.find(x=>x.id===selected)||companies[0];selected=company?.id;
 const root=el('div',{id:'fitness-panel',class:'hero painel-profissional'});app.querySelector('#fitness-panel')?.remove();app.append(root);
 if(company){
  const tenant={empresa_id:'eq.'+company.id};
  const [profiles,subs,students]=await Promise.all([db.list('fitness_perfis',tenant),db.list('fitness_assinaturas',tenant),db.list('fitness_alunos',{...tenant,order:'nome'})]);
  const profile=profiles[0],subscription=subs[0];
  companyHeader('fitness',company,db.media(profile.logo),true);
  const active=subscription.ativa&&(!subscription.vence_em||subscription.vence_em>=dateKey(new Date()));
  root.append(planHeader(company,subscription,active,null));
  root.append(el('section',{id:'planos'},el('h2',{},'Planos e assinatura'),el('p',{},'A administração gerencia a ativação, o plano e o vencimento na central.'),...plans.map(p=>el('p',{},p.name+' · R$ '+p.price.toFixed(2).replace('.',',')+'/mês'))));
  if(companies.length>1){const chooser=select('empresa',companies.map(x=>[x.id,x.nome]),company.id);chooser.onchange=()=>{selected=chooser.value;run(render)};root.append(field('Empresa',chooser));}
  const studentLink=new URL('index.html',location.href);studentLink.searchParams.set('academia',profile.slug);
  root.append(section('Área do aluno',el('a',{href:studentLink.href,target:'_blank',rel:'noopener'},'Abrir área do aluno'),
   el('p',{},'Cadastre o e-mail do aluno. Ele cria sua conta com esse mesmo e-mail e confirma o cadastro. O convite pelo WhatsApp é enviado por você.'),
   !active?el('p',{},'A administração precisa ativar a assinatura para liberar os treinos aos alunos.'):null));
  const media=input('logo',{type:'file',accept:'image/jpeg,image/png,image/webp,image/avif'});
  const brand=el('details',{id:'identidade'},el('summary',{},'Identidade da empresa'),form('Salvar identidade',[
   field('WhatsApp',input('whatsapp',{value:profile.whatsapp,maxlength:20})),field('Endereço',input('endereco',{value:profile.endereco,maxlength:500})),field('Logomarca (até 3 MB)',media),field('Remover logomarca',input('remover_logo',{type:'checkbox'}))
  ],async data=>{const logo=media.files[0]?await db.upload(company.id,media.files[0]):data.remover_logo?null:profile.logo;await db.mutate('fitness_perfis','PATCH',tenant,{whatsapp:data.whatsapp.replace(/\D/g,''),endereco:data.endereco.trim(),logo});await render();notify('Identidade salva.')}));
  root.append(brand);logoPreview(media,db.media(profile.logo),'fitness',company.nome);
  root.append(section('Acompanhamento',el('p',{},'Alunos ativos: '+students.filter(x=>x.ativo).length),...students.filter(x=>x.renova_em&&x.renova_em<=dateKey(new Date(Date.now()+7*86400000))).map(x=>el('p',{},x.nome+' · renovação '+x.renova_em.split('-').reverse().join('/')))));
  root.append(section('Cadastrar aluno',form('Cadastrar aluno',controls(),async data=>{await db.mutate('fitness_alunos','POST',{}, {...values(data),empresa_id:company.id});await render();notify('Aluno cadastrado.')})));
  for(const student of students){
   const [plans,sessions,lessons]=await Promise.all([db.list('fitness_treinos',{aluno_id:'eq.'+student.id,order:'dia'}),db.list('fitness_sessoes',{aluno_id:'eq.'+student.id,order:'iniciado_em.desc',limit:60}),db.list('fitness_aulas',{aluno_id:'eq.'+student.id,order:'inicio.desc'})]);
   const done=sessions.filter(x=>x.status==='concluido');
   const panel=el('details',{},el('summary',{},student.nome+(student.ativo?'':' · Inativo')),
    el('p',{},student.aulas_contratadas+' aulas contratadas · '+lessons.filter(x=>x.status==='realizada').length+' realizadas · '+done.length+' treinos concluídos nos últimos 60 registros'),
    student.renova_em?el('p',{},'Renovação: '+student.renova_em.split('-').reverse().join('/')):null,
    whatsapp(student.telefone,'Olá, '+student.nome+'! Acesse seus treinos: '+studentLink.href+' . Entre ou crie sua conta usando '+student.email+'.','Enviar convite pelo WhatsApp'),
    form('Salvar cadastro',controls(student),async data=>{await db.mutate('fitness_alunos','PATCH',{id:'eq.'+student.id},values(data));await render();notify('Cadastro salvo.')}));
   const week=el('div',{class:'fitness-week'});
   for(const dia of [1,2,3,4,5,6,0]){
    const plan=plans.find(x=>x.dia===dia);const card=el('details',{class:'fitness-day'},el('summary',{},days[dia]+' · '+(plan?.grupo||'Descanso / sem treino')));
    const rows=el('div'), group=input('grupo',{value:plan?.grupo||'',required:true,maxlength:120,minlength:2});let exercises=[...(plan?.exercicios||[])];
    const paint=()=>rows.replaceChildren(...exercises.map((x,i)=>el('div',{class:'fitness-exercise-row'},el('img',{src:'exercicios/'+x.imagem+'.svg',alt:illustrations[x.imagem],loading:'lazy'}),el('p',{},x.nome+' · '+x.series+' séries · '+x.repeticoes+' · descanso '+x.descanso+' s'),button('Remover',()=>{exercises.splice(i,1);paint()},'secundario'))));paint();
    const editor=form('Adicionar exercício',[
     field('Nome do exercício',input('nome',{required:true,minlength:2,maxlength:120})),field('Ilustração de referência',select('imagem',Object.entries(illustrations))),
     field('Séries',input('series',{type:'number',min:1,max:99,value:3,required:true})),field('Repetições ou duração',input('repeticoes',{required:true,maxlength:40,placeholder:'Ex.: 12 ou 30 segundos'})),
     field('Descanso (segundos)',input('descanso',{type:'number',min:0,max:9999,value:60,required:true})),field('Orientações do profissional',input('observacao',{maxlength:500}))
    ],async(data,node)=>{if(exercises.length>=40)throw Error('Limite de 40 exercícios por dia.');exercises.push(validateExercise(data));paint();node.reset();notify('Exercício adicionado. Clique em Salvar treino para gravar o dia.');});
    card.append(field('Grupo / nome do treino',group),rows,editor,button('Salvar treino',()=>run(async()=>{if(!group.reportValidity())return;const body={aluno_id:student.id,dia,grupo:group.value.trim(),exercicios:exercises};await db.mutate('fitness_treinos',plan?'PATCH':'POST',plan?{id:'eq.'+plan.id}:{},body);notify('Treino de '+days[dia]+' salvo.');await render();})),el('small',{},'Para deixar como descanso, salve o dia sem exercícios. As ilustrações ajudam a identificar o movimento; as orientações são definidas pelo profissional.'));
    week.append(card);
   }
   panel.append(section('Agenda de aulas',form('Agendar aula',[
    field('Dia da aula',input('dia',{type:'date',required:true})),field('Horário de Brasília',input('horario',{type:'time',required:true})),field('Duração em minutos',input('minutos',{type:'number',min:5,max:480,value:60,required:true}))
   ],async data=>{await db.mutate('fitness_aulas','POST',{}, {aluno_id:student.id,inicio:data.dia+'T'+data.horario+':00-03:00',minutos:Number(data.minutos)});await render();notify('Aula agendada.');}),
   ...lessons.map(l=>el('div',{class:'linha'},el('p',{},dateTime(l.inicio)+' · '+l.minutos+' min · '+l.status),...['realizada','cancelada','agendada'].filter(st=>st!==l.status).map(st=>button('Marcar '+st,()=>run(async()=>{await db.mutate('fitness_aulas','PATCH',{id:'eq.'+l.id},{status:st});await render();}),'secundario'))))));
   panel.append(section('Semana de treinos',week),section('Histórico',...sessions.map(s=>el('p',{},dateTime(s.iniciado_em)+' · '+days[s.dia]+' · '+s.status+' · '+clock(elapsed(s))+' · '+s.concluidos.length+' exercícios concluídos'))));root.append(panel);
  }
 }
 root.append(el('details',{open:!company},el('summary',{},'Cadastrar personal ou academia'),form('Cadastrar empresa Fitness',[
  field('Nome',input('nome',{required:true,minlength:2,maxlength:150})),field('Endereço da área do aluno',input('slug',{required:true,minlength:3,maxlength:60,pattern:'[a-z0-9]+(-[a-z0-9]+)*',placeholder:'minha-academia'}))
 ],async data=>{selected=await db.rpc('fitness_cadastrar',{p_nome:data.nome,p_slug:data.slug});await render();notify('Empresa cadastrada. A assinatura pode ser ativada na central.')})));
}
access('Fitness · Profissional',render,true);

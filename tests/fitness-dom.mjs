import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(process.env.BUSINESS_TEST_REQUIRE||import.meta.url);
const {JSDOM}=require('jsdom');
import assert from 'node:assert/strict';
const mode=process.argv[2]||'owner';const blocked=process.env.FITNESS_TEST_BLOCKED==='1';
const dom=new JSDOM('<body><header></header><p id="mensagem"></p><main></main></body>',{url:'https://example.test/fitness/'+(mode==='owner'?'painel':'index')+'.html'});
for(const k of ['document','location','history','sessionStorage','Event','FormData','FileReader'])globalThis[k]=dom.window[k];
const user={id:'user',email:mode==='owner'?'owner@example.invalid':'student@example.invalid'};
sessionStorage.setItem('desenvolve-business-barbearia',JSON.stringify({access_token:'test',expires_at:9999999999,user}));
const student={id:'student',nome:'Aluno teste',email:'student@example.invalid',empresa_id:'company',telefone:'5514999999999',aulas_contratadas:10,ativo:true};
const plan={id:'plan',aluno_id:'student',dia:1,grupo:'Grupo de teste',exercicios:[{nome:'Exercício exemplo',series:'3',repeticoes:'12',descanso:'60',imagem:'agachamento'}]};
const session={iniciado_em:new Date().toISOString(),id:'session',aluno_id:'student',dia:1,treino:plan,status:'treinando',segundos:100,retomado_em:new Date().toISOString(),concluidos:[],cargas:{}};
dom.window.HTMLElement.prototype.scrollIntoView=function(){};
globalThis.setInterval=()=>1;globalThis.clearInterval=()=>{};
globalThis.fetch=async(url,options={})=>{
 let data=[];const path=new URL(url).pathname;
 if(path.endsWith('/empresas'))data=[{id:'company',nome:'Academia teste'}];
 if(path.endsWith('/fitness_perfis'))data=[{empresa_id:'company',slug:'teste',whatsapp:'',endereco:''}];
 if(path.endsWith('/fitness_assinaturas'))data=[{empresa_id:'company',plano:'essencial',ativa:!blocked}];
 if(path.endsWith('/fitness_alunos'))data=[student];
 if(path.endsWith('/fitness_treinos')){if(options.method==='PATCH')Object.assign(plan,JSON.parse(options.body));data=[plan];}
 if(path.endsWith('/fitness_sessoes'))data=[session];
 if(path.endsWith('/rpc/fitness_aluno'))data=blocked?[]:[{...student,empresa:'Academia teste',slug:'teste',treinos:[plan],sessoes:[session]}];
 if(path.endsWith('/rpc/fitness_sessao')){const body=JSON.parse(options.body);if(body.p_acao==='pausar')session.status='pausado';if(body.p_acao==='continuar')session.status='treinando';if(body.p_acao==='finalizar')session.status='concluido';data=session;}
 return {ok:true,text:async()=>JSON.stringify(data)};
};
await import(new URL('../fitness/'+(mode==='owner'?'painel':'aluno')+'.js',import.meta.url));
await new Promise(r=>setTimeout(r,60));
assert(!document.querySelector('#mensagem').textContent,document.querySelector('#mensagem').textContent);
if(!(blocked&&mode==='student'))assert(document.body.textContent.includes('Academia teste'));
assert.equal(document.querySelectorAll(mode==='owner'?'.fitness-day-button':'.fitness-day').length,blocked&&mode==='student'?0:7);
if(mode==='owner'){
 assert.equal([...document.querySelectorAll('form')].filter(f=>f.querySelector('button[type=submit]')?.textContent==='Adicionar à lista de exercícios').length,7);
 if(blocked){assert(!document.querySelector('a[href*="wa.me"]'));assert(document.body.textContent.includes('depende da ativação pela Desenvolve'));assert(document.body.textContent.includes('Cadastro do aluno: ativo'));}else assert(document.querySelector('a[href*="wa.me"]'));
 assert(document.querySelector('#planos'));
 const views=()=>[...document.querySelectorAll('.fitness-day-editor')];
 const active=()=>views().filter(v=>!v.hidden);
 const choose=name=>[...document.querySelectorAll('.fitness-day-button')].find(b=>b.querySelector('strong').textContent===name).click();
 assert.equal(active().length,1);assert(active()[0].getAttribute('aria-label').endsWith('Segunda'));assert.equal(document.querySelector('.fitness-day-button').dataset.state,'disponivel');
 choose('Terça');const tuesday=active()[0];assert(tuesday.getAttribute('aria-label').endsWith('Terça'));
 tuesday.querySelector('input[name=grupo]').value='Treino B';tuesday.querySelector('input[name=grupo]').dispatchEvent(new Event('input',{bubbles:true}));
 const editor=tuesday.querySelector('form');editor.elements.nome.value='Remada';editor.elements.repeticoes.value='12';editor.elements.imagem.value='remada';editor.elements.imagem.dispatchEvent(new Event('change'));
 assert(tuesday.querySelector('.fitness-illustration-preview').dataset.exercise==='remada');
 editor.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,20));
 assert.equal(tuesday.querySelectorAll('.fitness-exercise-row').length,1);assert.equal(document.querySelectorAll('.fitness-day-button')[1].dataset.state,'rascunho');assert(document.querySelectorAll('.fitness-day-button')[1].textContent.includes('Alterações não salvas'));
 choose('Segunda');assert.equal(active().length,1);
 [...active()[0].querySelectorAll('button')].find(b=>b.textContent==='Salvar treino de Segunda').click();await new Promise(r=>setTimeout(r,60));
 assert.equal(active().length,1);assert(active()[0].getAttribute('aria-label').endsWith('Segunda'));assert.equal(document.querySelector('.fitness-day-button').dataset.state,'disponivel');
 assert(document.querySelector('.fitness-week-editor').closest('details').open,'Student stays open after saving');
 choose('Terça');assert.equal(active()[0].querySelector('input[name=grupo]').value,'Treino B');assert.equal(active()[0].querySelectorAll('.fitness-exercise-row').length,1,'Other day draft preserved after save');
 choose('Segunda');const direct=active()[0].querySelector('form');direct.elements.nome.value='Rosca direta';direct.elements.repeticoes.value='12';direct.elements.imagem.value='rosca';[...active()[0].querySelectorAll('button')].find(b=>b.textContent==='Salvar treino de Segunda').click();await new Promise(r=>setTimeout(r,60));assert.equal(plan.exercicios.length,2,'Save includes the exercise filled in without requiring Add first');assert.equal(plan.exercicios[1].nome,'Rosca direta');

}else if(blocked){
 assert(document.body.textContent.includes('Fale com seu profissional'));assert(!document.body.textContent.includes('assinatura'));assert(!document.body.textContent.includes('ativação pela Desenvolve'));
}else{
 assert(document.querySelector('.fitness-clock'));assert.equal(document.querySelector('.fitness-student-identity h1').textContent,'Aluno teste');assert(document.querySelector('.fitness-student-identity').textContent.includes('Profissional: Academia teste'));assert(document.querySelector('.fitness-developed').textContent.includes('Sistema desenvolvido pela Desenvolve Business'));
 assert.equal(document.querySelectorAll('.fitness-exercise').length,1);
 assert(document.body.textContent.includes('Finalizar treino'));
 assert(document.body.textContent.includes('Carga utilizada'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Pausar').click();await new Promise(r=>setTimeout(r,40));assert(document.body.textContent.includes('Continuar'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Continuar').click();await new Promise(r=>setTimeout(r,40));assert(document.body.textContent.includes('Pausar'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Finalizar treino').click();await new Promise(r=>setTimeout(r,40));assert(!document.querySelector('.fitness-clock'));assert(document.body.textContent.includes('Meu histórico'));assert(document.querySelector('.fitness-done-check'),'Finalizing adds a check on the day card');
}
if(mode==='owner'){const f=document.querySelector('.fitness-day-editor:not([hidden]) form');f.checkValidity();await new Promise(r=>setTimeout(r,10));assert(f.querySelector('[aria-invalid=true]'));assert(!f.querySelector('.fitness-form-error').hidden);assert(f.querySelector('.fitness-form-error').textContent.includes('Nome do exercício (obrigatório)'));}
console.log('PASS: '+mode+' DOM integration, seven days, private data rendering and expected controls.');

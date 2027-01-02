import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(process.env.BUSINESS_TEST_REQUIRE||import.meta.url);
const {JSDOM}=require('jsdom');
import assert from 'node:assert/strict';
const mode=process.argv[2]||'owner';
const dom=new JSDOM('<body><header></header><p id="mensagem"></p><main></main></body>',{url:'https://example.test/fitness/'+(mode==='owner'?'painel':'index')+'.html'});
for(const k of ['document','location','history','sessionStorage','Event','FormData','FileReader'])globalThis[k]=dom.window[k];
const user={id:'user',email:mode==='owner'?'owner@example.invalid':'student@example.invalid'};
sessionStorage.setItem('desenvolve-business-barbearia',JSON.stringify({access_token:'test',expires_at:9999999999,user}));
const student={id:'student',nome:'Aluno teste',email:'student@example.invalid',empresa_id:'company',telefone:'5514999999999',aulas_contratadas:10,ativo:true};
const plan={id:'plan',aluno_id:'student',dia:1,grupo:'Grupo de teste',exercicios:[{nome:'Exercício exemplo',series:'3',repeticoes:'12',descanso:'60',imagem:'agachamento'}]};
const session={iniciado_em:new Date().toISOString(),id:'session',aluno_id:'student',dia:1,treino:plan,status:'treinando',segundos:100,retomado_em:new Date().toISOString(),concluidos:[],cargas:{}};
globalThis.setInterval=()=>1;globalThis.clearInterval=()=>{};
globalThis.fetch=async(url,options={})=>{
 let data=[];const path=new URL(url).pathname;
 if(path.endsWith('/empresas'))data=[{id:'company',nome:'Academia teste'}];
 if(path.endsWith('/fitness_perfis'))data=[{empresa_id:'company',slug:'teste',whatsapp:'',endereco:''}];
 if(path.endsWith('/fitness_assinaturas'))data=[{empresa_id:'company',plano:'essencial',ativa:true}];
 if(path.endsWith('/fitness_alunos'))data=[student];
 if(path.endsWith('/fitness_treinos'))data=[plan];
 if(path.endsWith('/fitness_sessoes'))data=[session];
 if(path.endsWith('/rpc/fitness_aluno'))data=[{...student,empresa:'Academia teste',slug:'teste',treinos:[plan],sessoes:[session]}];
 if(path.endsWith('/rpc/fitness_sessao')){const body=JSON.parse(options.body);if(body.p_acao==='pausar')session.status='pausado';if(body.p_acao==='continuar')session.status='treinando';if(body.p_acao==='finalizar')session.status='concluido';data=session;}
 return {ok:true,text:async()=>JSON.stringify(data)};
};
await import(new URL('../fitness/'+(mode==='owner'?'painel':'aluno')+'.js',import.meta.url));
await new Promise(r=>setTimeout(r,60));
assert(!document.querySelector('#mensagem').textContent,document.querySelector('#mensagem').textContent);
assert(document.body.textContent.includes('Academia teste'));
assert.equal(document.querySelectorAll('.fitness-day').length,7);
if(mode==='owner'){
 assert.equal([...document.querySelectorAll('form')].filter(f=>f.querySelector('button[type=submit]')?.textContent==='Adicionar exercício').length,7);
 assert(document.querySelector('a[href*="wa.me"]'));
 assert(document.querySelector('#planos'));
}else{
 assert(document.querySelector('.fitness-clock'));
 assert.equal(document.querySelectorAll('.fitness-exercise').length,1);
 assert(document.body.textContent.includes('Finalizar treino'));
 assert(document.body.textContent.includes('Carga utilizada'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Pausar').click();await new Promise(r=>setTimeout(r,40));assert(document.body.textContent.includes('Continuar'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Continuar').click();await new Promise(r=>setTimeout(r,40));assert(document.body.textContent.includes('Pausar'));
 [...document.querySelectorAll('button')].find(b=>b.textContent==='Finalizar treino').click();await new Promise(r=>setTimeout(r,40));assert(!document.querySelector('.fitness-clock'));assert(document.body.textContent.includes('Meu histórico'));
}
console.log('PASS: '+mode+' DOM integration, seven days, private data rendering and expected controls.');

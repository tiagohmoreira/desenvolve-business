import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {JSDOM}=createRequire(process.env.BUSINESS_TEST_REQUIRE||import.meta.url)('jsdom');
const dom=new JSDOM('<body><main></main><p id="mensagem"></p></body>');globalThis.document=dom.window.document;
const {trainingCards,studentIdentity}=await import('../fitness/cartoes.js');
const student={treinos:[{dia:1,grupo:'Peito',exercicios:[]},{dia:2,grupo:'Descanso',exercicios:[]},{dia:3,grupo:'Treino C',exercicios:[{nome:'Exemplo'}]},{dia:4,grupo:'Treino D',exercicios:[{}]}],sessoes:[]};
let selected;const cards=trainingCards(student,day=>selected=day);const rows=[...cards.children];
assert.equal(rows.length,7);assert.equal(rows[0].querySelector('button'),null);assert(rows[0].textContent.includes('Aguardando treino'));assert(rows[0].textContent.includes('Peito'));
assert.equal(rows[1].querySelector('button'),null);assert(rows[1].textContent.includes('Descanso'));
rows[2].querySelector('button').click();assert.equal(selected,3);
assert.equal(cards.querySelectorAll('svg').length,7);
student.sessoes=[{dia:3,status:'pausado'}];const current=trainingCards(student,day=>selected=day);current.children[3].querySelector('button').click();assert.equal(selected,3,'Other day directs to the current workout');assert(current.children[2].textContent.includes('Pausado'));
console.log('PASS: illustrated weekly cards, no start for empty days, explicit rest, start and paused-session navigation.');

const identity=studentIdentity({nome:'Tiago',empresa:'André Personal'});assert.equal(identity.querySelector('h1').textContent,'Tiago');assert.equal(identity.querySelector('p').textContent,'Profissional: André Personal');
student.sessoes=[{dia:3,status:'concluido',iniciado_em:new Date().toISOString(),segundos:3661}];
const finished=trainingCards(student,()=>{});assert.equal(finished.querySelectorAll('.fitness-done-check').length,1);assert(finished.children[2].textContent.includes('01:01:01'));assert(finished.children[2].textContent.includes('Concluído nesta semana'));
student.sessoes[0].iniciado_em=new Date(Date.now()-8*86400000).toISOString();assert.equal(trainingCards(student,()=>{}).querySelectorAll('.fitness-done-check').length,0,'Previous week does not mark the new week as complete');
console.log('PASS: student/professional identity, completion check, duration and weekly reset.');

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { repeatLines } from '../alimentacao/recompra.js';
const products=[{id:'burger',nome:'Burger',tipo:'lanche',tamanho:'',preco:25,adicionais:['extra']}];
const old=[{id:'burger',nome:'Old name',tipo:'lanche',quantidade:2,preco_unitario:10,adicionais:[{id:'extra',nome:'Bacon',preco:1}]}];
const result=repeatLines(old,products,[{id:'extra',nome:'Bacon',preco:5}]);
assert.deepEqual(result,{lines:[{id:'burger',quantidade:2,adicionais:['extra']}],skipped:0});
assert.equal('preco' in result.lines[0],false,'Prices must come from the current menu');
assert.equal(repeatLines(old,products,[]).skipped,1,'Unavailable extra must not silently change the order');
assert.equal(repeatLines([{nome:'Burger',tipo:'lanche',quantidade:1,adicionais:[]}],[...products,{...products[0],id:'duplicate'}],[]).skipped,1,'Ambiguous historical names must not select the wrong product');

class Node {
 constructor(tag,attrs={},...children){this.tag=tag;Object.assign(this,attrs);this.children=[];this.isConnected=true;this.value=attrs.value??'';this.append(...children);}
 append(...children){this.children.push(...children.flat().filter(x=>x!=null));}
 replaceChildren(...children){this.children=[];this.append(...children);}
 get textContent(){return this.children.map(x=>x instanceof Node?x.textContent:String(x)).join(' ');}
 set textContent(value){this.children=[value];}
}
const walk=node=>node instanceof Node?[node,...node.children.flatMap(walk)]:[];
const el=(tag,attrs,...children)=>new Node(tag,attrs,...children);
const ui={el,section:(name,...children)=>el('section',{},el('h2',{},name),...children),
 button:(name,onclick)=>el('button',{onclick},name),field:(name,node)=>el('div',{},el('label',{},name),node),
 input:(name,attrs)=>el('input',{name,...attrs}),form:(name,controls,submit)=>el('form',{submit,title:name},...controls,el('button',{},name)),
 select:(name,options,value)=>el('select',{name,options,value:value??options[0]?.[0]}),
 currency:x=>'R$ '+Number(x).toFixed(2),dateKey:()=> '2026-12-12',dateTime:x=>x,digits:x=>String(x).replace(/\D/g,''),
 notify:()=>{},run:async action=>{await action();return true;},whatsapp:(phone,text,name)=>el('a',{href:'https://wa.me/'+phone},name)};
const callbacks=[];
const context=vm.createContext({console,URL,URLSearchParams,Date,crypto,confirm:()=>true,document:{hidden:false},setInterval:fn=>{callbacks.push(fn);return callbacks.length;},clearInterval:()=>{}});
const uiModule=new vm.SyntheticModule(Object.keys(ui),function(){for(const [key,value] of Object.entries(ui))this.setExport(key,value);},{context});
async function load(file){const mod=new vm.SourceTextModule(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),{context});await mod.link(()=>uiModule);await mod.evaluate();return mod.namespace;}
const {growthPanel}=await load('core/crescimento.js');
const {returnConsent,attendanceConfirmation,waitingList}=await load('core/cliente-retorno.js');
const {plans,planFeatures}=await load('core/planos.js');
assert.deepEqual(Array.from(plans,p=>p.price),[29.9,59.9,99.9]);
for(const segment of ['food','auto','appointments'])assert.equal(Object.keys(planFeatures(segment)).length,3);
let rank=1;const calls=[];
const fixture={config:{retorno_dias:30,fidelidade_ativa:false,fidelidade_meta:10,fidelidade_premio:''},clientes:[],lembretes:[],espera:[],contatos:[],contatos_total:0,espera_total:0,feitos:4,cancelados:1,recebido:100,despesas:15,devolvido:0,comparativo:{atual:4,anteriores:3,inicio_anterior:'2026-11-18',fim_anterior:'2026-11-29'}};
const db={rpc:async(name,args)=>{calls.push([name,args]);if(name==='business_beneficios')return {nivel:rank,profissional:rank>=2,premium:rank>=3};if(name==='business_crescimento')return fixture;if(name==='business_espera_disponivel')return rank>=2;}};
const company={id:'tenant',nome:'Test company'};
const basic=await growthPanel(db,company,'alimentacao','https://test.invalid/menu');
assert(basic.textContent.includes('Requer Profissional ativo'));
assert(!walk(basic).some(n=>n.tag==='form'));
assert.equal(calls.some(([name])=>name==='business_crescimento'),false);
rank=2;await callbacks[0]();
assert(basic.textContent.includes('Salvar regras da fidelidade'));
assert(basic.textContent.includes('Requer Premium ativo'));
assert(basic.textContent.includes('não é lucro contábil'));
rank=3;await callbacks[0]();
assert(basic.textContent.includes('Comparativos · Premium'));
rank=1;await callbacks[0]();
assert(!walk(basic).some(n=>n.tag==='form'),'Downgrade must remove paid controls');
rank=2;
for(const segment of ['clinica','barbearia','automotivo']){
 const panel=await growthPanel(db,company,segment,'https://test.invalid/');
 assert(panel.textContent.includes(segment==='automotivo'?'Interessados · Profissional':'Lista de espera · Profissional'));
}
const consent=returnConsent(db,'clinica','token');
await walk(consent).find(n=>n.tag==='form').submit({aceito:'on'});
assert.equal(JSON.stringify(calls.at(-1)),JSON.stringify(['business_aceitar_retorno',{p_segmento:'clinica',p_codigo:'token',p_aceito:true}]));
const confirm=attendanceConfirmation(db,'barbearia','token');
await walk(confirm).find(n=>n.tag==='button').onclick({currentTarget:{}});
assert.equal(calls.at(-1)[0],'business_confirmar_reserva');
rank=1;assert.equal(await waitingList(db,'clinica','shop',{servicos:[],profissionais:[]}),null);
rank=2;const queue=await waitingList(db,'clinica','shop',{servicos:[{id:'service',nome:'Service'}],profissionais:[{id:'staff',nome:'Staff'}]});
await walk(queue).find(n=>n.tag==='form').submit({cliente:'Customer',telefone:'+55 11 99999-9999',servico:'service',profissional:'staff',dia:'2026-12-15',aceito:'on'});
assert.equal(calls.at(-1)[0],'business_entrar_espera');
assert.equal(calls.at(-1)[1].p_telefone,'5511999999999');
console.log('PASS: current-price repeat drafts, historical ambiguity, tier descriptions, upgrade/downgrade refresh, four panels, consent, presence and waitlist');

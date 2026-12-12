import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { validatePhotos, vehicleData, MAX_PHOTO_BYTES } from '../automotivo/modelo.js';
assert.equal(MAX_PHOTO_BYTES,2000000);
validatePhotos([]);validatePhotos(Array.from({length:4},()=>({type:'image/jpeg',size:2000000})));
assert.throws(()=>validatePhotos([{type:'image/jpeg',size:2000001}]),/2 MB/);
assert.throws(()=>validatePhotos(Array.from({length:5},()=>({type:'image/png',size:100}))),/quatro/);
assert.throws(()=>validatePhotos([{type:'image/heic',size:100}]),/HEIC/);
class Node {
 constructor(tag,attrs={},...children){this.tag=tag;Object.assign(this,attrs);this.children=[];this.listeners={};this.files=[];this.value=attrs.value??'';this.scrollLeft=0;this.clientWidth=300;this.append(...children);}
 append(...children){for(const child of children.flat().filter(x=>x!=null)){this.children.push(child);if(child instanceof Node)child.parent=this;}}
 replaceChildren(...children){this.children=[];this.append(...children);}
 get textContent(){return this.children.map(x=>x instanceof Node?x.textContent:String(x)).join(' ');}
 set textContent(value){this.children=[value];}
 addEventListener(key,fn){this.listeners[key]=fn;}
 querySelector(selector){return walk(this).find(x=>selector.startsWith('#')?x.id===selector.slice(1):x.tag===selector);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
 replaceWith(node){if(this.parent){const p=this.parent,index=p.children.indexOf(this);p.children[index]=node;node.parent=p;}}
 setCustomValidity(value){this.validationMessage=value;}
 setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
 scrollTo({left}){this.scrollLeft=left;this.listeners.scroll?.();}
}
const walk=node=>node instanceof Node?[node,...node.children.flatMap(walk)]:[];
const el=(tag,attrs,...children)=>new Node(tag,attrs,...children);
const input=(name,attrs={})=>el('input',{name,...attrs});
const field=(label,node)=>el('div',{},el('label',{},label),node);
const section=(title,...content)=>el('section',{},el('h2',{},title),...content);
const button=(label,onclick,className)=>el('button',{type:'button',onclick,class:className},label);
const select=(name,options,selected)=>el('select',{name,value:selected??options[0]?.[0]},options.map(([value,label])=>el('option',{value},label)));
const form=(title,controls,submit)=>el('form',{submit},...controls,el('button',{type:'submit'},title));
const row={id:'vehicle-1',empresa_id:'company',marca:'VW',modelo:'Fox',versao:'Comfortline',ano_fabricacao:2014,ano_modelo:2015,km:100000,preco:45000,cambio:'manual',combustivel:'flex',cor:'Preto',completo:true,equipamentos:['ar_condicionado'],descricao:'Bom estado',fotos:['a','b','c','d'],publicado:true,status:'disponivel'};
async function harness(path,search='?loja=teste',settings={}){
 const app=el('main'),car=Object.assign(structuredClone(row),settings.car||{}),shop={nome:'Loja Teste',slug:'teste',locacao_liberada:settings.plan==='profissional',cidade:'Ourinhos/SP',logo:null,whatsapp:'5514999999999',veiculos:[car]};
 const calls={upload:0,mutate:0,rpc:[]};let interval;
 const location={search,href:'https://test.invalid/automotivo/index.html'+search,pathname:'/automotivo/index.html'};
 const context=vm.createContext({URL,URLSearchParams,Intl,Date,console,location,crypto,Uint8Array,AbortController,Blob,navigator:{clipboard:{writeText:async()=>{}}},
 fetch:async url=>({ok:true,json:async()=>String(url).includes('viacep.com.br')?{logradouro:'Rua Teste',bairro:'Centro',localidade:'Ourinhos',uf:'SP'}:JSON.parse(fs.readFileSync(url,'utf8'))}),
 document:{hidden:false,addEventListener:()=>{}},setInterval:fn=>{interval=fn;},setTimeout,clearTimeout,clearInterval:()=>{}});
 const ui={app,el,button,field,form,input,section,select,notify:()=>{},run:async action=>{await action();return true;},digits:x=>String(x).replace(/\D/g,''),dateKey:()=> '2026-12-08',dateTime:x=>x,currency:x=>'R$ '+Number(x).toFixed(2),whatsapp:(phone,text,label)=>el('a',{href:'https://wa.me/'+phone+'?text='+encodeURIComponent(text)},label)};
 const db={instagram:async()=>({configurado:false,conectado:false}),media:path=>'https://img.invalid/'+path,session:{},upload:async()=>{calls.upload++;return 'uploaded';},removeMedia:async()=>{},
 list:async(table)=>({empresas:[{id:'company',nome:'Loja Teste'}],auto_perfis:[{empresa_id:'company',slug:'teste',whatsapp:shop.whatsapp,cidade:shop.cidade,logo:null}],auto_assinaturas:[{empresa_id:'company',plano:settings.plan||'essencial',ativa:true,vence_em:'2027-01-01'}],auto_veiculos:[car],business_upgrade_solicitacoes:[],auto_locacao_propostas:[]})[table],
 mutate:async(table,method,query,body)=>{calls.mutate++;calls.saved={table,body};},rpc:async(name,data)=>{calls.rpc.push([name,data]);if(name==='auto_locacao_solicitar')return {id:'proposal-test',cliente:data.p_cliente,telefone:data.p_telefone,endereco:data.p_endereco,diarias:data.p_diarias,diaria:120,total:120*data.p_diarias,retirada:data.p_retirada,devolucao:'2026-12-15',status:'simulacao',pagamento:'pendente',loja_whatsapp:shop.whatsapp};if(name==='auto_vitrine')return shop;if(name==='business_beneficios')return {nivel:settings.plan==='profissional'?2:1,profissional:settings.plan==='profissional',premium:false};if(name==='business_crescimento')return {config:{retorno_dias:30},clientes:[],lembretes:[],espera:[],contatos:[],contatos_total:0,feitos:0,cancelados:0,recebido:0,devolvido:0,despesas:0};if(name==='auto_vendido')car.status=data.p_vendido?'vendido':'disponivel';},};
 const modules=new Map();
 async function load(path){
  path=path.split('?')[0];if(modules.has(path))return modules.get(path);
  const exports=path==='core/ui.js'?ui:path==='automotivo/supabase.js'?{db}:path==='automotivo/acesso.js'?{access:(_title,render)=>render()}:null;
  const mod=exports?new vm.SyntheticModule(Object.keys(exports),function(){for(const [key,value] of Object.entries(exports))this.setExport(key,value);},{context,identifier:path}):
   new vm.SourceTextModule(fs.readFileSync(new URL('../'+path,import.meta.url),'utf8'),{context,identifier:path,initializeImportMeta(meta){meta.url=new URL('../'+path,import.meta.url).href;}});
  modules.set(path,mod);await mod.link((spec,parent)=>load(new URL(spec,'https://local/'+parent.identifier).pathname.slice(1)));return mod;
 }
 const root=await load(path);await root.evaluate();await new Promise(resolve=>setImmediate(resolve));
 return {app,car,shop,calls,modules,find:name=>walk(app).find(n=>n.name===name),nodes:()=>walk(app),click:async label=>{const n=walk(app).find(n=>n.tag==='button'&&n.textContent===label);assert(n,'Missing '+label);await n.onclick({currentTarget:n});},refresh:async()=>{await interval();await new Promise(resolve=>setImmediate(resolve));}};
}
const publicPage=await harness('automotivo/publico.js');
assert(publicPage.app.textContent.includes('Fox'));
const slide=publicPage.nodes().find(n=>n.class==='carrossel-faixa');assert.equal(slide.children.length,4);
await publicPage.click('Próxima');assert.equal(slide.scrollLeft,300);
assert(publicPage.app.textContent.includes('2 / 4'));
await publicPage.click('Anterior');assert.equal(slide.scrollLeft,0);
publicPage.shop.veiculos=[];await publicPage.refresh();assert(!publicPage.app.textContent.includes('Fox'));
const noPhoto=await harness('automotivo/publico.js');noPhoto.car.fotos=[];await noPhoto.refresh();
assert(noPhoto.app.textContent.includes('Foto pendente'));
const detail=await harness('automotivo/publico.js','?loja=teste&veiculo=vehicle-1');assert(detail.app.textContent.includes('Ar-condicionado'));
assert(detail.app.textContent.includes('Informado')||detail.app.textContent.includes('informado'));
const missing=await harness('automotivo/publico.js','?loja=teste&veiculo=vendido');assert(missing.app.textContent.includes('Veículo indisponível'));
const panel=await harness('automotivo/painel.js');assert(panel.app.textContent.includes('Fox'));
await panel.click('Marcar como vendido');assert.equal(panel.car.status,'vendido');
const situation=panel.find('situacao');situation.value='vendido';situation.listeners.change();
assert(panel.app.textContent.includes('Vendido · fora da vitrine'));
await panel.click('Reativar anúncio');assert.equal(panel.car.status,'disponivel');
const create=panel.nodes().find(n=>n.tag==='form'&&walk(n).some(x=>x.name==='marca'));
const brand=walk(create).find(n=>n.name==='marca');brand.value='Volkswagen';brand.listeners.change();
await new Promise(resolve=>setImmediate(resolve));
const model=walk(create).find(n=>n.name==='modelo');model.value='Fox';model.listeners.change();
const variant=walk(create).find(n=>n.name==='versao');variant.value=variant.children[1].value;
const photo=walk(create).find(n=>n.name==='foto_0');photo.files=[{size:2000001,type:'image/jpeg'}];
const data={...row,completo:'on',publicado:'on',equip_ar_condicionado:'on'};
await assert.rejects(()=>create.submit(data),/2 MB/);assert.equal(panel.calls.upload,0);assert.equal(panel.calls.mutate,0);
photo.files=[];await create.submit(data);assert.equal(panel.calls.mutate,1);
assert(vehicleData(data).equipamentos.includes('ar_condicionado'));
console.log('PASS: real modules, 4-photo carousel navigation, placeholder, vehicle details, auto-refresh removal, sold history, reactivation, 2 MB before upload and no-photo creation.');

assert(panel.nodes().some(n=>n.class==='painel-identidade'),'Automotivo must use the shared identity header');
assert(panel.nodes().some(n=>n.class==='assinatura-status ativa'),'Active badge must use the shared component');
assert(panel.nodes().some(n=>n.class==='assinatura-preco'),'Monthly price must use shared component');
assert(panel.nodes().some(n=>n.id==='planos'),'Plans link must have a real target');
const selectorModule=panel.modules.get('automotivo/catalogo.js').namespace;
const selectors=selectorModule.vehicleSelectors(null);
await new Promise(resolve=>setImmediate(resolve));
const controls=selectors.fields.flatMap(walk);
const b=controls.find(n=>n.name==='marca'),m=controls.find(n=>n.name==='modelo'),q=controls.find(n=>n.name==='busca_modelo');
assert(b.children.length>100,'Full brand list must be loaded');
assert(m.disabled,'Choose brand before model');
b.value='Volkswagen';b.listeners.change();await new Promise(resolve=>setImmediate(resolve));
assert(m.children.some(n=>n.value==='Gol'));
assert(m.children.some(n=>n.value==='Golf'));
m.value='Golf';m.listeners.change();const v=controls.find(n=>n.name==='versao');v.value=v.children[1].value;
assert.equal(selectors.values().marca,'Volkswagen');
q.value='golf';q.listeners.input();assert(m.children.slice(1).every(n=>n.value.toLowerCase().includes('golf')));
b.value='Ford';b.listeners.change();
assert.throws(()=>selectors.values(),/Aguarde/,'Saving while brand models load must be blocked');
await new Promise(resolve=>setImmediate(resolve));
assert.equal(m.value,'','Switching brand must clear previous model');
assert(!m.children.some(n=>n.value==='Golf'));
assert.throws(()=>selectors.values(),/Selecione/);
console.log('PASS: shared plan header, active badge, monthly price, plans section, all brands, dependent models, search, clear previous brand and submit guards.');

const rentalPanel=await harness('automotivo/painel.js','?loja=teste',{plan:'profissional',car:{aluguel_ativo:true,diaria:120}});
assert(rentalPanel.app.textContent.includes('Texto-padrão da locação'));
assert(rentalPanel.app.textContent.includes('Propostas de locação'));
assert(rentalPanel.app.textContent.includes('Integração em preparação'));
const rentalPage=await harness('automotivo/publico.js','?loja=teste&veiculo=vehicle-1',{plan:'profissional',car:{aluguel_ativo:true,diaria:120}});
assert(rentalPage.find('cep'),'Rental client form must contain CEP');
rentalPage.find('cep').value='19900000';rentalPage.find('cep').listeners.input();
await new Promise(resolve=>setTimeout(resolve,350));
assert.equal(rentalPage.find('rua').value,'Rua Teste');
assert.equal(rentalPage.find('cidade').value,'Ourinhos');
assert.equal(rentalPage.find('numero').value,'');
rentalPage.find('numero').value='123';
const rentalForm=rentalPage.nodes().find(n=>n.tag==='form'&&walk(n).some(x=>x.name==='cliente'));
await rentalForm.submit({cliente:'Cliente Teste',telefone:'5514999999999',retirada:'2026-12-12',diarias:'3'});
const sent=rentalPage.calls.rpc.find(([name])=>name==='auto_locacao_solicitar')[1];
assert(sent.p_endereco.includes('Rua Teste, 123'));
assert.equal(sent.p_diarias,3);
assert(rentalPage.app.textContent.includes('Simulação enviada à loja'));
assert(rentalPage.app.textContent.includes('Baixar proposta em PDF'));
assert.equal(rentalPage.modules.get('automotivo/locacao.js').namespace.rentalEstimate(120,3),360);
console.log('PASS: rental purpose, professional plan forms, CEP autofill, manual number, address sent to proposal, estimate and PDF action.');

// Whole-reais entry must survive the actual form submit path and database payload.
const amountForm=rentalPanel.nodes().find(n=>n.tag==='form'&&walk(n).some(x=>x.name==='marca'));
const amountNodes=walk(amountForm),priceInput=amountNodes.find(n=>n.name==='preco'),dailyInput=amountNodes.find(n=>n.name==='diaria');
priceInput.value='100000';priceInput.listeners.input();assert.equal(priceInput.value,'100.000');
priceInput.listeners.blur();assert.equal(priceInput.value,'100.000,00');priceInput.listeners.focus();assert.equal(priceInput.value,'100.000');
dailyInput.value='600';dailyInput.listeners.input();assert.equal(dailyInput.value,'600');
let blocked=false;priceInput.listeners.beforeinput({inputType:'insertText',data:'.',preventDefault(){blocked=true;}});assert(blocked);
priceInput.listeners.paste({clipboardData:{getData:()=> 'R$ 100.000,00'},preventDefault(){}});assert.equal(priceInput.value,'100.000');
const amountBrand=amountNodes.find(n=>n.name==='marca'),amountModel=amountNodes.find(n=>n.name==='modelo'),amountVersion=amountNodes.find(n=>n.name==='versao');
amountBrand.value='Volkswagen';amountBrand.listeners.change();await new Promise(resolve=>setImmediate(resolve));
amountModel.value='AMAROK';amountModel.listeners.change();
amountVersion.value=amountVersion.children.find(n=>n.value?.includes('Trendline CD 2.0 TDI 4X4 Dies Aut')).value;
amountNodes.find(n=>n.name==='aluguel_ativo').checked=true;
await amountForm.submit({...data,preco:priceInput.value,diaria:dailyInput.value});
assert.equal(rentalPanel.calls.saved.body.preco,100000);assert.equal(rentalPanel.calls.saved.body.diaria,600);
assert.equal(rentalPanel.calls.saved.body.modelo,'AMAROK');assert.equal(rentalPanel.calls.saved.body.versao,'Trendline CD 2.0 TDI 4X4 Dies Aut');
assert(rentalPanel.nodes().some(n=>n.class==='selo-locacao'&&n.tag==='span'),'Rental badge must not be an interactive button');
const priceBlocks=rentalPanel.nodes().filter(n=>n.class==='precos-veiculo');assert(priceBlocks.some(n=>walk(n).some(x=>x.class?.split(' ').includes('preco-venda'))&&walk(n).some(x=>x.class==='valor-diaria')));
console.log('PASS: whole-reais typing, grouping, focus/blur, punctuation guard, BRL paste, real sale/daily save payload, static rental badge and separate visual prices.');

// Editing previous free-text/full-model records must not discard their version.
const legacySelectors=selectorModule.vehicleSelectors({marca:'Volkswagen',modelo:'AMAROK Trendline CD 2.0 TDI 4X4 Dies Aut',versao:''});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(legacySelectors.values().modelo,'AMAROK');assert.equal(legacySelectors.values().versao,'Trendline CD 2.0 TDI 4X4 Dies Aut');
const unknownSelectors=selectorModule.vehicleSelectors({marca:'VW',modelo:'Fox',versao:'Especial da loja'});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(unknownSelectors.values().modelo,'Fox');assert.equal(unknownSelectors.values().versao,'Especial da loja');
const independent=selectorModule.vehicleSelectors(null);await new Promise(resolve=>setImmediate(resolve));
const allControls=independent.fields.flatMap(walk),br=allControls.find(n=>n.name==='marca'),mo=allControls.find(n=>n.name==='modelo'),ve=allControls.find(n=>n.name==='versao');
br.value='Volkswagen';br.listeners.change();await new Promise(resolve=>setImmediate(resolve));
mo.value='AMAROK';mo.listeners.change();ve.value=ve.children[1].value;assert(independent.values().versao);
mo.value='Golf';mo.listeners.change();assert.equal(ve.value,'');assert.throws(()=>independent.values(),/versão/);
assert(ve.children.slice(1).every(n=>n.value.startsWith('Golf ')));
console.log('PASS: previous full-model edits, unknown legacy versions preserved, changing model clears the old version and only offers matching variants.');

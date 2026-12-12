// Run with: node --experimental-vm-modules tests/alimentacao_sequencia.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
class Node {
  constructor(tag, attrs={}, ...children) { this.tag=tag; Object.assign(this,attrs); this.children=[]; this.listeners={}; this.validity={valid:true}; this.classList={add:()=>{}}; this.append(...children); }
  append(...children) { this.children.push(...children.flat().filter(x=>x!=null)); }
  replaceChildren(...children) { this.children=[]; this.append(...children); }
  get textContent() { return this.children.map(x=>x instanceof Node?x.textContent:String(x)).join(' '); }
  set textContent(value) { this.children=[value]; }
  setAttribute(key,value) { this[key]=value; }
  addEventListener(key,fn) { this.listeners[key]=fn; }
  querySelector(selector) { return walk(this).find(x=>selector==='[type=submit]'?x.type==='submit':x.tag===selector); }
  focus() {} scrollIntoView() {}
}
const walk = node => node instanceof Node ? [node,...node.children.flatMap(walk)] : [];
const el=(tag,attrs,...children)=>new Node(tag,attrs,...children);
const input=(name,attrs)=>el('input',{name,value:'',...attrs});
const select=(name,options,selected)=>el('select',{name,options,value:selected??options[0]?.[0]??''});
const section=(title,...children)=>el('section',{},el('h2',{},title),...children);
const field=(title,node)=>el('div',{},el('label',{},title),node);
const button=(title,onclick,extra)=>el('button',{onclick,type:'button',class:extra},title);
const form=(title,controls,submit)=>el('form',{submit},...controls,el('button',{type:'submit'},title));
class FormData {
 constructor(node) { this.entries=walk(node).filter(x=>x.name&&!x.disabled&&(x.type!=='checkbox'||x.checked)).map(x=>[x.name,x.value]); }
 getAll(name) { return this.entries.filter(x=>x[0]===name).map(x=>x[1]); }
 [Symbol.iterator]() { return this.entries[Symbol.iterator](); }
}
const baseItems=[
 {id:'burger',nome:'XSalada',tipo:'lanche',categoria:'Lanches',preco:10,descricao:'Lanche',adicionais:['bacon']},
 {id:'drink',nome:'Coca Zero',tipo:'bebida',categoria:'Lanches',preco:5,descricao:'Bebida',adicionais:[]},
 {id:'dessert',nome:'Pudim',tipo:'sobremesa',categoria:'Lanches',preco:7,descricao:'Sobremesa',adicionais:[]},
];
async function harness(items, options={}) {
 const app=el('main',{}), storage=new Map();
 const shop={nome:'Teste',modalidade:'lanchonete',aberto:true,entrega:true,retirada:true,pagamento_local:true,taxa_entrega:5,itens:structuredClone(items),adicionais:[{id:'bacon',nome:'Bacon',preco:2}]};
 const context=vm.createContext({
  URL,URLSearchParams,Intl,Date,FormData,AbortController,console,setTimeout,clearTimeout,
  location:{search:'?loja=teste',hash:'',href:'https://test.invalid/alimentacao/index.html?loja=teste'},
  document:{hidden:false},sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  clearInterval:()=>{},setInterval:()=>{},
  fetch:options.fetch|| (async()=>({ok:true,json:async()=>({logradouro:'Rua Teste',bairro:'Centro',localidade:'Ourinhos',uf:'SP'})})),
 });
 const ui={app,button,el,field,form,input,section,select,currency:x=>'R$ '+Number(x).toFixed(2),dateTime:x=>x,dateKey:x=>new Date(x).toISOString().slice(0,10),digits:x=>String(x).replace(/\D/g,''),notify:()=>{},run:async action=>{await action();return true;},whatsapp:()=>null};
 const db={media:()=>null,rpc:async()=>shop};
 const modules=new Map();
 async function load(path) {
  if(modules.has(path))return modules.get(path);
  let mod;
  if(path==='core/ui.js'||path==='alimentacao/supabase.js') {
   const exports=path==='core/ui.js'?ui:{db};
   mod=new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context,identifier:path});
  } else {
   mod=new vm.SourceTextModule(fs.readFileSync(new URL('../'+path,import.meta.url),'utf8'),{context,identifier:path});
  }
  modules.set(path,mod);
  await mod.link(async(spec,parent)=>{
   const path=new URL(spec,'https://local/'+parent.identifier).pathname.slice(1);
   return load(path);
  });return mod;
 }
 const root=await load('alimentacao/publico.js');await root.evaluate();
 await new Promise(resolve=>setImmediate(resolve));
 function visible(node=app, hidden=false) { if(!(node instanceof Node)||hidden||node.hidden)return [];return [node,...node.children.flatMap(child=>visible(child,false))]; }
 return {app,context,storage,modules,visible,
  click:title=>{const n=visible().find(x=>x.tag==='button'&&x.textContent===title);assert(n,'Missing visible button: '+title);assert(!n.disabled);n.onclick();},
  find:name=>walk(app).find(x=>x.name===name),
  submit:data=>{const n=visible().find(x=>x.tag==='form');assert(n);return n.submit(data,n);},
 };
}
const h=await harness(baseItems);
assert(h.visible().some(x=>x.tag==='h3'&&x.textContent==='XSalada'));
assert(!h.visible().some(x=>x.tag==='h3'&&x.textContent==='Coca Zero'));
h.click('Escolher XSalada');
h.find('adicionais').checked=true;
h.find('quantidade').value='2';
await h.submit({quantidade:'2'});
assert(h.visible().some(x=>x.textContent==='Deseja uma bebida?'));
assert(!h.visible().some(x=>x.tag==='h3'&&x.textContent==='Coca Zero'));
h.click('Sim, escolher bebidas');h.click('Escolher Coca Zero');
await h.submit({quantidade:'1'});
assert(h.visible().some(x=>x.textContent==='Deseja uma sobremesa?'));
h.click('Não, continuar');
assert(h.visible().some(x=>x.textContent==='Seu pedido'));
assert(h.app.textContent.includes('R$ 34.00'),'Total must include quantity, extras, beverage and delivery');
assert.equal(JSON.parse(h.storage.get('food-cart:teste')).length,2);
h.click('Adicionar mais produtos');
assert(h.visible().some(x=>x.textContent==='Mais bebidas'));
h.click('Mais bebidas');h.click('Escolher Coca Zero');
await h.submit({quantidade:'1'});
assert(h.visible().some(x=>x.textContent==='Seu pedido'),'Extra drink must return directly to the order');
assert(!h.visible().some(x=>x.textContent==='Deseja uma sobremesa?'));
assert.equal(JSON.parse(h.storage.get('food-cart:teste')).length,3);
const trash=h.visible().find(x=>x['aria-label']==='Remover Coca Zero');
assert(trash,'Each item must have its own accessible trash button');
trash.onclick();
assert.equal(JSON.parse(h.storage.get('food-cart:teste')).length,2);
assert(!h.visible().some(x=>x.textContent==='Remover item'),'Remove action must be icon-only');
const noDessert=await harness(baseItems.slice(0,2));
assert(!noDessert.app.textContent.includes('Sobremesas'));
noDessert.click('Escolher XSalada');await noDessert.submit({quantidade:'1'});
noDessert.click('Não, continuar');
assert(noDessert.visible().some(x=>x.textContent==='Seu pedido'));
const empty=await harness([]);
assert(empty.app.textContent.includes('Nenhum item disponível'));
const addressModule=h.modules.get('alimentacao/endereco.js').namespace;
await assert.rejects(()=>addressModule.lookupPostalCode('123'),/8 números/);
await assert.rejects(()=>addressModule.lookupPostalCode('99999999',{fetcher:async()=>({ok:true,json:async()=>({erro:true})})}),/não encontrado/);
const addr=addressModule.createDeliveryAddress();addr.setDelivery(true);
const addressFields=Object.fromEntries(walk(addr.node).filter(x=>x.name).map(x=>[x.name,x]));
addressFields.cep.value='19900000';addressFields.cep.listeners.input();
await new Promise(resolve=>setTimeout(resolve,350));
assert.equal(addressFields.rua.value,'Rua Teste');
assert.equal(addressFields.cidade.value,'Ourinhos');
assert.throws(()=>addr.value(),/Complete/);
addressFields.numero.value='12';assert(addr.value().includes('Rua Teste, 12'));
addr.setDelivery(false);assert.equal(addr.value(),'');
console.log('PASS: real module sequence, totals, optional steps, compact trash removal, add-more drink returns directly to summary, CEP and pickup.');

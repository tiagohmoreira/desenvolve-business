// Run with: node --experimental-vm-modules tests/alimentacao_gestao.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
class Node {
  constructor(tag, attrs={}, ...children) { this.tag=tag; Object.assign(this,attrs); this.children=[]; this.listeners={}; this.validity={valid:true}; this.classList={add:()=>{}}; this.append(...children); }
  append(...children) { this.children.push(...children.flat().filter(x=>x!=null)); }
  replaceChildren(...children) { this.children=[]; this.append(...children); }
  get textContent() { return this.children.map(x=>x instanceof Node?x.textContent:String(x)).join(' '); }
  set textContent(value) { this.children=[value]; }
  setAttribute(key,value) { this[key]=value; }
  addEventListener(key,fn) { this.listeners[key]=fn; }
  querySelector(selector) { return walk(this).find(x=>selector==='[type=submit]'?x.type==='submit':x.tag===selector); }
  reset() { for(const x of walk(this)) if(x.tag==='input') x.value=''; }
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

const today='2026-12-06';
const initial={data:today,config:{minutos:30,capacidade:4},totais:{abertura:0,recebido:40,despesas:0,estornos:0,saldo:40},vendas:{vendas:40,pendente:0},movimentos:[],quantidade_movimentos:0,conferencia:null};
let current=true, response=structuredClone(initial), calls=[];
const db={rpc:async(name,args)=>{calls.push({name,args});return structuredClone(response);}};
const ui={button,el,field,form,input,section,select,currency:x=>'R$ '+Number(x).toFixed(2),dateKey:()=>today,dateTime:x=>x,notify:()=>{}};
const context=vm.createContext({console,Date,Intl,crypto:{randomUUID}});
const mock=new vm.SyntheticModule(Object.keys(ui),function(){for(const [k,v] of Object.entries(ui))this.setExport(k,v);},{context});
const mod=new vm.SourceTextModule(fs.readFileSync(new URL('../alimentacao/gestao.js',import.meta.url),'utf8'),{context});
await mod.link(()=>mock);await mod.evaluate();
const panel=mod.namespace.managementPanel(db,'shop',initial,()=>current);
const nodes=()=>walk(panel.cash);
assert(panel.cash.textContent.includes('R$ 40.00'));
const expense=nodes().find(x=>x.tag==='form'&&x.textContent.includes('Salvar despesa'));
const description=walk(expense).find(x=>x.name==='descricao');description.value='Embalagem';
await panel.refresh();
assert.equal(description.value,'Embalagem','Polling replaced edited form');
await expense.submit({valor:'10',descricao:'Embalagem'},expense);
assert.equal(calls.filter(x=>x.args.p_acao==='despesa').length,1);
assert(calls.find(x=>x.args.p_acao==='despesa').args.p_dados.id);
const order={id:'00000000-0000-4000-8000-000000000002',cliente:'Cliente teste',total:40};
await panel.refund(order);
assert.equal(nodes().find(x=>x.name==='pedido').value,order.id);
assert(nodes().some(x=>x.textContent==='Pedido 00000000 · Cliente teste'));
const date=nodes().find(x=>x.name==='data_caixa');date.value='2026-12-05';
await date.onchange();
const opening=nodes().find(x=>x.tag==='details'&&x.textContent.includes('Informar saldo inicial'));
assert.equal(opening.hidden,true,'Historical day allowed opening');
const actions=nodes().find(x=>x.tag==='div'&&x.children.includes(expense)===false&&x.children.some(c=>c.tag==='details'&&c.textContent.includes('Registrar despesa')));
assert.equal(actions.hidden,true,'Historical day allowed financial writes');
const before=panel.cash.textContent;
current=false;response.totais.recebido=999;
await panel.refresh();assert.equal(panel.cash.textContent,before,'Stale panel refreshed after company change');
console.log('PASS: cash rendering, preserved forms, dated writes, expense ID, refund selection, stale company response guard');

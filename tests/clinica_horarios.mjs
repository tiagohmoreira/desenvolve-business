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

const context=vm.createContext({console});
const ui={el,input,field,form,button,section};
const uiModule=new vm.SyntheticModule(Object.keys(ui),function(){for(const [k,v] of Object.entries(ui))this.setExport(k,v);},{context});
const mod=new vm.SourceTextModule(fs.readFileSync('clinica/horarios.js','utf8'),{context});
await mod.link(()=>uiModule);await mod.evaluate();
const {weeklySchedule,scheduleValues}=mod.namespace;
const data={trabalha:'on',inicio:'08:00',fim:'18:00',tem_almoco:'on',almoco_inicio:'12:00',almoco_fim:'14:00',copiar_2:'on'};
const values=scheduleValues(data,1);
assert.equal(JSON.stringify(values),JSON.stringify({p_dias:[1,2],p_inicio:'08:00',p_fim:'18:00',p_almoco_inicio:'12:00',p_almoco_fim:'14:00'}));
assert.throws(()=>scheduleValues({...data,almoco_inicio:'07:00'},1),/almoço/);
assert.throws(()=>scheduleValues({...data,almoco_fim:''},1),/almoço/);
assert.throws(()=>scheduleValues({...data,inicio:'19:00'},1),/trabalho/);
assert.equal(scheduleValues({...data,tem_almoco:''},1).p_almoco_inicio,null);
assert.equal(scheduleValues({...data,trabalha:''},1).p_inicio,null);
const shifts=[{profissional_id:'sarita',dia:1,tipo:'expediente',inicio:'10:30:00',fim:'16:30:00'},
{profissional_id:'sarita',dia:1,tipo:'almoco',inicio:'12:00:00',fim:'14:00:00'},
{profissional_id:'joana',dia:1,tipo:'almoco',inicio:'12:00:00',fim:'14:00:00'}];
const calls=[];
const node=weeklySchedule({staff:[{id:'sarita',nome:'Sarita'},{id:'joana',nome:'Joana'}],shifts,
services:[{nome:'Manicure',minutos:180,ativo:true}],save:async(...args)=>calls.push(args)});
assert(node.textContent.includes('só o almoço está cadastrado'));
assert(node.textContent.includes('Manicure (180 min)'));
assert(!node.textContent.includes('Adicionar horário semanal'));
const forms=walk(node).filter(n=>n.tag==='form');
assert.equal(forms.length,14);
const saritaMonday=forms[1], joanaMonday=forms[8];
const find=(form,name)=>walk(form).find(n=>n.name===name);
assert.equal(find(saritaMonday,'inicio').value,'10:30');
assert.equal(find(saritaMonday,'almoco_inicio').value,'12:00');
assert.equal(find(joanaMonday,'inicio').disabled,true);
find(joanaMonday,'trabalha').checked=true;
find(joanaMonday,'trabalha').listeners.change();
assert.equal(find(joanaMonday,'inicio').required,true);
assert.equal(find(joanaMonday,'almoco_inicio').required,true);
await joanaMonday.submit(data);
assert.equal(calls.length,1);
assert.equal(calls[0][0],'joana');
assert.equal(calls[0][1].p_inicio,'08:00');
assert.equal(calls[0][1].p_almoco_inicio,'12:00');
assert.equal(shifts.length,3,'Rendering and submitting must not mutate loaded schedules');
console.log('PASS: combined work/lunch form, saved values, orphan-lunch and duration warnings, copy days, validations, lunch toggle and day off.');

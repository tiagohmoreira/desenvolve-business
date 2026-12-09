import { el, field, input, select, button } from '../core/ui.js';
const cache=new Map();
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
async function read(path){
 if(!cache.has(path)){
  const request=fetch(new URL('./catalogo/'+path,import.meta.url)).then(response=>{
   if(!response.ok)throw new Error('Catálogo indisponível.');return response.json();
  }).then(rows=>{
   if(!Array.isArray(rows)||rows.some(r=>!r.nome||!r.codigo))throw new Error('Catálogo inválido.');return rows;
  }).catch(error=>{cache.delete(path);throw error;});
  cache.set(path,request);
 }
 return cache.get(path);
}
export function findBrand(brands,name){
 const key=normalize(name);
 return brands.find(b=>normalize(b.nome)===key)||(['vw','vwvolkswagen','volkswagen'].includes(key)?brands.find(b=>b.codigo==='59'):null);
}

const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Keep known multi-word model names together; all variants come from the stored catalogue.
const compoundNames=['Range Rover Evoque','Range Rover Velar','Range Rover Sport','Range Rover','Grand Cherokee','Grand Siena','Grand Vitara','Grand Livina','Grand Saveiro','Santa Fe','New Beetle','New Fiesta','New Civic','New Fit','C4 Grand Picasso','C4 Picasso','C4 Cactus','C4 Lounge','C4 Pallas','Discovery Sport','Pajero Sport','Pajero Dakar','Lancer Evolution','Bronco Sport','Del Rey','Club Wagon','Crown Victoria'];
export function groupModels(rows){
 const groups=new Map();
 for(const entry of rows){
  const name=entry.nome.trim();
  const compound=compoundNames.find(prefix=>fold(name).startsWith(fold(prefix)+' ')||fold(name)===fold(prefix));
  const family=compound?name.slice(0,compound.length):name.split(/\s+/)[0];
  const key=normalize(family);
  if(!groups.has(key))groups.set(key,{nome:family,versions:[]});
  const group=groups.get(key);
  if(!group.versions.some(v=>normalize(v.nome)===normalize(name)))group.versions.push({...entry,nome:name});
 }
 return [...groups.values()].sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
}
export function vehicleSelectors(row){
 const brand=select('marca',[['','Carregando marcas…']]);brand.disabled=true;
 const model=select('modelo',[['','Escolha a marca primeiro']]);model.disabled=true;
 const version=select('versao',[['','Escolha o modelo primeiro']]);version.disabled=true;
 const search=input('busca_modelo',{type:'search',placeholder:'Filtrar modelos da marca',autocomplete:'off'});search.disabled=true;
 const status=el('p',{role:'status','aria-live':'polite'});
 const retry=button('Tentar carregar novamente',()=>{initialize();},'secundario');retry.hidden=true;
 let brands=[],families=[],generation=0,loading=true,failed=false;
 const options=(control,rows,title)=>{control.replaceChildren(el('option',{value:''},title),...rows.map(r=>el('option',{value:r.nome},r.label||r.nome)));};
 function fillVersions(chosen=''){
  const family=families.find(f=>f.nome===model.value);
  const rows=(family?.versions||[]).map(v=>({...v,label:v.legacy?v.label:(v.nome.slice(family.nome.length).trim()||'Padrão (catálogo)')}));
  options(version,rows,family?'Selecione a versão':'Escolha o modelo primeiro');
  version.value=chosen;version.disabled=!family;
 }
 function filter(){
  const chosen=model.value,q=fold(search.value).trim();
  const rows=families.filter(f=>fold(f.nome).includes(q)||f.versions.some(v=>fold(v.nome).includes(q))||f.nome===chosen);
  options(model,rows,rows.length?'Selecione o modelo':'Nenhum modelo corresponde à busca');model.value=chosen;
 }
 async function loadModels(initial=false){
  const request=++generation;loading=true;failed=false;retry.hidden=true;search.value='';search.disabled=true;
  const selected=brands.find(b=>b.nome===brand.value);
  families=[];model.value='';version.value='';model.disabled=true;version.disabled=true;
  options(model,[],'Carregando modelos…');options(version,[],'Escolha o modelo primeiro');
  if(!selected){loading=false;options(model,[],'Escolha a marca primeiro');status.textContent='Escolha a marca para carregar os modelos.';return;}
  status.textContent='Carregando modelos de '+selected.nome+'…';
  try{
   const rows=[...(selected.legacy?[]:await read('modelos/'+selected.codigo+'.json'))];
   if(request!==generation)return;
   let current=null;
   if(initial&&row?.modelo){
    const old=[row.modelo,row.versao].filter(Boolean).join(' ');
    current=rows.find(r=>normalize(r.nome)===normalize(old));
    if(!current){current={nome:old,label:old+' · cadastro atual',codigo:'legacy',legacy:true};rows.unshift(current);}
   }
   families=groupModels(rows);options(model,families,'Selecione o modelo');
   const family=current?families.find(f=>f.versions.some(v=>normalize(v.nome)===normalize(current.nome))):null;
   model.value=family?.nome||'';fillVersions(current?.nome||'');
   model.disabled=false;search.disabled=false;loading=false;
   status.textContent=families.length+' modelos de '+selected.nome+'. Escolha o modelo e depois a versão.';
  }catch{
   if(request!==generation)return;
   failed=true;loading=false;retry.hidden=false;options(model,[],'Não foi possível carregar os modelos');
   status.textContent='Não foi possível carregar a lista. Tente novamente antes de salvar.';
  }
 }
 async function initialize(){
  loading=true;failed=false;retry.hidden=true;
  try{
   brands=await read('marcas.json');
   const known=findBrand(brands,brand.value||row?.marca);
   if(row?.marca&&!known&&!brands.some(b=>b.legacy))brands=[...brands,{nome:row.marca,label:row.marca+' · cadastro atual',codigo:'legacy',legacy:true}];
   const value=known?.nome||brand.value||row?.marca||'';
   options(brand,brands,'Selecione a marca');brand.value=value;brand.disabled=false;
   await loadModels(Boolean(row&&normalize(value)===normalize(findBrand(brands,row.marca)?.nome||row.marca)));
  }catch{
   loading=false;failed=true;retry.hidden=false;brand.disabled=true;
   status.textContent='Não foi possível carregar as marcas. Tente novamente antes de salvar.';
  }
 }
 brand.addEventListener('change',()=>{loadModels(false);});
 model.addEventListener('change',()=>fillVersions());search.addEventListener('input',filter);initialize();
 return {
  fields:[field('Marca',brand),el('div',{},field('Modelo',model),field('Buscar na lista de modelos',search),status,retry),field('Versão',version)],
  values(){
   if(loading||failed)throw new Error('Aguarde o catálogo ou tente carregá-lo novamente antes de salvar.');
   const family=families.find(f=>f.nome===model.value),variant=family?.versions.find(v=>v.nome===version.value);
   if(!brands.some(b=>b.nome===brand.value)||!family||!variant)throw new Error('Selecione a marca, o modelo e uma versão da lista correspondente.');
   if(variant.legacy)return {marca:brand.value,modelo:row.modelo,versao:row.versao||''};
   return {marca:brand.value,modelo:family.nome,versao:variant.nome.slice(family.nome.length).trim()};
  },
 };
}

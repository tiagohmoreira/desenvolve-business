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
export function vehicleSelectors(row){
 const brand=select('marca',[['','Carregando marcas…']]);brand.disabled=true;
 const model=select('modelo',[['','Escolha a marca primeiro']]);model.disabled=true;
 const search=input('busca_modelo',{type:'search',placeholder:'Filtrar modelos da marca',autocomplete:'off'});search.disabled=true;
 const status=el('p',{role:'status','aria-live':'polite'});
 const retry=button('Tentar carregar novamente',()=>{initialize();},'secundario');retry.hidden=true;
 let brands=[],models=[],generation=0,loading=true,failed=false;
 const options=(control,rows,title)=>{control.replaceChildren(el('option',{value:''},title),...rows.map(r=>el('option',{value:r.nome},r.label||r.nome)));};
 function filter(){
  const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  const chosen=model.value,q=fold(search.value);
  const rows=models.filter(r=>fold(r.nome).includes(q)||r.nome===chosen);
  options(model,rows,rows.length?'Selecione o modelo':'Nenhum modelo corresponde à busca');
  model.value=chosen;
 }
 async function loadModels(initial=false){
  const request=++generation;loading=true;failed=false;retry.hidden=true;search.value='';search.disabled=true;
  const selected=brands.find(b=>b.nome===brand.value);
  models=[];model.value='';model.disabled=true;
  options(model,[],'Carregando modelos…');
  if(!selected){loading=false;options(model,[],'Escolha a marca primeiro');status.textContent='Escolha a marca para carregar os modelos.';return;}
  status.textContent='Carregando modelos de '+selected.nome+'…';
  try{
   const rows=selected.legacy?[]:await read('modelos/'+selected.codigo+'.json');
   if(request!==generation)return;
   models=[...rows];
   if(initial&&row?.modelo&&!models.some(r=>normalize(r.nome)===normalize(row.modelo))){
    models.unshift({nome:row.modelo,label:row.modelo+' · cadastro atual',codigo:'legacy'});
   }
   options(model,models,'Selecione o modelo');
   model.value=initial?(models.find(r=>normalize(r.nome)===normalize(row?.modelo))?.nome||''):'';
   model.disabled=false;search.disabled=false;loading=false;
   status.textContent=models.length+' modelos e versões de '+selected.nome+'.';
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
 brand.addEventListener('change',()=>{loadModels(false);});search.addEventListener('input',filter);
 initialize();
 return {
  fields:[field('Marca',brand),el('div',{},field('Modelo / versão do catálogo',model),field('Buscar na lista de modelos',search),status,retry)],
  values(){
   if(loading||failed)throw new Error('Aguarde o catálogo ou tente carregá-lo novamente antes de salvar.');
   if(!brands.some(b=>b.nome===brand.value)||!models.some(m=>m.nome===model.value))throw new Error('Selecione a marca e um modelo da lista correspondente.');
   return {marca:brand.value,modelo:model.value};
  },
 };
}

import { db } from './supabase.js';
import { app, button, currency, el, field, form, input, notify, run, section, select, whatsapp } from '../core/ui.js';
import { equipment, fuels, transmissions, carName } from './modelo.js';
import { carousel } from './galeria.js';
const params=new URLSearchParams(location.search),slug=params.get('loja'),vehicleId=params.get('veiculo');
let previous='',search='',sort='recentes',loading=false;
const km=value=>new Intl.NumberFormat('pt-BR').format(value)+' km';
const label=(options,key)=>options.find(([value])=>value===key)?.[1]||key;
const linkFor=id=>'?'+new URLSearchParams({loja:slug,...(id?{veiculo:id}:{})});
function contact(shop,car){return whatsapp(shop.whatsapp,'Olá! Tenho interesse no '+carName(car)+' '+car.ano_modelo+', anunciado por '+currency(car.preco)+'. '+new URL(location.href).origin+location.pathname+linkFor(car.id),'Tenho interesse · WhatsApp');}
function draw(shop){
 document.title=shop.nome+' | Veículos';
 const heading=el('div',{class:'vitrine-cabecalho loja-resumo'},shop.logo?el('img',{class:'logo',src:db.media(shop.logo),alt:'Logo de '+shop.nome}):null,
  el('div',{},el('h1',{},shop.nome),el('p',{},shop.cidade||'Encontre seu próximo carro'),whatsapp(shop.whatsapp,'Olá! Gostaria de saber mais sobre os veículos.','Fale com a loja')));
 app.replaceChildren(heading);
 if(vehicleId){
  const car=shop.veiculos.find(row=>row.id===vehicleId);
  const back=el('a',{href:linkFor()},'Voltar para os veículos');
  if(!car){app.append(section('Veículo indisponível',el('p',{},'Este anúncio saiu da vitrine. Consulte os outros veículos da loja.'),back));return;}
  document.title=carName(car)+' | '+shop.nome;
  const data=[['Ano',car.ano_fabricacao+'/'+car.ano_modelo],['Quilometragem',km(car.km)],['Câmbio',label(transmissions,car.cambio)],['Combustível',label(fuels,car.combustivel)],['Cor',car.cor||'Não informada'],['Completo',car.completo?'Sim, conforme informado pela loja':'Não informado como completo']];
  app.append(el('div',{class:'detalhe-carro'},back,section(carName(car),carousel(car.fotos,carName(car)),el('p',{class:'veiculo-preco'},currency(car.preco)),
   el('dl',{class:'dados-veiculo'},data.map(([name,value])=>el('div',{},el('dt',{},name),el('dd',{},value))))),
   section('Equipamentos',car.equipamentos.length?el('ul',{class:'chips'},equipment.filter(([key])=>car.equipamentos.includes(key)).map(([,name])=>el('li',{},name))):el('p',{},'Nenhum equipamento informado pela loja.')),
   car.descricao?section('Sobre este veículo',el('p',{class:'sem-quebra'},car.descricao)):null,
   section('Gostou deste veículo?',contact(shop,car)||el('p',{},'A loja ainda não cadastrou o WhatsApp.'))));
  return;
 }
 const query=input('busca',{type:'search',placeholder:'Busque marca, modelo ou versão',value:search});
 const order=select('ordem',[['recentes','Mais recentes'],['menor','Menor preço'],['maior','Maior preço']],'recentes');order.value=sort;
 const cards=el('div',{class:'estoque-grid'}),count=el('p',{role:'status'});
 function filter(){
  const q=search.toLocaleLowerCase('pt-BR');
  const rows=shop.veiculos.filter(v=>carName(v).toLocaleLowerCase('pt-BR').includes(q));
  if(sort==='menor')rows.sort((a,b)=>a.preco-b.preco);if(sort==='maior')rows.sort((a,b)=>b.preco-a.preco);
  count.textContent=rows.length+(rows.length===1?' veículo disponível':' veículos disponíveis');
  cards.replaceChildren(...rows.map(car=>el('article',{class:'veiculo-card'},carousel(car.fotos,carName(car),linkFor(car.id)),section(carName(car),
   el('p',{},car.ano_fabricacao+'/'+car.ano_modelo+' · '+km(car.km)),el('p',{},label(transmissions,car.cambio)+' · '+label(fuels,car.combustivel)),
   el('p',{class:'veiculo-preco'},currency(car.preco)),el('div',{class:'acoes-veiculo'},el('a',{href:linkFor(car.id)},'Ver detalhes'),contact(shop,car))))));
  if(!rows.length)cards.append(el('p',{},shop.veiculos.length?'Nenhum veículo corresponde à busca.':'A loja está preparando o estoque. Volte em breve.'));
 }
 query.addEventListener('input',()=>{search=query.value;filter();});order.addEventListener('change',()=>{sort=order.value;filter();});
 app.append(el('div',{class:'vitrine-filtros'},field('Buscar veículo',query),field('Ordenar por',order)),count,cards);filter();
}
async function refresh(){
 if(loading)return;loading=true;
 try{
  const shop=await db.rpc('auto_vitrine',{p_slug:slug},false);
  const signature=JSON.stringify(shop);
  if(signature===previous)return;
  if(!shop){previous=signature;app.replaceChildren(section('Vitrine indisponível',el('p',{},'Confira o link com a loja. A vitrine pode estar aguardando ativação.')));return;}
  draw(shop);previous=signature;notify();
 }finally{loading=false;}
}
if(!slug){
 app.replaceChildren(el('div',{class:'hero acesso'},el('h1',{},'Vitrine de veículos'),section('Encontre sua loja',
  form('Abrir vitrine',[field('Endereço da loja',input('loja',{required:true,minlength:3,maxlength:60,pattern:'[a-z0-9]+(-[a-z0-9]+)*',placeholder:'minha-loja'}))],data=>{location.search=new URLSearchParams(data).toString();})),
  el('a',{href:'painel.html'},'Sou lojista · acessar painel')));
}else{
 run(refresh).then(ok=>{if(!ok)app.replaceChildren(section('Não foi possível abrir a vitrine',button('Tentar novamente',()=>location.reload())));});
 setInterval(()=>{if(!document.hidden)refresh().catch(()=>notify('Não foi possível atualizar o estoque. Recarregue antes de consultar um veículo.',true));},15000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)run(refresh);});
}

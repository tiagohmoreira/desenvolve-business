import { el, field, form, button, input, section, currency, notify, run } from '../core/ui.js';
import { db } from './supabase.js?v=20261208-rental';
import { carName, carPrice } from './modelo.js?v=20261208-rental';
import { carousel } from './galeria.js?v=20261208-rental';
async function jpeg(path){
 const response=await fetch(db.media(path),{credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw new Error('Não foi possível abrir uma foto do veículo.');
 const bitmap=await createImageBitmap(await response.blob());
 const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 const context=canvas.getContext('2d');context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 for(const quality of [.9,.8,.65,.5]){const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=2000000)return blob;}
 throw new Error('Não foi possível preparar uma foto com até 2 MB.');
}
export function instagramPanel(company,enabled){
 const root=section('Instagram da loja');root.id='instagram';
 const status=el('p',{role:'status'}),actions=el('div',{class:'linha'}),draft=el('div');root.append(status,actions,draft);
 let state=null;
 async function refresh(){
  if(!enabled){status.textContent='Disponível no plano Profissional de R$ 59,90 ou Premium ativo.';return;}
  status.textContent='Consultando conexão…';actions.replaceChildren();
  try{
   state=await db.instagram('status',{empresa:company.id});
   if(!state.configurado){status.textContent='Integração em preparação pela Desenvolve. A publicação direta depende da configuração e aprovação do aplicativo na Meta.';const connect=button('Conectar Instagram',()=>{},'secundario');connect.disabled=true;actions.append(connect);return;}
   status.textContent=state.conectado?'Conectado: @'+state.username+' · autorização até '+new Date(state.expira_em).toLocaleDateString('pt-BR'):'Conecte uma conta profissional para publicar após revisar a prévia.';
   actions.append(button(state.conectado?'Reconectar Instagram':'Conectar Instagram',()=>run(async()=>{const result=await db.instagram('connect',{empresa:company.id});location.href=result.url;})));
   if(state.conectado)actions.append(button('Desconectar',()=>run(async()=>{await db.instagram('disconnect',{empresa:company.id});await refresh();notify('Instagram desconectado.');}),'secundario'));
  }catch{status.textContent='Não foi possível consultar a integração. A publicação permanece indisponível.';actions.append(button('Tentar novamente',()=>run(refresh),'secundario'));}
 }
 refresh();
 function preview(car){
  if(!enabled)throw new Error('Requer plano Profissional ou Premium ativo.');
  if(!car.fotos.length)throw new Error('Adicione ao menos uma foto real do veículo para publicar.');
  const caption=el('textarea',{name:'legenda',rows:7,maxlength:2200},carName(car)+'\n'+car.ano_fabricacao+'/'+car.ano_modelo+' · '+new Intl.NumberFormat('pt-BR').format(car.km)+' km\n'+carPrice(car,currency)+'\n\nFale com a '+company.nome+' para saber mais.');
  const message=el('p',{role:'status'});const id=crypto.randomUUID();let paths=null,submitted=false,completed=false;
  const publish=form('Publicar no Instagram',[carousel(car.fotos,carName(car)),field('Revise a legenda',caption),message,
   el('p',{},'Você confirma a publicação no perfil conectado. Links escritos na legenda não são links clicáveis do Instagram.'),
  ],async data=>{
   if(completed)return;
   if(!state?.configurado||!state.conectado)throw new Error('Conecte o Instagram após a liberação da integração.');
   if(!paths){
    paths=[];try{for(const path of car.fotos){const file=await jpeg(path);paths.push(await db.upload(company.id,file));}}
    catch(error){await db.removeMedia(paths).catch(()=>{});paths=null;throw error;}
   }
   if(submitted){const current=await db.instagram('publication',{empresa:company.id,id});if(current.status==='publicado'){completed=true;message.textContent='Publicado no Instagram.';return;}if(['incerto','publicando'].includes(current.status)){message.textContent='A confirmação ainda não chegou. Confira o Instagram antes de repetir.';return;}if(current.status==='erro')throw new Error('A preparação falhou. Confira o perfil e abra uma nova prévia.');}
   caption.readOnly=true;
   const result=await db.instagram('publish',{empresa:company.id,id,veiculo:car.id,legenda:data.legenda,fotos:paths});submitted=true;
   if(result.status==='publicado'){
    completed=true;message.textContent='Publicado no Instagram.';if(result.permalink)message.append(el('a',{href:result.permalink,target:'_blank',rel:'noopener'},' Abrir publicação'));
    await db.removeMedia(paths).catch(()=>{});
   }else if(result.status==='erro'){message.textContent='A preparação falhou. Confira o perfil e abra uma nova prévia.';await db.removeMedia(paths).catch(()=>{});}
   else if(result.status==='incerto')message.textContent='A confirmação não chegou. Confira o Instagram antes de repetir.';
   else message.textContent='O Instagram está preparando as fotos. Aguarde alguns segundos e use o botão para continuar.';
  });
  const submit=publish.querySelector('button[type=submit]');if(submit)submit.disabled=!state?.configurado||!state?.conectado;
  draft.replaceChildren(el('h3',{},'Prévia da publicação'),publish);
  root.scrollIntoView({behavior:'smooth',block:'start'});
 }
 return {node:root,preview};
}

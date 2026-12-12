import { db } from './supabase.js';
import { app, section, el, button, run } from '../core/ui.js';
const code=new URLSearchParams(location.hash.slice(1)).get('entrega');
let watch=null,sending=false,last=0,revision=0;
const status=el('p',{role:'status'});
const start=button('Iniciar compartilhamento da localização',()=>{
  if(!navigator.geolocation){status.textContent='Localização indisponível neste navegador.';return;}
  if(watch!==null)return;
  const current=++revision;
  start.disabled=true;stop.disabled=false;status.textContent='Solicitando acesso à localização…';
  watch=navigator.geolocation.watchPosition(async position=>{
    if(current!==revision||sending||Date.now()-last<15000)return;
    sending=true;
    try {
      await db.rpc('food_rastreio_enviar',{p_codigo:code,p_lat:position.coords.latitude,p_lng:position.coords.longitude,p_precisao:position.coords.accuracy},false);
      if(current===revision){last=Date.now();status.textContent='Localização compartilhada às '+new Date().toLocaleTimeString('pt-BR')+'. Mantenha esta página aberta.';}
    } catch(error){status.textContent=error.message;}
    finally{sending=false;}
  },error=>{status.textContent=error.code===1?'Permissão de localização negada. Libere o acesso no navegador e tente novamente.':'Não foi possível obter a localização. Confira o GPS e a conexão.';navigator.geolocation.clearWatch(watch);watch=null;start.disabled=false;stop.disabled=true;},
  {enableHighAccuracy:true,maximumAge:10000,timeout:20000});
});
const stop=button('Parar compartilhamento',()=>run(async()=>{
  ++revision;
  if(watch!==null)navigator.geolocation.clearWatch(watch);
  watch=null;start.disabled=false;stop.disabled=true;
  // Wait for any in-flight update before clearing the position.
  while(sending)await new Promise(resolve=>setTimeout(resolve,100));
  await db.rpc('food_rastreio_parar',{p_codigo:code},false);
  status.textContent='Compartilhamento interrompido. Sua localização deixou de aparecer para o cliente.';
}),'secundario');stop.disabled=true;
if(!/^[a-f0-9]{64}$/.test(code||''))app.replaceChildren(section('Link de entrega inválido',el('p',{},'Peça ao estabelecimento um novo link.')));
else app.replaceChildren(section('Localização desta entrega',el('p',{},'Compartilhe somente durante o trajeto. O cliente terá acesso à localização enquanto o pedido estiver em entrega e a assinatura Premium estiver ativa. O link expira em 24 horas.'),
  el('p',{},'O compartilhamento exige sua permissão e a página aberta. Não há rastreamento garantido com a tela bloqueada ou o navegador fechado.'),start,stop,status));
window.addEventListener('pagehide',()=>{++revision;if(watch!==null)navigator.geolocation.clearWatch(watch);});

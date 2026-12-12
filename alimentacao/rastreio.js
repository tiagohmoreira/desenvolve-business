import { el, button, run, notify, dateTime } from '../core/ui.js';

export function deliveryShare(db,company,order) {
  const result=el('div',{role:'status'});
  return el('div',{},button('Gerar link do entregador · Premium',()=>run(async()=>{
    const code=await db.rpc('food_rastreio_link',{p_empresa:company,p_pedido:order});
    const url=new URL('entregador.html',location.href);url.hash='entrega='+code;
    result.replaceChildren(el('p',{},'Envie este link somente ao entregador responsável. Ele precisa iniciar o compartilhamento e manter a página aberta. Gerar outro link invalida o anterior.'),
      el('a',{href:url.href,target:'_blank',rel:'noopener'},'Abrir página do entregador'),
      button('Copiar link do entregador',()=>run(async()=>{await navigator.clipboard.writeText(url.href);notify('Link do entregador copiado.');}),'secundario'));
  }),'secundario'),result);
}
export function deliveryPosition(position) {
  if(!position||position.latitude==null||position.longitude==null)return el('p',{},'Aguardando o entregador iniciar ou atualizar o compartilhamento da localização.');
  const lat=Number(position.latitude),lng=Number(position.longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
  return el('div',{},el('p',{},'Última localização: '+dateTime(position.atualizado_em)+' · Precisão aproximada de '+Math.round(position.precisao)+' m.'),
    el('a',{href:'https://www.openstreetmap.org/?mlat='+lat+'&mlon='+lng+'#map=16/'+lat+'/'+lng,target:'_blank',rel:'noopener noreferrer'},'Ver última localização no mapa'),
    el('small',{},'A posição depende do GPS e da página aberta no celular do entregador. Localizações com mais de dez minutos deixam de aparecer.'));
}

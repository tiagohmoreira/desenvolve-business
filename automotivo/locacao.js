import { dateCards } from '../core/datas-cartoes.js?v=20261231-final';
import { el, field, input, form, dateKey, currency, digits, section, button, run, whatsapp } from '../core/ui.js';
import { db } from './supabase.js?v=20261208-rental';
import { createRentalAddress } from './endereco.js?v=20261208-rental';
import { downloadProposalPDF } from './pdf-locacao.js?v=20261208-rental';
export function rentalEstimate(daily,days){
 const count=Number(days),price=Number(daily);
 if(!Number.isInteger(count)||count<1||count>365||!Number.isFinite(price)||price<=0)throw new Error('Informe de uma a 365 diárias.');
 return Math.round(price*100)*count/100;
}
export function proposalView(proposal,code){
 const link=new URL(location.href);link.searchParams.delete('veiculo');link.searchParams.set('proposta',code);
 return section(proposal.status==='simulacao'?'Simulação enviada à loja':'Proposta de locação',
  el('p',{},'Situação: '+proposal.status+' · Pagamento: '+proposal.pagamento),
  el('p',{},proposal.cliente+' · '+proposal.diarias+' diárias · '+currency(proposal.total)),
  el('p',{},'Retirada: '+proposal.retirada.split('-').reverse().join('/')+' · Devolução prevista: '+proposal.devolucao.split('-').reverse().join('/')),
  button('Baixar proposta em PDF',()=>run(()=>downloadProposalPDF(proposal))),
  el('p',{},'Guarde este link para acompanhar a proposta. Ele permite consultar seus dados; compartilhe apenas com a loja.'),el('a',{href:link.href},'Acompanhar minha proposta'),
  whatsapp(proposal.loja_whatsapp,'Olá! Minha proposta de locação é '+proposal.id+'. '+link.href,'Falar com a loja'),
  el('p',{},'A simulação aguarda aprovação da loja. O envio não confirma disponibilidade, pagamento ou contratação.'));
}
export function rentalRequest(shop,car,title){
 const day=input('retirada',{type:'date',min:dateKey(new Date()),required:true});
 const days=input('diarias',{type:'number',min:1,max:365,step:1,required:true,value:1});
 const address=createRentalAddress();address.setDelivery(true);
 const total=el('p',{class:'veiculo-preco',role:'status'});
 const paint=()=>{try{total.textContent='Estimativa: '+currency(rentalEstimate(car.diaria,days.value));}catch{total.textContent='Informe a quantidade de diárias.';}};
 days.addEventListener('input',paint);paint();
 const code=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 let node;
 node=form('Enviar simulação à loja',[
  el('p',{},currency(car.diaria)+' por diária'),dateCards(day),field('Data de retirada',day),field('Quantidade de diárias',days),total,
  field('Nome completo',input('cliente',{required:true,minlength:2,maxlength:100,autocomplete:'name'})),
  field('WhatsApp com DDI e DDD',input('telefone',{type:'tel',required:true,autocomplete:'tel',placeholder:'5514999999999'})),
  el('h3',{},'Endereço do cliente'),address.node,
  el('p',{},'Seus dados serão enviados à loja para avaliar a locação. O envio é uma simulação e não confirma reserva nem pagamento. O total considera somente as diárias.'),
 ],async data=>{
  const proposal=await db.rpc('auto_locacao_solicitar',{p_slug:shop.slug,p_veiculo:car.id,p_cliente:data.cliente,p_telefone:digits(data.telefone),p_endereco:address.value(),p_retirada:data.retirada,p_diarias:Number(data.diarias),p_codigo:code},false);
  node.replaceWith(proposalView(proposal,code));
 });
 return node;
}


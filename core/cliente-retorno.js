import { el, section, field, input, form, select, button, dateKey, digits, notify, run } from './ui.js';

export function returnConsent(db,segment,code) {
  const status=el('p',{role:'status'});
  return el('details',{},el('summary',{},'Preferências de contato'),
    el('p',{},'Você pode autorizar ou cancelar convites de retorno deste estabelecimento. Esta escolha não altera os avisos sobre seu pedido ou agendamento.'),
    form('Salvar preferência',[field('Autorizo convites de retorno pelo WhatsApp',input('aceito',{type:'checkbox'}))],async values=>{
      await db.rpc('business_aceitar_retorno',{p_segmento:segment,p_codigo:code,p_aceito:!!values.aceito},false);
      status.textContent=values.aceito?'Autorização registrada.':'Convites de retorno desativados.';
    }),status);
}
export function attendanceConfirmation(db,segment,code) {
  const status=el('p',{role:'status'});
  const node=el('div',{},button('Confirmar minha presença',event=>run(async()=>{
    const control=event.currentTarget;control.disabled=true;
    try{await db.rpc('business_confirmar_reserva',{p_segmento:segment,p_codigo:code},false);status.textContent='Presença confirmada. Se mudar o horário, confirme novamente.';}
    catch(error){control.disabled=false;throw error;}
  })),status);
  return node;
}
export async function waitingList(db,segment,slug,shop) {
  const available=await db.rpc('business_espera_disponivel',{p_segmento:segment,p_slug:slug},false);
  if(available!==true)return null;
  const status=el('p',{role:'status'});
  const node=section('Não encontrou um horário?',el('p',{},'Entre na lista de espera. A equipe poderá avisar sobre uma vaga; esta solicitação não garante uma reserva.'),
    form('Entrar na lista de espera',[
      field('Seu nome',input('cliente',{required:true,minlength:2,maxlength:100})),field('WhatsApp com DDI e DDD',input('telefone',{type:'tel',required:true})),
      field('Serviço',select('servico',shop.servicos.map(row=>[row.id,row.nome]))),field('Profissional',select('profissional',shop.profissionais.map(row=>[row.id,row.nome]))),
      field('Dia desejado',input('dia',{type:'date',required:true,min:dateKey(new Date()),max:dateKey(new Date(Date.now()+60*86400000))})),
      field('Autorizo contato sobre esta solicitação de vaga',input('aceito',{type:'checkbox',required:true})),
    ],async values=>{
      await db.rpc('business_entrar_espera',{p_segmento:segment,p_slug:slug,p_cliente:values.cliente,p_telefone:digits(values.telefone),p_servico:values.servico,p_profissional:values.profissional,p_dia:values.dia,p_aceito:!!values.aceito},false);
      status.textContent='Solicitação registrada. A equipe pode entrar em contato se houver uma vaga.';
      notify(status.textContent);
    }),status);
  return node;
}

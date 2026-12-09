import { carName } from './modelo.js?v=20261208-rental';
const money=value=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value);
const date=value=>String(value).slice(0,10).split('-').reverse().join('/');
let libraryPromise;
export function loadPDFLibrary(){
 if(globalThis.PDFLib)return Promise.resolve(globalThis.PDFLib);
 if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL('./vendor/pdf-lib.min.js',import.meta.url).href;
  script.onload=()=>globalThis.PDFLib?resolve(globalThis.PDFLib):reject(new Error('Não foi possível carregar o gerador de PDF.'));
  script.onerror=()=>{libraryPromise=null;reject(new Error('Não foi possível carregar o gerador de PDF. Tente novamente.'));};document.head.append(script);
 });
 return libraryPromise;
}
export function proposalText(proposal){
 const variables={nome:proposal.cliente,telefone:proposal.telefone,endereco:proposal.endereco,veiculo:carName(proposal.veiculo),loja:proposal.loja_nome,retirada:date(proposal.retirada),devolucao:date(proposal.devolucao),diarias:String(proposal.diarias),diaria:money(proposal.diaria),total:money(proposal.total)};
 return String(proposal.texto_padrao||'').replace(/\{\{\s*([a-z_]+)\s*\}\}/g,(all,key)=>Object.hasOwn(variables,key)?variables[key]:all);
}
export async function createProposalPDF(proposal,{library}={}){
 const {PDFDocument,StandardFonts,rgb}=library||await loadPDFLibrary();
 const pdf=await PDFDocument.create();pdf.setTitle('Proposta de locação - '+proposal.id);pdf.setAuthor(proposal.loja_nome);
 const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const approved=proposal.status==='aprovada';
 const status=approved?'PROPOSTA APROVADA':proposal.status==='simulacao'?'SIMULAÇÃO - AGUARDANDO APROVAÇÃO DA LOJA':proposal.status==='recusada'?'PROPOSTA RECUSADA':'PROPOSTA CANCELADA';
 let page,y;
 const newPage=()=>{page=pdf.addPage([595.28,841.89]);page.drawText(proposal.loja_nome,{x:48,y:795,size:15,font:bold});page.drawText(status,{x:48,y:772,size:10,font:bold,color:approved?rgb(.12,.3,.15):rgb(.55,.2,.12)});y=741;};
 function line(value,{font=regular,size=10,gap=15}={}){
  const text=String(value??'');
  try{font.encodeText(text);}catch{throw new Error('O texto contém símbolos não suportados no PDF. Remova emojis ou caracteres especiais e tente novamente.');}
  const words=text.split(/\s+/);let current='';const lines=[];
  for(let word of words){
   if(font.widthOfTextAtSize(word,size)>499){
    if(current){lines.push(current);current='';}
    let part='';for(const char of word){if(font.widthOfTextAtSize(part+char,size)>499){lines.push(part);part='';}part+=char;}current=part;
   }else if(current&&font.widthOfTextAtSize(current+' '+word,size)>499){lines.push(current);current=word;}
   else current+=(current?' ':'')+word;
  }
  lines.push(current);
  for(const row of lines){if(y<65)newPage();page.drawText(row,{x:48,y,size,font});y-=gap;}
 }
 newPage();
 line('Proposta: '+proposal.id);line('Situação: '+proposal.status+' | Pagamento: '+proposal.pagamento);
 line('Cliente: '+proposal.cliente,{font:bold});line('WhatsApp: '+proposal.telefone);line('Endereço: '+proposal.endereco);
 line('Veículo: '+carName(proposal.veiculo),{font:bold});line('Ano: '+proposal.veiculo.ano_fabricacao+'/'+proposal.veiculo.ano_modelo+' | Cor: '+(proposal.veiculo.cor||'Não informada'));
 line('Retirada prevista: '+date(proposal.retirada)+' | Devolução prevista: '+date(proposal.devolucao));
 line(proposal.diarias+' diárias de '+money(proposal.diaria)+' | Total das diárias: '+money(proposal.total),{font:bold});
 line('Horários e eventuais valores adicionais devem ser conferidos com a loja.');line('');
 line('Condições informadas pela loja - versão '+proposal.texto_versao,{font:bold});
 const terms=proposalText(proposal);
 if(!terms.trim())line('A loja ainda não cadastrou as condições de locação. É necessário defini-las antes da formalização.');
 else for(const paragraph of terms.split(/\r?\n/))line(paragraph);
 line('');line(approved?'A aprovação da loja não comprova o pagamento. Confira os dados e conclua os procedimentos e assinaturas.':'Esta simulação não confirma disponibilidade, reserva, pagamento ou contratação. Aguarda análise da loja.');
 if(approved){line('');line('Assinatura do cliente: ___________________________________');line('Assinatura da loja: ______________________________________');}
 const pages=pdf.getPages();pages.forEach((p,index)=>p.drawText('Proposta '+proposal.id+' | Página '+(index+1)+' de '+pages.length,{x:48,y:32,size:8,font:regular}));
 return pdf.save();
}
export async function downloadProposalPDF(proposal){
 const bytes=await createProposalPDF(proposal);const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 const link=document.createElement('a');link.href=url;link.download='proposta-locacao-'+proposal.id+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

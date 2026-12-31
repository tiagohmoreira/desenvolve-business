import { locationControls, locationValues } from '../core/localizacao.js?v=20261231-final';
import { companyHeader, logoPreview } from '../core/identidade.js?v=20261229-refino';
import { growthPanel } from '../core/crescimento.js?v=20261212-beneficios';
import { reaisInput, priceBlock } from './precos.js?v=precos-20261209';
import { db } from './supabase.js?v=20261208-rental';
import { access } from './acesso.js?v=20261208-rental';
import { app, button, currency, dateKey, digits, el, field, form, input, notify, run, section, select, whatsapp } from '../core/ui.js';
import { planHeader, planCards } from '../core/planos.js?v=20261212-beneficios';
import { vehicleSelectors } from './catalogo.js?v=versoes-20261209';
import { equipment, fuels, imageTypes, transmissions, validatePhotos, vehicleData, carName, carPrice } from './modelo.js?v=precos-20261209';
import { carousel, placeholder } from './galeria.js?v=20261208-rental';
import { downloadProposalPDF } from './pdf-locacao.js?v=20261208-rental';
import { instagramPanel } from './instagram.js?v=20261208-rental';
let selectedCompany = new URLSearchParams(location.search).get('empresa');
let previewURLs=[];
const photoURL=path=>db.media(path);
const option = (name, options, value) => select(name,[['','Selecione'],...options],value || '');
const text = (label,name,value,attrs={}) => field(label,input(name,{value:value??'',...attrs}));

function vehicleForm(company, row, render, rentalEnabled=false) {
 const selectors=vehicleSelectors(row);
 const sale=input('venda_ativa',{type:'checkbox',checked:row?.venda_ativa??true});
 const rental=input('aluguel_ativo',{type:'checkbox',checked:rentalEnabled&&Boolean(row?.aluguel_ativo),disabled:!rentalEnabled});
 const priceField=reaisInput('preco',row?.preco,999999999), price=priceField.control;
 const dailyField=reaisInput('diaria',row?.diaria,999999), daily=dailyField.control;
 function updatePurpose(){price.required=sale.checked;price.disabled=!sale.checked;daily.required=rental.checked;daily.disabled=!rental.checked;}
 sale.addEventListener('change',updatePurpose);rental.addEventListener('change',updatePurpose);updatePurpose();
 const slots=[];
 const photos=el('div',{class:'foto-campos'});
 for(let index=0;index<4;index++){
  const existing=row?.fotos[index];
  const file=input('foto_'+index,{type:'file',accept:imageTypes.join(',')});
  const preview=el('div',{},existing?el('img',{src:photoURL(existing),alt:'Foto '+(index+1)+' atual',loading:'lazy'}):placeholder());
  file.addEventListener('change',()=>{
   const selected=file.files[0];
   if(!selected)return;
   try {validatePhotos([selected]);}
   catch(error){file.value='';notify(error.message,true);return;}
   const url=URL.createObjectURL(selected);previewURLs.push(url);
   preview.replaceChildren(el('img',{src:url,alt:'Prévia da foto '+(index+1)}));
  });
  slots.push({existing,file,index});
  photos.append(el('div',{class:'foto-slot'},el('h3',{},'Foto '+(index+1)),preview,field(existing?'Trocar foto':'Adicionar foto',file),
   existing?field('Remover esta foto',input('remover_'+index,{type:'checkbox'})):null));
 }
 const controls=[
  el('div',{class:'grid'},
   ...selectors.fields,
   text('Ano de fabricação','ano_fabricacao',row?.ano_fabricacao,{type:'number',min:1900,max:2100,required:true}),
   text('Ano do modelo','ano_modelo',row?.ano_modelo,{type:'number',min:1900,max:2102,required:true}),
   text('Quilometragem','km',row?.km,{type:'number',min:0,max:9999999,step:1,required:true}),
   field('À venda',sale),priceField.field('Preço de venda em reais'),field('Disponível para locação',rental),dailyField.field('Valor da diária em reais'),
   field('Câmbio',option('cambio',transmissions,row?.cambio)),field('Combustível',option('combustivel',fuels,row?.combustivel)),
   text('Cor','cor',row?.cor,{maxlength:40})),
  field('Veículo completo',input('completo',{type:'checkbox',checked:row?.completo})),
  el('h3',{},'Equipamentos'),el('p',{},'Marque somente os itens que este veículo possui. A opção Completo não marca equipamentos automaticamente.'),
  el('div',{class:'equipamentos'},equipment.map(([key,label])=>field(label,input('equip_'+key,{type:'checkbox',checked:row?.equipamentos.includes(key)})))),
  field('Informações adicionais',el('textarea',{name:'descricao',maxlength:2000},row?.descricao||'')),
  el('h3',{},'Fotos do veículo'),el('p',{class:'photo-note'},'Até quatro fotos, com no máximo 2 MB cada. A primeira foto preenchida será a capa. Sem fotos, o cartão usa um contorno de carro.'),photos,
  field('Exibir na vitrine',input('publicado',{type:'checkbox',checked:row?.publicado??true})),
 ];
 return form(row?'Salvar veículo':'Cadastrar veículo',controls,async data=>{
  const values=vehicleData({...data,...selectors.values(),venda_ativa:sale.checked?'on':'',aluguel_ativo:rental.checked?'on':''});
  const files=slots.filter(slot=>slot.file.files[0]).map(slot=>slot.file.files[0]);
  const kept=slots.filter(slot=>!slot.file.files[0]&&slot.existing&&!data['remover_'+slot.index]).length;
  validatePhotos(files,kept);
  const uploaded=[],paths=[];let saved=false;
  try{
   for(const slot of slots){
    const file=slot.file.files[0];
    if(file){const path=await db.upload(company.id,file);uploaded.push(path);paths.push(path);}
    else if(slot.existing&&!data['remover_'+slot.index]) paths.push(slot.existing);
   }
   await db.mutate('auto_veiculos',row?'PATCH':'POST',row?{empresa_id:'eq.'+company.id,id:'eq.'+row.id}:{},
    {...values,fotos:paths,...(row?{}:{empresa_id:company.id})});
   saved=true;
   const removed=(row?.fotos||[]).filter(path=>!paths.includes(path));
   let cleanupFailed=false;
   if(removed.length)try{await db.removeMedia(removed);}catch{cleanupFailed=true;}
   await render();
   notify(cleanupFailed?'Veículo salvo. Algumas fotos antigas não puderam ser removidas do armazenamento.':'Veículo salvo.');
  }catch(error){
   if(!saved&&uploaded.length)await db.removeMedia(uploaded).catch(()=>{});
   throw error;
  }
 });
}
async function render(){
 previewURLs.forEach(url=>URL.revokeObjectURL(url));previewURLs=[];
 const [companies,profiles]=await Promise.all([
  db.list('empresas',{select:'id,nome',segmento:'eq.automotivo',order:'nome'}),db.list('auto_perfis',{select:'empresa_id,slug,whatsapp,cidade,logo,locacao_texto,locacao_texto_versao,endereco,latitude,longitude'}),
 ]);
 const owned=companies.filter(c=>profiles.some(p=>p.empresa_id===c.id));
 const company=owned.find(c=>c.id===selectedCompany)||owned[0];selectedCompany=company?.id;
 const root=el('div',{id:'automotivo-panel',class:'hero painel-profissional'});
 const create=form('Cadastrar loja',[
  text('Nome da loja','nome','',{required:true,minlength:2,maxlength:150}),
  text('Endereço da vitrine','slug','',{required:true,minlength:3,maxlength:60,pattern:'[a-z0-9]+(-[a-z0-9]+)*',placeholder:'minha-loja'}),
  el('p',{},'Cada loja terá seu próprio link. A administração ativa a assinatura para liberar a vitrine pública.'),
 ],async data=>{selectedCompany=await db.rpc('auto_cadastrar',{p_nome:data.nome,p_slug:data.slug});await render();notify('Loja cadastrada. Solicite a ativação na central administrativa.');});
 if(!company){root.append(el('h1',{},'Sua loja de veículos'),section('Cadastre sua loja',create));}
 else{
  const tenant={empresa_id:'eq.'+company.id};
  const profile=profiles.find(p=>p.empresa_id===company.id);
  companyHeader('automotivo', company, photoURL(profile.logo), true);
  const [subscriptions,vehicles]=await Promise.all([db.list('auto_assinaturas',tenant),(async()=>{
   const result=[];
   for(let offset=0;;offset+=200){const batch=await db.list('auto_veiculos',{...tenant,order:'criado_em.desc,id',limit:200,offset});result.push(...batch);if(batch.length<200)break;}
   return result;
  })()]);
  const subscription=subscriptions[0];
  const active=subscription?.ativa&&(!subscription.vence_em||subscription.vence_em>=dateKey(new Date()));
  const rentalEnabled=Boolean(active&&['profissional','premium'].includes(subscription.plano));
  const requests=await db.list('business_upgrade_solicitacoes',tenant);
  if(owned.length>1){const chooser=select('empresa',owned.map(c=>[c.id,c.nome]),company.id);chooser.addEventListener('change',()=>run(async()=>{selectedCompany=chooser.value;await render();}));root.append(field('Loja',chooser));}
  root.append(planHeader(company,subscription,active,profile.logo?el('img',{class:'logo',src:photoURL(profile.logo),alt:'Logomarca de '+company.nome}):null));
  const plansSection=section('Escolha seu plano',planCards(subscription,requests[0],db,company.id,'auto'));
  plansSection.id='planos';plansSection.className='painel-planos';
  const social=instagramPanel(company,rentalEnabled);root.append(social.node);
  const publicLink=new URL('index.html',location.href);publicLink.searchParams.set('loja',profile.slug);
  root.append(section('Vitrine da loja',el('a',{class:'link-vitrine',href:publicLink.href,target:'_blank',rel:'noopener'},publicLink.href),
   button('Copiar link da vitrine',()=>run(async()=>{await navigator.clipboard.writeText(publicLink.href);notify('Link copiado.');}),'secundario'),
   !active?el('p',{},'Você pode cadastrar o estoque. A vitrine só fica disponível após a ativação da assinatura pela administração.'):null));
  const photo=input('logo',{type:'file',accept:imageTypes.join(',')});
  root.append(el('details',{id:'identidade'},el('summary',{},'Dados e identidade da loja'),form('Salvar dados',[
   ...locationControls(profile),
   text('Nome da loja','nome',company.nome,{required:true,minlength:2,maxlength:150}),
   text('WhatsApp com DDI e DDD','whatsapp',profile.whatsapp,{type:'tel',placeholder:'5514999999999'}),
   text('Cidade e estado','cidade',profile.cidade,{maxlength:100}),field('Logomarca (até 2 MB)',photo),
   profile.logo?field('Remover logomarca',input('remover_logo',{type:'checkbox'})):null,
  ],async data=>{
   const phone=digits(data.whatsapp);if(phone&&!/^[1-9]\d{9,14}$/.test(phone))throw new Error('Confira o WhatsApp com DDI e DDD.');
   const local=locationValues(data);
   const file=photo.files[0];if(file)validatePhotos([file]);
   let uploaded=null,saved=false;
   try{
    if(file)uploaded=await db.upload(company.id,file);
    const logo=uploaded||(data.remover_logo?null:profile.logo);
    await db.mutate('auto_perfis','PATCH',tenant,{...local,whatsapp:phone,cidade:data.cidade.trim(),logo});saved=true;
    if(company.nome!==data.nome.trim())await db.mutate('empresas','PATCH',{id:'eq.'+company.id},{nome:data.nome.trim()});
    if(profile.logo&&logo!==profile.logo)await db.removeMedia([profile.logo]).catch(()=>{});
    await render();notify('Dados da loja salvos.');
   }catch(error){if(uploaded&&!saved)await db.removeMedia([uploaded]).catch(()=>{});throw error;}
  })));
  logoPreview(photo, photoURL(profile.logo), 'automotivo', company.nome);
  if(rentalEnabled){
   root.append(section('Texto-padrão da locação',el('p',{},'Versão atual: '+(profile.locacao_texto_versao||1)+'. O texto salvo vale para as próximas propostas. Documentos anteriores conservam a versão original.'),
    el('p',{},'Você pode usar: {{nome}}, {{telefone}}, {{endereco}}, {{veiculo}}, {{loja}}, {{retirada}}, {{devolucao}}, {{diarias}}, {{diaria}} e {{total}}.'),
    form('Salvar texto-padrão',[field('Condições e responsabilidades da sua loja',el('textarea',{name:'texto',maxlength:20000,rows:12},profile.locacao_texto||''))],async data=>{
     await db.mutate('auto_perfis','PATCH',tenant,{locacao_texto:data.texto});await render();notify('Texto-padrão salvo para as próximas propostas.');
    })));
   const proposals=[];
   for(let offset=0;;offset+=100){const batch=await db.list('auto_locacao_propostas',{...tenant,order:'criado_em.desc,id',limit:100,offset});proposals.push(...batch);if(batch.length<100)break;}
   const proposalSection=section('Propostas de locação',el('p',{},'Confira os dados e a disponibilidade antes de aprovar. Aprovação e recebimento são etapas separadas.'),button('Atualizar propostas',()=>run(render),'secundario'));
   const act=(proposal,action)=>run(async()=>{await db.rpc('auto_locacao_decidir',{p_empresa:company.id,p_proposta:proposal.id,p_acao:action});await render();notify('Proposta atualizada.');});
   if(!proposals.length)proposalSection.append(el('p',{},'Nenhuma proposta recebida.'));
   for(const proposal of proposals)proposalSection.append(el('article',{class:'item'},el('h3',{},proposal.cliente+' · '+carName(proposal.veiculo)),
    el('p',{},proposal.retirada+' a '+proposal.devolucao+' · '+proposal.diarias+' diárias · '+currency(proposal.total)),
    el('p',{},'Situação: '+proposal.status+' · Pagamento: '+proposal.pagamento+' · Texto versão '+proposal.texto_versao),
    el('p',{},proposal.endereco),whatsapp(proposal.telefone,'Olá! Sobre a proposta de locação '+proposal.id+'.','WhatsApp do cliente'),
    el('div',{class:'linha'},button('Baixar PDF',()=>run(()=>downloadProposalPDF(proposal)),'secundario'),
     proposal.status==='simulacao'?button('Aprovar solicitação',()=>act(proposal,'aprovar')):null,
     proposal.status==='simulacao'?button('Recusar',()=>act(proposal,'recusar'),'secundario'):null,
     proposal.status==='aprovada'&&proposal.pagamento==='pendente'?button('Confirmar recebimento',()=>act(proposal,'confirmar_pagamento')):null,
     ['simulacao','aprovada'].includes(proposal.status)?button('Cancelar proposta',()=>act(proposal,'cancelar'),'secundario'):null)));
   root.append(proposalSection);
  }
  root.append(plansSection,section('Estoque',el('div',{class:'linha'},el('p',{},vehicles.filter(v=>v.status==='disponivel').length+' disponíveis'),el('p',{},vehicles.filter(v=>v.status==='vendido').length+' vendidos')),
   el('details',{},el('summary',{},'Cadastrar veículo'),vehicleForm(company,null,render,rentalEnabled))));
  const grid=el('div',{class:'estoque-grid'});
  const filter=select('situacao',[['disponivel','Disponíveis'],['vendido','Vendidos'],['todos','Todos']],'disponivel');filter.required=false;
  const draw=()=>{
   const visible=vehicles.filter(v=>filter.value==='todos'||v.status===filter.value);
   grid.replaceChildren(...visible.map(row=>el('article',{class:'veiculo-card'},carousel(row.fotos,carName(row)),section(carName(row),
    priceBlock(row),el('p',{},row.ano_fabricacao+'/'+row.ano_modelo+' · '+new Intl.NumberFormat('pt-BR').format(row.km)+' km'),
    el('p',{class:'status-estoque'},row.status==='vendido'?'Vendido · fora da vitrine':row.publicado?'Disponível · anúncio habilitado':'Oculto da vitrine'),
    row.status==='disponivel'&&row.publicado&&active?button('Compartilhar anúncio',()=>run(async()=>{
     const link=new URL('index.html',location.href);link.searchParams.set('loja',profile.slug);link.searchParams.set('veiculo',row.id);
     const title=carName(row),text=title+' · '+row.ano_fabricacao+'/'+row.ano_modelo+' · '+carPrice(row,currency);
     if(navigator.share){try{await navigator.share({title,text,url:link.href});return;}catch(error){if(error.name==='AbortError')return;}}
     await navigator.clipboard.writeText(link.href);notify('Link do anúncio copiado para compartilhar.');
    }),'secundario'):null,
    rentalEnabled&&row.status==='disponivel'&&row.publicado?button('Preparar publicação no Instagram',()=>run(()=>social.preview(row)),'secundario'):null,
    button(row.status==='vendido'?'Reativar anúncio':'Marcar como vendido',event=>run(async()=>{
     const action=event.currentTarget;action.disabled=true;
     try{await db.rpc('auto_vendido',{p_empresa:company.id,p_veiculo:row.id,p_vendido:row.status!=='vendido'});await render();notify(row.status==='vendido'?'Veículo reativado.':'Vendido. O veículo saiu da vitrine e permanece no histórico.');}
     finally{action.disabled=false;}
    }),row.status==='vendido'?'secundario':undefined),
    el('details',{},el('summary',{},'Editar veículo e fotos'),vehicleForm(company,row,render,rentalEnabled))))));
   if(!visible.length)grid.append(el('p',{},'Nenhum veículo nesta situação.'));
  };
  filter.addEventListener('change',draw);root.append(field('Mostrar estoque',filter),grid);draw();
  root.append(await growthPanel(db, company, 'automotivo', publicLink.href));
  root.append(el('details',{},el('summary',{},'Cadastrar outra loja'),create));
 }
 app.querySelector('#automotivo-panel')?.remove();app.append(root);
}
access('Painel da loja de veículos',render,true);



import { el, section, button, field, input, form, select, currency, dateKey, dateTime, digits, run, notify, whatsapp } from './ui.js';

const phases = [['novo','Novo'],['contato','Em contato'],['negociacao','Em negociação'],['ganho','Concluído'],['perdido','Encerrado sem negócio']];
const label = (entries,value) => entries.find(([key])=>key===value)?.[1] || value;
const money = (name='valor') => input(name,{type:'number',min:.01,max:999999999,step:'.01',required:true});

export async function growthPanel(db, company, segment, publicURL) {
  const root = section('Clientes, resultados e benefícios');
  root.id = 'crescimento';
  root.className = 'business-crescimento';
  let context = await db.rpc('business_beneficios',{p_empresa:company.id});
  let data;
  let request=0;
  let interval;
  const today=dateKey(new Date());
  let period={inicio:today.slice(0,8)+'01',fim:today};
  const locked=(title,plan,description)=>el('article',{class:'item'},el('h3',{},title),el('p',{},description),
    el('strong',{},'Requer '+plan+' ativo'),el('a',{href:'#planos',class:'botao-planos'},'Conhecer planos'));
  async function read(action='consultar',values={}) {
    const revision=++request;
    const nextContext=await db.rpc('business_beneficios',{p_empresa:company.id});
    let next;
    if(action !== 'consultar' && !nextContext.profissional) throw new Error('Seu plano mudou. Requer Profissional ativo para salvar esta alteração.');
    if(nextContext.profissional) next=await db.rpc('business_crescimento',{p_empresa:company.id,p_acao:action,p_dados:{...period,...values}});
    if(revision!==request)return;
    context=nextContext;data=next;
    draw();
  }
  const change=(action,values)=>read(action,values).then(()=>notify('Alteração salva.'));
  function draw() {
    root.replaceChildren(el('h2',{},'Clientes, resultados e benefícios'),
      el('p',{},'Plano mínimo e disponibilidade indicados em cada recurso. A ativação pela administração libera os benefícios; solicitar upgrade não realiza cobrança.'),
      button('Atualizar plano e benefícios',()=>run(()=>read()),'secundario'));
    if(!context.profissional) {
      root.append(locked(segment==='automotivo'?'Acompanhamento dos interessados':'Clientes e resultados','Profissional',
        segment==='alimentacao'?'Fidelidade configurável, clientes sem retorno e relatórios.':segment==='automotivo'?'Histórico de contato, etapa da negociação e próximo retorno.':'Lista de espera, lembretes manuais e clientes que autorizaram avisos de retorno.'),
        locked('Comparativos avançados','Premium','Compare os atendimentos ou pedidos concluídos entre períodos. No automotivo, acompanhe a distribuição dos interessados por etapa.'));
    } else {
      root.append(el('p',{class:'business-disponivel'},'Disponível · Profissional'+(context.premium?' e Premium':'')));
      const start=input('inicio',{type:'date',value:period.inicio,required:true});
      const end=input('fim',{type:'date',value:period.fim,required:true});
      root.append(form('Atualizar resultados',[field('De',start),field('Até',end)],async values=>{period={inicio:values.inicio,fim:values.fim};await read();}));
      const returning=(data.clientes||[]).filter(row=>row.visitas>=2).length;
      root.append(section('Resultados do período',
        el('div',{class:'business-indicadores'},
          ...(segment==='automotivo'?[['Interessados cadastrados · histórico',data.contatos_total]]:[['Concluídos',data.feitos],['Cancelados',data.cancelados]]).map(([name,value])=>el('article',{class:'item'},el('small',{},name),el('strong',{},String(value))))),
        el('p',{},'Recebimentos '+currency(data.recebido)+' · Devoluções '+currency(data.devolvido)+' · Despesas registradas '+currency(data.despesas)),
        el('p',{},'Saldo após despesas registradas: '+currency(data.recebido-data.devolvido-data.despesas)+'. Este saldo não é lucro contábil; custos não cadastrados não entram no cálculo.'),
        el('p',{},segment==='alimentacao'?'Recebimentos e despesas seguem as datas do caixa. Concluídos seguem a data do pedido.':segment==='automotivo'?'Recebimentos são os lançamentos financeiros registrados. O preço de um anúncio vendido não é tratado como dinheiro recebido.':'Recebimentos dos atendimentos deste período com pagamento confirmado e sem cancelamento. A data de pagamento não é registrada separadamente na agenda.'),
        segment!=='automotivo'?el('p',{},returning+' clientes com dois ou mais atendimentos ou pedidos concluídos no histórico.'):null));
      if(context.premium)root.append(section('Comparativos · Premium',
        el('p',{},data.comparativo?'Concluídos: '+data.comparativo.atual+' no período selecionado e '+data.comparativo.anteriores+' entre '+data.comparativo.inicio_anterior+' e '+data.comparativo.fim_anterior+'.':'Sem dados para comparação.'),
        segment==='automotivo'?el('div',{},...phases.map(([key,name])=>el('p',{},name+': '+(data.funil?.[key]||0)))):null));
      else root.append(locked('Comparativos avançados','Premium','Comparação com o período anterior e, no automotivo, totais por etapa da negociação.'));
      if(segment==='automotivo') leads();
      else customers();
      if(segment==='alimentacao')loyalty();
      else if(segment!=='automotivo')waitlist();
      if(segment!=='alimentacao')finance();
    }
    root.append(section('Automações · Premium',el('p',{},'Aguardando conexão com a plataforma oficial do WhatsApp Business. Não há disparo automático ativo. A franquia e os custos serão informados antes da contratação desse recurso.'),
      !context.premium?el('a',{href:'#planos',class:'botao-planos'},'Ver plano Premium'):el('strong',{},'Seu plano inclui a categoria de automações; integração ainda pendente.')));
    if(segment==='alimentacao')root.append(section('Rastreamento de entrega · Premium',el('p',{},context.premium?'Disponível nos pedidos que já saíram para entrega: gere o link do entregador na área Pedidos e fila. O entregador inicia o compartilhamento e mantém a página aberta.':'Requer Premium ativo. Compartilhamento iniciado pelo entregador e visível ao cliente enquanto o pedido estiver em entrega.')));
  }
  function customers() {
    const cutoff=Date.now()-data.config.retorno_dias*86400000;
    const inactive=(data.clientes||[]).filter(row=>Date.parse(row.ultimo)<cutoff);
    const block=section('Clientes sem retorno · Profissional',
      form('Salvar intervalo de retorno',[field('Dias desde a última visita ou pedido',input('retorno_dias',{type:'number',min:1,max:365,value:data.config.retorno_dias,required:true}))],values=>change('configurar',{retorno_dias:Number(values.retorno_dias)})),
      el('p',{},segment==='clinica'?'Intervalo administrativo definido pela clínica; não é recomendação de tratamento. Só mostramos o botão de convite para quem autorizou esse contato.':'O botão de convite só aparece para clientes que autorizaram mensagens de retorno. O envio é manual pelo WhatsApp.'));
    for(const row of inactive.slice(0,100))block.append(el('article',{class:'item'},el('h3',{},row.cliente),el('p',{},'Último atendimento ou pedido: '+dateTime(row.ultimo)+' · '+row.visitas+' no histórico'),
      row.autorizado?whatsapp(row.telefone,'Olá, '+row.cliente+'! Aqui é da '+company.nome+'. Quando quiser voltar, nosso link é '+publicURL,'Preparar convite no WhatsApp'):el('small',{},'Sem autorização para convite de retorno.')));
    if(!inactive.length)block.append(el('p',{},'Nenhum cliente ultrapassou o intervalo definido.'));
    if(inactive.length>100)block.append(el('p',{},'Exibindo os primeiros 100 de '+inactive.length+' clientes.'));
    root.append(block);
  }
  function waitlist() {
    const reminders=section('Próximos atendimentos · Profissional',el('p',{},'Próximas 48 horas. O botão prepara uma mensagem; você confere e envia pelo WhatsApp.'));
    for(const row of (data.lembretes||[]).slice(0,100))reminders.append(el('article',{class:'item'},el('h3',{},row.cliente+' · '+dateTime(row.inicio)),
      el('p',{},row.confirmado_em?'Presença confirmada pelo cliente':'Aguardando confirmação do cliente'),
      whatsapp(row.telefone,'Olá, '+row.cliente+'! Lembrete do atendimento na '+company.nome+' em '+dateTime(row.inicio)+'. Pode confirmar sua presença? Se precisar alterar o horário, use o link Gerenciar meu agendamento que recebeu na reserva.','Preparar lembrete')));
    if(!data.lembretes?.length)reminders.append(el('p',{},'Nenhum atendimento nas próximas 48 horas.'));
    const queue=section('Lista de espera · Profissional',el('p',{},'Solicitações por serviço, profissional e dia. Ao liberar um horário, confira a agenda e ofereça a vaga pelo WhatsApp. O convite não reserva o horário.'),
      el('p',{},data.espera_total+' solicitações abertas · até 100 exibidas.'));
    for(const row of data.espera||[])queue.append(el('article',{class:'item'},el('h3',{},row.cliente+' · '+row.dia.split('-').reverse().join('/')),
      el('p',{},'Serviço: '+(row.servico_nome||row.servico_id)+' · Profissional: '+(row.profissional_nome||row.profissional_id)),
      whatsapp(row.telefone,'Olá, '+row.cliente+'! Aqui é da '+company.nome+'. Você pediu um aviso sobre disponibilidade para '+row.dia.split('-').reverse().join('/')+'. Confira os horários atuais e reserve em '+publicURL,'Oferecer vaga pelo WhatsApp'),
      button('Marcar contato realizado',()=>run(()=>change('espera',{id:row.id,status:'contatado'})),'secundario'),
      button('Marcar como agendado',()=>run(()=>change('espera',{id:row.id,status:'agendado'})),'secundario'),
      button('Encerrar solicitação',()=>run(()=>change('espera',{id:row.id,status:'cancelado'})),'secundario')));
    root.append(reminders,queue);
  }
  function loyalty() {
    const cfg=data.config;
    const result=el('div',{role:'status'});
    const phone=input('telefone',{type:'tel',required:true,placeholder:'5511999999999'});
    root.append(section('Fidelidade · Profissional',
      el('p',{},'Um ponto por pedido entregue e com pagamento confirmado, a partir da primeira ativação. Pedidos com devolução registrada não pontuam. O benefício é entregue pelo estabelecimento; nenhum desconto é aplicado automaticamente.'),
      form('Salvar regras da fidelidade',[
        field('Ativar fidelidade',input('fidelidade_ativa',{type:'checkbox',checked:cfg.fidelidade_ativa})),
        field('Pedidos necessários por benefício',input('fidelidade_meta',{type:'number',min:2,max:100,value:cfg.fidelidade_meta,required:true})),
        field('Benefício oferecido',input('fidelidade_premio',{maxlength:200,value:cfg.fidelidade_premio,placeholder:'Ex.: uma bebida escolhida pela loja'})),
      ],values=>change('configurar',{fidelidade_ativa:!!values.fidelidade_ativa,fidelidade_meta:Number(values.fidelidade_meta),fidelidade_premio:values.fidelidade_premio.trim()})),
      form('Consultar saldo',[field('WhatsApp do cliente com DDI e DDD',phone)],async()=>{
        const telephone=digits(phone.value);
        const redemptionId=crypto.randomUUID();
        const balance=await db.rpc('business_fidelidade',{p_empresa:company.id,p_telefone:telephone});
        result.replaceChildren(el('p',{},balance.pontos+' pontos · Meta '+balance.meta+' · '+balance.premio),
          balance.pontos>=balance.meta?button('Registrar benefício entregue',event=>run(async()=>{
            const control=event.currentTarget;
            control.disabled=true;
            try {
            if(!confirm('Confirma que o benefício foi entregue ao cliente?'))return;
            await db.rpc('business_fidelidade',{p_empresa:company.id,p_telefone:telephone,p_resgatar:true,p_id:redemptionId});
            result.replaceChildren(el('p',{},'Entrega do benefício registrada. Consulte novamente para ver o saldo.'));
            } finally { control.disabled=false; }
          })):null,
          ...(balance.resgates||[]).map(row=>el('p',{},'Benefício entregue em '+dateTime(row.criado_em)+' · '+row.premio)));
      }),result));
  }
  function leads() {
    const block=section('Interessados · Profissional',el('p',{},data.contatos_total+' registros · exibindo até 100. Cadastre contatos recebidos pelo WhatsApp ou use o formulário na página de cada veículo.'),
      el('details',{},el('summary',{},'Cadastrar interessado'),form('Cadastrar contato',[
        field('Nome',input('cliente',{required:true,minlength:2,maxlength:100})),field('WhatsApp com DDI e DDD',input('telefone',{type:'tel',required:true})),
        field('Veículo procurado',input('interesse',{maxlength:250,required:true})),field('Interesse',select('finalidade',[['compra','Compra'],['locacao','Locação']])),
        field('Próximo retorno',input('retorno_em',{type:'date'})),field('Observações',el('textarea',{name:'nota',maxlength:1000})),
      ],values=>change('contato',{...values,telefone:digits(values.telefone)}))));
    for(const row of data.contatos||[])block.append(el('details',{},el('summary',{},row.cliente+' · '+label(phases,row.status)+(row.retorno_em?' · Retorno '+row.retorno_em:'')),
      el('p',{},row.interesse+' · '+(row.finalidade==='locacao'?'Locação':'Compra')),
      el('p',{},row.ultimo_contato?'Último contato registrado: '+dateTime(row.ultimo_contato):'Sem contato registrado'),
      whatsapp(row.telefone,'Olá, '+row.cliente+'! Aqui é da '+company.nome+', sobre seu interesse em '+row.interesse+'.','Preparar contato no WhatsApp'),
      form('Salvar acompanhamento',[
        field('Etapa',select('status',phases,row.status)),field('Próximo retorno',input('retorno_em',{type:'date',value:row.retorno_em})),
        field('Observações',el('textarea',{name:'nota',maxlength:1000},row.nota)),field('Fiz contato agora',input('contatado',{type:'checkbox'})),
      ],values=>change('contato',{...values,id:row.id,contatado:!!values.contatado}))));
    root.append(block);
  }
  function finance() {
    let id=crypto.randomUUID();
    root.append(el('details',{},el('summary',{},segment==='automotivo'?'Registrar recebimento ou despesa · Profissional':'Registrar despesa · Profissional'),
      form('Salvar lançamento',[
        field('Tipo',select('tipo',segment==='automotivo'?[['entrada','Recebimento'],['despesa','Despesa']]:[['despesa','Despesa']])),
        field('Descrição',input('descricao',{required:true,minlength:2,maxlength:250})),field('Valor (R$)',money()),field('Data',input('data',{type:'date',value:today,required:true})),
      ],async values=>{await change('movimento',{...values,id,valor:Number(values.valor)});id=crypto.randomUUID();})));
  }
  await read();
  interval=setInterval(async()=>{
    if(!root.isConnected){clearInterval(interval);return;}
    if(document.hidden)return;
    try {
      const next=await db.rpc('business_beneficios',{p_empresa:company.id});
      if(next.nivel!==context.nivel){await read();notify('Seu acesso foi atualizado conforme o plano ativo. Atualize o painel para refletir a mudança também no cabeçalho.');}
    }catch(error){notify(error.message,true);}
  },30000);
  return root;
}

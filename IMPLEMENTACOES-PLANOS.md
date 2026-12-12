# Benefícios por plano — 12/12/2026

Os preços permanecem Essencial R$ 29,90, Profissional R$ 59,90 e Premium R$ 99,90 por mês. A solicitação de upgrade registra interesse; a administração ativa a assinatura ou teste. Não existe cobrança automática integrada.

## Entregue

- Alimentação / Essencial: uma foto opcional por produto até 2 MB, adicionais e repetição de pedido como rascunho para revisão. Produtos e adicionais são validados no cardápio atual; nenhum preço antigo é reutilizado e nenhum pedido é enviado automaticamente. O link privado do pedido permite repeti-lo. O último link é guardado apenas na sessão do navegador.
- Profissional / alimentação: regras de fidelidade, consulta e registro de resgates; um ponto por pedido entregue e pago, sem devolução registrada, desde a primeira ativação. As regras são definidas pela loja e não aplicam desconto automático.
- Profissional / clínica e barbearia: lista de espera por dia, serviço e profissional; próximos atendimentos com mensagens preparadas para envio manual; lista de clientes sem retorno, com contato disponível somente após autorização do cliente.
- Confirmação de presença pelo cliente por link privado de reserva, separada da confirmação de pagamento. Alterar o horário apaga a confirmação anterior.
- Profissional / automotivo: cadastro de interessados, etapas, observações, último contato e próxima data de retorno. A página do veículo recebe formulário de interesse quando a assinatura permite. A locação com propostas/PDF permanece no Profissional.
- Relatórios Profissional nos quatro módulos: concluídos, recebimentos e despesas registradas; saldo explicitamente separado de lucro. Nos serviços, os recebimentos são associados à data do atendimento porque a agenda antiga não registra uma data de pagamento separada. O automotivo usa lançamentos financeiros reais, não o preço dos anúncios.
- Premium: comparação de concluídos com período anterior de mesma duração; no automotivo, totais por etapa do funil.
- Premium / alimentação: link privado do entregador, geolocalização iniciada por ele e atualização enquanto a página permanece aberta. O cliente vê a última posição por seu link privado de pedido. As posições deixam de aparecer ao concluir a entrega, após dez minutos sem atualização, ao expirar o link de 24 horas ou ao perder o Premium. O botão de parada remove a posição atual.
- O servidor verifica propriedade da empresa, plano, ativação e vencimento em cada operação paga. Solicitar upgrade não libera acesso. O painel de benefícios consulta alterações de nível a cada 30 segundos enquanto está visível, e permite atualização manual.

## Integração pendente

Não há envio automático de WhatsApp habilitado. Os painéis e os planos indicam a dependência da integração oficial e da definição de franquia/custo. Lembretes e convites atuais abrem mensagens para conferência e envio manual pelo estabelecimento. Não foram enviados contatos a clientes durante a implementação.

## Validação

Testes de JavaScript cobrem compra/repetição com preços atuais, planos, mudança de nível, consentimento, presença, lista de espera, pedido por etapas, caixa, horários e automotivo. Testes SQL usam dados temporários com rollback para conferir isolamento entre empresas, bloqueios por plano, vencimento, fidelidade, resgate duplicado, confirmação e ciclo de rastreamento. Não houve simulação de compra com cobrança real nem teste físico de GPS em celular.

Os objetos novos ficam em esquema privado, sem acesso direto às tabelas pelo cliente; funções públicas delegam a operações que verificam autorização ou um código privado da reserva/pedido. Migrações preservam os contratos anteriores.

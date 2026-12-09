# desenvolve-business

## Módulo de barbearia

| Acesso | Rota | Uso |
| --- | --- | --- |
| Administração geral | `barbearia/admin.html` | Gerenciar plano, vencimento e ativação. |
| Painel da barbearia | `barbearia/painel.html` | Cadastrar a empresa, configurar e operar a agenda. |
| Agendamento | `barbearia/index.html?loja=ENDERECO` | Consultar horários e reservar sem login. |

No painel da barbearia, copie o link público da empresa e cadastre pelo menos um
profissional, um serviço e um expediente. A administração geral precisa ativar a
assinatura para habilitar as reservas. O agendamento usa o fuso de Brasília com
consulta para os próximos 60 dias. No checkout, o cliente pode copiar a chave Pix
da empresa. Confirme o pagamento na agenda depois de conferir o recebimento.
Os atalhos de WhatsApp abrem uma conversa com mensagem preenchida.

O módulo reutiliza a tabela `empresas` e o Supabase Auth existentes. As páginas
estáticas são independentes. O cliente HTTP e os componentes DOM reutilizáveis
ficam em `core/`. O banco restringe dados administrativos por proprietário e
expõe à página pública somente o catálogo, os horários e o retorno da reserva.

### Publicação

O GitHub Pages serve as páginas estáticas. Em outro ambiente Supabase, mantenha
a tabela pública existente `empresas` com suporte a `barbearia` e suas políticas
de proprietário antes de aplicar a migração em `supabase/migrations/`.
Configure a URL do projeto e a chave **publishable** em `core/supabase.js`.

Em **Authentication → URL Configuration**, adicione o endereço completo de
`barbearia/painel.html` às URLs de redirecionamento permitidas. Para cadastro
por e-mail de clientes externos, configure o SMTP do projeto. Para conceder
acesso geral a uma conta confirmada e autorizada, use o SQL Editor do projeto
com o e-mail dessa conta:

```sql
insert into business_private.administradores (usuario)
select id from auth.users
where lower(email) = lower('EMAIL_DA_CONTA') and email_confirmed_at is not null
on conflict do nothing;
```

Execute `supabase/tests/barbearia.sql` pelo SQL Editor para validar as regras do
módulo. O teste reverte seus dados temporários.

## Gestão Profissional de Alimentação

Em `central.html`, salve um plano **Profissional (R$ 59,90/mês)** ou Premium
ativo (ou teste) e selecione **Gestão Profissional → Liberada**. A liberação é
salva ao selecionar. O proprietário não pode alterar o plano nem liberar a
função. O plano Essencial mantém cardápio, pedidos e atualização manual.

O painel de alimentação inclui fila de preparo, previsão configurável e caixa.
A fila inclui pedidos pendentes de dias anteriores. O cálculo distribui as
unidades de alimento entre as vagas simultâneas da cozinha, considerando o
tempo decorrido desde o início do preparo, com margem de variação. Bebidas e
sobremesas não acrescentam unidades de cozinha; pedidos só desses itens usam
uma unidade mínima. A previsão não inclui o trajeto e não confirma eventos
físicos. A equipe confirma preparo, saída, retirada e entrega.

O caixa separa vendas pela data do pedido de recebimentos pela data da
confirmação, no fuso `America/Sao_Paulo`. Confirmações geram um único registro
financeiro, mesmo com tentativas repetidas. Recebimentos anteriores à migração
são sinalizados com data aproximada. Despesas e devoluções são registros
imutáveis; devoluções ficam limitadas ao saldo efetivamente recebido do pedido.
Cancelar não devolve dinheiro. O saldo inicial é informado uma vez por dia,
sem transporte automático de saldo. A conferência registra saldo calculado,
informado e diferença; novas movimentações exigem nova conferência, preservando
a anterior. Este saldo reúne dinheiro e meios eletrônicos, não representa lucro.

Validação:

- `node --experimental-vm-modules tests/alimentacao_sequencia.mjs`
- `node --experimental-vm-modules tests/alimentacao_gestao.mjs`
- `supabase/tests/alimentacao_gestao.sql` e
  `supabase/tests/alimentacao_modalidades.sql` no SQL Editor (fixtures revertidas).

## Automotivo

- Painel dos lojistas: `automotivo/painel.html`.
- Vitrine individual: `automotivo/index.html?loja=ENDERECO`.
- Administração: `central.html`, segmento Automotivo. Somente a central altera assinatura e teste.

Os veículos são persistidos por empresa no Supabase. O lojista cadastra marca, modelo,
versão, anos, preço e quilometragem; marca equipamentos e informa câmbio e combustível.
Cada veículo tem até quatro fotos. O painel valida o lote antes do primeiro upload e o
bucket `automotivo-midia` limita cada arquivo a **2.000.000 bytes** (2 MB), com JPG,
PNG, WebP e AVIF. Sem fotos, usa um contorno de carro no padrão escuro e dourado.
A primeira foto preenchida é a capa; o cartão permite deslizar e usar Anterior/Próxima.

Marcar como vendido oculta o anúncio em novas consultas públicas imediatamente e mantém
o registro privado. Vitrines já abertas consultam o estoque a cada 15 segundos e quando
voltam ao primeiro plano. Reativar devolve o anúncio ao catálogo se a opção Exibir na
vitrine estiver marcada e a assinatura estiver ativa. Links de carros indisponíveis
mostram um aviso. Equipamentos são informados pela loja; Completo não marca itens sozinho.
As fotos ficam em bucket público; retirar um anúncio do catálogo não revoga URLs de fotos.

Validação: `node --experimental-vm-modules tests/automotivo.mjs` e
`supabase/tests/automotivo.sql` (dados temporários revertidos). A base SQL verifica
isolamento por loja, limites, assinatura, vendido e reativação. O teste JS usa os
módulos reais com DOM simulado; não substitui a revisão visual no navegador.

O cadastro automotivo usa listas dependentes de marca e modelo, com busca dentro dos
modelos da marca. A cópia local em `automotivo/catalogo/` contém a relação fornecida
pela API pública documentada em https://deividfortuna.github.io/fipe/; a procedência,
a data e as contagens ficam em `origem.json`. A manutenção pode atualizar os arquivos
com `python scripts/atualizar-catalogo-auto.py` (consome consultas da API do fornecedor).
A aplicação em produção lê os arquivos estáticos do próprio site, sem chave de API.
O catálogo não consulta placas nem preenche quilometragem, preço ou equipamentos.
Nomes antigos fora da base são preservados na edição como "cadastro atual".
O cabeçalho e os cartões de planos reutilizam os mesmos componentes das clínicas e
barbearias. Solicitações de upgrade passam pelas políticas de proprietário do Automotivo.

## Locação no plano Profissional/Premium

O lojista pode oferecer venda, locação ou ambas. A locação ativa no plano Profissional
ou Premium inclui formulário de simulação com nome, WhatsApp, período e endereço por
CEP (ViaCEP; número e complemento manuais), proposta privada e PDF para impressão.
Os valores são calculados no servidor, sem depender do valor enviado pelo navegador.
O texto-padrão da loja aceita variáveis descritas no painel e é copiado para cada
proposta com a versão usada; editar o texto não muda propostas anteriores.

A proposta começa como simulação, sem reserva nem confirmação de pagamento. Somente
seu proprietário pode aprovar/recusar/cancelar e confirmar o recebimento separadamente.
Aprovações concorrentes são serializadas por carro, e períodos aprovados sobrepostos
são rejeitados. O período usa datas e diárias; os horários devem ser ajustados com a loja.
O PDF é uma proposta com as condições fornecidas pela loja, não uma declaração de que
a contratação e os procedimentos já estão concluídos. Sem texto, o PDF informa a ausência.

PDF-LIB 1.17.1 é distribuído localmente com licença MIT. O PDF usa fonte com suporte a
português; símbolos incompatíveis geram um aviso, sem alterar cláusulas silenciosamente.
Testes: `node tests/locacao-pdf.mjs`, `node tests/instagram-integration.mjs`,
`node --experimental-vm-modules tests/automotivo.mjs` e `supabase/tests/locacao_propostas.sql`.
As amostras de PDF usadas nos testes são temporárias; não contêm dados de clientes reais.

A integração Instagram tem código de conexão por lojista e publicação revisada, mas
fica fechada enquanto faltarem os segredos e a liberação central. Veja a preparação
em `supabase/functions/automotivo-instagram/README.md`. OAuth e publicação foram
verificados com respostas simuladas, e ainda exigem conta real e aprovação Meta.

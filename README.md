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

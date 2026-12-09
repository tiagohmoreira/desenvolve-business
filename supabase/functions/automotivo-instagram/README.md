# Instagram automotivo

A função verifica a sessão do Supabase com `/auth/v1/user` e valida o proprietário e
plano no servidor. `verify_jwt=false` permite o callback OAuth sem sessão; isso não
desativa a verificação de sessão nas ações do painel. O callback usa estado aleatório,
com hash, validade de dez minutos e consumo único. Credenciais são cifradas com AES-GCM;
tabelas internas não têm privilégios para `anon` ou `authenticated`.

## Ativação central, uma vez por plataforma

1. Criar/configurar um aplicativo Meta com Instagram Login e as permissões
   `instagram_business_basic` e `instagram_business_content_publish`.
2. Configurar a URL de retorno exatamente como
   `https://bwdigoqoicfxihhvzanq.supabase.co/functions/v1/automotivo-instagram?action=callback`.
3. No gerenciador de Secrets das Edge Functions do Supabase, cadastrar `IG_APP_ID`,
   `IG_APP_SECRET` e `IG_TOKEN_KEY` (segredo aleatório com pelo menos 32 caracteres).
   Não colocar esses valores no Git, no navegador ou em conversas.
4. Testar com uma conta profissional autorizada no aplicativo. Preparar política de
   privacidade, instruções de exclusão de dados, demonstração e demais itens exigidos
   pela Meta. Obter Advanced Access/App Review para atender lojas de terceiros.
5. Somente depois dos testes e da liberação, definir `IG_PUBLICATION_ENABLED=true`.
   Enquanto essa variável ou as credenciais faltarem, a interface mostra preparação.

`IG_REDIRECT_URI` e `IG_PANEL_URL` são opcionais para mudar os endereços. Os valores
padrão apontam para este projeto. Os lojistas usam a autorização oficial pelo painel;
ninguém deve solicitar suas senhas. A autorização tem validade e pode precisar ser
renovada por Reconectar. Desconectar remove a credencial armazenada pela Desenvolve;
a pessoa também pode revogar o aplicativo nas configurações do Instagram.

O envio usa JPEGs preparados no navegador, até quatro imagens de até 2 MB. O cliente
revisa a legenda antes de solicitar o envio. Uma chave de operação protege contra
reenvios concorrentes. Se a confirmação do Instagram se perder após o envio, o estado
fica incerto: é necessário conferir o perfil antes de repetir. Nenhuma publicação
real foi feita na preparação. Sem credenciais/configuração, nenhum pedido vai à Meta.

As imagens temporárias são removidas pelo painel depois de uma confirmação recebida.
Operações interrompidas ou incertas podem deixar imagens temporárias para conferência
posterior; não apagar enquanto a Meta ainda puder precisar da imagem. Há testes
simulados de OAuth/publicação e segurança; teste real e análise Meta ainda são necessários.

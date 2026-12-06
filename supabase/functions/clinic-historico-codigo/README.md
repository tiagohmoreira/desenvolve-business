# Envio do código de Meus atendimentos

Na Meta, conecte o número oficial da clínica e aprove um modelo de autenticação com botão de copiar código. Configure a validade do modelo para 10 minutos.

Nos segredos da função no Supabase, cadastre:

| Segredo | Valor |
| --- | --- |
| CLINIC_WHATSAPP_SLUG | brasil-estetica |
| CLINIC_WHATSAPP_PHONE_ID | ID do número remetente na Meta |
| CLINIC_WHATSAPP_TOKEN | Token de acesso com permissão de enviar mensagens |
| CLINIC_WHATSAPP_GRAPH_VERSION | Versão da Graph API usada pela integração |
| CLINIC_WHATSAPP_AUTH_TEMPLATE | Nome exato do modelo aprovado |
| CLINIC_WHATSAPP_AUTH_LANGUAGE | Idioma exato do modelo (padrão pt_BR) |

Aplique a migração desta alteração, implante a função clinic-historico-codigo e valide em uma reserva de teste da Estética Brasil antes de publicar o botão na agenda. A função usa os segredos padrão SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. O painel da clínica continua usando o campo WhatsApp para o botão de contato. O envio de confirmações de reserva e reagendamento tem uma fila própria.

[Documentação da Meta sobre o modelo de autenticação](https://www.postman.com/meta/whatsapp-business-platform/request/6vkv46u/create-authentication-template-w-otp-copy-code-button)

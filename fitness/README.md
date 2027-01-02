# Fitness

Modalidade integrada à Desenvolve Business. Usa o tema claro/dourado compartilhado e a central de assinaturas existente.

## Uso

1. O profissional entra em `painel.html`, cria sua empresa e cadastra os alunos com o e-mail de acesso.
2. A administração ativa a assinatura ou libera o teste na central.
3. O profissional organiza cada dia da semana com grupo, exercícios, séries, repetições, descanso e ilustração. Salvar sem exercícios deixa o dia como descanso.
4. O convite é aberto no WhatsApp para envio manual. O aluno cria/confirma sua conta com o e-mail cadastrado.
5. Em `index.html`, o aluno inicia, pausa, retoma e finaliza o treino. O banco guarda o cronômetro, o progresso, as cargas e o histórico.

A agenda de aulas, o pacote contratado e a data de renovação são geridos pelo profissional. Aula realizada e treino concluído são contagens separadas. Ilustrações esquemáticas são referências visuais; o profissional define o exercício e suas orientações.

O login por telefone/OTP e o envio automático de mensagens não estão incluídos nesta versão. Não há prescrição de treino por IA.

## Verificação

- `node tests/fitness.mjs`: cronômetro e validação.
- Instale `jsdom` em um diretório temporário e execute `BUSINESS_TEST_REQUIRE=/caminho/package.json node tests/fitness-dom.mjs owner` e a variante `student`.
- `supabase/tests/fitness.sql`: testes de acesso, assinatura, agenda e sessões em transação com rollback. Não persiste contas ou dados de teste.

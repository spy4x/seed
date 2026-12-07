---
slug: excluir-conta-e-exportar-dados-gdpr
language: pt-BR
translationOf: account-deletion-and-data-export-gdpr
title: "Exclusão de conta e exportação de dados num SaaS, do jeito certo"
seoTitle: "Excluir conta e exportar dados pela GDPR num SaaS: como fazer"
description: "Como deixar alguém excluir a conta do seu SaaS e baixar os próprios dados pela GDPR, sem apagar o trabalho da equipe nem continuar cobrando um cartão."
tldr:
  - Peça a senha, encerre todas as sessões e exclua de vez só depois de 7 dias. Entrar na conta nesse prazo restaura tudo.
  - Recuse a exclusão enquanto a pessoa for dona de um grupo que outros usam ou de um plano que ainda cobra, e diga o nome de cada grupo.
  - O conteúdo em grupos compartilhados fica, assinado como "Usuário excluído". Todo o resto sobre a pessoa sai numa transação.
  - A exportação é um ZIP de JSON e CSV montado em segundo plano, só com os dados da própria pessoa, um pedido por dia.
topic: Guias
intro: "Todo SaaS precisa deixar as pessoas saírem e levarem seus dados. A versão fácil apaga uma linha e despeja uma tabela. Aqui está a versão que não destrói o trabalho compartilhado de uma equipe nem continua cobrando um cartão, com o código testado do Seed como exemplo."
relatedFeature: sign-in
coverAlt: "Um canteiro elevado de plantas violeta com um trecho de terra fresca onde uma planta foi retirada e, ao lado, uma caixa violeta lacrada com uma folha na tampa."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-09T09:00:00Z
newsletter: true
devto: false
---

Para fazer exclusão de conta e exportação de dados direito num SaaS, peça a senha de novo, encerre
a sessão da pessoa em todos os aparelhos e exclua de vez só depois de uma espera curta que um login
desfaz. Recuse a exclusão enquanto ela levaria junto dados compartilhados de outras pessoas ou
deixaria uma assinatura cobrando um cartão que ninguém mais alcança. Para a exportação, monte em
segundo plano um arquivo com tudo sobre a pessoa, nunca dados de outra pessoa nem segredos, e
entregue por um link de vida curta. Isso cobre os direitos de acesso, apagamento e portabilidade da
GDPR sem os dois desastres clássicos: uma equipe perdendo o espaço compartilhado e um fantasma
continuando a pagar você.

O Seed, meu template gratuito de SaaS, traz as duas coisas. Este post mostra como elas funcionam e
por quê, com links para o código e os testes, e termina com o que o Seed ainda não faz.

## O que a GDPR pede de verdade?

Três direitos e um prazo. Não sou advogado, então aqui está
[o texto do regulamento](https://eur-lex.europa.eu/eli/reg/2016/679/oj):

- **Acesso (artigo 15).** A pessoa pode receber uma cópia dos dados pessoais que você guarda sobre
  ela.
- **Apagamento (artigo 17).** A pessoa pode pedir que você apague os dados dela "sem demora
  injustificada", com exceções como obrigações legais e processos judiciais.
- **Portabilidade (artigo 20).** A pessoa pode receber os dados que forneceu "num formato
  estruturado, de uso corrente e de leitura automática", para levar a outro lugar.
- **O prazo (artigo 12).** Você responde em até um mês, de graça. Se os pedidos forem
  "manifestamente infundados ou excessivos, nomeadamente devido ao seu caráter repetitivo", você
  pode recusar ou cobrar.

Um botão que a própria pessoa aperta resolve tudo isso em segundos e poupa você de fazer na mão,
por e-mail. Não é à toa que ele está no [checklist de lançamento](/pt-BR/saas-launch-checklist).

## Como a exclusão de conta deve funcionar?

No Seed ela começa no perfil, na página "Excluir conta", e segue assim
([libs/server/auth/account-deletion.ts](https://github.com/spy4x/seed/blob/main/libs/server/auth/account-deletion.ts)):

1. **Peça a prova de novo.** O diálogo pede a senha e, com a verificação em duas etapas ligada, o
   código do app autenticador. Quem entra só com Google ou GitHub entra por eles mais uma vez. Uma
   sessão roubada sozinha não exclui ninguém
   ([apps/api/routes/auth-account-deletion.ts](https://github.com/spy4x/seed/blob/main/apps/api/routes/auth-account-deletion.ts)).
2. **Veja o que impede**, antes mesmo de ler a senha, para ninguém digitá-la à toa (próxima
   seção).
3. **Exclusão suave e saída de todos os aparelhos.** A conta some na hora, todas as sessões
   terminam e os convites pendentes para os grupos da pessoa são revogados.
4. **Espere 7 dias** (`ACCOUNT_DELETION_GRACE_DAYS`). Um e-mail diz o dia em que a conta será
   apagada e vai só para um endereço confirmado, então quem ocupa um não confirmado não descobre
   nada.
5. **Entrar na conta durante a espera restaura a conta**, e outro e-mail avisa. As sessões nos
   outros aparelhos continuam encerradas.
6. **Exclua de vez** quando a espera acabar, como uma tarefa na fila, com uma rodada noturna de
   reserva.

Por que esperar? Porque "apaguei minha conta sem querer" e "alguém no meu notebook apagou" são
chamados de suporte reais, e uma semana não custa nada para você. A GDPR pede apagamento sem demora
injustificada; uma semana dentro do prazo de um mês não é injustificada. Convidados são a exceção:
eles não têm senha para voltar, então a conta deles sai na hora.

## O que deve impedir uma exclusão?

Duas coisas, e o Seed diz o nome de cada grupo envolvido para a pessoa saber o que resolver:

| A pessoa é dona de um grupo que…            | O que o Seed diz                       | Por que isso trava                                     |
| ------------------------------------------- | -------------------------------------- | ------------------------------------------------------ |
| outras pessoas ainda usam                   | "Transfira-o ou remova essas pessoas." | Apagá-lo apagaria as notas delas também.               |
| tem um plano pago que ainda renova          | "Cancele o plano primeiro."            | O provedor de pagamento continuaria cobrando o cartão. |
| tem um plano cancelado que vai até uma data | "Espere ele terminar.", com a data     | O grupo e o período já pago sumiriam antes da hora.    |

A checagem roda três vezes: antes do pedido, de novo com as linhas travadas dentro dele e uma
última vez logo antes da exclusão definitiva. A última pega uma assinatura que chegou durante a
espera: essa conta continua com exclusão suave, e a rodada noturna tenta de novo. Posse e papéis
funcionam como explica o [post sobre grupos e papéis](/pt-BR/blog/saas-multi-inquilino-grupos-papeis-postgres),
e o [post sobre cobrança por usuário](/pt-BR/blog/cobranca-por-usuario-stripe-webhooks) mostra por
que o número de assentos dos outros grupos se corrige sozinho quando um membro sai assim.

## O que é apagado e o que fica?

A exclusão definitiva é uma transação só. As últimas quatro linhas dela:

```ts
await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
await handOverBinnedGroups(tx, userId)
await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
await tx`DELETE FROM auth_users WHERE id = ${userId}`
```

O resto vem das chaves estrangeiras:

| O quê                                                                                               | Depois da exclusão definitiva                   |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Chaves de login, sessões, perfil, configurações, aparelhos de push, as próprias linhas de auditoria | Apagados junto com a conta.                     |
| Grupos que só a pessoa usava, com notas, membros, cobrança, convites                                | Apagados.                                       |
| Notas, atividade e mudanças de membros nos grupos de outras pessoas                                 | Ficam, assinados como "Usuário excluído".       |
| Um grupo dela na lixeira que tem outro admin                                                        | Vai para o admin mais antigo do grupo.          |
| A foto de perfil e os arquivos dela em grupos apagados                                              | Entram na fila e saem do armazenamento à noite. |

A linha "Usuário excluído" é a que o pessoal erra. Uma nota que você escreveu no espaço da sua
equipe também é trabalho da equipe. Apagá-la abriria buracos no histórico dela, então o Seed guarda
o texto e esquece o autor (`ON DELETE SET NULL`).

A passagem dos grupos da lixeira é o detalhe sutil: quem joga um grupo compartilhado na lixeira
pouco antes de excluir a conta não deve tirá-lo dos admins que ainda poderiam restaurá-lo.

## Como montar a exportação de dados?

No Seed a pessoa pede no perfil, em "Seus dados", ou buscando "Baixar meus dados". Depois
([docs/data-export.md](/pt-BR/docs/data-export)):

1. A API registra o pedido e coloca uma tarefa na fila.
2. O worker lê os dados da pessoa num único snapshot consistente e grava um ZIP no armazenamento de
   arquivos: `data.json`, um CSV por seção (UTF-8 com marca de ordem de bytes, para a planilha ler
   acentos e cedilha) e um `README.txt` que explica os arquivos.
3. A pessoa recebe um aviso na caixa de entrada e um e-mail num endereço confirmado.
4. O link de download vale por cinco minutos. O arquivo é apagado depois de 7 dias.

A parte difícil é o que entra. A regra: só o que é sobre a pessoa ou foi feito por ela, nunca dados
de outra pessoa e nunca um segredo. Então o perfil, as preferências, as sessões, os grupos com nome
e papel, as notas e tags que ela escreveu, os arquivos que anexou (nome, tipo e tamanho, não o
conteúdo), as notificações, os tokens de API sem o token, e por aí vai. Nunca os outros membros de
um grupo, um hash de senha, uma chave de push ou uma chave de descadastro. Um teste de integração
planta linhas de outras pessoas e segredos conhecidos e confere que nenhum chega ao arquivo.

Um pedido por dia por pessoa; o segundo recebe 429 com `Retry-After`. É o "caráter repetitivo" do
artigo 12 virando regra, e impede alguém de transformar seu worker numa fábrica de ZIP. Com o
armazenamento de arquivos desligado (`FILES=false`), a exportação responde 409 `FILES_OFF` e o app
esconde o botão.

O dono de um grupo também recebe o próprio grupo como planilhas, um CSV por tipo de registro, pelo
menu de ações do grupo ([Make it exportable](/pt-BR/docs/aggregate-lifecycle#make-it-exportable)).
Esses são dados da equipe, que a exportação pessoal deixa de fora de propósito.

## Como saber que funciona?

Testes, do tipo chato que pega os bugs caros:

- [account-deletion.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/account-deletion.integration.test.ts)
  confere que a exclusão definitiva não deixa linha em nenhuma tabela que aponte para a pessoa, que
  entrar na conta durante a espera a restaura, que um grupo compartilhado ou uma assinatura ativa a
  impedem e que uma redefinição de senha e a exclusão ao mesmo tempo terminam as duas sem deadlock.
- [data-export.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/data-export.integration.test.ts)
  confere que o arquivo tem as linhas da pessoa e nenhum segredo nem dado de outros, um pedido por
  dia, e que ninguém baixa o arquivo de outra pessoa.
- Dois testes de navegador clicam pelo fluxo:
  [account-delete.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/account-delete.e2e.ts) e
  [data-export.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/data-export.e2e.ts).

## E os backups de uma pessoa excluída?

Ela continua neles por um tempo. O backup diário do Seed guarda um snapshot por mês durante meio
ano ([docs/backups.md](/pt-BR/docs/backups)), então as linhas de uma pessoa excluída vivem em
snapshots criptografados por até seis meses. O Seed não edita snapshots antigos, e restaurar um
traz de volta todas as contas excluídas desde então; o [guia de restauração](/pt-BR/docs/restore)
não tem um passo que as apague de novo.

O que eu faria: diga na sua política de privacidade por quanto tempo os backups guardam dados e,
depois de uma restauração, veja quem pediu para ser excluído desde aquele snapshot. O
[post sobre backup](/pt-BR/blog/backup-e-restauracao-saas-auto-hospedado) cobre o resto.

## O que o Seed ainda não faz?

- **Faltam umas coisinhas na exportação.** O mapeamento de colunas, as opções, as escolhas e as
  linhas puladas de cada importação ([#1046](https://github.com/spy4x/seed/issues/1046)), e o plano
  dado de presente a um grupo ([#1437](https://github.com/spy4x/seed/issues/1437)).
- **Não dá para exportar um grupo com um token de API.** Um script ainda não consegue baixar um
  grupo para o próprio backup ([#1426](https://github.com/spy4x/seed/issues/1426)).
- **Um operador não consegue excluir a conta de ninguém.** O painel de admin só apaga convidados.
  Quem perdeu o acesso recebe um link de redefinição de senha e exclui a conta por conta própria.
- **A exportação pessoal não traz o conteúdo dos arquivos.** Ela lista os arquivos anexados; os
  arquivos em si continuam disponíveis para download nos registros deles no app.
- **Nada é removido dos backups**, como dito acima.

Nenhum desses pontos faz alguém perder dados. Eles são a diferença entre "do jeito certo" e
"feito", e cada um tem sua issue, então você pode acompanhar até fechar ou mandar o pull request
você mesmo. O [guia de exportação de dados](/pt-BR/docs/data-export) também mostra como uma tabela
nova entra na exportação, o passo que a maioria das equipes esquece três funcionalidades depois.

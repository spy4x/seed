---
slug: alternativas-ao-shipfast
language: pt-BR
translationOf: shipfast-alternatives
title: "Alternativas ao ShipFast: 7 boilerplates SaaS grátis e pagos"
seoTitle: "Alternativas ao ShipFast: 7 boilerplates SaaS comparados"
description: Procurando uma alternativa ao ShipFast que não cobre em dólar? Sete templates SaaS comparados por preço, licença, stack, times e hospedagem, com fontes.
tldr:
  - O ShipFast custa de 199 a 299 dólares em pagamento único e serve bem a produtos de um usuário só.
  - De graça e com licença MIT existem Seed, Open SaaS, ShipFree e o Next.js SaaS Starter.
  - Se quem paga é uma equipe, escolha um template com grupos, papéis e cobrança por membro.
  - O Seed já vem em português do Brasil, e o servidor custa um valor fixo por mês.
topic: Perguntas
intro: "O ShipFast é um bom kit, mas não é o único, e não é gratuito. Comparei sete boilerplates por preço, licença, stack, equipes e hospedagem, com uma fonte para cada fato."
coverAlt: "Sete veleiros de formas diferentes alinhados em águas calmas, um deles violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T09:00:00Z
newsletter: false
---

Se cada cliente paga a própria conta, a alternativa grátis ao ShipFast que eu testaria primeiro é o
ShipFree. Se a empresa paga pela equipe inteira, eu testaria o Seed para cobrar por membro.

Imagine que o cliente convide a contadora para conferir as contas. Ela consegue consultar os
lançamentos sem poder alterá-los? A empresa paga por mais uma pessoa mesmo assim?

Eu desenvolvo o Seed. Os preços, inclusive os do resumo, e os números das comunidades são os que
encontrei em 3 de novembro de 2026. Se algo mudou,
[me avise no GitHub](https://github.com/spy4x/seed/issues) que eu corrijo.

## O que vem no ShipFast?

Em 3 de novembro de 2026, a [página do ShipFast](https://shipfa.st/), de Marc Lou, mostrava estes
valores para pagamento único. CodeFast é o curso dele.

| ShipFast            | USD |
| ------------------- | --- |
| Starter             | 199 |
| All-in              | 249 |
| ShipFast + CodeFast | 299 |

A [licença](https://shipfa.st/license) permite projetos ilimitados, inclusive comerciais, mas proíbe
revender ou redistribuir o template, e o código continua sendo do ShipFast. Ela não fala de código
aberto: pergunte antes de publicar no GitHub um produto feito com ele.

O template usa Next.js e oferece login pelo Google ou por link no e-mail via NextAuth. Você escolhe
MongoDB ou Supabase para os dados, Stripe ou Lemon Squeezy para cobrar e Mailgun ou Resend para
enviar e-mails. O Lemon Squeezy não aceita mais novos cadastros e
[encerra as atividades em 31 de março de 2027](https://www.lemonsqueezy.com/). Há também um blog e
ferramentas de SEO.

Não encontrei grupos, organizações nem papéis na página. Também não vi segundo fator, chaves de
acesso, painel de administração ou traduções. Num produto para empresas eu poderia passar o primeiro
mês implementando tudo isso.

## Quais templates já atendem equipes?

Preços e recursos que encontrei em 3 de novembro de 2026. Marquei como “Não citados” os recursos que
a página não mencionava. Você pode implementá-los.

| Template                                                              | Preço                               | Licença                  | Stack                                   | Times e papéis               | Hospedagem                            |
| --------------------------------------------------------------------- | ----------------------------------- | ------------------------ | --------------------------------------- | ---------------------------- | ------------------------------------- |
| [ShipFast](https://shipfa.st/)                                        | US$ 199 ou 249, pagamento único     | Paga, sem redistribuição | Next.js; MongoDB ou Supabase            | Não citados                  | Vercel como opção gratuita            |
| [Seed](https://github.com/spy4x/seed)                                 | Grátis                              | MIT                      | Deno, Hono, Preact; Postgres            | Sim, com cobrança por membro | Um servidor Linux seu, Docker Compose |
| [Open SaaS](https://github.com/wasp-lang/open-saas)                   | Grátis                              | MIT                      | Wasp (React, Node.js, Prisma); Postgres | Não citados                  | Railway ou Fly.io com um comando      |
| [ShipFree](https://github.com/revokslab/shipfree)                     | Grátis                              | MIT                      | Next.js, Bun, Drizzle; Postgres         | Não citados                  | Vercel ou Docker                      |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)        | Grátis                              | MIT                      | Next.js, Drizzle; Postgres              | Owner e Member               | Vercel                                |
| [Ixartz SaaS Boilerplate](https://github.com/ixartz/SaaS-Boilerplate) | Grátis; versões pagas               | MIT (versão grátis)      | Next.js, Clerk, Drizzle                 | Sim                          | Não cita; Node.js 24+                 |
| [Makerkit](https://makerkit.dev/pricing)                              | US$ 299 ou 599, pagamento único     | Paga; Lite é MIT         | Next.js, React Router ou TanStack Start | Sim                          | Vercel, Cloudflare, Docker ou VPS     |
| [Supastarter](https://supastarter.dev/)                               | De US$ 349 a 1.499, pagamento único | Paga                     | Next.js, Nuxt ou TanStack Start         | Sim, cobrança por assento    | Vercel, serverless ou Docker          |

O Makerkit oferecia estes descontos em 3 de novembro de 2026. No template do Ixartz, o Stripe vem
nas versões pagas Pro e Max.

| Makerkit (US$) | Com desconto |
| -------------- | ------------ |
| 349            | 299          |
| 649            | 599          |

## Quanto custa de verdade para quem ganha em reais?

Naquele dia, alguns kits passavam de US$ 300. Ao pagar com cartão internacional, faça a conta com o
câmbio e os impostos do dia. Nas opções gratuitas, estime o tempo que vai gastar programando o que
falta.

O Stripe era a única opção de cobrança do Seed e o [Brasil](https://stripe.com/global) estava na
lista de países atendidos. O Seed vem em nove idiomas, com português do Brasil no app, no painel, no
site e nos e-mails.

## Qual alternativa grátis se parece mais com o ShipFast?

O ShipFree se apresenta como alternativa ao ShipFast. Você continua no Next.js, com Bun, Drizzle e
Better Auth. Ele oferece Stripe e mais cinco provedores de pagamento e vem em inglês, francês e
espanhol.

Eu escolheria o Open SaaS pelo painel de administração e pelos uploads para o S3 com Wasp. Ele traz
um site de documentação e aceita Stripe, Polar ou Lemon Squeezy.

Dá para ler o Next.js SaaS Starter numa tarde. Ele cobre login por e-mail, Stripe Checkout e equipes
com os papéis Owner e Member.

Estes eram os números de cada comunidade em 3 de novembro de 2026.

| Projeto              | Comunidade                                                 |
| -------------------- | ---------------------------------------------------------- |
| ShipFast             | Cerca de 8.400 criadores, mais de 5.000 pessoas no Discord |
| ShipFree             | Cerca de 1.700 estrelas no GitHub                          |
| Open SaaS            | Cerca de 16.200 estrelas no GitHub                         |
| Next.js SaaS Starter | Cerca de 16.200 estrelas no GitHub                         |

## Que acesso dar à contadora?

No Seed eu daria a ela o papel de leitora. Cada pessoa recebe um grupo ao se cadastrar, com papéis
que vão até proprietário.

No Pro, o envio do convite não muda a cobrança. Só quando a contadora aceita é que o Stripe passa
a contar mais um membro, mesmo que ela só possa ler.

Entre os pagos, Makerkit e Supastarter incluem organizações. O Supastarter aceita quatro provedores
de pagamento: Stripe, Polar, Creem e Dodo Payments.

Você entra com senha, chave de acesso, código por e-mail, Google ou GitHub. Dá para usar um
aplicativo autenticador como segundo fator.

Para fazer um reembolso, procure o cliente no painel de administração. Ele tem domínio próprio e
registra cada ação para auditoria. O app funciona offline e recebe atualizações em tempo real.

Alugo um servidor e rodo tudo com Docker Compose, inclusive Postgres, armazenamento de arquivos e
monitoramento. O [custo mensal](/pt-BR/pricing) fica igual quando o tráfego sobe.

Com a licença MIT você pode criar sua versão, vendê-la ou abrir o código. A
[tabela comparativa](/pt-BR/compare) reúne 20 recursos de seis templates.

## Quando o ShipFast ainda é a melhor escolha?

Se eu já usasse Next.js e React e quisesse lançar uma página de vendas com blog e pagamentos para
clientes individuais neste fim de semana, ficaria com o ShipFast. Dá para tirar dúvidas no Discord e
comprar o curso com o kit.

Também escolheria o ShipFast para publicar na Vercel ou em funções serverless.
O Seed exige um servidor sob seu controle e só cobra pelo Stripe. Nele, o próprio Stripe pode ser o
seu merchant of record: com o
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
ele vende por você e declara os impostos sobre vendas, depois de aprovar a sua conta.

O Seed é novo e só eu cuido da manutenção. A API, o worker, a migração e o site rodam sem alterações
no Deno, Node.js e Bun.

## O que testar em dez minutos?

Anote quem paga. Se for uma equipe com administrador, descarte os kits em que você precisa criar
grupos e papéis do zero. Escolha uma hospedagem que caiba no orçamento e uma tecnologia que você
saiba depurar de madrugada.

Antes de comprar, teste a demo ou rode o código do repositório. Na tela de login do
[Seed](https://app.seedsaas.com), escolha testar como convidado. Abra a lista de membros do seu
grupo. Quem tem o papel que você daria à contadora?

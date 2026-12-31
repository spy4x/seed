---
slug: alternativas-ao-open-saas
language: pt-BR
translationOf: open-saas-alternatives
title: "Alternativas ao Open SaaS: quando o template grátis do Wasp não serve"
seoTitle: "Alternativas ao Open SaaS (Wasp): templates SaaS grátis e pagos"
description: "O Open SaaS é grátis, MIT e feito com Wasp, mas não tem times. Se você vende para equipes ou quer código simples no seu servidor, veja as alternativas."
tldr:
  - O Open SaaS é grátis e MIT, com pagamentos, painel admin e upload de arquivos, feito com Wasp.
  - Ele não tem times nem organizações, então cada assinatura é de uma pessoa só.
  - Para vender a equipes, veja o Seed (grátis, MIT) ou os pagos Makerkit e Supastarter.
  - Fique com o Open SaaS se o produto é comprado por pessoas sozinhas, se quer deploy com um comando ou Polar e Paddle.
topic: Perguntas
intro: "O Open SaaS é um dos melhores templates SaaS grátis. Mas ele decide duas coisas por você: uma assinatura por pessoa e o framework Wasp. Veja o que usar se uma delas não combina com você."
relatedFeature: groups
coverAlt: "Uma estufa de vidro com uma grande jardineira compartilhada de plantas violeta dentro e uma fileira de cinco vasinhos ao lado da porta aberta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

O Open SaaS é um dos templates SaaS grátis mais completos, e o principal motivo para procurar uma
alternativa são os times: nele, cada assinatura é de uma pessoa só. Talvez você também queira ficar
sem o framework Wasp, ou rodar tudo com Docker Compose no seu próprio servidor.

Se quem compra o seu produto são equipes, olhe o Seed. Ele é grátis, com licença MIT, e já tem times
e cobrança por membro. Sou eu que faço, então leia meu conselho com isso em mente. Entre os pagos,
compare o Makerkit e o Supastarter.

## O que o Open SaaS entrega?

O [Open SaaS](https://github.com/wasp-lang/open-saas) é um template grátis do time que faz o
framework Wasp. O README traz bastante coisa por zero reais:

- cadastro por e-mail com verificação, e Google, GitHub e Discord prontos para ligar na
  [configuração de login](https://github.com/wasp-lang/open-saas/blob/main/template/app/src/auth/auth.wasp.ts);
- pagamentos com Stripe, Polar ou Lemon Squeezy, e o código também tem integração com Paddle (o
  Lemon Squeezy não aceita mais novos cadastros e
  [encerra as atividades em 31 de março de 2027](https://www.lemonsqueezy.com/));
- painel admin em shadcn/ui, upload de arquivos para AWS S3 e e-mail via SendGrid, Mailgun ou SMTP;
- Plausible ou Google Analytics, um app de demonstração com OpenAI, site de documentação e blog em
  Astro, e testes end-to-end com Playwright;
- regras, skills e um plugin do Claude Code para agentes de IA.

O projeto está vivo: quando conferi, o último commit era de 28 de outubro de 2026.

Times ele não tem. O
[schema do banco](https://github.com/wasp-lang/open-saas/blob/main/template/app/schema.prisma) traz
um `User` com um campo `isAdmin` e nenhum modelo de time ou organização, então a assinatura
pertence a uma pessoa.

Para uma ferramenta que cada um compra para si, é exatamente o certo. Num produto B2B, suas
primeiras semanas vão embora em times, convites, papéis e cobrança por assento.

## O que significa construir em cima do Wasp?

O Wasp é um framework full-stack. Você descreve páginas, rotas, login, jobs e operações de servidor
num único arquivo, `main.wasp.ts`, e o Wasp monta o app em React, Node.js e Prisma
([documentação do Wasp](https://wasp.sh/docs)). Isso poupa muito código de cola.

Em troca, seu app ganha o formato do framework. Você aprende a especificação dele e atualiza quando
ele atualiza. O Wasp também ainda não chegou à 1.0: a última versão era a
[0.26.1, de 23 de outubro de 2026](https://github.com/wasp-lang/wasp/releases).

Muita gente acha que vale a pena. Eu decidiria isso antes de escrever a primeira funcionalidade,
porque o app inteiro é construído em volta desse arquivo.

O deploy é fácil: `wasp deploy` sobe banco, servidor e cliente no Fly.io ou no Railway com um
comando, e à mão dá para usar qualquer hospedagem
([guia de deploy](https://docs.opensaas.sh/guides/deploying/)). O guia não menciona Docker.

## As alternativas lado a lado

| Recurso        | Open SaaS                        | Seed                                    | Makerkit                                   | Supastarter                             |
| -------------- | -------------------------------- | --------------------------------------- | ------------------------------------------ | --------------------------------------- |
| Preço          | Grátis                           | Grátis                                  | US$ 299 ou US$ 599, pagamento único        | De US$ 349 a US$ 1.499, pagamento único |
| Licença        | MIT                              | MIT                                     | Paga; o kit Lite é MIT                     | Paga                                    |
| Stack          | Wasp (React, Node.js, Prisma)    | Hono, Preact; Postgres                  | Next.js 16 ou TanStack Start, entre outros | Next.js, Nuxt ou TanStack Start         |
| Times e papéis | Não                              | Sim, de leitor a dono                   | Sim, com convites e permissões             | Sim, com convites e papéis              |
| Pagamentos     | Stripe, Polar, Lemon Squeezy     | Stripe, por membro                      | Não verifiquei                             | Stripe, Polar e mais dois               |
| Admin          | Painel admin                     | App próprio em outro domínio, auditoria | Não no kit Lite                            | Não verifiquei                          |
| Hospedagem     | Fly.io ou Railway com um comando | Docker Compose no seu servidor          | Não verifiquei                             | Vercel, serverless ou Docker            |

Fontes: [README do Open SaaS](https://github.com/wasp-lang/open-saas),
[preços do Makerkit](https://makerkit.dev/pricing), [Supastarter](https://supastarter.dev/) e o
[README do Seed](https://github.com/spy4x/seed). Os preços do Makerkit são os com desconto; os de
tabela são US$ 349 e US$ 649. "Não verifiquei" quer dizer que não achei nas páginas que li.

Conferi todos os fatos sobre outros produtos em 4 de novembro de 2026. Algo desatualizado?
[Abra uma issue](https://github.com/spy4x/seed/issues) que eu corrijo.

A [tabela comparativa completa](/pt-BR/compare) coloca seis templates lado a lado, entre eles o
Open SaaS.

## Qual alternativa serve para um produto de equipes?

Foi exatamente para isso que fiz o Seed. Cada pessoa ganha um grupo no cadastro, e os grupos têm
papéis de leitor a dono e convites por e-mail. A [página de grupos](/pt-BR/features/groups) mostra
como funciona.

O Stripe cobra por membro, então a conta acompanha o número de membros. Há plano grátis, 14 dias de
teste e um período de carência depois de um pagamento que falhou
([documentação de cobrança](https://github.com/spy4x/seed/blob/main/docs/billing.md)). No plano
grátis, um convite só adiciona leitores; os outros papéis vêm com o plano pago.

O resto da base também está pronto:

- login com senha, passkey, Google, GitHub ou código por e-mail, contas de convidado e um app
  autenticador como segundo fator;
- um app admin no próprio domínio, onde cada ação vai para um log de auditoria;
- atualizações em tempo real por WebSocket e um app que abre e guarda alterações offline;
- armazenamento de arquivos, nove idiomas com árabe da direita para a esquerda, e backups e
  monitoramento no arquivo do Compose.

É TypeScript comum em Hono e Preact, sem arquivo de especificação nem gerador de código entre você
e o código. Roda com Docker Compose num servidor que você aluga, então a conta é um valor fixo por
mês.

Os servidores sobem em Deno, Node ou Bun, e uma linha no arquivo env escolhe qual
([sobre o runtime](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). Só as tarefas e
os testes do próprio Seed rodam sempre em Deno.

Os pontos fracos: o Seed é novo, e eu sou o único mantenedor. Os apps para
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) e
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) são uma casca em volta do app web
hospedado, e o de desktop [ainda não existe](https://github.com/spy4x/seed/issues/203).

Se você prefere pagar por um kit, o Makerkit e o Supastarter têm organizações com convites e papéis,
e o Supastarter cobra por assento. Ao Makerkit Lite, o irmão grátis, faltam times e cobrança.

## Quando o Open SaaS é a melhor escolha?

- Você vende para pessoas individuais e quer pagamentos, painel e upload, grátis, hoje.
- Você gosta do modelo do Wasp: um arquivo de especificação e muito menos código de cola.
- Você quer Polar ou Paddle. O Seed cobra só pelo Stripe. Nele, o próprio Stripe pode
  vender como merchant of record e declarar os impostos por você, depois de aprovar a sua conta
  ([Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)).
- Você quer deploy com um comando no Fly.io ou Railway e nenhum servidor para cuidar.
- Você quer uma comunidade grande. O Wasp tem [Discord](https://discord.gg/rzdnErX), e o Open SaaS
  tem cerca de 16.250 estrelas no GitHub, muito mais que o Seed.

## Como comparo os dois numa tarde?

1. Crie um app Open SaaS com `wasp new -t saas`, como diz o README dele.
2. Abra a [demo ao vivo](https://app.seedsaas.com) do Seed: um clique e você está numa conta de
   convidado com dados de exemplo. O código está [no repositório](https://github.com/spy4x/seed).
3. Nos dois, teste o que seus clientes vão fazer no primeiro dia. Se eles chegam em equipe,
   convide um colega e abra a cobrança.

Se o ShipFast também está na sua lista,
[alternativas ao ShipFast](/pt-BR/blog/alternativas-ao-shipfast) compara sete templates numa tabela.
[O guia de boilerplate SaaS gratuito](/pt-BR/blog/boilerplate-saas-gratuito) explica o que um
template grátis já deveria ter.

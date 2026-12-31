---
slug: alternativas-ao-saas-pegasus
language: pt-BR
translationOf: saas-pegasus-alternatives
title: "Alternativas ao SaaS Pegasus: boilerplates SaaS grátis em Python e TypeScript"
seoTitle: "Alternativas ao SaaS Pegasus: boilerplates SaaS grátis"
description: "O SaaS Pegasus custa US$ 449 ou 649. Duas alternativas grátis, Cookiecutter Django e Seed, e o que muda com Stripe e Pix no Brasil."
tldr:
  - O SaaS Pegasus é um boilerplate Django pago, US$ 449 por um projeto ou US$ 649 sem limite.
  - De graça e em Python, há o Cookiecutter Django, mas sem times nem cobrança.
  - O Seed é grátis (MIT), com times, cobrança via Stripe e painel admin, em TypeScript.
  - Pegasus e Seed cobram só via Stripe, e uma empresa no Brasil não tem Pix recorrente no Stripe.
topic: Perguntas
intro: "O SaaS Pegasus é um bom starter Django, e custa US$ 449 ou mais. Se você prefere não pagar nada, aqui estão os caminhos gratuitos em Python e em TypeScript, e o que cada um deixa de fora."
coverAlt: "Uma balança com um baú de tesouro trancado e uma etiqueta de preço em branco de um lado, e dois pacotes de sementes abertos do outro."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-03T09:00:00Z
newsletter: false
---

A melhor alternativa grátis ao SaaS Pegasus depende de você querer continuar no Python. Se quiser,
pegue o Cookiecutter Django: uma base Django gratuita com cadastro, Celery e Docker, em que times e
cobrança ficam por sua conta.

Se TypeScript serve, olhe o Seed. Ele já vem com times e papéis, cobrança por membro no Stripe e um
painel admin separado, grátis e com licença MIT. Quem faz o Seed sou eu, então leia sabendo disso.

O Pegasus começa em US$ 449, pagamento único.

## O que vem no SaaS Pegasus?

O [SaaS Pegasus](https://www.saaspegasus.com/) é um boilerplate Django que você monta no site dele e
baixa pronto. Pelas [notas de versão](https://docs.saaspegasus.com/release-notes/), ele usa Django
6.0 e Python 3.14. As versões saem com frequência: a 2026.10.2 é de outubro de 2026.

A [página inicial](https://www.saaspegasus.com/) lista times com convites e papéis, autenticação em
dois fatores e login social. As assinaturas no Stripe podem cobrar por assento ou por uso. O Celery
roda as tarefas, o admin do Django deixa você entrar como um usuário, e o CMS é o Wagtail.

Há também APIs REST, websockets e exemplos de chat e agentes de IA. O frontend é HTMX ou React com
Tailwind.

A [página de preços](https://www.saaspegasus.com/pricing/) tem três planos:

- O Open Source é grátis: uma base Django com contas e ferramentas. Não tem times, nem cobrança via
  Stripe, nem suporte.
- O Professional custa US$ 449 uma vez, para um projeto e mais um ano de atualizações.
- O Unlimited custa US$ 649 uma vez, para quantos projetos você quiser.

A [licença](https://www.saaspegasus.com/license/) permite produto comercial fechado. Para publicar
ou distribuir o código, você precisa da autorização do autor.

## Comparação: Pegasus, Cookiecutter Django e Seed

| Recurso             | SaaS Pegasus                                                | Cookiecutter Django    | Seed                                                 |
| ------------------- | ----------------------------------------------------------- | ---------------------- | ---------------------------------------------------- |
| Preço               | US$ 449 ou 649, uma vez                                     | Grátis                 | Grátis                                               |
| Licença             | Paga, sem publicar o código                                 | BSD-3-Clause           | MIT                                                  |
| Linguagem           | Python, Django                                              | Python, Django         | TypeScript, em Deno, Node ou Bun                     |
| Times com papéis    | Sim                                                         | Não citado             | Sim, de leitor a dono                                |
| Cobrança            | Stripe, por assento ou por uso                              | Não citado             | Stripe, por membro, 14 dias de teste                 |
| Passkeys            | Não aparece na documentação                                 | Não citado             | Sim                                                  |
| Admin               | Admin do Django                                             | Admin do Django        | App próprio em domínio próprio, com log de auditoria |
| Offline             | Não citado                                                  | Não citado             | Sim, guarda as edições até voltar a rede             |
| Português do Brasil | Mecanismo existe, nem todo texto marcado                    | Não citado             | Pronto, junto com outros oito idiomas                |
| Hospedagem          | Render, Fly, Heroku e outros, ou servidor próprio com Kamal | Docker Compose, Heroku | Docker Compose no seu servidor                       |

Fontes: [página do Pegasus](https://www.saaspegasus.com/),
[guia de deploy](https://docs.saaspegasus.com/deployment/overview/),
[tradução no Pegasus](https://docs.saaspegasus.com/internationalization/),
[README do Cookiecutter Django](https://github.com/cookiecutter/cookiecutter-django) e
[README do Seed](https://github.com/spy4x/seed).

"Não aparece na documentação" quer dizer que busquei "passkey" e "WebAuthn" em
[toda a documentação do Pegasus](https://docs.saaspegasus.com/llms-full.txt) e não achei nada. "Não
citado" quer dizer que a página do produto não menciona.

Conferi todos os fatos sobre outros produtos em 3 de novembro de 2026. Algo desatualizado?
[Abra uma issue](https://github.com/spy4x/seed/issues) que eu corrijo.

## Stripe e Pix: o detalhe que pega quem vende no Brasil

Pegasus e Seed cobram só via Stripe, e o Stripe [atende empresas do Brasil](https://stripe.com/global).
Mas leia a [página do Pix no Stripe](https://docs.stripe.com/payments/pix) antes de prometer Pix na
assinatura: o Pix Automático, que é o Pix recorrente, não está disponível para empresas sediadas no
Brasil.

Uma conta Stripe brasileira aceita Pix avulso, em reais. Na assinatura, o cliente paga por outro
meio que o Stripe aceite, como cartão.

Isso vale para os dois boilerplates. Se o seu público só paga de Pix, você vai escrever a integração
com outro provedor.

No Seed, o Stripe entra pela interface `BillingProvider` do pacote `@spy4x/billing`, e o app só
guarda o que os webhooks informam ([como funciona a cobrança](https://seedsaas.com/docs/billing)).
Times, papéis e limites do plano continuam iguais.

## Dá para continuar no Python sem pagar?

Dá, com o [Cookiecutter Django](https://github.com/cookiecutter/cookiecutter-django). Ele tem licença
BSD e gera um projeto em Django 6.0 e Python 3.14, com cadastro via django-allauth, Celery, Postgres
e Docker Compose. A cobertura de testes já começa em 100%.

São milhares de estrelas, e o último commit era da véspera quando conferi.

A parte SaaS fica com você: times, papéis, convites e cobrança. É quase tudo o que o Pegasus vende.
Reserve algumas semanas para isso, ou pague os US$ 449.

## Quando o Seed é a melhor escolha?

Quando TypeScript não é problema e você quer a parte SaaS já pronta, de graça. O Seed é a base que
eu reescrevia em todo MVP de cliente:

- login por senha, passkey, Google, GitHub ou código por e-mail, conta de convidado e segundo fator
  com app autenticador;
- grupos com convites e papéis, o primeiro criado no cadastro;
- cobrança por membro com plano grátis, 14 dias de teste e carência depois de um pagamento que
  falhou;
- painel admin em domínio próprio, com cada ação no log de auditoria;
- tempo real por WebSocket e um app que abre sem internet;
- backups com restic e monitoramento no mesmo Compose.

Ele é feito em Hono, Preact e Postgres, com deploy por Docker Compose num servidor que você aluga.
Os servidores sobem em Deno, Node ou Bun, e uma linha no arquivo env escolhe qual
([sobre o runtime](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)).

Ele também é novo, e eu sou o único mantenedor. Faltam preços por uso e um CMS de páginas
como o Wagtail. Os operadores podem abrir o app de uma pessoa para ver o que ela vê, mas só em modo
somente leitura.

Os apps de [Android](https://github.com/spy4x/seed/blob/main/docs/android.md) e
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) existem e são uma casca em volta do app
web hospedado. O de desktop [ainda não existe](https://github.com/spy4x/seed/issues/203).

A [página de comparação](/pt-BR/compare) coloca o Seed ao lado de ShipFast, Supastarter, Makerkit e
outros starters JavaScript.

## Quando ficar com o SaaS Pegasus?

Fique com ele se o seu time programa em Python. Aprender outra linguagem custa bem mais que US$ 449.

Fique também se você quer IA já embutida. O Pegasus traz chat com LLM, agentes e chamadas de
ferramentas, e o Seed não tem nada disso embutido.

O terceiro motivo é o suporte. O Pegasus tem comunidade, e suporte prioritário no Unlimited. O Seed
tem as issues no GitHub e a mim.

## Como testo o Seed antes de decidir?

Abra a [demo](https://app.seedsaas.com): um clique e você entra como convidado, com dados de
exemplo. Em dois minutos dá para criar um time, convidar alguém e abrir a cobrança.

Se servir, clone [o repositório](https://github.com/spy4x/seed). Se não, compre o Pegasus: ele
devolve o dinheiro em até 7 dias.

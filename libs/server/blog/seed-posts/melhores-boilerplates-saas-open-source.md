---
slug: melhores-boilerplates-saas-open-source
language: pt-BR
translationOf: best-open-source-saas-boilerplates
title: "Os melhores boilerplates SaaS open source em 2026"
seoTitle: "Melhores boilerplates e templates SaaS open source, 2026"
description: "Dez boilerplates SaaS open source conferidos em 19 de dezembro de 2026: licença, stack, último commit e qual combina com Next.js, Rails, Laravel ou Django."
tldr:
  - Não existe um único melhor boilerplate SaaS open source. O melhor é o que segue mantido e usa a stack que você já conhece.
  - Rails, Bullet Train. Laravel, Wave. Django, Apptension. React Router, Epic Stack. Wasp, Open SaaS. SSO com SAML em Next.js, BoxyHQ.
  - O Next.js SaaS Starter e o create-t3-app estão há um ano sem nenhum commit na branch principal.
  - O Seed, que eu faço, serve para equipes que pagam por membro, num servidor seu. Tem 33 estrelas e um só mantenedor.
topic: Perguntas
intro: "Dez boilerplates SaaS open source e uma pergunta: qual é o melhor? A sua stack pesa mais que as estrelas, então aqui está cada um com a licença, o último commit e para quem ele serve."
coverAlt: "Dez plantas jovens de tipos diferentes, cada uma no seu vaso simples, numa prateleira curva de madeira, com uma muda violeta num vaso violeta no meio."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

O melhor boilerplate SaaS open source é o que ainda é mantido e foi escrito na stack que você já
conhece. Em 19 de dezembro de 2026, isso quer dizer Bullet Train para Rails, Wave para Laravel,
Apptension SaaS Boilerplate para Django, Epic Stack para React Router, Open SaaS para Wasp e BoxyHQ
quando os clientes de um time JavaScript exigem SSO com SAML. Para Next.js nenhum kit gratuito passa
em todos os meus critérios; o que chega mais perto é o ixartz SaaS Boilerplate. O Seed é a escolha
para um produto que equipes pagam por membro, num servidor seu.

Eu faço o Seed, então não sou neutro. Cada fato sobre outro projeto tem link para a fonte, e conferi
tudo em 19 de dezembro de 2026. Algo desatualizado?
[Abra uma issue](https://github.com/spy4x/seed/issues) que eu corrijo.

## Como eu julguei o "melhor"?

Quatro perguntas, nesta ordem:

1. **O kit inteiro é aberto?** Licença MIT ou Apache-2.0, e login, equipes e cobrança fora de
   qualquer edição paga.
2. **Ele traz as partes de um SaaS?** Login, equipes ou organizações, cobrança, um painel admin.
3. **Está vivo?** Um commit na branch principal nos últimos seis meses, de preferência de uma
   pessoa, e não só de um bot atualizando dependências.
4. **Quanta gente usa?** As estrelas no GitHub, como sinal aproximado de quantas pessoas
   tropeçaram no seu bug antes de você.

As estrelas ficam por último de propósito. Uma estrela custa um clique; um commit custa uma noite.

Os dez abaixo são os starters open source que o pessoal cita quando essa pergunta aparece. Os
pagos, como ShipFast e Makerkit, estão na [página de comparação](/pt-BR/compare). O que cada kit
gratuito deixa de fora, e quais edições gratuitas são na verdade um teste de uma paga, eu contei no
[guia do boilerplate SaaS gratuito](/pt-BR/blog/boilerplate-saas-gratuito), então não repito aqui.

## Os dez, lado a lado

Conferido em 19 de dezembro de 2026, em ordem de estrelas.

| Starter                            | Stack                                    | Licença    | Estrelas | Último commit         |
| ---------------------------------- | ---------------------------------------- | ---------- | -------- | --------------------- |
| [create-t3-app][t3]                | [Next.js, tRPC, Prisma ou Drizzle][t3-r] | MIT        | 29.264   | [13 dez 2025][t3-c]   |
| [Open SaaS][os]                    | [Wasp: React, Node.js, Prisma][os-r]     | MIT        | 16.616   | [17 dez 2026][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js, Postgres, Drizzle][next-r]     | MIT        | 16.302   | [11 dez 2025][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js, Clerk, Drizzle][ix-r]          | MIT        | 7.506    | [21 ago 2026][ix-c]   |
| [Wave][wave]                       | [Laravel, Filament][wave-r]              | MIT        | 6.543    | [14 dez 2026][wave-c] |
| [Epic Stack][epic]                 | [React Router, SQLite, Fly.io][epic-r]   | MIT        | 5.550    | [18 dez 2026][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js, Prisma, Postgres][boxy-r]      | Apache-2.0 | 4.973    | [8 mai 2026][boxy-c]  |
| [Apptension SaaS Boilerplate][app] | [React, Django, GraphQL, AWS][app-r]     | MIT        | 3.036    | [18 dez 2026][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                    | MIT        | 1.894    | [25 nov 2026][bt-c]   |
| [Seed][seed]                       | [Hono, Preact, Postgres][seed-r]         | MIT        | 33       | [19 dez 2026][seed-c] |

A licença e as estrelas vêm da página de cada repositório no GitHub (o link do nome), a stack do
README ou da documentação (o link da stack) e o último commit da lista de commits da branch
principal (o link da data). Usei o último commit, e não a data "last pushed" do GitHub, porque um
push em qualquer branch lateral muda essa data.

## Quais ainda são mantidos?

Sete dos dez tiveram um commit na branch principal nos últimos seis meses. Dois estão quietos há um
ano:

- **Next.js SaaS Starter.** O último commit, de 11 de dezembro de 2025, atualizou o Next.js por uma
  falha de segurança ([CVE-2025-55182][next-c]).
- **create-t3-app.** O último commit, de 13 de dezembro de 2025, foi uma atualização de segurança do
  React e do Next.js.

O décimo, BoxyHQ, teve o último commit em 8 de maio de 2026, uma atualização do Dependabot: logo
depois da minha linha de seis meses. O último commit do Wave também é do Dependabot, então a data
recente favorece ele um pouco.

Repositório quieto não é repositório morto. Um starter pequeno que você copia uma vez pode estar
simplesmente pronto. Mas o Next.js muda a cada poucos meses, e um starter de Next.js parado é um
starter que você mesmo vai atualizar no primeiro dia.

Isso deixa o Next.js, a stack mais popular da lista, sem um vencedor claro. Os dois kits quietos
estão acima, o BoxyHQ passou da linha, e o ixartz guarda a cobrança para as edições pagas.

## Qual é o melhor para a sua stack?

**Ruby on Rails: Bullet Train.** Ele se apresenta como um framework Rails com licença MIT, com
equipes e convites, papéis, webhooks de saída e uma API REST ([site][bt-site]). A cobrança fica em
gems separadas, abertas há pouco, que por enquanto se instalam pelo Git
([documentação de cobrança][bt-bill]). Se você escreve Rails, nada desta lista chega perto.
[Seed vs Bullet Train](/pt-BR/compare/bullet-train).

**Laravel: Wave.** Um app Laravel com planos de assinatura, papéis e permissões, painel admin, blog
e API ([README][wave-r]); o painel é feito com Filament ([composer.json][wave-comp]). A cobrança roda
com Stripe ou Paddle, escolhido na configuração ([config][wave-conf]).

**Django: Apptension SaaS Boilerplate.** Um front-end React sobre uma API Django e GraphQL, com
multi-tenancy, Stripe, login único com SAML e OIDC e o admin do Django, com deploy na AWS
([README][app-r]). Para um time Python, é o kit gratuito mais completo que eu conheço.

**React Router ou Remix: Epic Stack.** O starter cheio de opinião de Kent C. Dodds: SQLite com
LiteFS, deploy no Fly.io e permissões por papel ([recursos][epic-r]). A documentação ainda fala em
Remix, e o `package.json` está no React Router 7, que é no que [o Remix se transformou][remix]. Não
tem cobrança: a lista dele põe Stripe entre o que provavelmente vem depois.

**Wasp: Open SaaS.** React, Node.js e Prisma sob o framework Wasp, com Stripe, Polar ou Lemon
Squeezy, painel admin e deploy no Railway ou Fly.io com um comando ([README][os-r]). A escolha se
você vende para usuários individuais e gosta do Wasp. O Lemon Squeezy não aceita mais novos
cadastros e [encerra as atividades em 31 de março de 2027][lemon].
[Seed vs Open SaaS](/pt-BR/compare/open-saas), e também
[alternativas ao Open SaaS](/pt-BR/blog/alternativas-ao-open-saas).

**Clientes corporativos que pedem SSO: BoxyHQ SaaS Starter Kit.** Next.js, Prisma e Postgres, com
SSO via SAML e sincronização de diretório, webhooks, log de auditoria e Stripe ([README][boxy-r]). O
único kit da lista com Apache-2.0. O Apptension também tem SAML, mas em Django. Para um time
JavaScript que precisa passar na revisão de segurança de um cliente grande, o BoxyHQ vale os meses
quietos.

**Next.js com equipes e traduções: ixartz SaaS Boilerplate.** Login com Clerk, organizações com
papéis, traduções e Drizzle com PostgreSQL, SQLite ou MySQL ([README][ix-r]). Stripe só nas edições
pagas. [Seed vs ixartz](/pt-BR/compare/ixartz-saas-boilerplate).

**Next.js, pequeno e legível: Next.js SaaS Starter.** Postgres, Drizzle, Stripe Checkout e dois
papéis, Owner e Member ([README][next-r]). Dá para ler numa tarde, mas lembre do ano quieto acima.
[Seed vs Next.js SaaS Starter](/pt-BR/compare/nextjs-saas-starter), e também
[as alternativas a ele](/pt-BR/blog/alternativas-ao-nextjs-saas-starter).

**Fãs de tRPC: create-t3-app.** Uma ferramenta de linha de comando que cria um app Next.js tipado
de ponta a ponta, com tRPC, Prisma ou Drizzle e NextAuth.js para escolher ([README][t3-r]). É uma
base, não um kit SaaS: equipes e cobrança ficam por sua conta.
[Seed vs create-t3-app](/pt-BR/compare/create-t3-app).

## Onde o Seed entra?

O Seed é para um produto que equipes pagam, por membro, num servidor que você aluga. A API é Hono, o
app e o site são Preact, e os dados ficam no Postgres, tudo em Docker Compose numa máquina só. O
mesmo código roda em Deno, Node ou Bun, escolhido por uma linha no arquivo env ([README][seed-r]).

Já vem com grupos com papéis de leitor a dono, cobrança Stripe por membro com plano gratuito e 14
dias de teste, painel admin no próprio host e nove idiomas, com o árabe da direita para a esquerda.
Se você já escolheu o Hono, [a página de templates SaaS com Hono](/pt-BR/blog/template-saas-com-hono)
compara o Seed com os outros kits de Hono.

Os pontos fracos: 33 estrelas, um só mantenedor (eu) e pouca história. O Stripe é o único provedor
de pagamento, e ele precisa de um servidor, então um time que faz deploy na Vercel fica melhor com
um dos kits de Next.js acima.

Dá para clicar em tudo isso na [demo ao vivo](https://app.seedsaas.com) sem cadastro, ou ficar com
qualquer um dos outros nove que fale a sua linguagem. Pessoal de Rails: eu sei que vocês já iam
fazer isso de qualquer jeito.

[t3]: https://github.com/t3-oss/create-t3-app
[t3-r]: https://github.com/t3-oss/create-t3-app#readme
[t3-c]: https://github.com/t3-oss/create-t3-app/commits/main
[os]: https://github.com/wasp-lang/open-saas
[os-r]: https://github.com/wasp-lang/open-saas#readme
[lemon]: https://www.lemonsqueezy.com/
[os-c]: https://github.com/wasp-lang/open-saas/commits/main
[next]: https://github.com/nextjs/saas-starter
[next-r]: https://github.com/nextjs/saas-starter#readme
[next-c]: https://github.com/nextjs/saas-starter/commits/main
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[ix-r]: https://github.com/ixartz/SaaS-Boilerplate#readme
[ix-c]: https://github.com/ixartz/SaaS-Boilerplate/commits/main
[wave]: https://github.com/thedevdojo/wave
[wave-r]: https://github.com/thedevdojo/wave#readme
[wave-c]: https://github.com/thedevdojo/wave/commits/main
[wave-conf]: https://github.com/thedevdojo/wave/blob/main/config/wave.php
[wave-comp]: https://github.com/thedevdojo/wave/blob/main/composer.json
[epic]: https://github.com/epicweb-dev/epic-stack
[epic-r]: https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md
[epic-c]: https://github.com/epicweb-dev/epic-stack/commits/main
[remix]: https://remix.run/blog/merging-remix-and-react-router
[boxy]: https://github.com/boxyhq/saas-starter-kit
[boxy-r]: https://github.com/boxyhq/saas-starter-kit#readme
[boxy-c]: https://github.com/boxyhq/saas-starter-kit/commits/main
[app]: https://github.com/apptension/saas-boilerplate
[app-r]: https://github.com/apptension/saas-boilerplate#readme
[app-c]: https://github.com/apptension/saas-boilerplate/commits/master
[bt]: https://github.com/bullet-train-co/bullet_train
[bt-r]: https://github.com/bullet-train-co/bullet_train#readme
[bt-c]: https://github.com/bullet-train-co/bullet_train/commits/main
[bt-site]: https://bullettrain.co/
[bt-bill]: https://bullettrain.co/docs/billing/stripe
[seed]: https://github.com/spy4x/seed
[seed-r]: https://github.com/spy4x/seed#readme
[seed-c]: https://github.com/spy4x/seed/commits/main

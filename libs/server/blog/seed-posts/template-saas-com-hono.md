---
slug: template-saas-com-hono
language: pt-BR
translationOf: hono-saas-starter
title: "Template SaaS com Hono: o que usar depois de escolher o Hono"
seoTitle: "Template SaaS com Hono: boilerplates e starters grátis"
description: "Hono é um framework web, não um template SaaS. Aqui estão os starters grátis com Hono que já têm login, times e cobrança, cada fato com fonte, e quando outro serve melhor."
tldr:
  - Hono é um framework web. O create-hono te dá um servidor, não login, times ou cobrança.
  - No Cloudflare Workers, o React Starter Kit é o maior starter grátis com Hono, MIT, com organizações e Stripe.
  - No seu próprio servidor, o Seed é grátis e MIT, com Hono, Preact e Postgres, rodando em Deno, Node ou Bun.
  - Se o seu time usa Next.js, Django ou Laravel, um template do próprio framework serve melhor.
topic: Perguntas
intro: "Você escolheu o Hono para a API e agora quer a parte chata pronta: login, times, cobrança, um painel de admin. O Hono não traz isso, de propósito. Aqui está o que traz, e quando escolher cada um."
coverAlt: "Uma chama violeta sozinha numa tigela de pedra no chão, ao lado de uma estufa de vidro cheia de plantas violeta com a mesma chama no centro."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono é um framework web, não um template SaaS: o `npm create hono` te dá um servidor com rotas e middleware, sem login, times ou cobrança. Para um template SaaS com Hono que já venha com isso, escolha pelo lugar onde ele vai rodar. No Cloudflare Workers, a maior opção grátis é o React Starter Kit (MIT, organizações, Stripe). Num servidor seu, o Seed é grátis e MIT, com Hono, Preact e Postgres, e roda em Deno, Node ou Bun.

Eu desenvolvo o Seed, então não sou neutro. Todo fato sobre outro projeto tem link para a fonte, e conferi tudo em 7 de dezembro de 2026. Algo desatualizado? [Abra uma issue](https://github.com/spy4x/seed/issues) que eu corrijo.

## O Hono já é um template SaaS?

Não, e nem tenta ser. O [Hono](https://github.com/honojs/hono) se descreve como um framework web pequeno, simples e rápido, feito sobre padrões web, e o mesmo código roda em Cloudflare Workers, Deno, Bun, Node.js e outros. Licença MIT, cerca de 33.370 estrelas no GitHub.

O que o Hono te dá para começar:

- O [`create-hono`](https://github.com/honojs/create-hono), o comando `npm create hono@latest`. Ele usa um dos [templates iniciais](https://github.com/honojs/starter/tree/main/templates), treze ao todo, quase todos um por plataforma: Cloudflare Workers, Bun, Deno, Node.js, Vercel, AWS Lambda e por aí vai. Cada um é um servidor mínimo para sua plataforma.
- O [HonoX](https://github.com/honojs/honox), um meta-framework sobre Hono e Vite com rotas por arquivo e ilhas. O README diz que ele está em fase alfa, com mudanças que quebram dentro da mesma versão maior.

Os dois são uma boa base, e nenhum tem conta, sessão ou preço. É esse buraco que um template SaaS tapa: as semanas de login, times, papéis, cobrança e painel de admin antes da sua primeira funcionalidade de verdade.

## Quais templates SaaS grátis existem para Hono?

Procurei no GitHub por "hono saas starter", "hono saas boilerplate", "hono saas template" e "hono boilerplate", e fiquei com os que são mesmo templates SaaS: Hono no servidor, licença aberta e algum commit desde outubro. A maioria dos resultados era template de API sem login nem cobrança.

| Starter                          | Onde roda                       | Times              | Cobrança              | Estrelas | Último commit |
| -------------------------------- | ------------------------------- | ------------------ | --------------------- | -------- | ------------- |
| React Starter Kit                | Cloudflare Workers              | Organizações       | Stripe                | 23.738   | 2 out 2026    |
| Seed                             | Seu servidor: Deno, Node ou Bun | Grupos com papéis  | Stripe, por membro    | 32       | 7 dez 2026    |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers              | Não listados       | Stripe e créditos     | 39       | 25 nov 2026   |
| Rocketflare                      | Cloudflare Workers              | Tenants com papéis | Nenhuma, de propósito | 18       | 6 dez 2026    |

Os quatro têm licença MIT. Fontes: as páginas no GitHub e os READMEs de [React Starter Kit](https://github.com/kriasoft/react-starter-kit), [Seed](https://github.com/spy4x/seed), [Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate) e [Rocketflare](https://github.com/rocketflare-dev/rocketflare). "Não listados" quer dizer que a lista de funcionalidades não fala de times, não que seja impossível adicionar.

O **React Starter Kit** é o grandão. É um monorepo com três Cloudflare Workers, React 19 no front e Hono com tRPC na API. O login é Better Auth com código por e-mail, passkeys, Google e organizações; o banco é Neon Postgres via Drizzle; a cobrança, assinaturas do Stripe.

O **Cloudflare Fullstack Boilerplate** aposta tudo na Cloudflare: um único Worker serve a API e uma SPA em React, os dados ficam no D1 e o Trigger.dev roda os jobs em segundo plano. Na cobrança tem assinaturas do Stripe, um sistema de créditos e faturas.

O **Rocketflare** foi feito para software corporativo com muitos tenants: papéis por tenant, convites, painel de admin e uma CLI. O README diz que deixou a cobrança de fora de propósito. Um irmão, o [Rocketpod](https://github.com/rocketflare-dev/rocketpod), roda sem a Cloudflare.

## Onde o Seed se encaixa?

O Seed é para quem quer o app em Hono num servidor alugado, com preço fixo por mês. A API dele é um app Hono comum (`new Hono().basePath("/api")` em `apps/api/app.ts`), o app e o site público são em Preact, e os dados ficam no Postgres. Tudo sobe com Docker Compose numa máquina só, backup incluído.

A API, o worker e o site sobem sem mudança em Deno, Node ou Bun: quem escolhe é uma linha no arquivo env, `APP_RUNTIME=node` ou `bun` ([documentação](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). As ferramentas e os testes ainda precisam do Deno; expliquei o motivo [no post da mudança](/pt-BR/blog/seed-roda-em-deno-node-e-bun).

O que já vem pronto:

- login por senha, passkey, Google, GitHub ou código por e-mail, contas de convidado e segundo fator;
- grupos com papéis de leitor a dono, e convites por e-mail;
- cobrança no Stripe por membro, e um painel de admin no próprio domínio com log de auditoria;
- atualização em tempo real, um app que funciona offline e nove idiomas, com árabe da direita para a esquerda.

Os pontos fracos, para você pesar: é um projeto novo, com um mantenedor só e poucas estrelas, e não roda no Cloudflare Workers.

## Quando outro template é a melhor escolha?

- **Você faz deploy no Cloudflare Workers.** Pegue o React Starter Kit se quiser organizações e Neon, ou o Cloudflare Fullstack Boilerplate se quiser tudo dentro da Cloudflare, D1 incluído.
- **Você quer uma comunidade grande.** O React Starter Kit tem centenas de vezes mais estrelas que o Seed, então alguém já tropeçou no seu bug antes.
- **Você só precisa de uma API.** O `create-hono` e o template da sua plataforma bastam. Um template SaaS seria peso à toa.
- **Seu time é de Next.js.** Aí o Hono vira no máximo uma rota de API, e um starter de Next.js serve melhor; comparei vários em [alternativas ao Next.js SaaS Starter](/pt-BR/blog/alternativas-ao-nextjs-saas-starter).
- **Vocês trabalham com Django ou Laravel.** Fique na sua linguagem: o Laravel tem [starter kits próprios](https://laravel.com/docs/starter-kits), e para Django há o SaaS Pegasus e as bases grátis que comparei em [alternativas ao SaaS Pegasus](/pt-BR/blog/alternativas-ao-saas-pegasus).

Para testar o Seed sem instalar nada, abra a [demo ao vivo](https://app.seedsaas.com): um clique e você entra numa conta de convidado com dados de exemplo. O que um boilerplate grátis já deveria ter está no [guia de boilerplate SaaS grátis](/pt-BR/blog/boilerplate-saas-gratuito), e a [página de comparação](/pt-BR/compare) coloca o Seed ao lado do ShipFast, do Makerkit e de outros.

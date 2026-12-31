---
slug: alternativas-ao-supastarter
language: pt-BR
translationOf: supastarter-alternatives
title: "Alternativas ao Supastarter: boilerplates SaaS grátis e pagos para equipes"
seoTitle: "Alternativas ao Supastarter: boilerplates SaaS para equipes"
description: "O Supastarter custa de US$ 349 a US$ 1.499, uma vez. Alternativas grátis e pagas com equipes e cobrança por assento, com fontes, e quando ele vale mais."
tldr:
  - O Supastarter é um kit pago para Next.js, Nuxt ou TanStack Start, por US$ 349, US$ 799 ou US$ 1.499, pagos uma vez.
  - O Seed é uma alternativa grátis com licença MIT, com grupos, papéis e cobrança por membro no Stripe.
  - O concorrente pago mais próximo é o Makerkit; o grátis mais enxuto, o Next.js SaaS Starter.
  - Fique com o Supastarter se quiser Vue, outro meio de pagamento além do Stripe ou exemplos de IA.
topic: Perguntas
intro: "O Supastarter é um dos kits SaaS pagos mais completos, com organizações, cobrança por assento e quatro provedores de pagamento. Também custa de US$ 349 a US$ 1.499. Comparei com as alternativas grátis e pagas que também atendem equipes, com uma fonte para cada fato."
relatedFeature: groups
coverAlt: "Um longo barco a remo violeta com muitos remos e assentos vazios, amarrado a um píer onde está atracado um iate cinza com uma etiqueta de preço em branco."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

Se você cobra por membro da equipe, eu testaria o Seed como alternativa grátis ao Supastarter. Ele
já traz grupos, papéis e cobrança por membro via Stripe. O Makerkit é a opção paga mais parecida.

Digamos que você desenvolva o app sozinho e o venda a uma agência. A sua licença é para um
desenvolvedor. Quando entra outra designer, o que muda é a assinatura da agência.

Eu desenvolvo o Seed. Os preços, inclusive os do resumo, e as estrelas no GitHub são os que vi em 4
de novembro de 2026. Se algo mudou, [me avise no GitHub](https://github.com/spy4x/seed/issues) que
eu corrijo.

## De qual licença eu preciso?

O [Supastarter](https://supastarter.dev/) anunciava estes preços em 4 de novembro de 2026. O
pagamento era único e incluía atualizações vitalícias.

| Licença | US$  | Desenvolvedores | Projetos ilimitados | Extras                                                  |
| ------- | ---- | --------------- | ------------------- | ------------------------------------------------------- |
| Solo    | 349  | 1               | Pessoais            | Uso comercial                                           |
| Startup | 799  | Até 5           | Da equipe           | Consultoria de 60 minutos e prioridade por e-mail       |
| Agency  | 1499 | Até 10          | De clientes         | Marca própria e canal privado no Discord com o fundador |

A [licença](https://supastarter.dev/legal/license) permite criar e vender quantos produtos quiser,
para você ou para clientes. Você não pode redistribuir o código nem compartilhar a licença, e um
repositório público precisa da permissão do autor. Não achei política de reembolso nas páginas que
li, então pergunte antes de comprar.

## O que acontece quando a designer entra?

A agência pode convidá-la para a organização no Supastarter, atribuir um papel e pagar por membro.
Ele aceita quatro provedores de pagamento: Stripe, Polar, Creem e Dodo Payments.

O Better Auth cuida do login com senha, chave de acesso, link por e-mail ou OAuth e oferece um
segundo fator. O superadministrador pode acessar o sistema como outro usuário.

Há traduções, blog e documentação em MDX e um exemplo de chatbot com IA. As tarefas em segundo plano
usam trigger.dev ou QStash. Você tem S3 para arquivos e Sentry para erros.

Prisma ou Drizzle usam PostgreSQL por padrão. Os
[guias de deploy](https://supastarter.dev/docs/nextjs) cobrem Vercel, Render, Fly.io, Netlify,
Docker, Coolify e Railway.

## Quais kits cobram por membro?

Preços e recursos que encontrei em 4 de novembro de 2026. “Não informado” indica que a página não
mencionava o recurso. Você pode implementá-lo.

| Boilerplate                                                    | Preço                                     | Licença                  | Stack                                     | Equipes e papéis          | Hospedagem                                |
| -------------------------------------------------------------- | ----------------------------------------- | ------------------------ | ----------------------------------------- | ------------------------- | ----------------------------------------- |
| [Supastarter](https://supastarter.dev/)                        | US$ 349, 799 ou 1.499                     | Paga, sem redistribuição | Next.js, Nuxt ou TanStack Start; Postgres | Sim, cobrança por assento | Vercel, Docker, Coolify e outros          |
| [Seed](https://github.com/spy4x/seed)                          | Grátis                                    | MIT                      | Hono, Preact; Postgres                    | Sim, por membro           | Seu próprio servidor, Docker Compose      |
| [Makerkit](https://makerkit.dev/pricing)                       | US$ 299 ou 599 (preço de tabela 349, 649) | Paga; kit Lite em MIT    | Next.js, React Router ou TanStack Start   | Sim, por assento          | Recomenda Vercel; Cloudflare, Docker, VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | Grátis                                    | MIT                      | Next.js, Drizzle; Postgres                | Owner e Member            | Vercel                                    |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | Grátis                                    | MIT                      | Wasp (React, Node.js, Prisma); Postgres   | Não informado             | Railway ou Fly.io, ou qualquer host       |

O Makerkit exibia um desconto e mantinha os preços riscados nas perguntas frequentes. A
[tabela comparativa](/pt-BR/compare) reúne 20 recursos de seis kits.

## Cobrança no Brasil: o que muda na escolha?

Em 4 de novembro de 2026, o Brasil constava na [lista do Stripe](https://stripe.com/global). Se você
já usa Stripe, pode escolher Seed, Supastarter ou Makerkit. O Seed só aceita Stripe.

Para deixar os impostos sobre vendas com outra empresa, você pode ficar no Seed. Com o
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
o Stripe vende por você como merchant of record e declara os impostos, depois de aprovar a sua
conta. O [Polar](https://polar.sh/) também se apresenta como merchant of record. Para usar o Polar, eu
escolheria o Supastarter, porque o Seed só aceita Stripe.

## O que já vem de graça?

O código do Seed é grátis. Ao se cadastrar, a agência ganha um grupo próprio.

Se você ativar a cobrança e mantiver os planos padrão, a agência só poderá convidar leitores no
Free. Para convidar a designer como editora, a agência precisa do Pro. Já dá para fazer isso nos
14 dias de teste.

No Pro, o envio do convite não muda a cobrança. Quando a designer aceita, o Stripe conta mais um
membro, mesmo que ela entre como leitora. Se o pagamento falhar, há um prazo de tolerância.

Você entra com senha, chave de acesso, código por e-mail, Google ou GitHub e pode adicionar um app
autenticador como segundo fator. Para reembolsar um cliente, procure o cadastro dele no painel de
administração, que tem domínio próprio e registra cada ação.

A designer pode abrir o app offline e deixar alterações na fila. As atualizações chegam em tempo
real por WebSocket.

O Seed traz nove idiomas, inclusive árabe da direita para a esquerda e português do Brasil no app,
painel, site e e-mails. Incluí backups e monitoramento com VictoriaMetrics e Grafana no Docker
Compose.

Dá para ler o Next.js SaaS Starter numa tarde. Ele traz login com e-mail e senha, Stripe Checkout e
equipes com Owner e Member. Você implementa a cobrança por membro.

O Open SaaS traz painel de administração, uploads para o S3, tarefas em segundo plano e pagamentos
com Stripe, Polar ou Lemon Squeezy. O Lemon Squeezy não aceita mais novos cadastros e
[encerra as atividades em 31 de março de 2027](https://www.lemonsqueezy.com/). Não encontrei equipes
no README do Open SaaS.

Cada projeto tinha cerca de 16.300 estrelas no GitHub quando consultei.

## Quanto custa a hospedagem por mês?

Os guias do Supastarter começam pela Vercel e incluem o Supabase para Postgres gerenciado. Também dá
para rodar o Supastarter com Docker num servidor alugado, como faço com o Seed. Quanto vale delegar
a gestão da infraestrutura?

Esta era a minha estimativa mensal para um desenvolvedor em 4 de novembro de 2026. Arraste o
controle para mudar o tamanho da equipe de desenvolvimento.

<HostingCost server="cx23" developers={1} />

| Seed / Hetzner CX23 | Vercel Pro + Supabase Pro |
| ------------------- | ------------------------- |
| 12,48 €             | 45 USD                    |

Veja [como instalar o Seed no seu servidor](/pt-BR/docs/deploy).

## Quando eu compraria o Supastarter?

Para usar Vue, compraria a edição Nuxt. O Seed usa Preact e o Makerkit, React. Também escolheria o
Supastarter para a Vercel ou funções serverless, pois o Seed exige um servidor que você controle.

O Supastarter também oferece cobrança por uso e o exemplo de chatbot. No Seed, você mesmo
implementaria os dois. Enquanto o Supastarter deixa o suporte entrar como um usuário, o Seed abre
uma visualização somente leitura do app dessa pessoa.

Para falar com o vendedor, eu olharia os planos Startup e Agency. No Seed você me encontra nas
issues do GitHub. O projeto é novo e só eu cuido da manutenção.

A [API e o worker](https://github.com/spy4x/seed/blob/main/docs/apps.md) rodam em Deno, Node.js ou
Bun. As tarefas e os testes ainda precisam do Deno.

## O que dá para testar como convidado?

Para quem vende a pessoas físicas, comparei sete
[alternativas ao ShipFast](/pt-BR/blog/alternativas-ao-shipfast). Para a agência, eu faria este
teste de dois minutos antes de clonar [o repositório](https://github.com/spy4x/seed).

Na tela de login do [Seed](https://app.seedsaas.com), escolha testar como convidado. Abra a lista
de membros do grupo do qual você é proprietário. Quem pode editar e quem só pode ler?

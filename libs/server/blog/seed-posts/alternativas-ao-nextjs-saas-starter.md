---
slug: alternativas-ao-nextjs-saas-starter
language: pt-BR
translationOf: nextjs-saas-starter-alternatives
title: "Alternativas ao Next.js SaaS Starter: o que usar quando ele fica pequeno"
seoTitle: "Alternativas ao Next.js SaaS Starter, grátis e pagas"
description: "O Next.js SaaS Starter é grátis e pequeno de propósito: sem redefinir senha nem e-mail de convite. O que usar quando você precisa disso, grátis e pago."
tldr:
  - O Next.js SaaS Starter é grátis, com licença MIT, times simples e Stripe Checkout.
  - Ele não envia e-mail, então os convites e a redefinição de senha ficam por sua conta.
  - O Seed é grátis e tem os dois, mas não é Next.js. O Makerkit e o Supastarter são, e você paga por eles.
  - Fique com o starter se quiser um código pequeno para aprender.
topic: Perguntas
intro: "O Next.js SaaS Starter é uma base limpa e pequena, e o próprio README o chama de recurso para aprender. Veja o que falta nele e o que eu escolheria quando essas partes precisam funcionar."
relatedFeature: sign-in
coverAlt: "Uma pequena armação de madeira em volta de uma única muda, na frente de uma estufa de vidro pronta e cheia de plantas violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

A alternativa grátis ao Next.js SaaS Starter com as partes que faltam já prontas é o Seed, e ele não
usa Next.js. Para continuar no Next.js com mais coisa pronta, a escolha é entre o Makerkit e o
Supastarter, e os dois são pagos.

Quem faz o Seed sou eu, então leve isso em conta. O próprio README do starter manda quem precisa de
mais para kits pagos, e o Makerkit está na lista.

## O que vem no Next.js SaaS Starter?

O [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) fica na organização do Next.js no
GitHub. O README lista:

- uma landing page e uma página de preços que abre o Stripe Checkout;
- login com e-mail e senha;
- um painel com times de donos e membros;
- gestão da assinatura no Customer Portal do Stripe;
- um log de atividade.

Ele é feito com Next.js, Postgres com Drizzle e shadcn/ui. Dá para ler tudo numa tarde, e é para
isso que ele existe.

## O que falta nele?

E-mail, antes de tudo. Você convida um colega, o convite fica salvo e nada é enviado. O código
admite:
[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454).
Também não há redefinição de senha, então quem esquecer a sua vai ter que escrever para você.

O login para no e-mail e senha. Google, passkeys e segundo fator, você é quem adiciona.

A cobrança é uma assinatura por time, e
[o Checkout começa com quantidade um](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts).
Entra o décimo membro e a fatura continua igual até alguém mudar o número no Customer Portal.

Ele também está parado há um ano. O último commit, de dezembro de 2025, foi uma correção de
segurança que o levou para a `15.6.0-canary.59`, uma versão prévia do Next.js. Atualize antes de
construir em cima.

Para um recurso de aprendizado, está tudo certo. Antes de cobrar de um time, você precisa
escrever o que falta.

## As alternativas lado a lado

| Recurso           | Next.js SaaS Starter | Seed                           | Open SaaS                    | Makerkit                                      | Supastarter                                                   |
| ----------------- | -------------------- | ------------------------------ | ---------------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| Preço             | Grátis               | Grátis                         | Grátis                       | US$ 349 ou US$ 649, pagamento único           | US$ 349, US$ 799 ou US$ 1.499, pagamento único                |
| Licença           | MIT                  | MIT                            | MIT                          | Paga; o kit Lite é MIT                        | Paga                                                          |
| Stack             | Next.js, Drizzle     | Hono, Preact; Postgres         | Wasp (React, Node.js)        | Next.js, React Router ou TanStack Start       | Next.js ou TanStack Start                                     |
| Times e papéis    | Dono e membro        | De leitor a dono               | Não                          | Sim, com convites                             | Sim, com convites                                             |
| E-mail de convite | Não é enviado        | Sim                            | Sem times                    | Sim                                           | [Sim](https://supastarter.dev/best-shipfast-alternative-2026) |
| Cobrança          | Stripe, uma por time | Stripe, por membro             | Stripe, Polar, Lemon Squeezy | Stripe ou Polar; fixa, por assento ou por uso | Stripe, Polar, Creem, Dodo Payments; por assento              |
| Hospedagem        | Vercel               | Docker Compose no seu servidor | Fly.io ou Railway            | Recomenda a Vercel; Cloudflare, Docker, VPS   | Vercel, Docker, Coolify e outros                              |

O Lemon Squeezy não aceita mais novos cadastros e
[encerra as atividades em 31 de março de 2027](https://www.lemonsqueezy.com/).

As informações vêm dos repositórios do
[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) e do
[Open SaaS](https://github.com/wasp-lang/open-saas), dos
[preços do Makerkit](https://makerkit.dev/pricing) e da
[documentação de e-mail dele](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration),
do [Supastarter](https://supastarter.dev/) e da
[documentação de pagamentos dele](https://supastarter.dev/docs/nextjs/payments/overview), e do
[README do Seed](https://github.com/spy4x/seed). Li tudo em 28 de dezembro de 2026, e os preços são
os de tabela. Algo desatualizado? [Abra uma issue](https://github.com/spy4x/seed/issues) que eu
corrijo.

A [tabela comparativa completa](/pt-BR/compare) tem mais templates, recurso por recurso.

## Qual alternativa escolher?

Se você fica no Next.js, pague o Makerkit ou o Supastarter. Eu usaria o Makerkit para um produto em
Supabase, e o Supastarter para poder escolher entre vários provedores de pagamento. O kit grátis do
Makerkit, o Lite, não tem times nem cobrança: você trocaria um buraco por outro maior.

Se você quer grátis, pegue o Seed. Toda conta vem com um grupo, os convites saem por e-mail e o
Stripe cobra por membro, então o décimo aparece na fatura. No plano grátis, um convite só adiciona
leitores; os outros papéis vêm com o plano pago.

O [login](/pt-BR/features/sign-in) também está pronto, com passkeys, Google, GitHub e um app
autenticador além da senha. Há um app de administração, e o app principal continua funcionando
offline.

Em troca, você abre mão do Next.js. O Seed é Hono e Preact, e o meu entusiasmo não muda isso.

Se cada cliente usa o app sozinho e você quer deixar a configuração por conta de um framework, veja
o Open SaaS. Ele não tem times. Também comparei o Open SaaS com
[as alternativas a ele](/pt-BR/blog/alternativas-ao-open-saas).

## Quanto custa a hospedagem: Vercel ou um servidor?

O README do starter faz deploy na Vercel e aceita qualquer URL de Postgres. O Seed roda num servidor
que você aluga. Aqui está esse servidor ao lado da Vercel Pro com o Supabase Pro. Escolha um tamanho
e o seu time:

<HostingCost server="cx23" developers={1} />

Com um desenvolvedor, o Seed no menor servidor custa € 12,48 por mês, contra US$ 45 da dupla
gerenciada. Os preços do servidor são os da Hetzner em 3 de novembro de 2026.

Com a dupla gerenciada, os servidores são problema de outra pessoa, e o Supabase Pro faz backup do
banco de dados todo dia. No seu servidor, as duas coisas ficam com você. O que isso envolve, com a
fonte de cada preço, está em
[deploy de um SaaS num servidor Hetzner](/blog/deploy-saas-to-one-hetzner-server) (em inglês).

## Quando o Next.js SaaS Starter ainda é a melhor escolha?

- Você quer aprender App Router e Server Actions num código que dá para ler inteiro.
- Você vai escrever login e cobrança do seu jeito e quer apagar pouca coisa antes.
- Seu time conhece Next.js e React, e você faz deploy na Vercel.

O Seed tem os próprios riscos. É novo, e só eu cuido dele. A API, o worker e o site também rodam em
Node ou Bun com
[uma linha no arquivo env](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime), mas as
ferramentas precisam do Deno.

## Como testo o Seed antes de decidir?

Abra a [demo ao vivo](https://app.seedsaas.com): um clique dá a você uma conta de convidado com
grupos de exemplo que já têm gente. Olhe os membros e os papéis deles, depois abra a cobrança. Para
convidar alguém é preciso ter uma conta com e-mail; como convidado não dá.

Se servir, clone [o repositório](https://github.com/spy4x/seed). Para mais opções, veja as
[alternativas ao ShipFast](/pt-BR/blog/alternativas-ao-shipfast).

Ainda em dúvida? Rode o starter do Next.js, convide seu segundo endereço de e-mail
para o time e espere a mensagem.

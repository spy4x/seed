---
slug: alternativas-ao-makerkit
language: pt-BR
translationOf: makerkit-alternatives
title: "Alternativas ao Makerkit: boilerplates SaaS grátis, e quando pagar"
seoTitle: "Alternativas ao Makerkit: boilerplates SaaS grátis e open source"
description: "O Makerkit custa a partir de US$ 349, e o kit grátis, Lite, vem sem cobrança e sem equipes. As alternativas grátis que têm os dois e quando vale a pena pagar."
tldr:
  - O Makerkit custa US$ 349 para um desenvolvedor ou US$ 649 para uma equipe, uma vez só e sem reembolso.
  - O kit grátis, Lite, vem sem cobrança, sem equipes e sem painel de administração.
  - O Seed tem os três, é grátis com licença MIT e roda no seu próprio servidor.
  - Pague o Makerkit se você quer Supabase, Next.js, React Router ou um app em React Native.
topic: Perguntas
intro: "O Makerkit grátis para bem onde começa um produto para equipes: cobrança, contas de equipe e painel de administração ficam no kit pago. Aqui está o que dá para usar de graça e quando eu pagaria."
relatedFeature: deploy
coverAlt: "Uma grande caixa de ferramentas violeta aberta, com as bandejas cheias, ao lado de uma pequena caixa cinza fechada com cadeado."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

A alternativa grátis mais próxima do Makerkit é o Seed. Ele traz o que falta no Lite, o kit grátis do
próprio Makerkit: equipes, cobrança e painel de administração. Quem faz o Seed sou eu, então dê ao
meu conselho o desconto que achar justo.

Se você quer algo grátis em Next.js, veja o Next.js SaaS Starter. Se pagar não é problema, compare o
Makerkit com o Supastarter. O Makerkit começa em US$ 349, pagos uma vez.

## O que o Makerkit oferece, e o que falta no Lite?

O [Makerkit](https://makerkit.dev/) pago é uma base pronta para um produto que você vende a equipes.
Vem com login, contas de equipe com papéis e convites, e cobrança pelo Stripe. Um superadministrador
pode banir um usuário ou entrar como se fosse ele. Blog, documentação e traduções também estão lá.

Primeiro você escolhe o lado do banco de dados: Supabase, Drizzle ou Prisma. O framework é Next.js ou
TanStack Start, e com Supabase também React Router. Um
[kit para Cloudflare](https://makerkit.dev/cloudflare), mais novo, é vendido à parte e inclui um app
em React Native.

A [página de preços](https://makerkit.dev/pricing) tem duas licenças, pagas uma vez e com
atualizações vitalícias. A Pro vale para um desenvolvedor, e a Teams para até cinco.

Leia a [licença](https://makerkit.dev/license) antes de pagar. Eu teria tropeçado nestes três
pontos:

- trabalho para clientes exige a licença Teams, e cada cliente que recebe o código precisa ter a
  dele;
- um produto feito com um kit pago não pode ser publicado como open source;
- não há reembolso.

O [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) é grátis e MIT, então dá
para ler o código antes de gastar um centavo. Ele tem Next.js, Supabase, login, página de perfil,
traduções e páginas de marketing.

O README também diz o que só existe no kit pago: cobrança, contas de equipe, e-mails, o blog e o
painel de superadministrador. Se você vende para equipes, essa lista são as suas primeiras semanas
de trabalho.

## Tabela: o Makerkit e as alternativas lado a lado

| Starter                                                                   | Preço                                  | Licença                        | Stack                                   | Equipes e cobrança                      | Hospedagem                                  |
| ------------------------------------------------------------------------- | -------------------------------------- | ------------------------------ | --------------------------------------- | --------------------------------------- | ------------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | US$ 349 ou US$ 649, uma vez            | Paga, sem open source          | Next.js, React Router ou TanStack Start | Sim, valor fixo, por assento ou por uso | Vercel recomendada; Cloudflare, Docker, VPS |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | Grátis                                 | MIT                            | Next.js, Supabase                       | Não                                     | Não verificado                              |
| [Seed](https://github.com/spy4x/seed)                                     | Grátis                                 | MIT                            | Hono, Preact; Postgres                  | Sim, por membro                         | Seu próprio servidor, Docker Compose        |
| [Supastarter](https://supastarter.dev/pricing)                            | US$ 349, US$ 799 ou US$ 1.499, uma vez | [Paga, sem redistribuição][sl] | Next.js ou TanStack Start               | Sim, por assento                        | Vercel, Docker, Coolify e outros            |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | Grátis                                 | MIT                            | Next.js, Drizzle; Postgres              | Owner e Member; Stripe Checkout         | Vercel                                      |

Li todas as páginas com link aqui em 28 de dezembro de 2026, e os preços são os de tabela. A
hospedagem do Makerkit vem da
[checklist de produção](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist)
dele. Alguma coisa mudou? [Abra uma issue](https://github.com/spy4x/seed/issues) e eu corrijo.

A [comparação completa](/pt-BR/compare) coloca mais starters lado a lado, recurso por recurso.

## Qual alternativa grátis tem o que falta no Makerkit Lite?

O Seed. Cada pessoa ganha um grupo ao se cadastrar e convida outras por e-mail, com papéis que vão de
leitor a dono. O Stripe cobra por membro, então a conta acompanha o tamanho do grupo. No plano
grátis, o convidado entra só como leitor; os outros papéis vêm com o plano pago.

O app de administração tem endereço próprio. Ali você acha uma pessoa, devolve um pagamento e vê no
log de auditoria quem da sua equipe fez isso.

Duas coisas do Seed eu não encontrei na página inicial do Makerkit. O app abre sem conexão e envia
as suas mudanças depois. O monitoramento do servidor e os backups estão no arquivo Compose. Os
backups ficam desligados até você dar a eles
[um bucket e a chave dele](https://github.com/spy4x/seed/blob/main/docs/backups.md), então faça isso
antes do primeiro cliente.

A licença MIT também poupa você da leitura ali de cima. Publique o produto como open source ou faça
dez produtos para dez clientes, e ninguém precisa comprar uma segunda licença.

Para quem vende no Brasil: o Stripe [atende empresas daqui](https://stripe.com/global), e o Seed já
vem em português, do app aos e-mails.

Agora, os pontos fracos. O Seed é novo e só eu cuido dele. Os apps de
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) e
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) mostram o app web por dentro, e o de
desktop [ainda não existe](https://github.com/spy4x/seed/issues/203).

O Next.js SaaS Starter é a opção menor. Tem equipes com Owner e Member, Stripe Checkout e o Customer
Portal. O login é por e-mail e senha, e o README não cita painel de administração. Quando olhei, o
último commit tinha um ano, então conte com atualizar os pacotes por conta própria.

## Quanto custa a hospedagem por fora?

A checklist do Makerkit recomenda a Vercel, e o kit principal roda no Supabase. Os dois têm plano
grátis; aqui comparo os planos Pro, e a Vercel cobra por desenvolvedor. O Seed roda em um único
servidor alugado. Escolha o servidor e o tamanho da equipe:

<HostingCost server="cx23" developers={1} />

Com um desenvolvedor, o Seed no menor servidor custa € 12,48 por mês, contra US$ 45 da Vercel Pro
com o Supabase Pro. Os preços do servidor são os da Hetzner em 3 de novembro de 2026.

A dupla mais cara trabalha mais por você: ela se atualiza e faz os próprios backups. No seu
servidor, alguém precisa instalar as atualizações, e esse alguém é você.

O [guia de deploy](/pt-BR/docs/deploy) mostra como colocar o Seed em um servidor. O Makerkit também
pode morar no seu, com mais configuração, segundo a checklist dele.

## Quando vale a pena pagar o Makerkit?

Eu pagaria nestes casos:

- Você quer Supabase. O kit principal do Makerkit é feito em volta dele; o Seed tem Postgres e login
  próprios.
- Você quer Next.js ou React Router. O Seed é Preact em tudo, inclusive no site público.
- Você quer cobrar por uso, ou pela Polar. O Seed cobra por membro, só pelo Stripe.
- Você quer que o suporte entre como um usuário e aja em nome dele. No painel de administração do
  Seed, dá para abrir o app de uma pessoa, mas só para olhar: a visualização é somente leitura.
- Você quer um app em React Native. Os apps de celular do Seed mostram o app web.
- Você quer que o seu agente de código aprenda o kit por um servidor MCP. O Seed dá a ele
  [instruções escritas e skills](/pt-BR/docs/ai-agents). O Seed também tem servidores MCP, mas eles
  servem para um assistente usar o produto no ar.
- Você quer um kit com anos de estrada. O Makerkit diz que tem manutenção em tempo integral desde 2022.

## Como testar o Seed antes de decidir?

Abra a [demonstração](https://app.seedsaas.com): um clique dá a você uma conta de convidado com
dados de exemplo. Faça o que o seu cliente vai fazer no primeiro dia: crie uma equipe, escreva uma
nota, abra a cobrança. Para convidar alguém é preciso ter uma conta com e-mail; como convidado não
dá. A demonstração é apagada toda noite, então não há nada ali que você possa quebrar e que me faça
falta. O código está no [repositório](https://github.com/spy4x/seed).

Depois clone o Makerkit Lite e passe uma hora com ele. Se nenhum dos dois servir, há mais candidatos
em [alternativas ao Supastarter](/pt-BR/blog/alternativas-ao-supastarter).

[sl]: https://supastarter.dev/legal/license

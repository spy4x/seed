---
slug: comparativo-shipfast-supastarter-makerkit
language: pt-BR
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs Supastarter vs MakerKit: comparativo e uma alternativa grátis"
seoTitle: "ShipFast vs Supastarter vs MakerKit: preços, licenças e stack"
description: "ShipFast, Supastarter e MakerKit lado a lado: preço, licença, stack, login, cobrança, equipes e hospedagem, cada dado com fonte. Quando cada um vence, e uma opção grátis."
tldr:
  - O ShipFast custa de US$ 199 a US$ 299, pagamento único, e serve para um produto em Next.js pago por pessoas físicas.
  - Supastarter (de US$ 249 a US$ 1.499) e MakerKit (US$ 349 ou US$ 649) foram feitos para equipes, com organizações, papéis e cobrança por assento.
  - Os três são pagos e de código fechado. O Seed é grátis e MIT, com equipes e cobrança por membro no Stripe, no seu próprio servidor.
  - Em 19 de dezembro de 2026, dois dos três estavam com desconto, então confira o preço no dia da compra.
topic: Perguntas
intro: "Três boilerplates SaaS pagos e uma pergunta: qual vale o dinheiro? Coloquei ShipFast, Supastarter e MakerKit numa tabela só, com fonte e data para cada dado, e incluí o gratuito que eu mesmo faço."
coverAlt: "Três caixas de ferramentas fechadas, de tamanhos diferentes, numa prateleira de madeira, cada uma com uma etiqueta de preço em branco, ao lado de um pacote de sementes violeta aberto e de um broto violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

A escolha entre ShipFast, Supastarter e MakerKit depende de quem paga você. O ShipFast (de
US$ 199 a US$ 299, pagamento único) é um boilerplate Next.js para produtos pagos por pessoas
físicas, e não fala em equipes. Supastarter (de US$ 249 a US$ 1.499, pagamento único) e MakerKit
(US$ 349 ou US$ 649, pagamento único, preço de tabela) foram feitos para vender a equipes, com
organizações, papéis e cobrança por assento. Os três são pagos e fechados: você ganha acesso a um
repositório privado no GitHub. A alternativa grátis com equipes e cobrança é o Seed, um starter
com licença MIT em Hono, Preact e Postgres.

Eu faço o Seed, então não sou neutro. Por isso cada dado sobre os três kits tem link para a
página do próprio fornecedor, e cada um ganhou uma seção sobre quando ele é a melhor escolha. Li
todas as páginas em 19 de dezembro de 2026. Algo mudou?
[Abra uma issue](https://github.com/spy4x/seed/issues) que eu corrijo.

## ShipFast, Supastarter, MakerKit e Seed lado a lado

|                  | [ShipFast](https://shipfa.st/)               | [Supastarter](https://supastarter.dev/pricing)               | [MakerKit](https://makerkit.dev/pricing)                                  | [Seed](https://github.com/spy4x/seed)                              |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Preço            | US$ 199, US$ 249 ou US$ 299, pagamento único | US$ 249 (promoção), US$ 799 ou US$ 1.499, pagamento único    | US$ 349 ou US$ 649, pagamento único (exibidos a US$ 226,85 ou US$ 421,85) | Grátis                                                             |
| Licença          | Paga; sem revender nem redistribuir o kit    | Paga; sem redistribuir; repositório público só com permissão | Paga; sem publicar como código aberto; uma licença por cliente            | MIT                                                                |
| Framework        | Next.js                                      | Next.js ou TanStack Start, vendidos separadamente            | Next.js 16, TanStack Start ou React Router 8                              | API em Hono, apps em Preact; Deno, Node.js ou Bun                  |
| Banco de dados   | MongoDB ou Supabase                          | PostgreSQL com Prisma ou Drizzle                             | Supabase, ou qualquer Postgres com Drizzle ou Prisma                      | Postgres                                                           |
| Login            | Google e magic links                         | Senha, passkeys, magic links, OAuth, 2FA                     | Senha, magic links, passkeys, OAuth, MFA                                  | Senha, passkeys, Google, GitHub, códigos por e-mail, segundo fator |
| Cobrança         | Stripe ou Lemon Squeezy                      | Stripe, Polar, Creem ou Dodo Payments                        | Stripe (fixa, por assento ou por uso); cita o Polar                       | Stripe, por membro                                                 |
| Equipes e papéis | Não consta                                   | Organizações, papéis, cobrança por assento                   | Equipes, papéis, convites                                                 | Grupos, papéis, convites                                           |
| Idiomas (i18n)   | Não consta                                   | Sim                                                          | Sim                                                                       | Nove, árabe da direita para a esquerda                             |
| Hospedagem       | Vercel citada como opção grátis              | Vercel e serverless, ou Docker                               | Vercel, Cloudflare, Docker, uma VPS ou Railway, conforme o kit            | Um servidor Linux, Docker Compose                                  |
| Código-fonte     | Repositório privado                          | Repositório privado                                          | Repositório privado; o kit grátis Lite é público                          | Repositório público                                                |
| Estrelas GitHub  | Repositório privado                          | Repositório privado                                          | Repositório privado (Lite: 469)                                           | 33                                                                 |

Verificado em 19 de dezembro de 2026. "Não consta" quer dizer que as páginas do fornecedor não
mencionam, não que seja impossível adicionar. A linha de licenças resume a
[licença do ShipFast](https://shipfa.st/license), a
[licença do Supastarter](https://supastarter.dev/legal/license) e as
[perguntas frequentes de preços do MakerKit](https://makerkit.dev/pricing). As estrelas vêm da
API do GitHub: [MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) e
[Seed](https://github.com/spy4x/seed).

## Quanto custa cada um, exatamente?

Os preços das três páginas mudam, e dois estavam em promoção quando conferi:

- **ShipFast**: Starter por US$ 199, All-in por US$ 249 e US$ 299 com o curso CodeFast do Marc
  Lou, cada um ao lado de um preço riscado (US$ 299, US$ 349, US$ 648). Paga uma vez e faz
  projetos ilimitados.
- **Supastarter**: o Solo custa US$ 249 em vez de US$ 349 até 31 de dezembro de 2026, para um
  desenvolvedor. O Startup custa US$ 799 para até cinco, e o Agency US$ 1.499 para até dez, com
  white label e projetos de clientes. Compra única, atualizações vitalícias.
- **MakerKit**: o Pro (um desenvolvedor) tem preço de tabela de US$ 349 e o Teams (até cinco) de
  US$ 649, mas em 19 de dezembro a página mostrava US$ 226,85 e US$ 421,85, sem dizer por quê nem
  até quando. Um kit separado para Cloudflare sai por US$ 199 e US$ 399. Sem assinatura e sem taxa
  por app.

A entrada mais barata é o ShipFast Starter, a mais cara o Supastarter Agency. A diferença é de
US$ 1.300: muito café, ou um logo muito confiante.

## O que cada licença deixa você fazer?

Nenhum dos três deixa você publicar o que construir como código aberto sem pedir. A licença do
ShipFast proíbe revender ou redistribuir o boilerplate como produto avulso. O Supastarter deixa
vender quantos produtos finais você quiser, mas um repositório público precisa da permissão do
autor. O MakerKit é o mais rígido: os kits pagos usam uma licença comercial que não permite
publicar o código, um freelancer precisa de uma licença por cliente, e não há reembolso para
compras de código-fonte.

O Seed é MIT: venda, faça fork, abra o código, entregue a um cliente. Essa é a seção de licença
inteira, e essa é a graça do MIT.

## Qual escolher?

Meu veredito, tão justo quanto pode ser o de quem tem cavalo no páreo:

- Vende para pessoas físicas, usa Next.js e quer lançar neste fim de semana: **ShipFast**. É o
  mais barato e o menor, e não finge ser mais.
- Vende para empresas e quer o maior número de meios de pagamento: **Supastarter**.
- Vende para empresas com Supabase, ou quer a maior escolha de frameworks: **MakerKit**.
- Vende para empresas e não quer taxa de licença, nem código fechado, e quer uma conta de
  hospedagem fixa: **Seed**.

Se quiser uma lista mais longa para um kit, comparei cada um com as alternativas:
[alternativas ao ShipFast](/pt-BR/blog/alternativas-ao-shipfast),
[alternativas ao Supastarter](/pt-BR/blog/alternativas-ao-supastarter) e
[alternativas ao MakerKit](/pt-BR/blog/alternativas-ao-makerkit). E o Seed contra cada um,
recurso por recurso: [ShipFast](/pt-BR/compare/shipfast),
[Supastarter](/pt-BR/compare/supastarter), [MakerKit](/pt-BR/compare/makerkit).

## Quando cada kit pago é a melhor escolha?

O **ShipFast** vence se você quer Next.js e seu ecossistema, colocar no ar rápido uma landing
page, pagamentos e um blog, e ter muita gente para perguntar: a página conta 8.456 makers e um
Discord com mais de 5.000. Vence também se você precisa de Lemon Squeezy ou de MongoDB.

O **Supastarter** vence se o seu meio de pagamento não é o Stripe: ele aceita também Polar, Creem
e Dodo Payments, enquanto o Seed só usa Stripe e a página do MakerKit cita Stripe e Polar. Vence
para uma agência, já que a licença Agency cobre projetos de clientes e white label para até dez
desenvolvedores. E faz deploy na Vercel ou em serverless, o que o Seed não faz.

O **MakerKit** vence se você quer Supabase, com as permissões aplicadas tanto no app quanto nas
políticas do banco, ou cobrança por uso, que o Seed não tem. Também tem a maior escolha de
frameworks (Next.js, TanStack Start, React Router), um kit para Cloudflare com app mobile em Expo,
e regras, skills e um servidor MCP para agentes de código.

## Onde o Seed fica para trás?

O Seed é grátis, mas não vem sem concessões:

- É novo, e feito principalmente por uma pessoa: eu. 33 estrelas é pouca gente perto dos milhares
  de compradores do ShipFast.
- A cobrança é só pelo Stripe. Nada de Lemon Squeezy, Polar ou Paddle, e nada de planos por uso.
- Precisa de um servidor que você controla. Nada de Vercel nem de funções serverless.
- É Hono e Preact, não Next.js. Se a sua equipe vive no Next.js, qualquer outra coluna da tabela
  está mais perto de casa.

Em troca você leva grupos com papéis, cobrança por membro, passkeys e segundo fator, nove idiomas,
um painel de administração e um app que funciona offline, tudo MIT, num servidor com preço fixo
por mês. O jeito mais rápido de julgar é clicar nele:
[a demo em app.seedsaas.com](https://app.seedsaas.com) é o app que você recebe no primeiro dia,
com pessoas inventadas dentro.

Nenhum dos quatro vai arrumar clientes para você. Conferi todas as páginas duas vezes, isso não
vem incluso.

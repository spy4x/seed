---
slug: comparativo-shipfast-supastarter-makerkit
language: pt-BR
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs Supastarter vs MakerKit: comparativo e uma alternativa grátis"
seoTitle: "ShipFast vs Supastarter vs MakerKit: preços, licenças e stack"
description: "ShipFast, Supastarter e MakerKit lado a lado: preço, licença, stack, cobrança, equipes e hospedagem, com fontes. Quando cada um vence, e uma opção grátis."
tldr:
  - O ShipFast custa de US$ 199 a US$ 299, pagamento único, e serve para um produto em Next.js pago por pessoas físicas.
  - Supastarter (de US$ 249 a US$ 1.499) e MakerKit (US$ 349 ou US$ 649) foram feitos para equipes, com organizações, papéis e cobrança por assento.
  - Os três são pagos e de código fechado. O Seed é grátis e MIT, com equipes e cobrança por membro no Stripe, no seu próprio servidor.
  - Em 18 de dezembro de 2026, dois dos três estavam em promoção, então confira o preço no dia da compra.
topic: Perguntas
intro: "Três boilerplates SaaS pagos e uma pergunta: qual vale o dinheiro? Coloquei ShipFast, Supastarter e MakerKit numa tabela só, com fonte e data para cada dado, e incluí o gratuito que eu mesmo faço."
coverAlt: "Três caixas de ferramentas fechadas, de tamanhos diferentes, numa prateleira de madeira, cada uma com uma etiqueta de preço em branco, ao lado de um pacote de sementes violeta aberto e de um broto violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

No comparativo ShipFast vs Supastarter vs MakerKit, quem decide é quem vai pagar pelo seu
produto. Se são pessoas físicas, o ShipFast resolve: um boilerplate de Next.js de US$ 199 a
US$ 299, pagamento único, sem equipes. Se são empresas, você precisa de organizações, papéis e
cobrança por assento, e aí entram o Supastarter (de US$ 249 a US$ 1.499) e o MakerKit (US$ 349 ou
US$ 649 pela tabela). Os três são pagos e fechados: você compra acesso a um repositório privado no
GitHub. A alternativa grátis com equipes e cobrança é o Seed, um starter MIT em Hono, Preact e
Postgres.

Quem faz o Seed sou eu, então é claro que vou querer puxar a sardinha pro meu lado. Para não
fazer isso, todo dado sobre os outros três tem link para a página do próprio fornecedor, e cada um
ganhou uma seção dizendo quando ele é melhor que o meu. Conferi todas as páginas em 18 de dezembro
de 2026. Mudou alguma coisa? [Abra uma issue](https://github.com/spy4x/seed/issues) que eu
corrijo.

## ShipFast, Supastarter, MakerKit e Seed numa tabela só

| Recurso          | [ShipFast](https://shipfa.st/)               | [Supastarter](https://supastarter.dev/pricing)               | [MakerKit](https://makerkit.dev/pricing)                                  | [Seed](https://github.com/spy4x/seed)                              |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Preço            | US$ 199, US$ 249 ou US$ 299, pagamento único | US$ 249 (promoção), US$ 799 ou US$ 1.499, pagamento único    | US$ 349 ou US$ 649, pagamento único (exibidos a US$ 226,85 ou US$ 421,85) | Grátis                                                             |
| Licença          | Paga; sem revender nem redistribuir o kit    | Paga; sem redistribuir; repositório público só com permissão | Paga; sem publicar como código aberto; uma licença por cliente            | MIT                                                                |
| Framework        | Next.js                                      | Next.js ou TanStack Start, vendidos separadamente            | Next.js 16, TanStack Start ou React Router 8                              | API em Hono, apps em Preact; Deno, Node.js ou Bun                  |
| Banco de dados   | MongoDB ou Supabase                          | PostgreSQL com Prisma ou Drizzle                             | Supabase, ou qualquer Postgres com Drizzle ou Prisma                      | Postgres                                                           |
| Login            | Google e magic links                         | Senha, passkeys, magic links, OAuth, 2FA                     | Senha, magic links, passkeys, OAuth, MFA                                  | Senha, passkeys, Google, GitHub, códigos por e-mail, segundo fator |
| Cobrança         | Stripe ou Lemon Squeezy                      | Stripe, Polar, Creem ou Dodo Payments                        | Stripe, Lemon Squeezy ou Paddle; fixa, por assento ou por uso             | Stripe, por membro                                                 |
| Equipes e papéis | Não consta                                   | Organizações, papéis, cobrança por assento                   | Equipes, papéis, convites                                                 | Grupos, papéis, convites                                           |
| Idiomas (i18n)   | Não consta                                   | Sim                                                          | Sim                                                                       | Nove, árabe da direita para a esquerda                             |
| Hospedagem       | Vercel citada como opção grátis              | Vercel e serverless, ou Docker                               | Vercel, Cloudflare, Docker, uma VPS ou Railway, conforme o kit            | Um servidor Linux, Docker Compose                                  |
| Código-fonte     | Repositório privado                          | Repositório privado                                          | Repositório privado; o kit grátis Lite é público                          | Repositório público                                                |
| Estrelas GitHub  | Repositório privado                          | Repositório privado                                          | Repositório privado (Lite: 469)                                           | 33                                                                 |

O Lemon Squeezy não aceita mais novos cadastros e
[encerra as atividades em 31 de março de 2027](https://www.lemonsqueezy.com/).

Conferido em 18 de dezembro de 2026. "Não consta" quer dizer que o fornecedor não fala disso nas
páginas dele, e não que seja impossível adicionar. As linhas de licença resumem a
[licença do ShipFast](https://shipfa.st/license), a
[licença do Supastarter](https://supastarter.dev/legal/license) e o
[FAQ da página de preços do MakerKit](https://makerkit.dev/pricing). A cobrança do MakerKit vem
da
[documentação de billing](https://makerkit.dev/docs/next-supabase-turbo/billing/overview), e a
página inicial deles mostra também o Polar. As estrelas vêm da API do GitHub:
[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) e
[Seed](https://github.com/spy4x/seed).

## Quanto custa cada um, na prática?

Os preços dos três mudam com frequência, e dois estavam em promoção quando olhei:

- **ShipFast**: Starter por US$ 199, All-in por US$ 249, e US$ 299 com o curso CodeFast do Marc
  Lou. Do lado de cada preço tem um valor riscado (US$ 299, US$ 349 e US$ 648). Paga uma vez e usa
  em quantos projetos quiser.
- **Supastarter**: o Solo, para um dev, sai por US$ 249 em vez de US$ 349 até 31 de dezembro de
  2026. O Startup custa US$ 799 para até cinco devs, e o Agency US$ 1.499 para até dez, com white
  label e projetos de clientes. Pagamento único, acesso vitalício.
- **MakerKit**: pela tabela, o Pro (um dev) custa US$ 349 e o Teams (até cinco) US$ 649, mas em
  18 de dezembro a página mostrava US$ 226,85 e US$ 421,85, sem dizer o motivo nem até quando. Um
  kit separado para Cloudflare sai por US$ 199 e US$ 399. Sem assinatura e sem cobrança por app.

A porta de entrada mais barata é o ShipFast Starter, e a mais cara o Supastarter Agency. A
diferença é de US$ 1.300, e isso antes do IOF e do câmbio do dia na fatura do cartão.

## O que cada licença deixa você fazer?

Nenhum dos três deixa você abrir o código do seu projeto sem pedir. O ShipFast proíbe revender ou
redistribuir o boilerplate como produto independente. O Supastarter deixa vender quantos produtos
finais você quiser, mas um repositório público precisa da permissão do autor. O MakerKit é o mais
rígido: o código dos kits pagos não pode ser publicado, freelancer precisa de uma licença para
cada cliente, e compra de código-fonte não tem reembolso.

O Seed é MIT. Venda, faça fork, publique, entregue para um cliente. Pronto, é só isso.

## Qual escolher?

Minha opinião, lembrando que um dos quatro é meu:

- Vende para pessoas físicas, usa Next.js e quer lançar na segunda-feira: **ShipFast**. É o mais
  barato e o mais enxuto, e não finge ser mais do que é.
- Faz produtos para clientes, ou recebe pelo Creem ou pelo Dodo Payments: **Supastarter**.
- Vende para empresas e usa Supabase, ou quer escolher o framework: **MakerKit**.
- Vende para empresas, não quer pagar licença nem depender de código fechado e quer uma conta de
  hospedagem fixa: **Seed**.

Se quiser ir mais fundo em um kit, comparei cada um com as alternativas:
[alternativas ao ShipFast](/pt-BR/blog/alternativas-ao-shipfast),
[alternativas ao Supastarter](/pt-BR/blog/alternativas-ao-supastarter) e
[alternativas ao MakerKit](/pt-BR/blog/alternativas-ao-makerkit). E o Seed contra cada um,
recurso por recurso: [ShipFast](/pt-BR/compare/shipfast),
[Supastarter](/pt-BR/compare/supastarter), [MakerKit](/pt-BR/compare/makerkit).

## Quando um kit pago é a melhor escolha?

**ShipFast**, se você quer Next.js com todo o ecossistema, landing page, pagamento e blog no ar em
poucos dias, e muita gente para tirar dúvida: a página fala em 8.456 makers e um Discord com mais
de 5.000 pessoas. Ele também é o único dos quatro que roda com MongoDB.

**Supastarter**, se você recebe pelo Creem ou pelo Dodo Payments. Ele aceita os dois, além de
Stripe e Polar; o Seed só aceita Stripe, e a
[documentação do MakerKit](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) cita
Stripe, Lemon Squeezy e Paddle. Também serve bem para agência, porque a licença Agency cobre
projetos de clientes e white label para até dez devs. E faz deploy na Vercel ou em serverless,
coisa que o Seed não faz.

**MakerKit**, se você quer Supabase com as permissões checadas tanto no app quanto nas policies do
banco, ou cobrança por uso, que o Seed não tem. É também o que dá mais escolha de framework
(Next.js, TanStack Start, React Router), tem um kit para Cloudflare com app mobile em Expo, e traz
regras, skills e um servidor MCP para agentes de código.

## Onde o Seed fica devendo?

O Seed é grátis, mas almoço grátis não existe. A conta vem assim:

- Ele é novo e feito principalmente por uma pessoa, eu. 33 estrelas no GitHub é pouco perto dos
  milhares de compradores do ShipFast.
- A cobrança é só pelo Stripe. Nada de Polar ou Paddle, e nada de planos por uso.
- Precisa de um servidor seu. Nada de Vercel ou funções serverless.
- É Hono e Preact, não Next.js. Se o seu time vive de Next.js, qualquer outra coluna da tabela vai
  parecer mais familiar.

Em troca, você leva grupos com papéis, cobrança por membro, passkeys e segundo fator, nove
idiomas, um painel de admin e um app que funciona offline. Tudo MIT, num servidor só, com custo
mensal fixo. O jeito mais rápido de avaliar é sair clicando:
[a demo em app.seedsaas.com](https://app.seedsaas.com) é o mesmo app que você recebe no primeiro
dia, com gente inventada dentro.

Agora, cliente nenhum dos quatro vai trazer. Procurei duas vezes em todas as páginas e essa
funcionalidade não está em plano nenhum.

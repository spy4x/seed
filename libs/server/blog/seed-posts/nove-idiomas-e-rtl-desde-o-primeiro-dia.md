---
slug: nove-idiomas-e-rtl-desde-o-primeiro-dia
language: pt-BR
translationOf: nine-languages-and-right-to-left-from-day-one
title: "Internacionalização de SaaS desde o primeiro dia: nove idiomas e árabe da direita para a esquerda"
seoTitle: "Internacionalização de SaaS: nove idiomas e RTL desde o início"
description: "Como um produto feito com o Seed já nasce em nove idiomas, com árabe da direita para a esquerda, e quais testes impedem que um texto sem tradução ou uma margem que não inverte chegue à produção."
tldr:
  - O app, o painel de administração, o site e os e-mails do Seed estão em nove idiomas, árabe incluído, com cerca de 3.900 mensagens em cada um.
  - Um teste quebra o build se falta uma mensagem, se ela ficou desatualizada ou perdeu um marcador. Outro recusa uma margem “esquerda” ou “direita” que não inverteria em árabe.
  - O idioma é uma configuração da pessoa, salva no servidor, separada do formato de data, do fuso horário e do relógio.
  - Um décimo idioma é uma entrada numa lista, um arquivo por catálogo e algumas linhas de carregamento.
topic: Em detalhe
intro: "O Seed fala nove idiomas desde o primeiro commit, incluindo o árabe da direita para a esquerda. Os catálogos ficam completos porque os testes barram uma tradução faltando antes de ir ao ar."
coverAlt: "Um globo violeta cercado de balões de fala vazios, com setas girando ao redor nos dois sentidos."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T20:00:00Z
newsletter: false
---

Para fazer um SaaS em vários idiomas, com árabe da direita para a esquerda, sem precisar reescrever
tudo depois, comece pela primeira tela e deixe os testes tomarem conta. “A gente traduz depois”
quer dizer “a gente nunca traduz”. O Seed sai em nove idiomas: português do Brasil, inglês, russo,
espanhol, alemão, árabe, francês, japonês e chinês simplificado. Isso vale para o app, o painel de
administração, o site e os e-mails. Em árabe, o layout inteiro vira do avesso.

## Por que desde o primeiro dia?

Porque traduzir depois obriga você a passar duas vezes por cada tela. Cada texto escrito direto no
código, cada data montada à mão e cada `margin-left` precisam ser achados num código que a essa
altura já está cheio de funcionalidades.

Traduzindo desde o início, uma tela nova é traduzida enquanto é construída. Leva alguns minutos.
Deixado para depois, vira um projeto que ninguém quer começar.

Há também um motivo mais simples. A maioria das pessoas na internet não lê primeiro em inglês, e um
produto que fala a língua delas sai na frente.

## Onde ficam os textos?

Cada palavra que as telas do Seed mostram está num catálogo, um arquivo TypeScript por área e
idioma: `i18n/app/pt-BR.ts`, `i18n/site/ja.ts` e assim por diante. O inglês é a fonte, e os outros
arquivos têm as mesmas chaves. Em 2 de novembro de 2026, cada idioma tinha cerca de 3.900 mensagens:

| Área            | Mensagens por idioma |
| --------------- | -------------------: |
| O app           |                1.503 |
| Painel de admin |                1.487 |
| Site            |                  682 |
| Códigos de erro |                  164 |
| E-mails         |                   79 |

Os componentes do preact-components trazem também seus próprios catálogos.

O app carrega só o seu idioma, num arquivo pequeno separado. Quem lê em português nunca baixa o
japonês.

## O que impede uma tradução de ficar desatualizada?

Um teste, `i18n/i18n.test.ts`. Ele falha quando:

- falta uma mensagem em algum idioma, ou sobra uma que o inglês não tem mais;
- o inglês mudou depois da tradução (cada idioma guarda um arquivo lock que registra de qual
  versão do inglês a tradução foi feita);
- uma tradução perdeu ou escreveu errado um marcador como `{count}`, ou uma tag em volta de um
  link;
- falta a um plural uma forma de que o idioma precisa: o árabe tem seis;
- nenhum código usa mais uma mensagem em inglês.

Então um botão escrito `Notes.create` não vai para o ar. Uma tela em alemão uma semana atrás da
versão em inglês também não.

## Quanto custa de verdade a escrita da direita para a esquerda?

Menos do que parece, desde que o layout nunca diga “esquerda” ou “direita”. Os estilos do Seed
usam lados lógicos, “início” e “fim”. Numa página da esquerda para a direita, o início fica à
esquerda; em árabe, à direita, e quem inverte é o navegador.

Não confio em mim para lembrar disso em toda tela, então um teste lembra.
`tests/spacing.test.ts` percorre todos os apps e falha em qualquer classe de espaçamento que cite
um lado físico.

A página define `dir` pelo idioma: o site no servidor, e o app no momento em que você troca de
idioma.

Mais dois detalhes doem tarde se você pular. Uma frase como “Ana convidou você para o grupo Team”
mistura direções em árabe, e um nome em alfabeto latino pode arrastar a pontuação para o lado
errado. O Seed põe os valores dos usuários dentro de `<bdi>`, que isola a direção deles do resto do
texto.

O outro detalhe são as datas. Toda data de toda tela passa por um único formatador, e
`tests/no-direct-date-format.test.ts` falha em qualquer chamada direta a `toLocaleString()`.

## Idioma, formato regional e relógio são três configurações

O idioma é salvo no servidor junto com o perfil, então vale em todos os seus aparelhos e em todos
os e-mails. O formato regional, o fuso horário e o relógio de 12 ou 24 horas são configurações à
parte.

Uma brasileira morando em Lisboa quer o app em português do Brasil e o horário de Lisboa. Um
americano morando em São Paulo quer textos em inglês e datas como `03/11/2026`. Amarre tudo numa
coisa só, e metade dos seus usuários vai ver a data errada.

No site, o idioma fica no endereço (`/pt-BR/pricing`, `/ar/pricing`). Nada redireciona por
navegador ou IP, e cada página diz aos buscadores quais versões existem.

## Quem traduz?

Agentes de IA, seguindo um guia escrito, `i18n/TRANSLATING.md`. Ele define o tom de cada idioma:
em português, tratando por “você”. O glossário dá a cada coisa um nome só em todas as telas, e a
regra principal é traduzir a situação em que o leitor está.

Um segundo agente traduz cada tradução nova de volta para o inglês e compara o sentido. As frases
que soam mal eu mesmo corrijo.

Não é uma agência de tradução profissional, e não vou fingir que é. Mesmo assim prefiro publicar
isso a deixar uma tela que ninguém consegue ler.

## Quanto trabalho dá um décimo idioma?

Uma entrada na lista de idiomas, um arquivo de catálogo por área e algumas linhas em cada app que
o carregam. Depois, os testes listam cada mensagem que falta ao idioma novo e continuam vermelhos
até ele ficar completo.

## Mude a demo para árabe

Abra a [demo](https://app.seedsaas.com), vá ao seu perfil e mude o idioma para árabe. O app
inteiro vira do avesso; depois de ver, volte para o português. O
[código](https://github.com/spy4x/seed) por trás disso é MIT.

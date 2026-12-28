---
slug: reconstruindo-o-financy-com-seed-parte-1
language: pt-BR
translationOf: rebuilding-financy-on-seed-part-1
title: "Reconstruindo o Pursekin com Seed, parte 1: um produto de verdade"
seoTitle: "Reconstruindo o Pursekin com Seed: um produto de verdade"
description: "Um produto de verdade pode nascer de um SaaS starter e continuar recebendo as atualizações dele? Testo com o Pursekin, meu controle financeiro."
tldr:
  - "Sim, um produto pode começar como cópia do Seed e continuar recebendo as atualizações dele. O Pursekin, meu controle financeiro de código aberto, faz isso."
  - "O Seed tinha mudado 616 arquivos até a primeira sincronização, e ela entrou sem nenhum conflito. O Pursekin já tinha nome e cor próprios."
  - "O que qualquer produto precisaria é feito primeiro no Seed. No Pursekin fica o que é sobre dinheiro."
  - "Em 9 de novembro não havia onde lançar um gasto. Hoje funciona, e a demo está aberta."
topic: Construindo em público
intro: "Joguei fora o código do Pursekin, meu controle financeiro de código aberto, e recomecei com uma cópia do Seed. No dia seguinte o Seed já tinha mudado 616 arquivos. Sincronizei, sem nenhum conflito. Aqui conto como a cópia nasceu, o que foi parar no Seed e as duas falhas que achei no meu próprio guia."
coverAlt: "Uma planta violeta jovem passa de um vaso cinza rachado para um vaso violeta novo, regada por uma planta violeta grande ao lado."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-09T09:00:00Z
newsletter: true
devto: false
---

Dá para construir um produto de verdade sobre um SaaS starter e continuar recebendo as atualizações
do starter. Eu faço isso com o [Pursekin](https://github.com/spy4x/pursekin), meu controle
financeiro gratuito e de código aberto (AGPL-3.0) para uma pessoa ou uma família. Até 1º de dezembro
de 2026 ele se chamava Financy.

O Pursekin recomeçou em 3 de novembro de 2026 como cópia do Seed. No dia seguinte o Seed já tinha
mudado 616 arquivos. A primeira sincronização entrou sem um único conflito.

Os dois repositórios são públicos, então dá para conferir minhas contas com o git.

## Por que reconstruir o Pursekin em vez de consertar?

O primeiro Pursekin começou em abril de 2025 e chegou a 157 commits. Ele cuidava de contas em várias
moedas, convertia entre elas e tinha testes de ponta a ponta.

Também tinha muito código em que não confio mais. Boa parte foi escrita com pressa, com os modelos
de IA da época, e dá para notar. Eu teria que mudar a estrutura, o controle de estado e a
sincronização.

E faltava muita coisa. Um controle financeiro para uma casa precisa de login com segundo fator,
grupos com papéis, atualização ao vivo, modo offline e um painel de administração antes de alguém
anotar o primeiro gasto. Quase tudo isso eu tinha acabado de construir
[no Seed, em outubro](/blog/whats-new-in-seed-october-2026) (em inglês). Escrever de novo dentro do
Pursekin seria justamente o erro que o Seed existe para evitar.

Por isso o código antigo está congelado na branch
[`legacy`](https://github.com/spy4x/pursekin/tree/legacy). Vou lá ver o que o Pursekin fazia e não
trago nada, nem uma função auxiliar. Uma regra sobre dinheiro que encontro ali vira primeiro um
teste e depois código novo.

## Como o Pursekin começou a partir do Seed?

Com um único pull request, [pursekin#83](https://github.com/spy4x/pursekin/pull/83). Ele tem os
arquivos do Seed, e 19 deles mudam para que a cópia seja o Pursekin. Para listar:

```sh
git fetch https://github.com/spy4x/seed main
git diff --stat "$(git show 3d267c6f:.seed/commit)" 3d267c6f
```

A maioria você adivinha: a licença AGPL-3.0 com o aviso MIT do Seed ao lado, um README que admite
que o app não está pronto, os documentos do produto, as regras para os agentes. Um deles é fácil de
esquecer. O pipeline de versões ganhou um nome de imagem próprio, para que uma versão do Pursekin
nunca sobrescreva as imagens do Seed.

A sincronização depende de dois arquivos pequenos. O `.seed/commit` guarda o commit do Seed a que a
cópia corresponde. O `.seed/skip` lista os caminhos que o Pursekin nunca pega do Seed, como o
README.

Sincronizar é então um `git diff` desse commit até o `main` atual do Seed, aplicado com um merge de
três vias. Todos os passos estão em
[Start a product from Seed and keep getting its updates](/blog/start-a-product-from-seed-and-keep-its-updates)
(em inglês).

## A primeira sincronização funcionou mesmo?

Funcionou, e o Pursekin já não era uma cópia intocada. O
[pursekin#123](https://github.com/spy4x/pursekin/pull/123) tinha dado a ele um nome, um ícone de
carteira e azul no lugar do violeta do Seed, em 32 arquivos. Uma sincronização que só funciona antes
de você mexer em alguma coisa não prova nada.

Depois, o [pursekin#127](https://github.com/spy4x/pursekin/pull/127) pegou o que o Seed tinha
recebido desde a cópia, e o `git apply --3way` não reclamou de nada. O Pursekin ganhou:

- login com um código enviado por e-mail;
- a opção de oferecer um preço anual ao lado do mensal;
- um fuso horário para o grupo inteiro;
- a API e o worker rodando em Node e Bun, além de Deno;
- um ajuste para definir onde começa o histórico de mudanças de um produto.

Um passo ficou para fazer à mão. O Seed tinha acabado de ganhar o `AGENTS.seed.md`, com as regras do
próprio repositório. O Pursekin apagou o arquivo e o incluiu no `.seed/skip`, para que nenhuma
sincronização o traga de volta.

Desde então, nem todas foram tão tranquilas.
[A de 28 de dezembro](https://github.com/spy4x/pursekin/pull/1109) teve um conflito num teste de
navegador, e ali o Pursekin manteve a versão dele.

## O que vai para o Seed em vez do Pursekin?

Tudo o que outro SaaS precisaria. O código útil para qualquer projeto vai para as bibliotecas
compartilhadas `@spy4x/*`, e o que qualquer produto feito com o Seed precisaria vai para o Seed. O
Pursekin fica com o que é sobre dinheiro: contas, transações, orçamentos, cotações.

Não aceito gambiarra local "para mover depois". É nesse "depois" que um fork começa a se afastar.

Três itens da lista acima nasceram assim. O Pursekin precisava de cobrança anual. Uma casa precisa
de um fuso só, para que o mês termine na mesma hora para todo mundo. E um histórico de mudanças não
deveria abrir com os commits de um app que eu tinha acabado de jogar fora.

Ao reconstruir o Pursekin, também encontrei duas falhas no meu próprio guia. Ele mandava anotar o
commit mais novo do Seed, que pode ser mais recente que a sua cópia, e a primeira sincronização
pularia os commits do meio sem avisar. E na minha lista do que tirar do site do Seed faltavam vários
arquivos.

As duas estão [corrigidas](https://github.com/spy4x/seed/pull/811), e o [guia](/pt-BR/docs/products)
agora explica como achar o commit a que a sua cópia corresponde de verdade.

## O que ainda falta?

Em 9 de novembro, a maior parte. O Pursekin tinha contas e um total para a casa, mas nenhum lugar
para lançar uma transação. Isso chegou em 13 de novembro, no
[pursekin#214](https://github.com/spy4x/pursekin/pull/214).

O nome também tinha que mudar. O [pursekin#126](https://github.com/spy4x/pursekin/issues/126)
perguntava se era para manter Financy. Eu disse não em 8 de novembro, e desde 1º de dezembro ele se
chama Pursekin.

Em 28 de dezembro ele funciona, e você pode mexer na [demo](https://demo.pursekin.com). A versão de
lançamento ainda vem aí, e as [issues abertas](https://github.com/spy4x/pursekin/issues) mostram o
que está no caminho.

## Acompanhe

[Acompanhe o repositório](https://github.com/spy4x/pursekin) para ver cada pull request chegar. A
parte 2 vai por e-mail para quem assina o blog.

Vai começar o seu próprio produto? O Pursekin segue [este mesmo guia](/pt-BR/docs/products). Se um
passo falhar para você, [abra uma issue](https://github.com/spy4x/seed/issues). Em duas falhas dele
eu já tropecei, e a próxima divido com prazer.

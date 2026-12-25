---
slug: deno-node-ou-bun-para-saas
language: pt-BR
translationOf: deno-vs-node-vs-bun-for-saas
title: "Deno, Node ou Bun para um SaaS em 2026: qual escolher"
seoTitle: "Deno vs Node vs Bun: qual escolher para seu SaaS em 2026"
description: "Node 26 LTS é a escolha segura para um SaaS novo, Bun o tudo-em-um rápido, e a equipe do Deno para de desenvolvê-lo no fim de 2027. Fatos com fonte."
tldr:
  - Para um SaaS novo em dezembro de 2026, Node 26 LTS é a escolha segura, com suporte até 30 de abril de 2029.
  - Bun é uma só ferramenta rápida para rodar, instalar, testar e empacotar, sem prazo de suporte publicado e sem modelo de permissões.
  - A equipe do Deno entrou na Cloudflare em outubro de 2026 e encerra o desenvolvimento do runtime depois de mais um ano de correções.
  - Escreva código com padrões web e a escolha continua reversível; os servidores do Seed rodam sem mudanças nos três.
topic: Perguntas
intro: "Deno, Node ou Bun: a escolha que você faz antes da primeira linha de um SaaS, e uma das mais caras de desfazer depois. Aqui está o que cada um oferece em dezembro de 2026, com a fonte de cada fato, e quando cada um é a melhor escolha."
coverAlt: "Três regadores diferentes, um alto violeta, um redondo cinza e um pequeno cor de carvão, regam a mesma planta jovem violeta em um vaso."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Para um SaaS novo em dezembro de 2026, escolha o Node: a versão 26 tem suporte de longo prazo até 30 de abril de 2029, qualquer hospedagem roda, e ela já executa arquivos TypeScript direto. Escolha o Bun se instalações rápidas e uma ferramenta só para tudo importam mais para você do que um prazo longo de suporte. O Deno tem as melhores ferramentas embutidas e o melhor modelo de permissões, mas a equipe dele entrou na Cloudflare em outubro de 2026 e vai parar de desenvolver o runtime depois de mais um ano de correções, então eu não começaria um produto novo nele hoje.

Já aviso: eu desenvolvo o Seed, um starter de SaaS que nasceu no Deno e agora roda nos três. O Deno ainda é o runtime padrão e a ferramenta de trabalho dele, e uma revisão em janeiro de 2027 decide se isso muda, então essa pergunta também é lição de casa minha. Cada fato abaixo tem link para a fonte, e conferi tudo em 19 de dezembro de 2026. Algo desatualizado? [Abra uma issue](https://github.com/spy4x/seed/issues) que eu corrijo.

## Como Deno, Node e Bun se comparam, num resumo?

| Critério               | Node                             | Deno                                       | Bun                               |
| ---------------------- | -------------------------------- | ------------------------------------------ | --------------------------------- |
| Versão mais recente    | 26.15.1 (LTS)                    | 2.9.9                                      | 1.4.5                             |
| Suporte até            | 30 de abril de 2029 (Node 26)    | Por volta de outubro de 2027, só correções | Sem prazo publicado               |
| Quem mantém            | Colaboradores do Node.js, OpenJS | A equipe do Deno, agora na Cloudflare      | Oven, da Anthropic                |
| Licença                | MIT                              | MIT                                        | MIT, com JavaScriptCore em LGPL-2 |
| TypeScript             | Remove os tipos, estável         | Nativo, tipos com `deno check`             | Nativo, tipos com `bun check`     |
| Gerenciador de pacotes | npm                              | `deno install`, lê `package.json`          | `bun install`                     |
| Testes                 | `node --test`                    | `deno test`                                | `bun test`                        |
| Formatador e linter    | Nenhum embutido                  | `deno fmt`, `deno lint`                    | `bun fmt`, `bun lint`             |
| Bundler                | Nenhum embutido                  | `deno bundle`                              | Embutido                          |
| Permissões             | Flag `--permission`, opcional    | Tudo negado até você liberar               | Nenhum documentado                |

As seções abaixo trazem a fonte de cada linha.

## Quais versões estão em vigor e por quanto tempo têm suporte?

**Node.** A versão mais recente é a [26.15.1](https://nodejs.org/en/about/previous-releases), e o Node 26 é uma versão de suporte de longo prazo (LTS) desde 28 de outubro de 2026. O [cronograma de versões](https://github.com/nodejs/release#release-schedule) dá correções a ele até 30 de abril de 2029; o Node 24 termina em 30 de abril de 2028 e o Node 22 em 30 de abril de 2027. O próprio cronograma está mudando: a partir do Node 27, sai uma versão major por ano e todas viram LTS. O Node 27 está em fase alfa e chega em abril de 2027.

**Deno.** A versão mais recente é a [2.9.9](https://github.com/denoland/deno/releases), de 9 de dezembro de 2026. Em 9 de outubro de 2026 a equipe do Deno [anunciou](https://deno.com/blog/cloudflare) que está entrando na Cloudflare. Nas palavras deles: "We will support the Deno runtime for another year with monthly releases containing bug fixes and security updates", ou seja, mais um ano de versões mensais com correções de bugs e de segurança. Depois desse ano, eles encerram o desenvolvimento do runtime. O Deno continua open source, e o anúncio convida quem quiser continuar o desenvolvimento.

**Bun.** A versão mais recente é a [1.4.5](https://github.com/oven-sh/bun/releases), de 19 de novembro de 2026. O Bun lança versões com frequência e não encontrei nenhuma linha de suporte de longo prazo publicada, então ficar com suporte significa ficar perto da última versão.

## Quem mantém cada um, e com qual licença?

Os três usam a licença MIT. A [licença do Node](https://github.com/nodejs/node/blob/main/LICENSE) é dos colaboradores do Node.js, e o README diz que a [OpenJS Foundation](https://openjsf.org) apoia o projeto.

O Deno também é [MIT](https://github.com/denoland/deno/blob/main/LICENSE.md). Foi criado pela empresa Deno, cuja equipe inteira agora foi para a Cloudflare, como contei acima.

O Bun também é MIT, mas o [arquivo de licença](https://github.com/oven-sh/bun/blob/main/LICENSE.md) avisa que ele faz link estático com JavaScriptCore e WebKit, que são LGPL-2, então quem recebe um binário com eles dentro precisa poder religá-lo a uma cópia modificada. Isso só importa se você distribui o próprio Bun ou um programa gerado com `bun build --compile`; rodar no seu próprio servidor não é afetado. Em 2 de dezembro de 2025 o Bun [anunciou](https://bun.com/blog/bun-joins-anthropic) que a Anthropic o comprou, e que o Bun "stays open-source & MIT-licensed", com a mesma equipe.

## Como cada um roda TypeScript?

Os três já rodam um arquivo `.ts` sem etapa de build, e nenhum checa tipos por padrão.

- **Node** remove os tipos e executa o que sobra. A [remoção de tipos](https://nodejs.org/api/typescript.html) vem ligada por padrão desde as versões 23.6.0 e 22.18.0, e é estável desde a 25.2.0 e a 24.12.0. Ela não roda sintaxe que precisa de compilação de verdade: enums, namespaces com código, parameter properties e decorators. Para checar tipos você ainda usa o `tsc`.
- **Deno** trata TypeScript como [linguagem de primeira classe](https://docs.deno.com/runtime/fundamentals/typescript/). O `deno run` também não checa tipos; o `deno check` checa, com modo estrito ligado.
- **Bun** [roda](https://bun.com/docs) arquivos `.ts`, `.tsx` e `.jsx` direto, com o próprio transpilador, e o [`bun check`](https://bun.com/docs/runtime/check) checa os tipos do projeto com os mesmos erros do `tsc`.

Se o seu código usa enums, o Node para com um erro na inicialização; troque-os por objetos simples ou mantenha uma etapa de build.

## Meus pacotes do npm vão funcionar?

No Node, sim, por definição: o npm [vem junto](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm) com os instaladores do Node.

O Deno diz que num repositório com `package.json` e `node_modules` ele ["just runs"](https://docs.deno.com/runtime/), roda e pronto, e você importa qualquer pacote com um especificador `npm:`.

O Bun se apresenta como substituto direto do Node e [roda milhares de testes](https://bun.com/docs/runtime/nodejs-compat) da própria suíte do Node antes de cada versão. A página de compatibilidade ainda marca alguns módulos como parciais, entre eles `node:crypto`, `node:child_process`, `node:tls` e `node:worker_threads`. O que falta são em geral opções raras, como alguns tipos de chave e cifras no `node:crypto`, mas confira essa página para os módulos que seus pacotes usam.

## Que ferramentas vêm embutidas?

O Node traz o runtime, o npm e um [executor de testes](https://nodejs.org/api/test.html) (`node --test`, estável). Formatador, linter e bundler ficam por sua conta: normalmente Prettier ou Biome, ESLint, e Vite ou esbuild. Dá mais configuração, e também mais liberdade.

O Deno traz [formatador, linter e executor de testes](https://docs.deno.com/runtime/), além do [`deno bundle`](https://docs.deno.com/runtime/reference/cli/bundle/) e do [`deno compile`](https://docs.deno.com/runtime/reference/cli/compile/), que transforma um programa em um único executável. Uma instalação e você tem todas as ferramentas do projeto.

O Bun [traz](https://bun.com/docs) gerenciador de pacotes, executor de testes compatível com Jest, bundler, [formatador](https://bun.com/docs/format) e [linter](https://bun.com/docs/lint). É o mais tudo-em-um dos três e, pelo próprio [benchmark de instalação](https://github.com/oven-sh/bun/tree/main/bench/install), instala pacotes mais rápido que npm, yarn e pnpm.

## Como as permissões se diferenciam?

Só o Deno vem fechado por padrão: o código [roda num sandbox](https://docs.deno.com/runtime/fundamentals/security/) sem acesso a arquivos, rede ou variáveis de ambiente até você liberar. Um worker que só pode ler uma pasta e rodar um programa é uma linha de flags.

O Node tem um [modelo de permissões](https://nodejs.org/api/permissions.html), estável desde a 23.5.0 e a 22.13.0, atrás da flag `--permission`. Ele limita arquivos, rede, processos filhos, workers e módulos nativos. A própria documentação do Node chama isso de "cinto de segurança" para código confiável: ele "does not provide security guarantees in the presence of malicious code", ou seja, não protege contra código malicioso.

A documentação do Bun não descreve nenhum modelo de permissões; li toda ela em 19 de dezembro de 2026. No Bun, os limites vêm do contêiner e do usuário com que ele roda.

Num SaaS, o contêiner faz a maior parte desse trabalho em qualquer runtime. As permissões do runtime são um segundo cadeado, e um barato.

## Onde posso hospedar cada um?

Qualquer servidor ou contêiner roda os três, então uma VPS com Docker te deixa livre. A diferença está nas plataformas gerenciadas:

- O [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) tem runtimes gerenciados para Node 22, 24 e 26, e nenhum para Deno ou Bun; esses precisam de um runtime próprio.
- As [Vercel Functions](https://vercel.com/docs/functions/runtimes) usam Node por padrão e oferecem Bun em beta.
- A hospedagem do próprio Deno, o Deno Deploy, continua funcionando por seis meses e depois fecha, diz [o mesmo anúncio](https://deno.com/blog/cloudflare), com ajuda de migração para Cloudflare Workers aos clientes pagantes.

## O Bun é mais rápido que Node e Deno? O que os benchmarks mostram

No que ele mede, sim. A [página inicial do Bun](https://bun.com/) serve um app "hello world" em Express 5.2.1 sobre TLS, sob carga de `bombardier -c 50 -d 5s` numa máquina Linux x64 com EPYC 9R14, mediana de três execuções. Resultado: Bun 1.4 com 48.243 requisições por segundo, Node 26.7.0 com 25.181 e Deno 2.9.5 com 19.243. O [código do benchmark](https://github.com/oven-sh/bun/tree/main/bench/express) é público, dá para rodar de novo.

É o benchmark do próprio Bun, e mede justamente o que nunca deixa um SaaS lento. Uma requisição de verdade espera o banco de dados, o provedor de pagamento ou o serviço de e-mail muito mais do que o runtime, então uma diferença de quase o dobro num "hello world" raramente chega ao que seus usuários sentem. Meça seu endpoint mais lento antes de escolher por velocidade. Onde você sente a velocidade do Bun todo dia é na instalação de pacotes, na sua máquina e no CI; a mesma página tem também um [benchmark de instalação](https://github.com/oven-sh/bun/tree/main/bench/install).

## Então, qual eu escolho?

**Node** vence para a maioria dos produtos. Tem o maior ecossistema e a maior oferta de desenvolvedores, qualquer hospedagem roda, e uma data de LTS publicada te diz quando vai ser preciso atualizar. O suporte a TypeScript já está bom o bastante para o velho "Node precisa de build" quase ter sumido.

**Bun** vence quando seu time valoriza instalações rápidas e quer uma ferramenta no lugar de cinco. Escolha sabendo que ele não publica prazo de suporte, que alguns módulos do Node ainda são parciais e que não há modelo de permissões.

**Deno** vence num projeto que dá para mudar depois: as ferramentas embutidas e as permissões dele continuam as mais agradáveis dos três, e ele terá correções até mais ou menos outubro de 2027. Para um produto feito para durar anos, decida para onde iria depois antes de começar nele.

## Como manter a escolha reversível?

Escreva seu app com padrões web: `fetch`, `Request` e `Response`, `URL`, Web Crypto, Web Streams e módulos ES. Os três runtimes têm todos eles, então a maior parte do seu código nunca vai saber em qual roda. Coloque o que depende do runtime (arquivos, variáveis de ambiente, subprocessos) atrás de um adaptador pequeno, e uma troca depois vira uma mudança no adaptador.

É assim que o Seed funciona. A API, o worker e o site dele sobem sem mudanças em Deno, Node e Bun, e o CI sobe os três no Node 26.13.0, Deno 2.9.7 e Bun 1.4.4 a cada pull request. Uma linha no arquivo env, `APP_RUNTIME=node` ou `bun`, escolhe o runtime ([documentação](/pt-BR/docs/apps#runtime)). As tarefas e os testes do Seed continuam no Deno, e [a política de runtimes](https://github.com/spy4x/seed/blob/main/docs/runtime-policy.md) diz quando isso será revisto. A história da troca está em [Seed agora roda em Deno, Node e Bun](/pt-BR/blog/seed-roda-em-deno-node-e-bun). Escolhendo também o framework web? O Hono roda nos três, e [o guia de templates SaaS com Hono](/pt-BR/blog/template-saas-com-hono) compara os starters feitos com ele.

Se quiser ver funcionando, [o Seed está no GitHub](https://github.com/spy4x/seed). As tarefas dele precisam do Deno hoje; os servidores sobem no runtime que você escolher, então troque quando esta página ficar velha. Ela vai ficar.

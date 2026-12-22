---
slug: transformar-site-em-aplicativo-android-e-ios
language: pt-BR
translationOf: turn-web-app-into-android-and-ios-apps
title: "Como transformar seu web app (ou site) em aplicativo Android e iOS sem reescrever"
seoTitle: "Transformar site em aplicativo Android e iOS sem reescrever"
description: "Transforme seu site em aplicativo Android e iOS com um wrapper do Capacitor que abre o site. Login, API e deploys não mudam. E uma armadilha do iOS."
tldr:
  - "Um web app não precisa ser reescrito para chegar às lojas. Um wrapper do Capacitor que abre o app hospedado pelo endereço é um arquivo de configuração pequeno e uma página reserva."
  - "Abrir o app hospedado em vez de empacotar os arquivos dele mantém o login por cookie e a API como estão, e cada deploy chega ao aplicativo na hora."
  - "No iOS, coloque seu domínio em WKAppBoundDomains. Sem isso o service worker nunca roda, e o aplicativo não funciona offline de jeito nenhum."
  - "Vai ter lacunas. Login social, passkeys e push não funcionam no wrapper, o app iOS não vende nada, e as duas lojas podem recusar um aplicativo que é quase só um site."
topic: Em detalhe
intro: "O Seed agora tem aplicativo para Android e para iOS, e nenhum dos dois foi reescrito: ambos abrem o web app pelo endereço dentro de um pequeno wrapper do Capacitor. Aqui está o wrapper inteiro, a configuração do iOS que decide se ele funciona offline e o que ainda não funciona."
coverAlt: "Duas molduras de madeira vazias, uma alta e uma estreita, sobre uma borda em frente a um canteiro, e pela alta se vê uma única planta violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
---

Para transformar um site ou web app em aplicativo Android, e de quebra em um de iOS, sem reescrever
nada, coloque-o dentro de um wrapper do [Capacitor](https://capacitorjs.com) e aponte o wrapper
para o endereço do seu app hospedado. O aplicativo vira uma casca nativa em volta do motor de
navegador do próprio celular, que abre o seu site como um navegador abriria. Login, API e deploys
ficam exatamente como estão. É assim que funcionam os aplicativos do Seed: o de Android é um APK de
debug de uns 4 MB, feito com um arquivo de configuração e uma página reserva. O Google Play e a App
Store podem recusar um aplicativo que é só um site, e mais abaixo eu conto o que fazer nesse caso.

## Um web app precisa ser reescrito para virar aplicativo?

Não, se ele já funciona bem no celular. Alguém pede "um app nas lojas", e a resposta clássica é
reescrever tudo em React Native ou Flutter: uma segunda base de código que você vai manter em dia
com a primeira para sempre. O web app do Seed já funciona no celular, já
[funciona offline](/blog/offline-first-preact-signals-local-database-sync) (post em inglês) e já
recebe atualizações em tempo real. Reescrever tudo para ter um ícone numa loja parecia comprar um
segundo carro por causa do chaveiro novo.

Sim, é um webview, e a graça está justamente nisso: os aplicativos do Seed são wrappers. O Capacitor gera um projeto nativo de Android ou iOS
cuja única tela é um webview: o motor de navegador do sistema, sem barra de endereço. Você diz o
que ele carrega, e o Seed manda carregar o app de verdade.

Se você só quer um ícone na tela inicial, um web app instalável já resolve, sem loja nenhuma. O
wrapper é para o dia em que alguém precisa do aplicativo no Google Play ou na App Store.

## O que tem de verdade dentro do wrapper?

Quase nada. Esta é a configuração inteira do Capacitor no app Android,
[`apps/android/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/android/capacitor.config.json):

```json
{
  "appId": "com.seedsaas.app",
  "appName": "Seed",
  "webDir": "www",
  "server": {
    "url": "https://app.seedsaas.com",
    "errorPath": "index.html"
  }
}
```

`server.url` é o endereço que o aplicativo abre. `webDir` é a pasta de arquivos que o aplicativo
leva junto, e ela tem um só: `www/index.html`, a página que `errorPath` indica. Quando o endereço
não carrega, o aplicativo mostra essa página. Ela diz "Cannot reach the app", pede para você
verificar a conexão e tem um botão Try again. Não é meu melhor trabalho de design, mas ela nunca
mente.

O resto é o projeto nativo que o `cap add android` gerou, versionado como o Capacitor recomenda, e
os pacotes do Capacitor fixados na versão 8.6.3 num `package.json` só do aplicativo.
`deno task android:build` transforma tudo isso num APK de debug. Na imagem do CI ele saiu com
4.120.489 bytes ([#1162](https://github.com/spy4x/seed/pull/1162)), e o CI gera de novo a cada push
na `main`.

O app iOS em `apps/ios` ([#1188](https://github.com/spy4x/seed/pull/1188)) é o mesmo wrapper, com o
mesmo endereço, id e nome, e um teste garante que as duas configurações não se desencontrem. Ele
tem duas configurações a mais, que ganham uma seção própria lá embaixo.

## Por que abrir o app hospedado em vez de empacotar os arquivos?

O caminho comum no Capacitor é o contrário: copiar o web app compilado para `webDir` e servir de
dentro do aplicativo. Para o Seed, abrir o site pelo endereço ganha em três pontos.

**O login continua funcionando.** O Seed autentica as pessoas com um cookie first-party. Aberto
pelo endereço, o aplicativo mora no mesmo site que a API, então o cookie é só um cookie. Servidas
de dentro do aplicativo, as páginas viriam de um endereço local, a API viraria outro site, e o
login por cookie teria que ser trocado antes. Essa troca tem uma issue própria,
[#1163](https://github.com/spy4x/seed/issues/1163), e ela não é pequena.

**A API não muda.** Nada de fluxo de tokens só para os aplicativos, nada de um segundo jeito de
entrar que só o celular usa e que só quebra no celular.

**Cada deploy chega ao aplicativo na hora.** Uma correção no web app aparece no aplicativo na
próxima vez que ele carrega, sem atualização na loja e sem fila de revisão por causa de um erro de
digitação.

Uma coisa que você precisa saber antes de copiar isso. A
[documentação do Capacitor](https://capacitorjs.com/docs/config) diz com todas as letras que
`server.url` é feito para servidores de live reload e não para produção. Eu li e escolhi assim
mesmo, inclusive para os builds que vão para as lojas, porque é a única configuração que deixa o
aplicativo continuar sendo o site. O resto do preço vem mais abaixo: a primeira abertura
precisa de internet, e as lojas gostam de aplicativos que são mais do que um site.

## Por que um wrapper de iOS pode não funcionar offline de jeito nenhum?

No Android o webview roda o service worker do web app, então depois da primeira abertura o
aplicativo abre o que o web app guardou em cache
([`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)). No iOS o
webview de qualquer aplicativo é o WKWebView, e o WKWebView só roda service workers num
[App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/). Em qualquer outro domínio, o
registro falha assim:

```
TypeError: Job rejected for non app-bound domain
```

Essa linha vem do [bug 227531 do WebKit](https://bugs.webkit.org/show_bug.cgi?id=227531). Sem
service worker não tem app em cache, então um web app "offline-first" dentro de um wrapper de iOS
simples mostra "Cannot reach the app" assim que você entra no elevador. A Apple não tem uma página
que diga isso claramente: a prova está no blog do WebKit e no bug tracker dele. Escrevi o wrapper
de iOS numa máquina Linux que nem consegue compilar apps de iOS, então encontrei essa armadilha em
relatos de bug, e não num simulador. Mais barato, ainda que menos heroico.

A solução são duas configurações. A primeira fica em
[`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist):

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

A segunda é a parte `ios` de
[`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json):

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

A lista tem o domínio que o aplicativo abre e `localhost`, porque o Capacitor serve a página
reserva de lá e [a documentação dele](https://capacitorjs.com/docs/config) pede para incluir. O
WebKit aceita no máximo dez domínios. `limitsNavigationsToAppBoundDomains` liga a restrição.
`appendUserAgent` não tem nada a ver com offline: ele avisa o web app de que está rodando dentro do
app iOS, para esconder tudo o que vende.

Troque de domínio, esqueça o plist, e o aplicativo continua abrindo, mas em silêncio só funciona
online. Ninguém nunca reporta esse bug, porque parece Wi-Fi ruim. Por isso o
`tests/native-apps.test.ts` falha quando o domínio que o aplicativo abre não está na lista. Os detalhes
estão em [`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md).

## O Google Play e a App Store aceitam um web app dentro de um wrapper?

Talvez não. A diretriz [4.2](https://developer.apple.com/app-store/review/guidelines/) da Apple diz
que o aplicativo deveria ter recursos, conteúdo e interface que o levem além de um "site
reempacotado" ("a repackaged website"). A
[política do Google Play](https://support.google.com/googleplay/android-developer/answer/9898783)
não aceita "apps com funcionalidade e conteúdo limitados", e um aplicativo que só mostra um site
pode cair nessa.

Se uma loja disser não, a saída é colocar os arquivos do web app dentro do aplicativo em vez de
abrir o endereço. Para isso, antes é preciso um login sem cookies, de novo a
[#1163](https://github.com/spy4x/seed/issues/1163).

O Seed em si é um starter e não está em loja nenhuma, então quem vai descobrir para que lado os
revisores pendem é o primeiro produto feito com ele.

## O que ainda não funciona?

São os "Known gaps" de `docs/android.md` e `docs/ios.md` de hoje.

- **Entrar com Google, GitHub ou passkey.** O Capacitor abre qualquer outro domínio no navegador do
  celular, então a página do provedor, e o cookie a que ela leva, ficam lá e não no aplicativo. Além
  disso, o Google recusa o login dele dentro de um webview embutido, e as passkeys não estão
  ligadas no webview do aplicativo. Entrar com senha ou com um código por e-mail funciona.
- **A primeira abertura precisa de internet.** Offline é o que o service worker do web app já
  guarda ([como o Seed funciona offline](/pt-BR/features/offline)), e nada além disso.
- **Sem notificações push.** As atualizações em tempo real chegam enquanto o aplicativo está aberto.
- **Sem assinatura no app iOS.** As regras da Apple para vender assinatura digital fora da compra
  dentro do app dela dependem da região e mudam o tempo todo: na loja dos Estados Unidos um app já
  pode linkar para um checkout no site, e em quase todas as outras não (diretrizes
  [3.1.1 e 3.1.3](https://developer.apple.com/app-store/review/guidelines/) do App Review). Por
  isso o app iOS do Seed não vende nada em lugar nenhum: as pessoas assinam no site e entram no
  aplicativo com a conta. O app Android continua sendo o site, páginas de cobrança incluídas.

Todo produto
[começado a partir do Seed](/blog/start-a-product-from-seed-and-keep-its-updates) (post em inglês)
ganha os dois aplicativos, e a documentação diz o que renomear antes de publicar.

## Como testar no meu celular?

A seção
[Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk) do
`docs/android.md` tem o único comando e uma linha de Docker para uma máquina sem o SDK do Android.
Instale o APK com `adb install -r`, abra uma vez, ligue o modo avião e abra de novo. Se aparecer o
aplicativo, o service worker fez o trabalho dele. Se aparecer "Cannot reach the app", você acabou
de conhecer a primeira lacuna da lista, e no iOS agora estaria indo conferir uma linha num plist.

Quando o APK passar no teste do modo avião, os builds de release assinados para as lojas estão em
[Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play)
e [Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store).

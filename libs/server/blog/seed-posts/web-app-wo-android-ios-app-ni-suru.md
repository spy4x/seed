---
slug: web-app-wo-android-ios-app-ni-suru
language: ja
translationOf: turn-web-app-into-android-and-ios-apps
title: "WebアプリをAndroid・iOSアプリにする方法：書き直さずにアプリ化する"
seoTitle: "WebアプリをAndroid・iOSアプリにする方法（書き直し不要）"
description: "WebアプリをAndroid・iOSアプリにする方法です。公開中のサイトを開く小さなCapacitorラッパーなら、ログインもAPIもデプロイもそのまま。iOSの落とし穴も一つ紹介します。"
tldr:
  - "ストアに出すためにWebアプリを書き直す必要はありません。公開中のアプリをURLで開くCapacitorラッパーは、小さな設定ファイル一つと予備のページ一つだけです。"
  - "ファイルを同梱せずに公開中のアプリを開けば、Cookieでのログインも今のAPIもそのまま使え、デプロイはすぐにアプリへ届きます。"
  - "iOSではドメインをWKAppBoundDomainsに書いてください。書かないとService Workerが動かず、アプリはオフラインでまったく使えません。"
  - "足りないものはあります。Google・GitHub・パスキーでのログインとプッシュ通知はラッパーでは動かず、iOSアプリは何も売りません。ほぼWebサイトだけのアプリはどちらのストアにも拒否される可能性があります。"
topic: 詳しく
intro: "SeedにAndroidアプリとiOSアプリができました。どちらも書き直しではなく、小さなCapacitorラッパーの中でWebアプリをURLで開いているだけです。ラッパーの中身全部と、オフラインで動くかどうかを決めるiOSの設定一つ、そしてまだ動かないものを紹介します。"
coverAlt: "背の高い木枠と細い木枠が花壇の前の段に立っていて、高いほうの枠越しに紫の植物が一本見える。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
---

WebアプリをAndroidアプリに、ついでにiOSアプリにも、書き直さずにする方法は、[Capacitor](https://capacitorjs.com)で包んで、ラッパーに公開中のアプリのURLを渡すことです。するとアプリは、スマホ自身のブラウザエンジンを包むネイティブの殻になり、ブラウザと同じようにあなたのサイトを開きます。ログインもAPIもデプロイも、今のままです。Seedのアプリはこの仕組みで動いています。Android版は約4MBのデバッグ用APKで、設定ファイル一つと予備のページ一つからできています。ただし、Webサイトを開くだけのアプリはGoogle PlayでもApp Storeでも拒否される可能性があります。そのときどうするかも、この記事で説明します。

## モバイルアプリにするにはWebアプリを書き直す必要がある？

スマホですでにちゃんと動くなら、必要ありません。誰かが「ストアにアプリを」と言うと、定番の答えはReact NativeやFlutterでの書き直しです。そうすると、一つ目とずっと足並みをそろえ続けるコードベースが二つ目として生まれます。SeedのWebアプリはすでにスマホで動き、すでに[オフラインでも動き](/blog/offline-first-preact-signals-local-database-sync)（英語の記事）、すでにリアルタイムで更新されます。ストアにアイコンを置くためだけに書き直すのは、新しいキーホルダーのために二台目の車を買うようなものでした。

そう、中身はWebViewです。そしてそれが狙いです。Seedのアプリはラッパーです。CapacitorはAndroidやiOSのネイティブプロジェクトを生成し、その唯一の画面がWebView、つまりアドレスバーのないシステムのブラウザエンジンです。何を読み込むかはこちらが決めます。Seedは本物のアプリを読み込ませます。

ホーム画面にアイコンがほしいだけなら、インストールできるWebアプリでストアなしに実現できます。ラッパーが必要になるのは、Google PlayやApp Storeにアプリを並べる必要が出た日です。

## ラッパーの中には実際に何が入っている？

ほとんど何も入っていません。これがAndroidアプリのCapacitor設定の全部、[`apps/android/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/android/capacitor.config.json)です。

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

`server.url`はアプリが開くURLです。`webDir`はアプリが持ち歩くファイルのフォルダで、入っているのは一つだけ、`errorPath`が指す`www/index.html`です。URLが読み込めないとき、アプリはこのページを表示します。「Cannot reach the app」と書かれ、接続の確認を促し、Try againボタンがあります。私の最高のデザインとは言えませんが、嘘は絶対につきません。

残りは`cap add android`が生成したネイティブプロジェクトで、Capacitorの推奨どおりリポジトリに入れてあります。Capacitorのパッケージはアプリ専用の`package.json`で8.6.3に固定しています。`deno task android:build`でこれがデバッグ用APKになります。CIのイメージでは4,120,489バイトでした（[#1162](https://github.com/spy4x/seed/pull/1162)）。CIは`main`へのpushのたびにビルドし直します。

`apps/ios`のiOSアプリ（[#1188](https://github.com/spy4x/seed/pull/1188)）は同じラッパーで、URLもIDも名前も同じです。二つの設定がずれないようにテストが見張っています。iOS版には設定が二つ多く、それは下の別の節で説明します。

## ファイルを同梱せずに公開中のアプリを開くのはなぜ？

Capacitorのよくある使い方は逆で、ビルドしたWebアプリを`webDir`にコピーしてアプリの中から配信します。SeedではURLで開くほうが三つの点で勝ちます。

**ログインがそのまま動く。** Seedはファーストパーティ（first-party）のCookieでログインさせます。URLで開けば、アプリはAPIと同じサイトにいるので、Cookieはただの普通のCookieです。アプリの中から配信すると、ページはローカルのアドレスから来て、APIは別のサイトになり、まずCookieでのログインを置き換える必要が出ます。その置き換えには専用のissue（[#1163](https://github.com/spy4x/seed/issues/1163)）があり、小さな仕事ではありません。

**APIが変わらない。** アプリ専用のトークンのやり取りも、スマホだけが使ってスマホだけで壊れる二つ目のログイン方法もいりません。

**デプロイがすぐアプリに届く。** Webアプリの修正は、次に読み込んだときにはアプリに入っています。ストアの更新も、誤字一つのための審査待ちもありません。

まねする前に知っておいてほしいことが一つあります。[Capacitorのドキュメント](https://capacitorjs.com/docs/config)には、`server.url`はライブリロード用のサーバー向けで、本番向けではないとはっきり書かれています。私はそれを読んだうえで、ストアに出すビルドでもこれを選びました。アプリがWebサイトのままでいられる設定はこれだけだからです。残りの代償はこの先で書きます。初回起動にはネットワークが必要で、ストアはWebサイト以上のアプリを好みます。

## iOSのラッパーがまったくオフラインで動かないことがあるのはなぜ？

AndroidではWebViewがWebアプリのService Workerを動かすので、初回起動のあとはWebアプリがキャッシュしたものをアプリが開きます（[`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)）。iOSではどのアプリのWebViewもWKWebViewで、WKWebViewは[App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/)の上でしかService Workerを動かしません。それ以外では、登録がこう失敗します。

```
TypeError: Job rejected for non app-bound domain
```

この一行は[WebKitのバグ227531](https://bugs.webkit.org/show_bug.cgi?id=227531)からです。Service Workerがなければキャッシュされたアプリもないので、ただのiOSラッパーに入れた「オフラインファースト」のWebアプリは、エレベーターに乗った瞬間「Cannot reach the app」を表示します。これをはっきり書いたAppleのページはなく、証拠はWebKitのブログとバグトラッカーです。私はiOSのラッパーを、iOSアプリをそもそもビルドできないLinuxマシンで書いたので、この落とし穴にはシミュレーターではなくバグ報告の中で出会いました。安上がりですが、あまり格好よくはありません。

直し方は設定二つです。一つ目は[`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist)に入れます。

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

二つ目は[`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json)の`ios`の部分です。

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

リストにはアプリが開くドメインと`localhost`を入れます。Capacitorは予備のページを`localhost`から配信し、[Capacitorのドキュメント](https://capacitorjs.com/docs/config)もそれを求めているからです。WebKitが受け付けるドメインは最大十個です。`limitsNavigationsToAppBoundDomains`で制限を有効にします。`appendUserAgent`はオフラインとは関係ありません。WebアプリにiOSアプリの中で動いていることを知らせ、販売に関わるものをすべて隠させるためのものです。

ドメインを変えてplistを忘れると、アプリは開くものの、黙ってオンラインでしか動かなくなります。このバグは誰も報告しません。ただWi-Fiが悪いように見えるからです。だから`tests/native-apps.test.ts`は、アプリが開くドメインがリストにないと失敗します。詳しくは[`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md)にあります。

## Webアプリを包んだだけのアプリは、Google PlayとApp Storeの審査に通る？

通らないかもしれません。Appleのガイドライン[4.2](https://developer.apple.com/app-store/review/guidelines/)は、アプリは「パッケージし直したWebサイト」（"a repackaged website"）を超える機能、コンテンツ、UIを備えるべきだとしています。[Google Playのポリシー](https://support.google.com/googleplay/android-developer/answer/9898783)は「機能やコンテンツが限られたアプリ」を認めておらず、Webサイトを表示するだけのアプリはこれに当たる可能性があります。

ストアに断られたときの逃げ道は、URLを開く代わりにWebアプリのファイルをアプリに同梱することです。それにはまず、Cookieを使わないログインが必要です。また[#1163](https://github.com/spy4x/seed/issues/1163)です。

Seed自体はスターターでどのストアにも出していないので、審査がどちらに傾くかを知るのは、Seedから作られる最初のプロダクトです。

## まだ動かないものは？

`docs/android.md`と`docs/ios.md`の「Known gaps」に、今日時点で載っているものです。

- **Google・GitHub・パスキーでのログイン。** Capacitorは他のホストをスマホのブラウザで開くので、プロバイダーのページも、その先のCookieも、アプリではなくそちらに残ります。さらにGoogleは埋め込みWebViewの中でのログインを拒否し、パスキーはアプリのWebViewで有効になっていません。パスワードかメールのコードでのログインは動きます。
- **初回起動にはネットワークが必要。** オフラインで使えるのは、WebアプリのService Workerがもともと保存しているものだけです（[Seedのオフライン対応](/ja/features/offline)）。
- **プッシュ通知はなし。** リアルタイムの更新はアプリを開いている間に届きます。
- **iOSアプリでは購読できない。** アプリ内課金を通さずにデジタルの購読を売ることについてのAppleのルールは、地域によって違い、しかも変わり続けています。米国のストアではWebの決済ページへのリンクが認められるようになりましたが、ほかのほとんどの地域では認められていません（App Reviewガイドライン[3.1.1と3.1.3](https://developer.apple.com/app-store/review/guidelines/)）。そのためSeedのiOSアプリは、どの地域でも何も売りません。購読はWebサイトで行い、アプリにはそのアカウントでログインします。Androidアプリは今も支払いページを含めてWebサイトのままです。

[Seedから始めた](/blog/start-a-product-from-seed-and-keep-its-updates)プロダクト（英語の記事）はどれも両方のアプリを受け取り、公開前に何をリネームするかはドキュメントに書いてあります。

## 自分のスマホで試すには？

`docs/android.md`の[Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk)の節に、コマンド一つと、Android SDKのないマシン向けのDockerの一行があります。`adb install -r`でAPKを入れ、一度開いてから機内モードにして、もう一度開いてください。アプリが表示されたら、Service Workerが仕事をしました。「Cannot reach the app」が出たら、リストの最初の穴に出会ったところです。iOSなら今ごろ、plistの一行を確かめに行っているはずです。

APKが機内モードのテストに通ったら、ストアに出す署名済みのリリースビルドの作り方は[Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play)と[Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store)にあります。

---
slug: deno-node-bun-hikaku-saas
language: ja
translationOf: deno-vs-node-vs-bun-for-saas
title: "Deno・Node・Bun 比較：2026 年に SaaS を作るならどれを選ぶか"
seoTitle: "Deno・Node・Bun 比較：SaaS 開発にどれを選ぶか（2026 年）"
description: "新しい SaaS なら Node 26 LTS が安全な選択、Bun は速いオールインワン、Deno はチームが 2027 年末で開発を終える予定。出典付きの事実と、それぞれが向いている場面。"
tldr:
  - 2026 年 12 月に新しい SaaS を始めるなら、2029 年 4 月 30 日までサポートされる Node 26 LTS が安全な選択です。
  - Bun は実行・インストール・テスト・バンドルを一つでこなす速いツールですが、サポート期間の公表も権限モデルもありません。
  - Deno のチームは 2026 年 10 月に Cloudflare に移り、あと 1 年の修正リリースのあとランタイムの開発を終えます。
  - Web 標準でコードを書けば選択はやり直せます。Seed のサーバーは 3 つすべてで変更なしに動きます。
topic: 質問
intro: "Deno、Node、Bun。SaaS の最初の 1 行を書く前に決めることで、あとから変えるのは高くつきます。2026 年 12 月時点でそれぞれが何を提供するか、すべての事実に出典を付けてまとめ、どれがどんな場面に向くかを書きました。"
coverAlt: "背の高い紫、丸いグレー、小さなチャコールの 3 つの違うじょうろが、鉢に植えた同じ紫の若い植物に水をやっている。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

2026 年 12 月に新しい SaaS を始めるなら、Node を選んでください。バージョン 26 は 2029 年 4 月 30 日までの長期サポート版で、どのホスティングでも動き、TypeScript ファイルもそのまま実行できるようになりました。長いサポート期間より、速いインストールと何でも一つでこなすツールが大事なら Bun です。Deno は組み込みツールと権限モデルがいちばん優れていますが、チームが 2026 年 10 月に Cloudflare に移り、あと 1 年の修正リリースのあとランタイムの開発をやめます。なので、今日 Deno で新しいプロダクトを始めることはおすすめしません。

最初に書いておくと、私は SaaS スターター Seed を作っています。Deno で始まり、いまは 3 つすべてで動きます。デフォルトのランタイムと開発ツールは今も Deno で、それを変えるかどうかは 2027 年 1 月の見直しで決まります。つまりこの問いは、私自身の宿題でもあります。以下の事実はすべて出典にリンクし、2026 年 12 月 19 日に確認しました。古くなった情報があれば [issue で教えてください](https://github.com/spy4x/seed/issues)。すぐ直します。

## Deno・Node・Bun をひと目で比べると？

| 項目                     | Node                               | Deno                                  | Bun                                  |
| ------------------------ | ---------------------------------- | ------------------------------------- | ------------------------------------ |
| 最新リリース             | 26.15.1（LTS）                     | 2.9.9                                 | 1.4.5                                |
| サポート期限             | 2029 年 4 月 30 日（Node 26）      | 2027 年 10 月ごろ、修正のみ           | 公表された期間なし                   |
| 開発元                   | Node.js コントリビューター、OpenJS | Deno チーム（現在は Cloudflare）      | Oven（Anthropic 傘下）               |
| ライセンス               | MIT                                | MIT                                   | MIT、JavaScriptCore は LGPL-2        |
| TypeScript               | 型を除去して実行、安定版           | ネイティブ、型チェックは `deno check` | ネイティブ、型チェックは `bun check` |
| パッケージ管理           | npm                                | `deno install`、`package.json` を読む | `bun install`                        |
| テストランナー           | `node --test`                      | `deno test`                           | `bun test`                           |
| フォーマッター・リンター | 組み込みなし                       | `deno fmt`、`deno lint`               | `bun fmt`、`bun lint`                |
| バンドラー               | 組み込みなし                       | `deno bundle`                         | 組み込み                             |
| 権限                     | `--permission` フラグで任意        | 許可するまですべて禁止                | ドキュメントに記載なし               |

各行の出典は以下の各セクションにあります。

## 最新バージョンと、サポートされる期間は？

**Node。** 最新リリースは [26.15.1](https://nodejs.org/en/about/previous-releases) で、Node 26 は 2026 年 10 月 28 日から長期サポート（LTS）版です。[リリーススケジュール](https://github.com/nodejs/release#release-schedule)では 2029 年 4 月 30 日まで修正が出ます。Node 24 は 2028 年 4 月 30 日、Node 22 は 2027 年 4 月 30 日に終わります。スケジュール自体も変わり、Node 27 からはメジャーバージョンが年 1 回になり、すべてが LTS になります。Node 27 はいまアルファ段階で、2027 年 4 月にリリース予定です。

**Deno。** 最新リリースは 2026 年 12 月 9 日の [2.9.9](https://github.com/denoland/deno/releases) です。2026 年 10 月 9 日、Deno チームは Cloudflare に加わると[発表しました](https://deno.com/blog/cloudflare)。本人たちの言葉では「We will support the Deno runtime for another year with monthly releases containing bug fixes and security updates」、つまりあと 1 年、バグ修正とセキュリティ更新の月次リリースを出します。その 1 年のあと、ランタイムの開発を終えます。Deno はオープンソースのままで、開発を続けたい人を歓迎すると書かれています。

**Bun。** 最新リリースは 2026 年 11 月 19 日の [1.4.5](https://github.com/oven-sh/bun/releases) です。Bun はリリースが頻繁で、公表された長期サポート版は見つかりませんでした。サポートを受け続けるには、最新版の近くにいる必要があります。

## それぞれ誰が開発していて、ライセンスは？

3 つとも MIT ライセンスです。[Node のライセンス](https://github.com/nodejs/node/blob/main/LICENSE)は Node.js のコントリビューターに帰属し、README には [OpenJS Foundation](https://openjsf.org) がプロジェクトを支えているとあります。

Deno も [MIT](https://github.com/denoland/deno/blob/main/LICENSE.md) です。Deno 社が作ってきましたが、上に書いたとおりチーム全員が Cloudflare に移りました。

Bun も MIT ですが、[ライセンスファイル](https://github.com/oven-sh/bun/blob/main/LICENSE.md)には LGPL-2 の JavaScriptCore と WebKit を静的リンクしていると書かれています。そのため、これらを含むバイナリを受け取った人が、改変したコピーと再リンクできるようにしなければなりません。これが関係するのは、Bun 本体か `bun build --compile` で作ったプログラムを配布する場合だけで、自分のサーバーで動かすだけなら影響はありません。2025 年 12 月 2 日、Bun は Anthropic に買収されたと[発表し](https://bun.com/blog/bun-joins-anthropic)、「Bun stays open-source & MIT-licensed」、同じチームで続けるとしています。

## TypeScript はそれぞれどう動く？

3 つとも、いまはビルドなしで `.ts` ファイルを実行でき、どれもデフォルトでは型チェックをしません。

- **Node** は型を取り除いて残りを実行します。[型の除去](https://nodejs.org/api/typescript.html)は 23.6.0 と 22.18.0 からデフォルトで有効、25.2.0 と 24.12.0 から安定版です。本当のコンパイルが必要な構文は動きません。enum、コードを含む namespace、parameter properties、デコレーターです。型チェックには引き続き `tsc` を使います。
- **Deno** は TypeScript を[第一級の言語](https://docs.deno.com/runtime/fundamentals/typescript/)として扱います。`deno run` も型チェックはせず、`deno check` が strict モードでチェックします。
- **Bun** は `.ts`、`.tsx`、`.jsx` を独自のトランスパイラーで[そのまま実行します](https://bun.com/docs)。[`bun check`](https://bun.com/docs/runtime/check) はプロジェクトの型をチェックし、`tsc` と同じエラーを出します。

コードで enum を使っていると、Node は起動時にエラーで止まります。普通のオブジェクトに書き換えるか、ビルドの手順を残してください。

## npm のパッケージは動く？

Node では当然動きます。npm は Node のインストーラーに[同梱されています](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm)。

Deno は、`package.json` と `node_modules` のあるリポジトリでそのまま動く（[「just runs」](https://docs.deno.com/runtime/)）と書いていて、どのパッケージも `npm:` 指定子でインポートできます。

Bun は Node のドロップイン置き換えを名乗り、リリースのたびに Node 自身のテストスイートから[数千のテストを実行しています](https://bun.com/docs/runtime/nodejs-compat)。互換性ページでは、`node:crypto`、`node:child_process`、`node:tls`、`node:worker_threads` などがまだ部分的な実装とされています。足りないのは主に `node:crypto` の一部の鍵の種類や暗号方式のようなまれなオプションですが、使っているパッケージが頼るモジュールはこのページで確認してください。

## 組み込みのツールは？

Node にはランタイム、npm、[テストランナー](https://nodejs.org/api/test.html)（`node --test`、安定版）が入っています。フォーマッター、リンター、バンドラーは自分で選びます。よく使われるのは Prettier か Biome、ESLint、Vite か esbuild です。設定は増えますが、選択肢もいちばん広いです。

Deno には[フォーマッター、リンター、テストランナー](https://docs.deno.com/runtime/)のほか、[`deno bundle`](https://docs.deno.com/runtime/reference/cli/bundle/) と、プログラムを 1 つの実行ファイルにする [`deno compile`](https://docs.deno.com/runtime/reference/cli/compile/) が入っています。インストールは 1 回で、プロジェクトの道具がそろいます。

Bun にはパッケージマネージャー、Jest 互換のテストランナー、バンドラー、[フォーマッター](https://bun.com/docs/format)、[リンター](https://bun.com/docs/lint)が[入っています](https://bun.com/docs)。3 つの中でいちばんオールインワンで、自社の[インストールのベンチマーク](https://github.com/oven-sh/bun/tree/main/bench/install)では npm、yarn、pnpm よりインストールが速いとしています。

## 権限の仕組みはどう違う？

デフォルトで閉じているのは Deno だけです。コードは、許可するまでファイル、ネットワーク、環境変数にアクセスできない[サンドボックスで動きます](https://docs.deno.com/runtime/fundamentals/security/)。1 つのフォルダーだけ読めて 1 つのプログラムだけ起動できるワーカーは、フラグ 1 行で書けます。

Node には `--permission` フラグで有効にする[権限モデル](https://nodejs.org/api/permissions.html)があり、23.5.0 と 22.13.0 から安定版です。ファイル、ネットワーク、子プロセス、ワーカー、ネイティブアドオンを制限します。Node のドキュメント自身が、これは信頼できるコード向けの「シートベルト」で、「does not provide security guarantees in the presence of malicious code」、つまり悪意のあるコードからは守れないと書いています。

Bun のドキュメントには権限モデルの記載がありません。2026 年 12 月 19 日に全体を検索しました。Bun では、コンテナと実行ユーザーが制限を決めます。

SaaS では、どのランタイムでもこの仕事の大半をコンテナが担います。ランタイムの権限は 2 つ目の鍵で、しかも安く付けられます。

## それぞれどこでホスティングできる？

どのサーバーやコンテナでも 3 つとも動くので、Docker の入った VPS なら自由に選べます。違いが出るのはマネージドなプラットフォームです。

- [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) には Node 22、24、26 のマネージドランタイムがあり、Deno と Bun にはありません。この 2 つはカスタムランタイムが必要です。
- [Vercel Functions](https://vercel.com/docs/functions/runtimes) はデフォルトが Node で、Bun はベータで使えます。
- Deno 自身のホスティング Deno Deploy は、[同じ発表](https://deno.com/blog/cloudflare)によれば 6 か月運用したあと終了し、有料の顧客には Cloudflare Workers への移行を支援します。

## Bun は Node や Deno より速い？ベンチマークの結果

測っているものについては、速いです。[Bun のトップページ](https://bun.com/)では、Express 5.2.1 の hello world アプリに TLS 経由で `bombardier -c 50 -d 5s` の負荷をかけ、Linux x64・EPYC 9R14 のマシンで 3 回の中央値を取っています。結果は Bun 1.4 が毎秒 48,243 リクエスト、Node 26.7.0 が 25,181、Deno 2.9.5 が 19,243 です。[ベンチマークのコード](https://github.com/oven-sh/bun/tree/main/bench/express)は公開されていて、自分で再実行できます。

これは Bun 自身のベンチマークで、測っているのは SaaS の速度をまず左右しない部分です。実際のリクエストは、ランタイムよりもデータベースや決済サービス、メールサービスをずっと長く待ちます。hello world での 2 倍近い差が、ユーザーの体感に表れることはめったにありません。速度で選ぶ前に、自分のいちばん遅いエンドポイントを測ってください。Bun の速さを毎日実感するのはパッケージのインストールで、手元でも CI でも効きます。同じページには[インストールのベンチマーク](https://github.com/oven-sh/bun/tree/main/bench/install)もあります。

## 結局どれを選べばいい？

**Node** はほとんどのプロダクトに向いています。エコシステムも採用できる開発者もいちばん多く、どのホスティングでも動き、LTS の終了日が公表されているので、いつアップグレードが必要かがわかります。TypeScript のサポートも十分になり、「Node はビルドが必要」という昔の不満はほぼなくなりました。

**Bun** は、チームが速いインストールを重視し、5 つのツールを 1 つにまとめたいときに向いています。サポート期間が公表されていないこと、Node の一部のモジュールがまだ部分的な実装であること、権限モデルがないことは承知のうえで選んでください。

**Deno** は、あとで移せるプロジェクトに向いています。組み込みツールと権限は今も 3 つの中でいちばん快適で、2027 年 10 月ごろまで修正が出ます。何年も続けるプロダクトなら、始める前に次の移り先を決めておいてください。

## 選択をやり直せるようにするには？

アプリを Web 標準で書いてください。`fetch`、`Request` と `Response`、`URL`、Web Crypto、Web Streams、ES モジュールです。3 つのランタイムすべてにあるので、コードの大半はどのランタイムで動いているかを知らずに済みます。ランタイム固有のもの（ファイル、環境変数、サブプロセス）は小さなアダプター 1 つの裏に置けば、あとで乗り換えるときもアダプターを直すだけです。

Seed はそう作っています。API、ワーカー、Web サイトは Deno、Node、Bun で変更なしに起動し、CI はプルリクエストごとに Node 26.13.0、Deno 2.9.7、Bun 1.4.4 でそれらを起動しています。env ファイルの 1 行、`APP_RUNTIME=node` か `bun` でランタイムを選べます（[ドキュメント](/ja/docs/apps#runtime)）。Seed のタスクとテストは今も Deno で動いていて、いつ見直すかは[ランタイムポリシー](https://github.com/spy4x/seed/blob/main/docs/runtime-policy.md)に書いてあります。移行の経緯は [Seed が Deno・Node・Bun の3つのランタイムに対応しました](/ja/blog/seed-deno-node-bun-taiou) にあります。Web フレームワークも選んでいるなら、Hono は 3 つすべてで動きます。[Hono の SaaS スターターの選び方](/ja/blog/hono-saas-starter-erabikata)で、Hono で作られたスターターを比べています。

動いているところを見たいなら、[Seed は GitHub にあります](https://github.com/spy4x/seed)。タスクの実行には今のところ Deno が必要ですが、サーバーは設定したランタイムで起動します。このページが古くなったら乗り換えてください。きっと古くなります。

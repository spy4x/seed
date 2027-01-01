---
slug: saas-boilerplate-osusume
language: ja
translationOf: best-open-source-saas-boilerplates
title: "オープンソースの SaaS ボイラープレート、おすすめはどれか（2026 年版）"
seoTitle: "SaaS ボイラープレートおすすめ 10 選：オープンソース比較 2026"
description: "2026 年 12 月 19 日に確認したオープンソースの SaaS ボイラープレート 10 個。ライセンス、技術スタック、スター数、最終コミットと、Next.js・Rails・Laravel・Django のチームにはどれが合うか。"
tldr:
  - 唯一の「最良」のオープンソース SaaS ボイラープレートはありません。おすすめは、今もメンテナンスされていて、すでに使い慣れたスタックで書かれたものです。
  - Rails なら Bullet Train、Laravel なら Wave、Django なら Apptension、React Router なら Epic Stack、Wasp なら Open SaaS、Next.js で SAML SSO なら BoxyHQ。
  - Next.js SaaS Starter と create-t3-app は、デフォルトブランチへのコミットが 1 年ありません。
  - 私が作っている Seed は、メンバー単位で課金するチーム向けの SaaS を自分のサーバーで動かす人向けです。スターは 33、メンテナーは 1 人です。
topic: 質問
intro: "オープンソースの SaaS ボイラープレート 10 個と、問いはひとつ。どれがおすすめか。スター数よりスタックで決まるので、それぞれのライセンス、最終コミット、向いている人をまとめました。"
coverAlt: "曲線を描く木の棚に、種類の違う 10 本の若い植物がそれぞれ素朴な鉢に植えられて並び、真ん中だけ紫の鉢に紫の芽が育っている。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

おすすめのオープンソース SaaS ボイラープレートは、今もメンテナンスされていて、すでに使い慣れたスタックで書かれたものです。2026 年 12 月 19 日時点では、Rails なら Bullet Train、Laravel なら Wave、Django なら Apptension SaaS Boilerplate、React Router なら Epic Stack、Wasp なら Open SaaS、JavaScript のチームで顧客に SAML SSO を求められるなら BoxyHQ です。Next.js では、私の基準をすべて満たす無料キットはなく、いちばん近いのは ixartz SaaS Boilerplate です。チームがメンバー単位で支払うプロダクトを自分のサーバーで動かすなら Seed です。

私は Seed の開発者なので中立ではありません。ほかのプロジェクトについての事実はすべて出典にリンクし、2026 年 12 月 19 日に確認しました。古くなった情報があれば [issue で教えてください](https://github.com/spy4x/seed/issues)。すぐ直します。

## 何を基準に「おすすめ」を選んだのか

4 つの問いを、この順で見ました。

1. **キット全体がオープンか。** MIT か Apache-2.0 で、ログイン・チーム・課金が有料版に閉じ込められていないこと。
2. **SaaS の部品が揃っているか。** ログイン、チームや組織、課金、管理画面。
3. **生きているか。** デフォルトブランチに直近 6 か月のコミットがあること。依存関係を上げるボットだけでなく、人のコミットならなお良し。
4. **どれだけ使われているか。** GitHub のスター数。あなたより先に同じバグを踏んだ人の多さの目安です。

スター数を最後にしたのはわざとです。スターはワンクリック、コミットはひと晩かかります。

以下の 10 個は、この質問が出たときによく名前が挙がるオープンソースのスターターです。ShipFast や Makerkit のような有料キットは[比較ページ](/ja/compare)にあります。無料キットがそれぞれ何を省いているか、どの無料版が実は有料版の体験版なのかは[無料 SaaS ボイラープレートのガイド](/ja/blog/saas-boilerplate-muryo)に書いたので、ここでは繰り返しません。

## 10 個を並べて比較

2026 年 12 月 19 日に確認、スター数の多い順です。

| スターター                         | 技術スタック                             | ライセンス | スター | 最終コミット         |
| ---------------------------------- | ---------------------------------------- | ---------- | ------ | -------------------- |
| [create-t3-app][t3]                | [Next.js、tRPC、Prisma か Drizzle][t3-r] | MIT        | 29,264 | [2025/12/13][t3-c]   |
| [Open SaaS][os]                    | [Wasp：React、Node.js、Prisma][os-r]     | MIT        | 16,616 | [2026/12/17][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js、Postgres、Drizzle][next-r]     | MIT        | 16,302 | [2025/12/11][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js、Clerk、Drizzle][ix-r]          | MIT        | 7,506  | [2026/8/21][ix-c]    |
| [Wave][wave]                       | [Laravel、Filament][wave-r]              | MIT        | 6,543  | [2026/12/14][wave-c] |
| [Epic Stack][epic]                 | [React Router、SQLite、Fly.io][epic-r]   | MIT        | 5,550  | [2026/12/18][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js、Prisma、Postgres][boxy-r]      | Apache-2.0 | 4,973  | [2026/5/8][boxy-c]   |
| [Apptension SaaS Boilerplate][app] | [React、Django、GraphQL、AWS][app-r]     | MIT        | 3,036  | [2026/12/18][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                    | MIT        | 1,894  | [2026/11/25][bt-c]   |
| [Seed][seed]                       | [Hono、Preact、Postgres][seed-r]         | MIT        | 33     | [2026/12/19][seed-c] |

ライセンスとスター数は各リポジトリの GitHub ページ（名前のリンク）、技術スタックは README かドキュメント（スタックのリンク）、最終コミットはデフォルトブランチのコミット一覧（日付のリンク）から取りました。GitHub の「last pushed」ではなく最終コミットを使ったのは、前者はどのサイドブランチへの push でも動くからです。

## まだメンテナンスされているのはどれか

10 個のうち 7 個は、直近 6 か月にデフォルトブランチへのコミットがありました。2 個は 1 年間止まっています。

- **Next.js SaaS Starter。** 最後のコミットは 2025 年 12 月 11 日、脆弱性対応の Next.js 更新です（[CVE-2025-55182][next-c]）。
- **create-t3-app。** 最後のコミットは 2025 年 12 月 13 日、React と Next.js のセキュリティ更新です。

残る BoxyHQ の最終コミットは 2026 年 5 月 8 日の Dependabot による更新で、私の 6 か月の線をわずかに越えています。Wave の最新コミットも Dependabot なので、日付の新しさは少し割り引いて見てください。

静かなリポジトリが死んでいるとは限りません。一度コピーして使う小さなスターターなら、単に完成しているだけのこともあります。ただ Next.js は数か月ごとに変わるので、止まった Next.js スターターは初日から自分で更新することになります。

つまり、このリストでいちばん人気のスタックである Next.js には、はっきりした勝者がいません。静かな 2 個は上のとおり、BoxyHQ は線を越え、ixartz は課金を有料版に回しています。

## あなたのスタックならどれがおすすめか

**Ruby on Rails なら Bullet Train。** MIT ライセンスの Rails フレームワークを名乗り、招待つきのチーム、ロール、送信 Webhook、REST API を備えています（[公式サイト][bt-site]）。課金は最近オープンソース化された別の gem にあり、今のところ Git から入れます（[課金のドキュメント][bt-bill]）。Rails を書くなら、このリストに並ぶものはありません。[Seed と Bullet Train の比較](/ja/compare/bullet-train)。

**Laravel なら Wave。** サブスクリプションプラン、ロールと権限、管理画面、ブログ、API を備えた Laravel アプリです（[README][wave-r]）。管理画面は Filament で作られています（[composer.json][wave-comp]）。課金は Stripe か Paddle を設定で選びます（[設定ファイル][wave-conf]）。

**Django なら Apptension SaaS Boilerplate。** Django と GraphQL の API の上に React のフロントエンド。マルチテナント、Stripe、SAML と OIDC のシングルサインオン、Django 管理画面があり、AWS にデプロイします（[README][app-r]）。Python のチームにとって、私の知るかぎりいちばん充実した無料キットです。

**React Router か Remix なら Epic Stack。** Kent C. Dodds によるこだわりの強いスターターで、LiteFS つきの SQLite、Fly.io へのデプロイ、ロールベースの権限を備えています（[機能一覧][epic-r]）。ドキュメントはまだ Remix と書いていますが、`package.json` は React Router 7 で、これは [Remix の行き着いた先][remix]です。課金はなく、機能一覧では Stripe は「今後入る見込み」の側にあります。

**Wasp なら Open SaaS。** Wasp フレームワークの上の React、Node.js、Prisma に、Stripe・Polar・Lemon Squeezy、管理ダッシュボード、Railway か Fly.io へのワンコマンドデプロイ（[README][os-r]）。個人ユーザーに売り、Wasp が好きなら選択肢になります。ただし Lemon Squeezy は新規登録の受付を終了しており、[2027 年 3 月 31 日にサービスを終了します][lemon]。[Seed と Open SaaS の比較](/ja/compare/open-saas)、[Open SaaS の代わりになるもの](/ja/blog/open-saas-daitai)もどうぞ。

**SSO を求める法人顧客がいるなら BoxyHQ SaaS Starter Kit。** Next.js、Prisma、Postgres に、SAML SSO とディレクトリ同期、Webhook、監査ログ、Stripe（[README][boxy-r]）。このリストで唯一の Apache-2.0 です。SAML は Apptension にもありますが、こちらは Django。大口顧客のセキュリティ審査を通す必要がある JavaScript のチームなら、BoxyHQ は静かな数か月を差し引いても選ぶ価値があります。

**チームと多言語が要る Next.js なら ixartz SaaS Boilerplate。** Clerk によるログイン、ロールつきの組織、多言語対応、PostgreSQL・SQLite・MySQL に対応した Drizzle（[README][ix-r]）。Stripe は有料版だけです。[Seed と ixartz の比較](/ja/compare/ixartz-saas-boilerplate)。

**小さく読みやすい Next.js なら Next.js SaaS Starter。** Postgres、Drizzle、Stripe Checkout と、Owner と Member の 2 つのロール（[README][next-r]）。午後ひとつで読み切れますが、上に書いた静かな 1 年は覚えておいてください。[Seed と Next.js SaaS Starter の比較](/ja/compare/nextjs-saas-starter)、[その代わりになるもの](/ja/blog/nextjs-saas-starter-daitai)もあります。

**tRPC 好きなら create-t3-app。** 型安全な Next.js アプリを作るコマンドラインツールで、tRPC、Prisma か Drizzle、NextAuth.js を選べます（[README][t3-r]）。土台であって SaaS キットではないので、チームと課金は自分で作ります。[Seed と create-t3-app の比較](/ja/compare/create-t3-app)。

## Seed はどこに収まるのか

Seed は、チームがメンバー単位で支払うプロダクトを、自分で借りたサーバーで動かすためのものです。API は Hono、アプリとサイトは Preact、データは Postgres で、すべて 1 台のマシン上の Docker Compose で動きます。同じコードが Deno、Node、Bun のどれでも動き、env ファイルの 1 行で選べます（[README][seed-r]）。

最初から入っているのは、閲覧者からオーナーまでのロールを持つグループ、無料プランと 14 日間の試用つきのメンバー単位の Stripe 課金、専用ホストの管理画面、そしてアラビア語の右から左の表示を含む 9 言語です。もう Hono に決めているなら、[Hono の SaaS スターターのページ](/ja/blog/hono-saas-starter-erabikata)でほかの Hono キットと比べています。

弱点もあります。スターは 33、メンテナーは 1 人（私）で、歴史も短いです。決済は Stripe だけで、サーバーが必要なので、Vercel にデプロイするチームには上の Next.js キットのほうが向いています。

すべて[ライブデモ](https://app.seedsaas.com)で登録なしに触れますし、ほかの 9 個からあなたのプログラミング言語に合うものを選んでもかまいません。Rails の皆さん、どうせそうするつもりだったのは知っています。

[t3]: https://github.com/t3-oss/create-t3-app
[t3-r]: https://github.com/t3-oss/create-t3-app#readme
[t3-c]: https://github.com/t3-oss/create-t3-app/commits/main
[os]: https://github.com/wasp-lang/open-saas
[os-r]: https://github.com/wasp-lang/open-saas#readme
[lemon]: https://www.lemonsqueezy.com/
[os-c]: https://github.com/wasp-lang/open-saas/commits/main
[next]: https://github.com/nextjs/saas-starter
[next-r]: https://github.com/nextjs/saas-starter#readme
[next-c]: https://github.com/nextjs/saas-starter/commits/main
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[ix-r]: https://github.com/ixartz/SaaS-Boilerplate#readme
[ix-c]: https://github.com/ixartz/SaaS-Boilerplate/commits/main
[wave]: https://github.com/thedevdojo/wave
[wave-r]: https://github.com/thedevdojo/wave#readme
[wave-c]: https://github.com/thedevdojo/wave/commits/main
[wave-conf]: https://github.com/thedevdojo/wave/blob/main/config/wave.php
[wave-comp]: https://github.com/thedevdojo/wave/blob/main/composer.json
[epic]: https://github.com/epicweb-dev/epic-stack
[epic-r]: https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md
[epic-c]: https://github.com/epicweb-dev/epic-stack/commits/main
[remix]: https://remix.run/blog/merging-remix-and-react-router
[boxy]: https://github.com/boxyhq/saas-starter-kit
[boxy-r]: https://github.com/boxyhq/saas-starter-kit#readme
[boxy-c]: https://github.com/boxyhq/saas-starter-kit/commits/main
[app]: https://github.com/apptension/saas-boilerplate
[app-r]: https://github.com/apptension/saas-boilerplate#readme
[app-c]: https://github.com/apptension/saas-boilerplate/commits/master
[bt]: https://github.com/bullet-train-co/bullet_train
[bt-r]: https://github.com/bullet-train-co/bullet_train#readme
[bt-c]: https://github.com/bullet-train-co/bullet_train/commits/main
[bt-site]: https://bullettrain.co/
[bt-bill]: https://bullettrain.co/docs/billing/stripe
[seed]: https://github.com/spy4x/seed
[seed-r]: https://github.com/spy4x/seed#readme
[seed-c]: https://github.com/spy4x/seed/commits/main

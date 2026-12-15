---
slug: hono-saas-starter-erabikata
language: ja
translationOf: hono-saas-starter
title: "Hono で SaaS を作るなら、どのスターターを選ぶか"
seoTitle: "Hono の SaaS スターター・ボイラープレート比較（無料）"
description: "Hono は Web フレームワークで、SaaS スターターではありません。ログイン・チーム・課金入りの無料 Hono スターターを出典つきで比べ、別のものが向く場合も書きました。"
tldr:
  - Hono は Web フレームワークです。create-hono で手に入るのはサーバーで、ログインもチームも課金もありません。
  - Cloudflare Workers なら、無料の Hono SaaS スターターで最大なのは React Starter Kit（MIT、組織、Stripe）です。
  - 自分のサーバーなら、Seed が無料・MIT で、Hono・Preact・Postgres を Deno、Node、Bun のどれでも動かせます。
  - Next.js、Django、Laravel のチームなら、その言語のスターターのほうが向いています。
topic: 質問
intro: "API に Hono を選んだら、次はログイン、チーム、課金、管理画面といった退屈な部分を片づけたいところです。Hono はあえてそこを持ちません。持っているのはどれか、どれをいつ選ぶかをまとめました。"
coverAlt: "むき出しの地面に置かれた石の鉢でひとりで燃える紫の炎と、その横に立つ、紫の植物で満ちたガラスの温室。温室の中央にも同じ炎が燃えている。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono は Web フレームワークで、SaaS スターターではありません。`npm create hono` で手に入るのはルーティングとミドルウェアを備えたサーバーで、ログインもチームも課金も入っていません。それらが揃った Hono の SaaS スターターは、どこで動かすかで選びます。Cloudflare Workers なら、無料で最大の選択肢は React Starter Kit（MIT、組織機能、Stripe）。自分のサーバーなら SaaSWeave と Seed がどちらも無料・MIT で、同じコードを Deno、Node、Bun のどれでも動かせるのは Seed だけです。

私は Seed の開発者なので中立ではありません。ほかのプロジェクトについての事実はすべて出典にリンクし、2026 年 12 月 7 日に確認しました。古くなった情報があれば [issue で教えてください](https://github.com/spy4x/seed/issues)。すぐ直します。

## Hono 自体は SaaS スターターなのか

いいえ。そもそもそれを目指していません。[Hono](https://github.com/honojs/hono) は自らを Web 標準の上に作られた小さく、シンプルで高速な Web フレームワークと説明していて、同じコードが Cloudflare Workers、Deno、Bun、Node.js などで動きます。ライセンスは MIT、GitHub のスターは約 33,370 です。

Hono が最初にくれるもの：

- [`create-hono`](https://github.com/honojs/create-hono)、つまり `npm create hono@latest` コマンド。[スターターテンプレート](https://github.com/honojs/starter/tree/main/templates)から一つを選びます。全部で 13 個あり、ほぼプラットフォームごとに一つです（Cloudflare Workers、Bun、Deno、Node.js、Vercel、AWS Lambda など）。どれもそのプラットフォーム向けの小さなサーバーです。
- [HonoX](https://github.com/honojs/honox)。Hono と Vite の上に作られたメタフレームワークで、ファイルベースのルーティングとアイランドを持ちます。README には「アルファ段階」で、同じメジャーバージョンの中でも破壊的変更が入ると書かれています。

どちらも良い土台ですが、アカウントもセッションも料金プランもありません。その穴を埋めるのが SaaS スターターです。最初の本当の機能に取りかかる前の、ログイン、チーム、ロール、課金、管理画面に費やす数週間を肩代わりします。

## Hono 向けの無料 SaaS スターターには何があるか

GitHub で「hono saas starter」「hono saas boilerplate」「hono saas template」「hono boilerplate」を、リポジトリの名前・説明・README を対象に検索し、それぞれ上位 30 件を読みました。表に載せたのは、その中の SaaS スターターのうち、API が Hono で、ログインに加えてチームか課金を備え、オープンなライセンスで、スターが 5 以上、2026 年 9 月以降にコミットがあるものすべてです。Seed はこの検索には出てきませんでした。表にあるのは私のプロジェクトだからです。「hono boilerplate」の結果の大半は、ログインも課金もない API テンプレートでした。

| スターター                       | 動かす場所                      | チーム                   | 課金                 | スター | 最終コミット |
| -------------------------------- | ------------------------------- | ------------------------ | -------------------- | ------ | ------------ |
| React Starter Kit                | Cloudflare Workers              | 組織                     | Stripe               | 23,738 | 2026/10/2    |
| ZeroStarter                      | Bun（Docker か Vercel）         | 組織とチーム             | 記載なし             | 65     | 2026/12/5    |
| Svelteflare                      | Cloudflare Workers              | 記載なし                 | Stripe               | 58     | 2026/9/24    |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers              | 記載なし                 | Stripe とクレジット  | 39     | 2026/11/25   |
| Seed                             | 自分のサーバー：Deno、Node、Bun | ロール付きグループ       | Stripe、メンバー単位 | 32     | 2026/12/7    |
| Rocketflare                      | Cloudflare Workers              | ロール付きテナント       | なし（意図的）       | 18     | 2026/12/6    |
| Alchemist Template               | Deno（コンテナ）                | ロール付き組織           | Stripe とクレジット  | 8      | 2026/12/4    |
| SaaSWeave                        | 自分のサーバー：Docker Compose  | ロール付きワークスペース | Stripe               | 7      | 2026/11/8    |

8 つともライセンスは MIT です。出典は [React Starter Kit](https://github.com/kriasoft/react-starter-kit)、[ZeroStarter](https://github.com/nrjdalal/zerostarter)、[Svelteflare](https://github.com/pinebasedev/svelteflare)、[Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate)、[Seed](https://github.com/spy4x/seed)、[Rocketflare](https://github.com/rocketflare-dev/rocketflare)、[Alchemist Template](https://github.com/chipp-ai/alchemist-template)、[SaaSWeave](https://github.com/mathias7799/SaaSWeave) の GitHub ページと README です。「記載なし」は機能一覧にその記述がないという意味で、追加できないという意味ではありません。

**React Starter Kit** は規模で群を抜いています。三つの Cloudflare Workers からなるモノレポで、フロントは React 19、API は Hono と tRPC。ログインは Better Auth（メールのコード、パスキー、Google、組織）、データベースは Drizzle 経由の Neon Postgres、課金は Stripe のサブスクリプションです。

**ZeroStarter** は Next.js 16 のフロントの後ろに Hono の API を置き、Bun で動きます。ログインは Better Auth（GitHub、Google、組織、チーム）、データベースは Postgres。Docker と Vercel の設定が付いていて、機能一覧に課金はありません。

**Svelteflare** は Svelte を書く人向けです。SvelteKit のアプリが型付きクライアントで Hono の Worker と話し、Better Auth、Stripe のサブスクリプション、D1 がすべて Cloudflare 上にそろっています。

**Cloudflare Fullstack Boilerplate** は Cloudflare に全部を寄せています。一つの Worker が API と React の SPA を配信し、データは D1、バックグラウンド処理は Trigger.dev。課金には Stripe のサブスクリプションに加えて、クレジットの仕組みと請求書があります。

**Rocketflare** はテナントが多い業務ソフト向けです。テナントごとのロール、招待、管理画面、CLI を備えています。README には、課金は意図的に入れていないと書かれています。兄弟プロジェクトの [Rocketpod](https://github.com/rocketflare-dev/rocketpod) は Cloudflare なしで、コンテナの中の Node で動きます。

**Alchemist Template** は Deno、Hono、Svelte 5、Postgres、Redis の構成で、組織、Stripe のサブスクリプション、クレジットを備えています。Chipp というプラットフォームのアプリはすべてこのテンプレートから始まり、コードを書くエージェント向けの説明書が付いています。

**SaaSWeave** も自分のサーバーで動きます。oRPC 付きの Hono、TanStack Start のフロント、ロールと招待のあるワークスペース、二要素認証と SSO、Stripe のサブスクリプション、Postgres と Redis の上の BullMQ ワーカーを、Docker Compose でまとめて動かします。

## Seed はどこに当てはまるか

Seed は、Hono のアプリを借りたサーバーで動かしつつ、ランタイムを一つに縛られたくない人向けです。API は普通の Hono アプリ（`apps/api/app.ts` の `new Hono().basePath("/api")`）、アプリと公開サイトは Preact、データは Postgres。すべてが Docker Compose で一台のマシンに収まり、バックアップも含まれます。

表の中で、同じコードのまま Deno、Node、Bun を選べるのは Seed だけです。API、ワーカー、サイトはどれでもそのまま起動します。env ファイルの一行、`APP_RUNTIME=node` か `bun` で切り替えます（[ドキュメント](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)）。ツールとテストにはまだ Deno が必要で、その理由は[移行の記事](/ja/blog/seed-deno-node-bun-taiou)に書きました。

すでに入っているもの：

- パスワード、パスキー、Google、GitHub、メールのコードでのログイン、ゲストアカウント、二要素認証
- 閲覧者からオーナーまでのロールを持つグループと、メールでの招待
- メンバー単位の Stripe 課金と、専用ドメインで動く監査ログ付きの管理画面
- リアルタイム更新、オフラインで動くアプリ、アラビア語の右から左を含む 9 言語

弱点も書いておきます。若いプロジェクトでメンテナーは一人、スターも少なく、Cloudflare Workers では動きません。

## 別のスターターのほうが向くのはどんなときか

- **Cloudflare Workers にデプロイする。** 組織機能と Neon が欲しければ React Starter Kit、D1 も含めて Cloudflare の中で完結させたければ Cloudflare Fullstack Boilerplate です。
- **顧客が SAML のシングルサインオンを求めている。** SaaSWeave は SAML の SSO を備えていて、Seed にはありません。
- **Svelte を書いている。** Cloudflare なら Svelteflare、Deno なら Alchemist Template で Svelte のまま進めます。
- **大きなコミュニティが欲しい。** React Starter Kit のスターは Seed の数百倍です。あなたが踏むバグは、たぶん誰かがもう踏んでいます。
- **API だけでいい。** `create-hono` とプラットフォーム用のテンプレートで足ります。SaaS スターターは余計な荷物になります。
- **チームが Next.js で固まっている。** その場合 Hono はせいぜい API ルートで、Next.js のスターターのほうが合います。比較は [Next.js SaaS Starter の代替](/ja/blog/nextjs-saas-starter-daitai)にまとめました。
- **Django や Laravel のチームだ。** 自分たちの言語にとどまりましょう。Laravel には[公式のスターターキット](https://laravel.com/docs/starter-kits)があり、Django なら SaaS Pegasus や、[SaaS Pegasus の代替](/ja/blog/saas-pegasus-daitai)で比べた無料の土台があります。

Seed を何もインストールせずに試すなら[ライブデモ](https://app.seedsaas.com)をどうぞ。ワンクリックでサンプルデータ入りのゲストアカウントに入れます。無料のボイラープレートに最初から入っているべきものは[無料 SaaS ボイラープレートのガイド](/ja/blog/saas-boilerplate-muryo)に、Seed と ShipFast、Makerkit などとの比較は[比較ページ](/ja/compare)にあります。

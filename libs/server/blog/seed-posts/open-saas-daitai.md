---
slug: open-saas-daitai
language: ja
translationOf: open-saas-alternatives
title: "Open SaaS の代替は？ Wasp の無料テンプレートが合わないときの選択肢"
seoTitle: "Open SaaS（Wasp）の代替：無料・有料の SaaS スターターを比較"
description: Open SaaS は無料・MIT ライセンスで Wasp 製ですが、チーム機能がありません。チーム向けに売る、素の TypeScript を書きたい、自分のサーバーで動かしたい人のための代替を、出典付きで比較。
tldr:
  - Open SaaS は無料・MIT ライセンス。決済、管理ダッシュボード、ファイルアップロード付きで、Wasp で作られています。
  - チームや組織の機能はなく、サブスクリプションは常に 1 人のユーザーに属します。
  - チームが買うプロダクトなら、Seed（無料・MIT）か、有料の Makerkit・Supastarter を検討しましょう。
  - 個人が買うプロダクト、コマンド一つのデプロイ、Polar や Paddle が必要なら Open SaaS のままで十分です。
topic: 質問
intro: "Open SaaS は無料の SaaS テンプレートの中でも特に優れています。ただし、1 人に 1 サブスクリプションという設計と Wasp フレームワークの二つは、最初から決まっています。どちらかが合わないときに何を選ぶかをまとめました。"
relatedFeature: groups
coverAlt: "扉の開いたガラスの温室。中には紫の植物が育つ大きな共用プランターがあり、扉の横には小さな鉢が五つ並んでいる。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

Open SaaS は無料の SaaS テンプレートの中でも特に充実しています。それでも代替を探す一番の理由はチームです。Open SaaS のサブスクリプションは、どれも 1 人のユーザーに属します。Wasp フレームワークを使いたくない、Docker Compose で全部を自分のサーバーに置きたい、という理由もあるでしょう。

チームが買うプロダクトなら、Seed を見てください。無料・MIT ライセンスで、チーム機能とメンバー単位の課金が付いています。開発しているのは私自身なので、その分は割り引いて読んでください。有料なら Makerkit と Supastarter が比較の候補です。

## Open SaaS には何が入っているのか

[Open SaaS](https://github.com/wasp-lang/open-saas) は Wasp フレームワークのチームが作る無料テンプレートです。README には、無料とは思えないほど多くの機能が並んでいます。

- メール認証付きのメール登録。Google、GitHub、Discord は[認証設定](https://github.com/wasp-lang/open-saas/blob/main/template/app/src/auth/auth.wasp.ts)で有効にできます。
- Stripe、Polar、Lemon Squeezy での決済。コードには Paddle の連携もあります。ただし Lemon Squeezy は新規登録の受付を終了しており、[2027 年 3 月 31 日にサービスを終了します](https://www.lemonsqueezy.com/)。
- shadcn/ui の管理ダッシュボード、AWS S3 へのファイルアップロード、SendGrid・Mailgun・SMTP でのメール送信。
- Plausible または Google Analytics、OpenAI のデモアプリ、Astro のドキュメントサイトとブログ、Playwright の E2E テスト。
- AI コーディングエージェント向けのルール、スキル、Claude Code プラグイン。

開発も活発で、確認した時点の最新コミットは 2026 年 10 月 28 日でした。

チーム機能はありません。[データベーススキーマ](https://github.com/wasp-lang/open-saas/blob/main/template/app/schema.prisma)には `isAdmin` フラグを持つ `User` があるだけで、チームや組織のモデルが見当たらないので、サブスクリプションは 1 人に属します。

個人が自分のために買うツールなら、これで正解です。B2B プロダクトだと、最初の数週間はチーム、招待、ロール、席数課金を作って終わります。

## Wasp の上に作るとはどういうことか

Wasp はフルスタックフレームワークです。ページ、ルート、ログイン、ジョブ、サーバー処理を `main.wasp.ts` という一つのファイルに書くと、Wasp が React・Node.js・Prisma のアプリを組み立てます（[Wasp のドキュメント](https://wasp.sh/docs)）。配線のコードはかなり減ります。

その代わり、アプリはフレームワークの形に沿います。独自の仕様を覚え、フレームワークの更新に合わせて自分も更新します。Wasp はまだ 1.0 前で、確認時の最新リリースは [2026 年 10 月 23 日の 0.26.1](https://github.com/wasp-lang/wasp/releases) でした。

それで満足しているチームはたくさんあります。私なら、最初の機能を書く前に決めます。アプリ全体がこのファイルを中心に組み上がるからです。

デプロイは簡単です。`wasp deploy` を一回実行すれば、データベース・サーバー・クライアントが Fly.io か Railway に載ります。手動なら任意のホスティングにも置けます（[デプロイガイド](https://docs.opensaas.sh/guides/deploying/)）。ガイドに Docker の記載はありません。

## 代替を並べて比較

| 機能           | Open SaaS                        | Seed                             | Makerkit                         | Supastarter                   |
| -------------- | -------------------------------- | -------------------------------- | -------------------------------- | ----------------------------- |
| 価格           | 無料                             | 無料                             | 買い切り 299 ドルまたは 599 ドル | 買い切り 349〜1,499 ドル      |
| ライセンス     | MIT                              | MIT                              | 有料。Lite キットは MIT          | 有料                          |
| 技術スタック   | Wasp（React、Node.js、Prisma）   | Hono、Preact、Postgres           | Next.js 16、TanStack Start ほか  | Next.js、Nuxt、TanStack Start |
| チームとロール | なし                             | あり（閲覧者からオーナーまで）   | あり（招待と権限付き）           | あり（招待とロール付き）      |
| 決済           | Stripe、Polar、Lemon Squeezy     | Stripe、メンバー単位の課金       | 未確認                           | Stripe、Polar ほか 2 社       |
| 管理画面       | 管理ダッシュボード               | 専用ホストの管理アプリ、監査ログ | Lite キットにはなし              | 未確認                        |
| ホスティング   | Fly.io か Railway にコマンド一つ | 自分のサーバーで Docker Compose  | 未確認                           | Vercel、サーバーレス、Docker  |

出典：[Open SaaS の README](https://github.com/wasp-lang/open-saas)、[Makerkit の価格](https://makerkit.dev/pricing)、[Supastarter](https://supastarter.dev/)、[Seed の README](https://github.com/spy4x/seed)。Makerkit の価格は割引後のもので、定価は 349 ドルと 649 ドルです。「未確認」は、私が読んだページに記載が見つからなかったという意味です。

ほかの製品についての事実は、すべて 2026 年 11 月 4 日に確認しました。古くなった情報があれば [issue で教えてください](https://github.com/spy4x/seed/issues)。直します。

[完全な比較表](/ja/compare)では、Open SaaS を含む 6 つのスターターを並べて比べています。

## チーム向けプロダクトに合う代替は？

まさにこのために Seed を作りました。登録すると全員にグループができ、グループには閲覧者からオーナーまでのロールとメールでの招待があります。仕組みは[グループのページ](/ja/features/groups)で見られます。

Stripe の課金はメンバー単位なので、請求額はメンバー数に合わせて変わります。無料プラン、14 日間のトライアル、支払い失敗後の猶予期間もあります（[課金のドキュメント](https://github.com/spy4x/seed/blob/main/docs/billing.md)）。無料プランの招待で追加できるのは閲覧者だけで、ほかのロールは有料プランで使えます。

ほかの土台もできています。

- パスワード、パスキー、Google、GitHub、メールのコードでのログイン、ゲストアカウント、認証アプリによる二要素認証。
- 専用ホストで動く管理アプリ。すべての操作は監査ログに残ります。
- WebSocket によるリアルタイム更新と、オフラインでも開いて変更を保存できるアプリ。
- ファイルストレージ、右から左に書くアラビア語を含む 9 言語、Compose ファイルに入ったバックアップと監視。

コードは Hono と Preact の素の TypeScript で、あなたとコードの間に仕様ファイルやコード生成はありません。借りたサーバーの上で Docker Compose で動くので、費用は毎月の固定額です。

サーバーは Deno、Node、Bun のどれでも起動し、env ファイルの 1 行で選べます（[ランタイムについて](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)）。Seed 自身のタスクとテストだけは、いつも Deno で動きます。

弱いところもあります。Seed はまだ若く、メンテナーは私 1 人です。[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) と [iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) のアプリは公開中の Web アプリを包んだもので、デスクトップアプリは[まだありません](https://github.com/spy4x/seed/issues/203)。

お金を払ってキットを買うなら、Makerkit にも Supastarter にも招待とロール付きの組織機能があり、Supastarter は席数で課金できます。無料版の Makerkit Lite にはチームも課金もありません。

## Open SaaS のほうが良いのはどんなとき？

- 個人に売るプロダクトで、決済・管理ダッシュボード・ファイルアップロードを今日、無料で使いたい。
- Wasp の考え方が好き。仕様ファイル一つで、配線のコードがずっと少なくて済みます。
- Polar か Paddle を使いたい。Seed の決済は Stripe だけです。Stripe の審査に通れば、Stripe 自身が販売者（Merchant of Record）になり、税の申告まで引き受けます（[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)）。
- サーバーの面倒を見ずに、Fly.io や Railway にコマンド一つでデプロイしたい。
- 大きなコミュニティが欲しい。Wasp には [Discord](https://discord.gg/rzdnErX) があり、Open SaaS の GitHub スターは約 16,250 で、Seed よりはるかに多いです。

## 半日で比べるには？

1. README のとおり `wasp new -t saas` で Open SaaS のアプリを作る。
2. Seed の[ライブデモ](https://app.seedsaas.com)を開く。ワンクリックでサンプルデータ入りのゲストアカウントに入れます。コードは[リポジトリ](https://github.com/spy4x/seed)にあります。
3. どちらでも、顧客が初日にやることを試す。顧客がチームで来るなら、同僚を招待して課金画面を開いてみてください。

ShipFast も候補なら、[ShipFast の代替](/ja/blog/shipfast-daitai)で 7 つのボイラープレートを一つの表にまとめています。無料のスターターに最初から入っているべきものは、[無料の SaaS ボイラープレートのガイド](/ja/blog/saas-boilerplate-muryo)で説明しています。

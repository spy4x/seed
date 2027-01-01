---
slug: nextjs-saas-starter-daitai
language: ja
translationOf: nextjs-saas-starter-alternatives
title: "Next.js SaaS Starter の代替は？ 物足りなくなったときの選択肢"
seoTitle: "Next.js SaaS Starter の代替：無料・有料のスターターを比較"
description: "Next.js SaaS Starter は無料で、あえて小さく作られています。パスワード再設定も招待メールもありません。必要になったときの代替を、無料と有料で紹介します。"
tldr:
  - Next.js SaaS Starter は MIT ライセンスで無料。シンプルなチームと Stripe Checkout が入っています。
  - メールは送りません。招待とパスワード再設定は自分で作ることになります。
  - Seed は無料で両方ありますが、Next.js ではありません。Makerkit と Supastarter は Next.js で、有料です。
  - 小さなコードで学びたいなら、このスターターのままで十分です。
topic: 質問
intro: "Next.js SaaS Starter はきれいで小さな土台で、README 自身が学習用だと書いています。足りないものと、それが必要になったときに私なら何を選ぶかをまとめました。"
relatedFeature: sign-in
coverAlt: "一本の芽を囲む小さな木の枠と、その奥に紫の植物でいっぱいの完成したガラスの温室。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

Next.js SaaS Starter に足りない部分が最初からできている無料の代替は Seed です。ただし Next.js ではありません。Next.js のまま、もっとできあがったものが欲しいなら、Makerkit か Supastarter です。どちらも有料です。

Seed を作っているのは私なので、その分は割り引いて読んでください。スターターの README も、もっと必要な人には有料キットを案内していて、Makerkit もそこに載っています。

## Next.js SaaS Starter には何が入っているのか

[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) は GitHub の Next.js の組織にあります。README に載っているのは次のとおりです。

- ランディングページと、Stripe Checkout を開く料金ページ。
- メールアドレスとパスワードのログイン。
- オーナーとメンバーのいるチームを扱うダッシュボード。
- Stripe の Customer Portal でのサブスクリプション管理。
- アクティビティログ。

Next.js、Postgres と Drizzle、shadcn/ui でできています。半日あれば全部読めます。そのためのコードです。

## 何が足りないのか

まずメールです。同僚を招待すると、招待は保存されますが、何も送られません。コードにもそう書いてあります。[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454)。パスワード再設定もないので、忘れた人はあなたに連絡するしかありません。

ログインはメールアドレスとパスワードだけです。Google、パスキー、二要素認証は自分で足します。

課金はチームごとに一つのサブスクリプションで、[Checkout は数量 1 で始まります](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts)。10 人目が入っても、誰かが Customer Portal で数を変えるまで請求額は同じです。

それに、1 年間止まっています。最後のコミットは 2025 年 12 月のセキュリティ修正で、Next.js のプレビュー版 `15.6.0-canary.59` に上げたものです。この上に作るなら、先に更新してください。

学習用としてはどれも問題ありません。ただ、チームから料金を取る前に、足りない部分を自分で書く必要があります。

## 代替を並べて比較

| 機能           | Next.js SaaS Starter     | Seed                            | Open SaaS                    | Makerkit                                    | Supastarter                                                    |
| -------------- | ------------------------ | ------------------------------- | ---------------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| 価格           | 無料                     | 無料                            | 無料                         | 買い切り 349 ドルまたは 649 ドル            | 買い切り 349、799、1,499 ドル                                  |
| ライセンス     | MIT                      | MIT                             | MIT                          | 有料。Lite キットは MIT                     | 有料                                                           |
| 技術スタック   | Next.js、Drizzle         | Hono、Preact、Postgres          | Wasp（React、Node.js）       | Next.js、React Router、TanStack Start       | Next.js、TanStack Start                                        |
| チームとロール | オーナーとメンバー       | 閲覧者からオーナーまで          | なし                         | あり（招待付き）                            | あり（招待付き）                                               |
| 招待メール     | 送信されない             | あり                            | チーム機能なし               | あり                                        | [あり](https://supastarter.dev/best-shipfast-alternative-2026) |
| 課金           | Stripe、チームごとに一つ | Stripe、メンバー単位            | Stripe、Polar、Lemon Squeezy | Stripe か Polar。定額、席数、従量           | Stripe、Polar、Creem、Dodo Payments。席数                      |
| ホスティング   | Vercel                   | 自分のサーバーで Docker Compose | Fly.io か Railway            | Vercel を推奨。Cloudflare、Docker、VPS も可 | Vercel、Docker、Coolify など                                   |

Lemon Squeezy は新規登録の受付を終了しており、[2027 年 3 月 31 日にサービスを終了します](https://www.lemonsqueezy.com/)。

出典は、[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) と [Open SaaS](https://github.com/wasp-lang/open-saas) のリポジトリ、[Makerkit の料金ページ](https://makerkit.dev/pricing)と[メールのドキュメント](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration)、[Supastarter](https://supastarter.dev/) とその[決済のドキュメント](https://supastarter.dev/docs/nextjs/payments/overview)、[Seed の README](https://github.com/spy4x/seed) です。2026 年 12 月 28 日に読みました。価格は定価です。古くなっていたら [issue を立ててください](https://github.com/spy4x/seed/issues)。直します。

[比較表の全体](/ja/compare)では、もっと多くのスターターを機能ごとに並べています。

## どの代替を選ぶべきか

Next.js のままなら、Makerkit か Supastarter を買いましょう。Supabase で作るなら Makerkit、決済サービスを選びたいなら Supastarter にします。Makerkit の無料キット Lite にはチームも課金もないので、自分で作る部分はかえって増えます。

無料がいいなら Seed です。どのアカウントにもグループがあり、招待はメールで届き、Stripe の課金はメンバー単位です。10 人目もちゃんと請求に載ります。無料プランで招待した人は閲覧者にしかなれず、ほかのロールは有料プランからです。

[ログイン](/ja/features/sign-in)もできています。パスワードのほかに、パスキー、Google、GitHub、認証アプリが使えます。管理アプリもあり、本体のアプリはオフラインでも動きます。

その代わり、Next.js は手放すことになります。Seed は Hono と Preact で、私がどれだけ熱く語ってもそこは変わりません。

ユーザーがそれぞれ一人で使うアプリで、設定をフレームワークに任せたいなら、Open SaaS を見てください。チーム機能はありません。[Open SaaS の代替](/ja/blog/open-saas-daitai)も比べています。

## ホスティング費用は？ Vercel か、サーバー 1 台か

スターターの README は Vercel にデプロイし、Postgres の URL は何でも使えます。Seed は借りたサーバー 1 台で動きます。そのサーバーを、Vercel Pro と Supabase Pro の組み合わせと並べました。サイズとチームの人数を選んでください。

<HostingCost server="cx23" developers={1} />

開発者 1 人なら、いちばん小さいサーバーの Seed は月 12.48 ユーロ、マネージドの組み合わせは 45 ドルです。サーバーの価格は 2026 年 11 月 3 日時点の Hetzner のものです。

マネージドの組み合わせなら、サーバーの面倒は先方が見てくれて、Supabase Pro がデータベースを毎日バックアップします。自分のサーバーでは、どちらもあなたの仕事です。何をするのかは、すべての価格の出典と一緒に [Hetzner のサーバー 1 台に SaaS をデプロイする](/blog/deploy-saas-to-one-hetzner-server)（英語）に書きました。

## それでも Next.js SaaS Starter が良いのはどんなとき？

- 全部読み切れるコードで App Router と Server Actions を学びたい。
- ログインと課金は自分流に書くので、先に消すものは少ないほうがいい。
- チームが Next.js と React に慣れていて、Vercel にデプロイする。

Seed にもリスクはあります。まだ若く、保守しているのは私一人です。API、ワーカー、サイトは [env ファイルの 1 行](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)で Node や Bun でも動きますが、開発ツールには Deno が必要です。

## 決める前に Seed を試すには？

[ライブデモ](https://app.seedsaas.com)を開くと、ワンクリックでゲストアカウントができます。サンプルのグループには、もう人が入っています。メンバーとロールを見てから、課金画面を開いてください。誰かを招待するにはメールアドレスのあるアカウントが必要で、ゲストにはできません。

合いそうなら[リポジトリ](https://github.com/spy4x/seed)を clone してください。ほかの候補は [ShipFast の代替](/ja/blog/shipfast-daitai)にあります。

まだ迷っていますか？ Next.js のスターターを動かして、自分の 2 つ目のメールアドレスをチームに招待して、メールを待ってみてください。

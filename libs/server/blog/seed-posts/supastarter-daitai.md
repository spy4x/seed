---
slug: supastarter-daitai
language: ja
translationOf: supastarter-alternatives
title: "Supastarter の代替は？ チーム向け SaaS ボイラープレートを無料・有料で比較"
seoTitle: "Supastarter の代替：チーム向け SaaS ボイラープレート比較"
description: Supastarter は買い切りで 349〜1,499 ドル。組織とシート課金を備えた無料・有料の代替を、出典と確認日付きで比較し、Supastarter が勝る場面も挙げます。
tldr:
  - Supastarter は Next.js・Nuxt・TanStack Start 向けの有料キットで、買い切り 349、799、1,499 ドルです。
  - Seed は MIT ライセンスの無料の代替で、グループ、ロール、Stripe のメンバー単位課金が入っています。
  - いちばん近い有料の競合は Makerkit、いちばん小さい無料の候補は Next.js SaaS Starter です。
  - Vue、Stripe 以外の決済、AI のサンプルが必要なら Supastarter を選びましょう。
topic: 質問
intro: "Supastarter は、組織、シート課金、五つの決済プロバイダーを備えた、有料 SaaS キットの中でも特に充実したひとつです。価格は 349〜1,499 ドル。チームを扱える無料・有料の代替と比べ、すべての事実に出典を付けました。"
relatedFeature: groups
coverAlt: "たくさんのオールと空いた座席がある紫色の長い手漕ぎボート。桟橋につながれ、隣には値札が白紙の灰色のヨットが停泊している。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

チームの人数に応じて課金するなら、無料の Supastarter 代替として私が試すのは Seed です。グループ、ロール、Stripe でのメンバー単位の課金がそろっています。有料で一番近いのは Makerkit です。

たとえば、自分ひとりでアプリを作って制作会社に販売するなら、必要なのは開発者 1 人分のライセンスです。制作会社がデザイナーを増やしたときに変わるのは、制作会社の月額料金です。

私は Seed の開発者です。冒頭の要約を含め、料金と GitHub のスター数は 2026 年 11 月 4 日に確認したものです。変更があれば [GitHub でお知らせください](https://github.com/spy4x/seed/issues)。訂正します。

## どのライセンスが必要？

2026 年 11 月 4 日に [Supastarter](https://supastarter.dev/) が掲載していた買い切り価格です。どのプランも期限なくアップデートを受け取れます。

| ライセンス | 米ドル | 開発者     | 件数無制限の対象 | 特典                                                    |
| ---------- | ------ | ---------- | ---------------- | ------------------------------------------------------- |
| Solo       | 349    | 1 人       | 個人プロジェクト | 商用利用可                                              |
| Startup    | 799    | 最大 5 人  | チームの案件     | 60 分の相談と優先メールサポート                         |
| Agency     | 1,499  | 最大 10 人 | 顧客の案件       | 自社ブランドでの提供と創業者との専用 Discord チャンネル |

[ライセンス](https://supastarter.dev/legal/license)では、自分用でもクライアント用でも、プロダクトをいくつ作って売っても構いません。コードの再配布とライセンスの共有は禁止で、公開リポジトリには作者の許可が要ります。読んだページには返金ポリシーが見当たらなかったので、買う前に問い合わせてください。

## デザイナーが入社したら？

Supastarter なら、制作会社がデザイナーを組織に招待してロールを割り当て、席数に応じて支払えます。決済サービスの選択肢は今回の比較で最も多く、Stripe、Lemon Squeezy、Polar、Creem、Dodo Payments が使えます。

Better Auth がパスワード、パスキー、メールのリンク、OAuth でのログインと二要素認証を処理します。スーパー管理者はユーザー本人としてログインできます。

翻訳、MDX のブログとドキュメント、AI チャットボットのサンプルもあります。バックグラウンド処理には trigger.dev か QStash、ファイルには S3、エラーの追跡には Sentry を使います。

Prisma か Drizzle を使い、標準のデータベースは PostgreSQL です。[デプロイガイド](https://supastarter.dev/docs/nextjs)には Vercel、Render、Fly.io、Netlify、Docker、Coolify、Railway の手順があります。

## 席数に応じて課金できるのは？

料金と機能は 2026 年 11 月 4 日時点のものです。「記載なし」はリンク先で確認できなかった項目です。自分で追加することはできます。

| ボイラープレート                                               | 価格                             | ライセンス          | 技術スタック                             | チームとロール     | ホスティング                         |
| -------------------------------------------------------------- | -------------------------------- | ------------------- | ---------------------------------------- | ------------------ | ------------------------------------ |
| [Supastarter](https://supastarter.dev/)                        | 349、799、1,499 ドル             | 有料、再配布不可    | Next.js、Nuxt、TanStack Start；Postgres  | あり、シート課金   | Vercel、Docker、Coolify ほか         |
| [Seed](https://github.com/spy4x/seed)                          | 無料                             | MIT                 | Hono、Preact；Postgres                   | あり、メンバー単位 | 自分のサーバー、Docker Compose       |
| [Makerkit](https://makerkit.dev/pricing)                       | 299 か 599 ドル（定価 349、649） | 有料；Lite 版は MIT | Next.js、React Router、TanStack Start    | あり、シート課金   | Vercel 推奨；Cloudflare、Docker、VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | 無料                             | MIT                 | Next.js、Drizzle；Postgres               | Owner と Member    | Vercel                               |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | 無料                             | MIT                 | Wasp（React、Node.js、Prisma）；Postgres | 記載なし           | Railway か Fly.io、ほかどこでも      |

Makerkit は割引を表示していましたが、FAQ には取り消し線の付いた元の価格が残っていました。[比較表](/ja/compare)では 6 製品の 20 項目を比べています。

## 日本語のプロダクトを作るなら

Seed はアプリ、管理画面、サイト、メールが日本語を含む 9 言語に対応し、アラビア語では右から左に表示します。Supastarter も多言語対応を掲げています。私なら購入前に日本語訳まで入っているか確認します。

2026 年 11 月 4 日の [Stripe の対応地域一覧](https://stripe.com/global) には日本も載っていました。Seed、Supastarter、Makerkit のどれでも Stripe を使えます。

## 無料でどこまでできる？

Seed では登録時に自分のグループができます。制作会社はデザイナーに編集者の権限を渡せます。ほかのロールは閲覧者、管理者、オーナーです。

Stripe でメンバーごとに課金します。無料プランと 14 日間の試用期間があります。決済に失敗した場合は支払いの猶予期間に入ります。

パスワード、パスキー、メールの確認コード、Google、GitHub でログインでき、認証アプリを第 2 要素にできます。返金は専用ドメインの管理画面で顧客を検索して行います。操作はすべて監査ログに残ります。

デザイナーはオフラインでもアプリを開いて変更をキューに入れられます。更新は WebSocket でリアルタイムに届きます。Docker Compose にはバックアップと VictoriaMetrics、Grafana による監視を入れました。

Next.js SaaS Starter は午後のうちに読み切れます。メールとパスワード、Stripe Checkout、Owner と Member のロールを持つチームがあり、席数による課金は自分で追加します。

Open SaaS には管理画面、S3 へのアップロード、バックグラウンド処理があり、Stripe、Polar、Lemon Squeezy が使えます。README にはチームの記載が見当たりませんでした。

確認時点の GitHub スター数はそれぞれ約 16,300 でした。

## 毎月のサーバー代はいくら？

Supastarter のガイドは Vercel から始まり、Postgres を Supabase に任せる手順もあります。Seed と同じようにサーバーを借りて Supastarter を Docker で動かすこともできます。運用を任せるならいくら払いますか。

2026 年 11 月 4 日時点で開発者 1 人の月額を試算しました。スライダーで開発チームの人数を変えられます。

<HostingCost server="cx23" developers={1} />

| Seed / Hetzner CX23 | Vercel Pro + Supabase Pro |
| ------------------- | ------------------------- |
| 12.48 ユーロ        | 45 米ドル                 |

手順は [Seed のデプロイガイド](/ja/docs/deploy) にまとめました。

## 私ならどんなときに Supastarter を買うか

Vue なら Nuxt 版を買います。Seed は Preact、Makerkit は React です。Seed には自分で管理するサーバーが必要なので、Vercel やサーバーレスなら Supastarter を選びます。

[Lemon Squeezy](https://www.lemonsqueezy.com/) と [Polar](https://polar.sh/) は販売代行業者（merchant of record）として販売と売上税の処理を引き受けます。Seed の決済は Stripe のみです。販売代行への対応は[検討段階](https://github.com/spy4x/seed/issues/584)で、時期は決まっていません。

Supastarter には従量課金、ユーザー本人としてのログイン、チャットボットのサンプルがあります。Seed では自分で追加する必要があります。

販売元に直接相談するなら Startup か Agency です。Seed では GitHub Issues で私が答えます。まだ若いプロジェクトで、保守しているのは私だけです。

[API とワーカー](https://github.com/spy4x/seed/blob/main/docs/apps.md)は Deno、Node.js、Bun で動きます。タスクとテストには今も Deno が必要です。

## ゲストで何を試せる？

個人向けなら [ShipFast の代替候補](/ja/blog/shipfast-daitai)を 7 つ比べました。制作会社向けなら[リポジトリ](https://github.com/spy4x/seed)をクローンする前に、私なら 2 分だけ試します。

[デモ](https://app.seedsaas.com)にはワンクリックでゲストとして入れます。自分がオーナーのグループを開いて、サンプルのメンバーのロールを確認してください。デザイナーを招待するには本登録が必要です。招待したら請求画面で制作会社の支払額を確認してみてください。

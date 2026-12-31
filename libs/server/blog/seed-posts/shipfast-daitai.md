---
slug: shipfast-daitai
language: ja
translationOf: shipfast-alternatives
title: "ShipFast の代替は？ 無料・有料の SaaS ボイラープレート 7 つを比較"
seoTitle: "ShipFast の代替：SaaS ボイラープレート 7 つを比較"
description: ShipFast の代わりになる SaaS ボイラープレートを、価格・ライセンス・技術スタック・チーム機能・ホスティング・日本語対応で比較。すべての情報に出典と確認日付き。
tldr:
  - ShipFast は買い切りで 199〜299 ドル。1 人のユーザーが払うプロダクトに向いています。
  - 無料で MIT ライセンスなら、Seed、Open SaaS、ShipFree、Next.js SaaS Starter があります。
  - 顧客がチームなら、グループ・ロール・メンバー単位の課金が最初から入ったものを選びましょう。
  - ShipFast は翻訳機能を掲げていません。Seed は日本語を含む 9 言語に対応しています。
topic: 質問
intro: "ShipFast は良いキットですが、唯一の選択肢ではなく、無料でもありません。七つのボイラープレートを価格、ライセンス、技術スタック、チーム機能、ホスティングで比べ、すべての事実に出典を付けました。"
coverAlt: "静かな水面に並ぶ形の違う七艘の帆船、そのうち一艘は紫色。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T09:00:00Z
newsletter: false
---

個人が自分の分だけ払うなら、無料の ShipFast 代替として私が最初に試すのは ShipFree です。会社がチーム全員の分をまとめて払うなら、人数に応じて課金できる Seed を試します。

たとえば、顧客が経理担当者を招待するとします。帳簿の閲覧だけを許可できますか。見るだけでも、もう 1 人分の料金がかかりますか。

私は Seed の開発者です。冒頭の要約を含め、料金やコミュニティの規模は 2026 年 11 月 3 日に各サイトで確認したものです。変更があれば [GitHub でお知らせください](https://github.com/spy4x/seed/issues)。訂正します。

## ShipFast を買うと何が付いてくる？

2026 年 11 月 3 日に Marc Lou の [ShipFast 販売ページ](https://shipfa.st/) で確認した買い切り価格です。CodeFast は本人による講座です。

| ShipFast            | USD |
| ------------------- | --- |
| Starter             | 199 |
| All-in              | 249 |
| ShipFast + CodeFast | 299 |

[ライセンス](https://shipfa.st/license)では商用を含めてプロジェクト数は無制限ですが、テンプレート自体の再販売や再配布は禁止で、コードの権利は ShipFast 側に残ります。オープンソース化については記載がないので、公開する前に確認してください。

Next.js のテンプレートで、NextAuth を使って Google またはメールのリンクからログインできます。データベースは MongoDB か Supabase、決済は Stripe か Lemon Squeezy、メールは Mailgun か Resend を選べます。ただし Lemon Squeezy は新規登録の受付を終了しており、[2027 年 3 月 31 日にサービスを終了します](https://www.lemonsqueezy.com/)。ブログと SEO ツールも付いています。

販売ページにはグループや組織、ロールの記載が見当たりませんでした。二要素認証、パスキー、管理画面、翻訳も同様です。私が法人向けに作るなら、最初のひと月はこの実装にかかりそうです。

## チームに対応しているのはどれ？

料金と機能は 2026 年 11 月 3 日時点のものです。「記載なし」はリンク先で確認できなかった項目です。自分で追加することはできます。

| テンプレート                                                          | 価格                            | ライセンス          | 技術スタック                             | チームとロール             | ホスティング                               |
| --------------------------------------------------------------------- | ------------------------------- | ------------------- | ---------------------------------------- | -------------------------- | ------------------------------------------ |
| [ShipFast](https://shipfa.st/)                                        | 199 または 249 ドル（買い切り） | 有料、再配布不可    | Next.js、MongoDB または Supabase         | 記載なし                   | 無料の選択肢として Vercel                  |
| [Seed](https://github.com/spy4x/seed)                                 | 無料                            | MIT                 | Deno、Hono、Preact、Postgres             | あり（メンバー単位の課金） | 自前の Linux サーバー 1 台、Docker Compose |
| [Open SaaS](https://github.com/wasp-lang/open-saas)                   | 無料                            | MIT                 | Wasp（React、Node.js、Prisma）、Postgres | 記載なし                   | Railway か Fly.io にコマンド 1 つ          |
| [ShipFree](https://github.com/revokslab/shipfree)                     | 無料                            | MIT                 | Next.js、Bun、Drizzle、Postgres          | 記載なし                   | Vercel または Docker                       |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)        | 無料                            | MIT                 | Next.js、Drizzle、Postgres               | Owner と Member            | Vercel                                     |
| [Ixartz SaaS Boilerplate](https://github.com/ixartz/SaaS-Boilerplate) | 無料（有料版あり）              | MIT（無料版）       | Next.js、Clerk、Drizzle                  | あり                       | 記載なし、Node.js 24 以上                  |
| [Makerkit](https://makerkit.dev/pricing)                              | 299 または 599 ドル（買い切り） | 有料（Lite は MIT） | Next.js、React Router、TanStack Start    | あり                       | Vercel、Cloudflare、Docker または VPS      |
| [Supastarter](https://supastarter.dev/)                               | 349〜1,499 ドル（買い切り）     | 有料                | Next.js、Nuxt、TanStack Start            | あり（席数課金）           | Vercel、サーバーレス、Docker               |

2026 年 11 月 3 日の Makerkit の割引は以下のとおりです。Ixartz で Stripe 決済を使うには有料の Pro か Max が必要です。

| Makerkit 定価（米ドル） | 割引後 |
| ----------------------- | ------ |
| 349                     | 299    |
| 649                     | 599    |

## 日本語のプロダクトを作るなら

私なら招待メールまで日本語で届くかを確認します。リリース後に翻訳の仕組みを入れるのは手間がかかります。Seed はアプリ、管理画面、サイト、メールが日本語を含む 9 言語に対応しています。

2026 年 11 月 3 日の [Stripe の対応地域一覧](https://stripe.com/global) には日本も載っていました。Seed の決済は Stripe のみです。

## 無料で ShipFast に一番近いのは？

ShipFast の代替をうたう ShipFree なら、Next.js を使い続けられます。Bun、Drizzle、Better Auth を採用し、Stripe のほかに 5 社の決済サービスが使えます。対応言語は英語、フランス語、スペイン語です。

Wasp で管理画面や S3 へのアップロードが欲しいなら、私は Open SaaS を選びます。ドキュメントサイトが付き、決済は Stripe、Polar、Lemon Squeezy から選べます。

Next.js SaaS Starter は午後のうちにコードを読み切れる規模です。メールでのログイン、Stripe Checkout、Owner と Member のロールを持つチームが入っています。

2026 年 11 月 3 日に確認したコミュニティの規模です。

| プロジェクト         | 規模                                         |
| -------------------- | -------------------------------------------- |
| ShipFast             | 開発者約 8,400 人、Discord 参加者 5,000 人超 |
| ShipFree             | GitHub スター約 1,700                        |
| Open SaaS            | GitHub スター約 16,200                       |
| Next.js SaaS Starter | GitHub スター約 16,200                       |

## 経理担当者にはどの権限を渡す？

Seed なら経理担当者には閲覧者のロールを割り当てます。登録すると自分がオーナーのグループができます。

Pro では、招待を送っただけでは席数は増えません。経理担当者が招待を承諾すると、閲覧者でも Stripe の請求対象が 1 人増えます。

有料なら Makerkit と Supastarter も組織に対応しています。Supastarter では Stripe、Polar、Creem、Dodo Payments の 4 社の決済サービスから選べます。

ログインにはパスワード、パスキー、メールの確認コード、Google、GitHub が使えます。認証アプリを第 2 要素にできます。

返金するときは専用ドメインの管理画面で顧客を検索します。操作はすべて監査ログに残ります。アプリはオフラインでも使え、更新はリアルタイムで届きます。

私はサーバーを 1 台借りて、Postgres も監視ツールもまとめて Docker Compose で動かしています。アクセスが増えても[毎月のサーバー代](/ja/pricing)は一定です。

MIT ライセンスなので、独自版の作成も販売もソースの公開もできます。[比較表](/ja/compare)では 6 製品の 20 項目を比べています。

## 私ならどんなときに ShipFast を選ぶか

Next.js と React に慣れていて、この週末に個人向けの販売ページと決済、ブログを公開したいなら ShipFast を選びます。Discord で質問でき、講座も一緒に買えます。

Vercel やサーバーレス関数を使う場合も ShipFast を選びます。Seed には自分で管理できるサーバーが必要で、決済は Stripe だけです。Stripe の審査に通れば、[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments) で Stripe 自身が販売者（Merchant of Record）として代わりに販売し、売上税の申告まで引き受けます。

Seed はまだ若く、保守しているのは私だけです。API、ワーカー、マイグレーション、サイトは Deno、Node.js、Bun のどれでも変更なしで動きます。

## 10 分で何を試す？

まず誰が払うかを書き出します。管理者がいるチームなら、グループとロールを自作する必要のある候補を外します。予算に合うホスティングと、深夜でも不具合を直せる技術を選びます。

購入前にデモを試すか、手元でリポジトリのコードを動かしてみてください。[Seed のログイン画面](https://app.seedsaas.com)でゲストとしてデモを始め、自分がオーナーのグループでメンバー一覧を開きます。経理担当者に割り当てたいロールを持っているのは誰でしょうか。

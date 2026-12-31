---
slug: shipfast-supastarter-makerkit-hikaku
language: ja
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast・Supastarter・MakerKit を比較：どれを買うか、無料の選択肢は"
seoTitle: "ShipFast vs Supastarter vs MakerKit 比較：価格・ライセンス・技術"
description: "ShipFast、Supastarter、MakerKit を価格、ライセンス、技術スタック、ログイン、課金、チーム、ホスティングで比較。すべての事実に出典付き。どれがどんな時に向くか、無料の選択肢も。"
tldr:
  - ShipFast は買い切り 199〜299 ドル。個人が支払う Next.js の製品に向いています。
  - Supastarter（249〜1,499 ドル）と MakerKit（349 か 649 ドル）はチーム向けで、組織、ロール、席単位の課金があります。
  - 3 つとも有料でソースは非公開です。Seed は無料の MIT で、チームとメンバー単位の Stripe 課金を備え、自分のサーバーで動きます。
  - 2026 年 12 月 18 日時点で 3 つのうち 2 つが値引き中でした。買う日に価格を確かめてください。
topic: 質問
intro: "有料の SaaS ボイラープレートが 3 つ、問いは 1 つ。どれがお金に見合うのか。ShipFast、Supastarter、MakerKit をひとつの表にまとめ、すべての事実に出典と日付を付け、私が作っている無料のものも加えました。"
coverAlt: "木の棚に並ぶ大きさの違う 3 つの閉じた工具箱。それぞれに白紙の値札が下がり、隣には開いた紫の種袋と、芽を出した紫の苗。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

ShipFast、Supastarter、MakerKit の比較で決め手になるのは、誰があなたの製品にお金を払うかです。払うのが個人なら ShipFast で足ります。Next.js のボイラープレートで、買い切り 199〜299 ドル、チーム機能はありません。払うのが会社なら、組織、ロール、席単位の課金が要ります。それを備えているのが Supastarter（249〜1,499 ドル）と MakerKit（定価 349 か 649 ドル）です。3 つとも有料でソースは非公開、買うのは非公開の GitHub リポジトリへのアクセス権です。チームと課金を備えた無料の選択肢としては、Hono、Preact、Postgres で作った MIT ライセンスのスターター、Seed があります。

Seed は私が作っています。手前味噌にならないよう、ほかの 3 つについての事実にはすべて販売元のページへのリンクを付け、それぞれ「Seed よりこちらがいい場面」を書きました。ページはすべて 2026 年 12 月 18 日に確認しています。内容が変わっていたら [issue を立ててください](https://github.com/spy4x/seed/issues)。直します。

## ShipFast、Supastarter、MakerKit、Seed を一つの表で

| 項目            | [ShipFast](https://shipfa.st/)   | [Supastarter](https://supastarter.dev/pricing)       | [MakerKit](https://makerkit.dev/pricing)                   | [Seed](https://github.com/spy4x/seed)                        |
| --------------- | -------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| 価格            | 買い切り 199、249、299 ドル      | 買い切り 249（セール）、799、1,499 ドル              | 買い切り 349 か 649 ドル（表示は 226.85 か 421.85 ドル）   | 無料                                                         |
| ライセンス      | 有料。キットの転売・再配布は不可 | 有料。再配布は不可。公開リポジトリは作者の許可が必要 | 有料。オープンソース化は不可。クライアントごとにライセンス | MIT                                                          |
| フレームワーク  | Next.js                          | Next.js か TanStack Start（別売り）                  | Next.js 16、TanStack Start、React Router 8                 | API は Hono、アプリは Preact。Deno、Node.js、Bun             |
| データベース    | MongoDB か Supabase              | PostgreSQL（Prisma か Drizzle）                      | Supabase、または Drizzle か Prisma で任意の Postgres       | Postgres                                                     |
| ログイン        | Google とマジックリンク          | パスワード、パスキー、マジックリンク、OAuth、2FA     | パスワード、マジックリンク、パスキー、OAuth、MFA           | パスワード、パスキー、Google、GitHub、メールのコード、二要素 |
| 課金            | Stripe か Lemon Squeezy          | Stripe、Polar、Creem、Dodo Payments                  | Stripe、Lemon Squeezy、Paddle（定額、席単位、従量）        | Stripe、メンバー単位                                         |
| チームとロール  | 記載なし                         | 組織、ロール、席単位の課金                           | チーム、ロール、招待                                       | グループ、ロール、招待                                       |
| 言語（i18n）    | 記載なし                         | あり                                                 | あり                                                       | 9 言語、アラビア語は右から左                                 |
| ホスティング    | 無料の選択肢として Vercel に言及 | Vercel とサーバーレス、または Docker                 | キットにより Vercel、Cloudflare、Docker、VPS、Railway      | Linux サーバー 1 台、Docker Compose                          |
| ソースコード    | 非公開リポジトリ                 | 非公開リポジトリ                                     | 非公開リポジトリ。無料の Lite は公開                       | 公開リポジトリ                                               |
| GitHub のスター | 非公開リポジトリ                 | 非公開リポジトリ                                     | 非公開リポジトリ（Lite：469）                              | 33                                                           |

Lemon Squeezy は新規登録の受付を終了しており、[2027 年 3 月 31 日にサービスを終了します](https://www.lemonsqueezy.com/)。

2026 年 12 月 18 日時点の情報です。「記載なし」は販売元のページに書かれていないという意味で、追加できないという意味ではありません。ライセンスの行は [ShipFast のライセンス](https://shipfa.st/license)、[Supastarter のライセンス](https://supastarter.dev/legal/license)、[MakerKit の料金ページの FAQ](https://makerkit.dev/pricing) を要約したものです。MakerKit の課金の行は [課金のドキュメント](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) によります。トップページには Polar も載っています。スター数は GitHub の API から取りました：[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite)、[Seed](https://github.com/spy4x/seed)。

## 実際にいくらかかるのか

3 つとも価格がよく変わり、確認した日は 2 つがセール中でした。

- **ShipFast**：Starter が 199 ドル、All-in が 249 ドル、Marc Lou の講座 CodeFast 付きが 299 ドル。どれも横に取り消し線の価格（299、349、648 ドル）が並んでいます。一度払えば、いくつのプロジェクトにも使えます。
- **Supastarter**：開発者 1 人向けの Solo は 2026 年 12 月 31 日まで 349 ドルから値下げして 249 ドル。5 人までの Startup が 799 ドル、10 人までの Agency が 1,499 ドルで、ホワイトラベルとクライアント案件に使えます。支払いは一度きりで、アクセスは無期限です。
- **MakerKit**：定価は Pro（開発者 1 人）が 349 ドル、Teams（5 人まで）が 649 ドル。ただ 12 月 18 日のページには 226.85 ドルと 421.85 ドルが表示されていて、理由も期限も書かれていませんでした。別売りの Cloudflare 版は 199 ドルと 399 ドルで出ています。サブスクリプションはなく、アプリごとの料金もかかりません。

いちばん安く始められるのは ShipFast Starter、いちばん高いのは Supastarter Agency です。差は 1,300 ドル。一人で作るのか、10 人のチームで案件を回すのか、その違いがそのまま値札に出ています。

## ライセンスで何ができるのか

3 つとも、作ったものを断りなくオープンソースにはできません。ShipFast は、ボイラープレートそのものを単体の製品として転売・再配布することを禁じています。Supastarter は完成品ならいくつ売ってもかまいませんが、リポジトリを公開するには作者の許可が要ります。いちばん厳しいのは MakerKit で、有料キットのコードは公開できず、フリーランスはクライアントごとにライセンスが必要で、ソースコードの購入は返金されません。

Seed は MIT です。売っても、フォークしても、公開しても、クライアントに渡してもかまいません。ライセンスの話はこれで終わりです。

## どれを選ぶべきか

4 つのうち 1 つは自分のものだと承知のうえで、私の考えを書きます。

- 個人向けに売る、Next.js で作る、来週には公開したい：**ShipFast**。いちばん安くて小さく、それ以上のふりもしません。
- クライアントの製品を作る、または Creem や Dodo Payments で決済する：**Supastarter**。
- 会社向けに売り、Supabase を使う、またはフレームワークを選びたい：**MakerKit**。
- 会社向けに売り、ライセンス料も非公開のコードも避けて、ホスティング代を定額にしたい：**Seed**。

キットごとにもっと候補を見たい場合は、それぞれの代替を比べた記事があります：[ShipFast の代替](/ja/blog/shipfast-daitai)、[Supastarter の代替](/ja/blog/supastarter-daitai)、[MakerKit の代替](/ja/blog/makerkit-daitai)。Seed と各キットを機能ごとに比べたページはこちらです：[ShipFast](/ja/compare/shipfast)、[Supastarter](/ja/compare/supastarter)、[MakerKit](/ja/compare/makerkit)。

## 有料キットのほうがいいのはどんなときか

**ShipFast** が向いているのは、Next.js とそのエコシステムを使い、ランディングページ、決済、ブログを数日で公開し、質問できる大きなコミュニティがほしいときです。ページには 8,456 人のメイカーと 5,000 人以上の Discord とあります。4 つのうち MongoDB で動くのも ShipFast だけです。

**Supastarter** が向いているのは、Creem や Dodo Payments で入金を受けるときです。この 2 つに加えて Stripe と Polar にも対応しています。Seed は Stripe だけで、[MakerKit のドキュメント](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) に載っているのは Stripe、Lemon Squeezy、Paddle です。制作会社にも向いていて、Agency ライセンスなら開発者 10 人までクライアント案件とホワイトラベルに使えます。Vercel やサーバーレスにデプロイできるのも、Seed にはない点です。

**MakerKit** が向いているのは、権限をアプリとデータベースのポリシーの両方で確かめる Supabase 構成や、Seed にない従量課金がほしいときです。フレームワークの選択肢もいちばん多く（Next.js、TanStack Start、React Router）、Expo のモバイルアプリが付いた Cloudflare 版や、コーディングエージェント向けのルール、スキル、MCP サーバーもあります。

## Seed が劣るところは

タダより高いものはない、とまでは言いませんが、Seed にも弱点はあります。

- まだ若く、ほぼ一人で作っています。私です。GitHub のスター 33 は、ShipFast の数千人の購入者と比べればささやかです。
- 課金は Stripe だけです。Polar も Paddle も従量課金もありません。
- 自分で管理するサーバーが要ります。Vercel やサーバーレス関数では動きません。
- Hono と Preact で、Next.js ではありません。チームが Next.js に慣れているなら、表のほかの列のほうがなじむはずです。

そのかわり、ロール付きのグループ、メンバー単位の課金、パスキーと二要素認証、9 言語、管理画面、オフラインで動くアプリがすべて MIT で手に入り、サーバー 1 台の定額で動きます。判断するには触ってみるのがいちばん早いです。[app.seedsaas.com のデモ](https://app.seedsaas.com) は、初日に手に入るアプリそのものです。中にいるのは架空の人たちですが。

ちなみに、4 つのどれもお客さんは連れてきてくれません。全ページを 2 回読みましたが、どのプランにも入っていませんでした。

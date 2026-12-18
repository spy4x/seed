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
  - 2026 年 12 月 19 日時点で 3 つのうち 2 つが値引き中でした。買う日に価格を確かめてください。
topic: 質問
intro: "有料の SaaS ボイラープレートが 3 つ、問いは 1 つ。どれがお金に見合うのか。ShipFast、Supastarter、MakerKit をひとつの表にまとめ、すべての事実に出典と日付を付け、私が作っている無料のものも加えました。"
coverAlt: "木の棚に並ぶ大きさの違う 3 つの閉じた工具箱。それぞれに白紙の値札が下がり、隣には開いた紫の種袋と、芽を出した紫の苗。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

ShipFast、Supastarter、MakerKit のどれを選ぶかは、誰がお金を払うかで決まります。ShipFast（買い切り 199〜299 ドル）は個人が支払う製品向けの Next.js ボイラープレートで、チーム機能は掲載されていません。Supastarter（買い切り 249〜1,499 ドル）と MakerKit（定価で買い切り 349 か 649 ドル）はチームに売る製品向けで、組織、ロール、席単位の課金があります。3 つとも有料で非公開です。手に入るのは非公開の GitHub リポジトリへのアクセスです。チームと課金を備えた無料の選択肢は Seed で、Hono、Preact、Postgres で動く MIT ライセンスのスターターです。

Seed を作っているのは私なので、中立ではありません。だから 3 つの事実はすべて販売元自身のページにリンクし、それぞれが向いている場面の節も設けました。どのページも 2026 年 12 月 19 日に読みました。変わっていたら [issue で教えてください](https://github.com/spy4x/seed/issues)。直します。

## ShipFast、Supastarter、MakerKit、Seed を並べると

|                 | [ShipFast](https://shipfa.st/)   | [Supastarter](https://supastarter.dev/pricing)       | [MakerKit](https://makerkit.dev/pricing)                   | [Seed](https://github.com/spy4x/seed)                        |
| --------------- | -------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| 価格            | 買い切り 199、249、299 ドル      | 買い切り 249（セール）、799、1,499 ドル              | 買い切り 349 か 649 ドル（表示は 226.85 か 421.85 ドル）   | 無料                                                         |
| ライセンス      | 有料。キットの転売・再配布は不可 | 有料。再配布は不可。公開リポジトリは作者の許可が必要 | 有料。オープンソース化は不可。クライアントごとにライセンス | MIT                                                          |
| フレームワーク  | Next.js                          | Next.js か TanStack Start（別売り）                  | Next.js 16、TanStack Start、React Router 8                 | API は Hono、アプリは Preact。Deno、Node.js、Bun             |
| データベース    | MongoDB か Supabase              | PostgreSQL（Prisma か Drizzle）                      | Supabase、または Drizzle か Prisma で任意の Postgres       | Postgres                                                     |
| ログイン        | Google とマジックリンク          | パスワード、パスキー、マジックリンク、OAuth、2FA     | パスワード、マジックリンク、パスキー、OAuth、MFA           | パスワード、パスキー、Google、GitHub、メールのコード、二要素 |
| 課金            | Stripe か Lemon Squeezy          | Stripe、Polar、Creem、Dodo Payments                  | Stripe（定額、席単位、従量）。Polar の記載あり             | Stripe、メンバー単位                                         |
| チームとロール  | 記載なし                         | 組織、ロール、席単位の課金                           | チーム、ロール、招待                                       | グループ、ロール、招待                                       |
| 言語（i18n）    | 記載なし                         | あり                                                 | あり                                                       | 9 言語、アラビア語は右から左                                 |
| ホスティング    | 無料の選択肢として Vercel に言及 | Vercel とサーバーレス、または Docker                 | キットにより Vercel、Cloudflare、Docker、VPS、Railway      | Linux サーバー 1 台、Docker Compose                          |
| ソースコード    | 非公開リポジトリ                 | 非公開リポジトリ                                     | 非公開リポジトリ。無料の Lite は公開                       | 公開リポジトリ                                               |
| GitHub のスター | 非公開リポジトリ                 | 非公開リポジトリ                                     | 非公開リポジトリ（Lite：469）                              | 33                                                           |

2026 年 12 月 19 日に確認。「記載なし」は販売元のページに書かれていないという意味で、追加できないという意味ではありません。ライセンスの行は [ShipFast のライセンス](https://shipfa.st/license)、[Supastarter のライセンス](https://supastarter.dev/legal/license)、[MakerKit の料金ページの FAQ](https://makerkit.dev/pricing) の要約です。スター数は GitHub の API から取りました：[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite)、[Seed](https://github.com/spy4x/seed)。

## それぞれ実際にいくらかかるのか

3 つのページとも価格はよく動き、確認した日には 2 つがセール中でした。詳しくは次のとおりです。

- **ShipFast**：Starter が 199 ドル、All-in が 249 ドル、Marc Lou の講座 CodeFast 付きが 299 ドル。どれも横に取り消し線の価格（299、349、648 ドル）があります。一度払えばプロジェクトは無制限です。
- **Supastarter**：開発者 1 人の Solo は 2026 年 12 月 31 日まで 349 ドルではなく 249 ドル。Startup は 5 人まで 799 ドル、Agency は 10 人まで 1,499 ドルで、ホワイトラベルとクライアント案件に使えます。買い切りで、アップデートは無期限です。
- **MakerKit**：Pro（開発者 1 人）は定価 349 ドル、Teams（5 人まで）は 649 ドルですが、12 月 19 日のページは 226.85 ドルと 421.85 ドルを表示していて、理由もいつまでかも書かれていませんでした。別売りの Cloudflare 用キットは 199 ドルと 399 ドルから。サブスクリプションもアプリごとの料金もありません。

いちばん安い入口は ShipFast Starter、いちばん高いのは Supastarter Agency。差は 1,300 ドルで、コーヒーがたくさん、あるいはとても自信に満ちたロゴがひとつ買えます。

## ライセンスで何ができるのか

3 つとも、作ったものを断りなくオープンソースで公開することはできません。ShipFast のライセンスは、ボイラープレートを単体の製品として転売・再配布することを禁じています。Supastarter は最終製品をいくつ売ってもかまいませんが、公開リポジトリには作者の許可が要ります。いちばん厳しいのは MakerKit で、有料キットはコードの公開を認めない商用ライセンスです。フリーランスはクライアントごとにライセンスが必要で、ソースコードの購入は返金されません。

Seed は MIT です。売っても、フォークしても、公開しても、クライアントに渡してもかまいません。ライセンスの節はこれで終わり。それが MIT のいいところです。

## どれを選ぶべきか

自分の馬をレースに出している人間として、できるだけ公平な結論です。

- 個人に売り、Next.js を使い、今週末に公開したい：**ShipFast**。いちばん安くて小さく、それ以上のふりをしません。
- 企業に売り、決済サービスの選択肢を多くしたい：**Supastarter**。
- 企業に売り、Supabase を使う、またはフレームワークの選択肢を最大にしたい：**MakerKit**。
- 企業に売り、ライセンス料も非公開コードも避け、ホスティング代を固定にしたい：**Seed**。

1 つのキットについてもっと長い一覧が欲しければ、それぞれを代替と比べた記事があります：[ShipFast の代替](/ja/blog/shipfast-daitai)、[Supastarter の代替](/ja/blog/supastarter-daitai)、[MakerKit の代替](/ja/blog/makerkit-daitai)。Seed とそれぞれを機能ごとに比べたページもあります：[ShipFast](/ja/compare/shipfast)、[Supastarter](/ja/compare/supastarter)、[MakerKit](/ja/compare/makerkit)。

## 有料キットのほうがいいのはどんなときか

**ShipFast** が勝つのは、Next.js とそのエコシステムを使い、ランディングページと決済とブログを早く公開し、質問できる大きなコミュニティが欲しいときです。ページによると 8,456 人のメイカーがいて、Discord には 5,000 人以上がいます。Lemon Squeezy や MongoDB が必要なときも ShipFast です。

**Supastarter** が勝つのは、決済が Stripe ではないときです。Polar、Creem、Dodo Payments にも対応していますが、Seed は Stripe だけ、MakerKit のページにあるのは Stripe と Polar です。代理店にも向いています。Agency ライセンスは 10 人までの開発者で、クライアント案件とホワイトラベルに使えます。そして Vercel やサーバーレスにデプロイできますが、Seed はできません。

**MakerKit** が勝つのは、アプリとデータベースのポリシーの両方で権限をかける Supabase を使いたいとき、または Seed にない従量課金が欲しいときです。フレームワークの選択肢（Next.js、TanStack Start、React Router）がいちばん広く、Expo のモバイルアプリが付いた Cloudflare 用キットや、コーディングエージェント向けのルール、スキル、MCP サーバーもあります。

## Seed が劣るところは

Seed は無料ですが、妥協がないわけではありません。

- まだ若く、作っているのは主に 1 人、つまり私です。33 のスターは、ShipFast の数千人の購入者と比べると小さな集まりです。
- 課金は Stripe だけ。Lemon Squeezy も Polar も Paddle もなく、従量制のプランもありません。
- 自分で管理するサーバーが必要です。Vercel もサーバーレス関数も使えません。
- Next.js ではなく Hono と Preact です。チームが Next.js に慣れているなら、表のほかの列のほうがなじみがあるはずです。

その代わりに、ロール付きのグループ、メンバー単位の課金、パスキーと二要素認証、9 つの言語、管理画面、オフラインで動くアプリが、すべて MIT で、月額固定のサーバー 1 台で手に入ります。判断するいちばんの近道は触ってみることです。[app.seedsaas.com のデモ](https://app.seedsaas.com)は、初日に手に入るアプリそのもので、架空の人たちが入っています。

4 つのどれも、お客さんは見つけてくれません。全部のページを 2 回確認しましたが、どこにも入っていませんでした。

---
slug: makerkit-daitai
language: ja
translationOf: makerkit-alternatives
title: "Makerkit の代替は？ 無料の SaaS ボイラープレートと、お金を払うべき場面"
seoTitle: "Makerkit の代替：無料・オープンソースの SaaS ボイラープレート"
description: Makerkit は 349 ドルから。無料の Lite には課金もチームもありません。両方を備えた無料の代替と、Makerkit にお金を払う価値がある場面を紹介します。
tldr:
  - Makerkit は開発者 1 人なら 349 ドル、チームなら 649 ドル。買い切りで、返金はありません。
  - 無料の Lite には課金、チーム、管理画面がありません。
  - Seed には三つともあります。MIT ライセンスで無料、自分のサーバーで動きます。
  - Supabase、Next.js、React Router、React Native アプリが必要なら、Makerkit を買いましょう。
topic: 質問
intro: "無料の Makerkit は、チーム向けプロダクトが始まるところで終わります。課金、チームアカウント、管理画面は有料版の中です。無料で使えるものと、私ならお金を払う場面を紹介します。"
relatedFeature: deploy
coverAlt: "トレイいっぱいに道具が入った、開いた大きな紫色の工具箱。隣には南京錠の掛かった小さな灰色の工具箱。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

Makerkit にいちばん近い無料の代替は Seed です。Makerkit 自身の無料キット Lite にない、チーム、課金、管理画面がそろっています。Seed を作っているのは私なので、その分は割り引いて読んでください。

無料で Next.js を使いたいなら Next.js SaaS Starter を、お金を払ってもよいなら Makerkit と Supastarter を比べてみてください。Makerkit は 349 ドルからの買い切りです。

## Makerkit には何があり、Lite には何がないのか

有料の [Makerkit](https://makerkit.dev/) は、チームに売るプロダクトの土台として完成しています。ログイン、ロールと招待が付いたチームアカウント、Stripe の課金がそろい、スーパー管理者はユーザーを利用停止にしたり、そのユーザーとしてログインしたりできます。ブログ、ドキュメント、多言語対応も付きます。

最初に選ぶのはデータベースまわりで、Supabase、Drizzle、Prisma の三つです。フレームワークは Next.js か TanStack Start、Supabase 版なら React Router も選べます。新しい [Cloudflare 向けキット](https://makerkit.dev/cloudflare)は別売りで、React Native アプリが入っています。

[料金ページ](https://makerkit.dev/pricing)のライセンスは二つ。どちらも一度払えばアップデートがずっと届きます。Pro は開発者 1 人、Teams は 5 人までです。

払う前に[ライセンス](https://makerkit.dev/license)を読んでください。私なら引っかかっていたのは、この三点です。

- 受託開発には Teams ライセンスが必要で、コードを受け取るクライアントにもそれぞれライセンスが要ります。
- 有料キットで作ったプロダクトは、オープンソースとして公開できません。
- 返金はありません。

[Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) は無料で、ライセンスは MIT です。1 円も使わずにコードを読めます。中身は Next.js、Supabase、ログイン、プロフィールページ、多言語対応、マーケティングページです。

README には、有料版にしかないものも書いてあります。課金、チームアカウント、メール、ブログ、スーパー管理画面です。チームに売るつもりなら、この一覧がそのまま最初の数週間の仕事になります。

## Makerkit と代替候補の比較表

| スターター                                                                | 価格                           | ライセンス                   | 技術                                  | チームと課金                     | ホスティング                              |
| ------------------------------------------------------------------------- | ------------------------------ | ---------------------------- | ------------------------------------- | -------------------------------- | ----------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | 349 か 649 ドル、買い切り      | 有料、オープンソース化は不可 | Next.js、React Router、TanStack Start | あり。定額、シート単位、従量     | Vercel を推奨。Cloudflare、Docker、VPS も |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | 無料                           | MIT                          | Next.js、Supabase                     | なし                             | 未確認                                    |
| [Seed](https://github.com/spy4x/seed)                                     | 無料                           | MIT                          | Hono、Preact、Postgres                | あり。メンバー単位               | 自分のサーバー、Docker Compose            |
| [Supastarter](https://supastarter.dev/pricing)                            | 349、799、1,499 ドル、買い切り | [有料、再配布は不可][sl]     | Next.js か TanStack Start             | あり。シート単位                 | Vercel、Docker、Coolify など              |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | 無料                           | MIT                          | Next.js、Drizzle、Postgres            | Owner と Member、Stripe Checkout | Vercel                                    |

ここでリンクしたページは、2026 年 12 月 28 日にすべて読みました。価格は割引前の定価です。Makerkit のホスティング欄は、同社の[本番公開チェックリスト](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist)によります。古くなっている箇所を見つけたら、[issue を立てて](https://github.com/spy4x/seed/issues)ください。直します。

[全体の比較表](/ja/compare)では、さらに多くのスターターを機能ごとに並べています。

## 日本語のプロダクトを作るなら

Seed は最初から日本語で動きます。アプリ、管理画面、サイト、メールのすべてです。Makerkit も多言語対応ですが、日本語訳が入っているかは買う前に確かめてください。

Seed の決済は Stripe だけで、日本は [Stripe の対応国](https://stripe.com/global)に入っています。

## Makerkit Lite に足りないものを備えた無料の代替は？

Seed です。登録すると一人ひとりにグループができ、メールでほかの人を招待できます。ロールは閲覧者からオーナーまであります。Stripe の課金はメンバー単位なので、請求額はグループの人数に合わせて動きます。無料プランで招待した人は閲覧者にしかなれず、ほかのロールは有料プランからです。

管理アプリには専用のアドレスがあります。そこで人を探し、返金し、その操作をチームの誰がしたのかを監査ログで確かめられます。

Seed の機能のうち二つは、Makerkit のトップページに見当たりませんでした。一つは、アプリがオフラインでも開き、変更をあとで送ること。もう一つは、サーバー監視とバックアップが Compose ファイルに入っていることです。ただしバックアップは、[バケットとそのキーを設定する](https://github.com/spy4x/seed/blob/main/docs/backups.md)までオフのままです。最初のお客さんが来る前に設定してください。

MIT ライセンスなら、上のような規約を読む手間もかかりません。プロダクトをオープンソースにしても、10 社のために 10 個作っても、二つ目のライセンスを買う人はいません。

弱いところも書いておきます。Seed はまだ若く、保守しているのは私一人です。[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) と [iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) のアプリは Web アプリを表示するもので、デスクトップアプリは[まだありません](https://github.com/spy4x/seed/issues/203)。

Next.js SaaS Starter はもっと小さな選択肢です。Owner と Member のチーム、Stripe Checkout、Customer Portal があります。ログインはメールアドレスとパスワードで、README に管理画面は出てきません。私が見た時点で最後のコミットは 1 年前でした。パッケージの更新は自分でやるつもりでいてください。

## ホスティング代は別にいくらかかる？

Makerkit のチェックリストは Vercel を勧めていて、主力キットは Supabase の上で動きます。どちらにも無料プランがありますが、ここでは Pro プランで比べます。Vercel は開発者の人数分かかります。Seed は借りたサーバー 1 台で動きます。サーバーとチームの人数を選んでください。

<HostingCost server="cx23" developers={1} />

開発者 1 人なら、いちばん小さいサーバーの Seed は月 12.48 ユーロ、Vercel Pro と Supabase Pro の組み合わせは 45 ドルです。サーバーの価格は 2026 年 11 月 3 日時点の Hetzner のものです。

高いほうの組み合わせは、更新もバックアップも自動でやってくれます。自分のサーバーでは誰かが更新を当てなければならず、その誰かはあなたです。

Seed をサーバーに載せる手順は[デプロイガイド](/ja/docs/deploy)にあります。Makerkit も自分のサーバーで動きますが、チェックリストによれば設定は増えます。

## Makerkit にお金を払う価値があるのは

私なら、次の場合に払います。

- Supabase を使いたい。Makerkit の主力キットは Supabase を中心に作られています。Seed は Postgres もログインも自前です。
- Next.js か React Router を使いたい。Seed は公開サイトまで全部 Preact です。
- 従量課金をしたい、または Polar で決済したい。Seed はメンバー単位で、Stripe だけです。
- サポート担当が管理画面からユーザーとしてログインする必要がある。Seed の API は閲覧専用でアカウントを開けますが、管理アプリにそのボタンはまだありません。
- React Native のアプリが欲しい。Seed のスマホアプリは Web アプリを表示します。
- コーディングエージェントに、MCP サーバー経由でキットを学ばせたい。Seed が渡すのは[文章の手引きとスキル](/ja/docs/ai-agents)です。Seed にも MCP サーバーはありますが、そちらは AI アシスタントが稼働中のプロダクトを使うためのものです。
- 長く続いているキットがいい。Makerkit は 2022 年からフルタイムで保守していると書いています。

## 決める前に Seed を試すには

[ライブデモ](https://app.seedsaas.com)を開くと、ワンクリックでサンプルデータ入りのゲストアカウントができます。お客さんが初日にすることをやってみてください。チームを作り、ノートを書き、課金画面を開きます。誰かを招待するにはメールアドレスのあるアカウントが必要で、ゲストにはできません。デモは毎晩消えるので、何を壊しても私は困りません。コードは[リポジトリ](https://github.com/spy4x/seed)にあります。

そのあと Makerkit Lite を clone して、1 時間ほど触ってみてください。どちらも合わなければ、[Supastarter の代替](/ja/blog/supastarter-daitai)にほかの候補があります。

[sl]: https://supastarter.dev/legal/license

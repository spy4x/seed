---
slug: saas-pegasus-daitai
language: ja
translationOf: saas-pegasus-alternatives
title: "SaaS Pegasus の代替：Python と TypeScript の無料 SaaS ボイラープレート"
seoTitle: "SaaS Pegasus の代替になる無料 SaaS ボイラープレート"
description: "SaaS Pegasus は 449 ドルか 649 ドル。無料の代替として Cookiecutter Django と Seed を、日本語対応と Stripe の観点も含めて比べました。2026年11月3日時点の情報です。"
tldr:
  - SaaS Pegasus は有料の Django ボイラープレートで、1 プロジェクト 449 ドル、無制限 649 ドルです。
  - 無料のまま Python を使うなら Cookiecutter Django ですが、チームと課金は自作になります。
  - Seed は無料（MIT）で、チーム、Stripe 課金、管理画面、日本語 UI まで揃っています。言語は TypeScript です。
  - Pegasus の翻訳は仕組みがあるものの、公式ドキュメントによると UI の文言はまだ全部が翻訳対象になっていません。
topic: 質問
intro: "SaaS Pegasus は良い Django スターターで、価格は 449 ドルから。お金をかけたくないなら、Python と TypeScript の無料の選択肢と、それぞれに欠けているものをまとめました。"
coverAlt: "片側に値札が空白の鍵付き宝箱、もう片側に開いた種袋が二つ載った天秤。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-03T09:00:00Z
newsletter: false
---

SaaS Pegasus の無料の代替は、Python を使い続けたいかどうかで決まります。続けるなら Cookiecutter Django です。会員登録、Celery、Docker が付いた無料の Django の土台で、チームと課金は自分で書きます。

TypeScript でよければ Seed を見てください。ロール付きのチーム、Stripe によるメンバー単位の課金、独立した管理画面が最初から入っていて、無料・MIT ライセンスです。作っているのは私なので、そのつもりで読んでください。

Pegasus 本体は買い切りで、449 ドルからです。

## SaaS Pegasus には何が入っているか

[SaaS Pegasus](https://www.saaspegasus.com/) は、サイト上で機能を選んで生成し、ダウンロードして使う Django のボイラープレートです。[リリースノート](https://docs.saaspegasus.com/release-notes/)によると Django 6.0 と Python 3.14 に対応しています。更新は頻繁で、2026年10月にはバージョン 2026.10.2 が出ました。

[トップページ](https://www.saaspegasus.com/)には、招待とロール付きのチーム、二要素認証、ソーシャルログインが並びます。Stripe のサブスクリプションは席数課金と従量課金に対応し、ジョブは Celery が動かします。Django admin からはユーザーとしてログインでき、CMS は Wagtail です。

ほかに REST API、WebSocket、AI チャットとエージェントのサンプルもあります。フロントエンドは HTMX か React と Tailwind です。

[料金ページ](https://www.saaspegasus.com/pricing/)のプランは三つです。

- Open Source は無料です。アカウント機能と開発ツールが付いた Django の土台で、チーム、Stripe 課金、サポートはありません。
- Professional は買い切り 449 ドルで、1 プロジェクトと追加 1 年分のアップデートが付きます。
- Unlimited は買い切り 649 ドルで、プロジェクト数に制限がありません。

[ライセンス](https://www.saaspegasus.com/license/)はクローズドな商用製品を認めています。ソースコードの公開や配布には作者の同意が必要です。

## 日本語で出すなら：翻訳の対応状況

日本のユーザー向けに出すなら、まず画面とメールが日本語になっているかを確かめましょう。Pegasus は Django の翻訳の仕組みを備えていますが、[公式ドキュメント](https://docs.saaspegasus.com/internationalization/)自身が「ユーザー向けの文言はまだすべてが翻訳対象になっていない」と書いています。日本語の訳文は自分で用意することになります。

Seed は SPA、管理画面、公開サイト、メールが最初から日本語を含む九つの言語に翻訳済みです。英語の文言を変えると、各言語の訳文が古くなったことをチェックが検出します。

決済は Pegasus も Seed も Stripe だけです。Stripe は[日本の事業者に対応](https://stripe.com/global)しており、[コンビニ決済](https://docs.stripe.com/payments/konbini)もあります。

## Pegasus、Cookiecutter Django、Seed の比較

| 機能             | SaaS Pegasus                                          | Cookiecutter Django    | Seed                                   |
| ---------------- | ----------------------------------------------------- | ---------------------- | -------------------------------------- |
| 価格             | 449 ドルか 649 ドル（買い切り）                       | 無料                   | 無料                                   |
| ライセンス       | 有料、コードの公開は不可                              | BSD-3-Clause           | MIT                                    |
| 言語             | Python、Django                                        | Python、Django         | TypeScript（Deno、Node、Bun で動作）   |
| ロール付きチーム | あり                                                  | 記載なし               | あり（閲覧者からオーナーまで）         |
| 課金             | Stripe（席数・従量）                                  | 記載なし               | Stripe（メンバー単位、14 日間の試用）  |
| パスキー         | ドキュメントに記載なし                                | 記載なし               | あり                                   |
| 日本語 UI        | 仕組みはあるが文言は一部のみ対象                      | 記載なし               | 翻訳済み                               |
| 管理画面         | Django admin                                          | Django admin           | 専用ドメインの管理アプリ、監査ログ付き |
| オフライン       | 記載なし                                              | 記載なし               | あり（変更は再接続まで保持）           |
| ホスティング     | Render、Fly、Heroku など、または Kamal で自前サーバー | Docker Compose、Heroku | 自前サーバーで Docker Compose          |

出典：[Pegasus トップページ](https://www.saaspegasus.com/)、[デプロイのドキュメント](https://docs.saaspegasus.com/deployment/overview/)、[Cookiecutter Django の README](https://github.com/cookiecutter/cookiecutter-django)、[Seed の README](https://github.com/spy4x/seed)。

「ドキュメントに記載なし」は、[Pegasus のドキュメント全体](https://docs.saaspegasus.com/llms-full.txt)を「passkey」と「WebAuthn」で検索して見つからなかったという意味です。「記載なし」は製品ページに書かれていないという意味です。

ほかの製品についての事実は、すべて 2026年11月3日に確認しました。古くなった情報があれば [issue で教えてください](https://github.com/spy4x/seed/issues)。直します。

## 無料のまま Python で始められるか

できます。[Cookiecutter Django](https://github.com/cookiecutter/cookiecutter-django) は BSD ライセンスで、Django 6.0 と Python 3.14 のプロジェクトを生成します。django-allauth による会員登録、Celery、Postgres、Docker Compose が入っていて、テストカバレッジは最初から 100% です。

スターは 1 万を超え、確認したときの最新コミットは前日のものでした。

SaaS の部分は自分で作ります。チーム、ロール、招待、課金です。Pegasus の代金はほとんどがそこに払うものなので、数週間を見込むか、449 ドルを払うかになります。

## Seed が向いているのは

TypeScript で問題なく、SaaS の部分ができあがったものを無料で欲しい場合です。Seed は、私が受託の MVP ごとに書き直していた土台です。

- パスワード、パスキー、Google、GitHub、メールのコードでのログイン、ゲストアカウント、認証アプリによる二要素認証
- 招待とロール付きのグループ（最初のグループは登録時に作成）
- 無料プラン、14 日間の試用、支払い失敗後の猶予期間を備えたメンバー単位の課金
- 専用ドメインの管理画面と、すべての操作を記録する監査ログ
- WebSocket によるリアルタイム更新と、オフラインでも開けるアプリ
- 同じ Compose ファイルに入ったバックアップと監視

Hono、Preact、Postgres で作られていて、借りたサーバーに Docker Compose でデプロイします。サーバーは Deno、Node、Bun のどれでも起動し、env ファイルの 1 行で選べます（[ランタイムについて](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)）。

ただし Seed はまだ若く、メンテナーは私 1 人です。従量課金と、Wagtail のようなページ CMS はありません。オペレーターはユーザーのアプリを開いて同じ画面を見られますが、閲覧専用です。

[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) と [iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) のアプリはあり、公開中の Web アプリを包んだものです。デスクトップアプリは[まだありません](https://github.com/spy4x/seed/issues/203)。

ShipFast、Supastarter、Makerkit などの JavaScript 製スターターとの比較は[比較ページ](/ja/compare)にあります。

## SaaS Pegasus のままがよいのは

チームが Python を書いているなら、Pegasus のままにしましょう。新しい言語を覚えるコストは 449 ドルよりずっと高くつきます。

AI 機能を最初から使いたい場合も同じです。Pegasus には LLM チャット、エージェント、ツール呼び出しがありますが、Seed にはどれも組み込まれていません。

三つ目の理由はサポートです。Pegasus にはコミュニティがあり、Unlimited プランには優先サポートも付きます。Seed にあるのは GitHub の issue と私です。

## 決める前に Seed を試すには

[デモ](https://app.seedsaas.com)を開けば、ワンクリックでサンプルデータ入りのゲストアカウントに入れます。2 分あればチームを作り、誰かを招待し、課金画面まで開けます。

合いそうなら[リポジトリ](https://github.com/spy4x/seed)をクローンしてください。合わなければ Pegasus を買いましょう。7 日以内なら返金してもらえます。

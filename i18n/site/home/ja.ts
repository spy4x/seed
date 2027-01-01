import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "ライブデモを試す",
  "CtaBand.title": "1分で動くところを見てみましょう",
  "CtaBand.signInTitle": "すでにアカウントをお持ちですか？",
  "CtaBand.invitation": "アカウントの作成には招待が必要です。",
  "CtaBand.lead": "実際に触って、自分に合うか確かめてみてください。",
  "CtaBand.seedLead":
    "デモは、初日から手に入るアプリそのものです。登録なしで開けて、ゲストアカウントには最初からサンプルデータが入っています。",
  "CtaBand.signUp": "アカウントを作成",
  "Architecture.webApp": "Webアプリ",
  "Architecture.website": "Webサイト",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "ワーカー",
  "Architecture.mail": "メール、プッシュ",
  "Architecture.webAppNote": "ブラウザで動くPreact",
  "Architecture.websiteNote": "サーバーで動くPreact",
  "Architecture.apiNote": "Deno・Node・Bun",
  "Architecture.postgresNote": "すべての変更",
  "Architecture.workerNote": "時間のかかる処理",
  "Architecture.mailNote": "とクリーンアップ",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "イベントも同じトランザクションで",
  "Architecture.caption": "すべて1台のサーバー上で、Traefikの背後にValkeyとGrafanaとともに稼働",
  "Architecture.captionTop": "すべて1台のサーバー上で、Traefikの背後に",
  "Architecture.captionBottom": "ValkeyとGrafanaとともに稼働",
  "Architecture.label":
    "Seedの構成：WebアプリとWebサイトがAPIを呼び出し、APIはすべての変更とそのイベントをPostgresに書き込み、ワーカーがそのイベントからメールとプッシュ通知を送ります。すべてが1台のサーバーで動きます。",
  "Home.title": "Seed：Web標準で作られた無料のSaaSスターター",
  "Home.description":
    "Seedは無料でMITライセンスのSaaSスターターです。新規登録、グループ、決済、管理画面、オフラインでも使えるアプリがそろっています。PursekinとIssuemillもSeedで作られています。",
  "HomeStatus.signIn":
    "新規登録、ログイン、メールアドレス確認、パスワード再設定、GoogleとGitHubでのログイン、パスキー、メールのログインコード、認証アプリとリカバリーコードを使った2段階認証",
  "HomeStatus.guests":
    "ゲストアカウント：ワンクリックでアプリを試せて、ログイン方法を追加すればアカウントをそのまま使い続けられます",
  "HomeStatus.groups": "メンバー、ロール、招待、オーナー権限の譲渡に対応したグループ",
  "HomeStatus.export":
    "グループのファイルへのエクスポート、新しいグループとしてのインポート、CSVからのメモのインポート",
  "HomeStatus.attachments": "メモへの画像やPDFの添付（各プランの保存容量の上限まで）",
  "HomeStatus.billing": "Stripeによるメンバー単位の課金と無料トライアル",
  "HomeStatus.account":
    "プロフィール写真、ログイン中のデバイス一覧、自分のデータのダウンロード、7日間取り消せるアカウント削除",
  "HomeStatus.tokens": "個人用APIトークンと、ClaudeやGeminiなどのAIアシスタントの接続",
  "HomeStatus.realtime": "リアルタイム更新、オフラインアプリ、Webプッシュ",
  "HomeStatus.digest": "グループの変更をまとめた週次ダイジェストメール。本人がオンにするまでオフ",
  "HomeStatus.telegram": "Telegramボット：チャットへの通知と、1ファイルで書ける独自コマンド",
  "HomeStatus.admin": "管理画面",
  "HomeStatus.website": "アウトボックスワーカー、ニュースレター、このWebサイト",
  "HomeStatus.languages": "アプリ、管理画面、このWebサイトが9言語に対応：{languages}",
  "HomeStatus.notBuiltAndroid": "Playストアで配信するAndroidアプリ",
  "HomeStatus.notBuiltDesktop": "Windows、macOS、Linux向けのデスクトップアプリ",
  "Testimonials.eyebrow": "利用者の声",
  "Testimonials.title": "Seedを試した人たちの感想",
  "Testimonials.lead":
    "Seedのアプリから送られたフィードバックの中から選び、書いた人の許可を得て全文を掲載しています。",
  "Testimonials.pictureAlt": "感想を寄せた人のプロフィール写真",
  "HomeFaq.tryQuestion": "アカウントなしで試せますか？",
  "HomeFaq.tryAnswer":
    "はい。「ライブデモを試す」を押すと、サンプルデータ入りのゲストアカウントでアプリが開きます。メールアドレスもパスワードも不要です。ログイン方法を追加することもできますが、デモのデータは毎日消去されます。Seed自体にはアカウントが一切不要で、GitHubからクローンするだけです。",
  "HomeFaq.fastQuestion": "Seedのアプリが速く感じるのはなぜですか？",
  "HomeFaq.fastAnswer":
    "アプリを開いた後は、一度見た内容を表示するのにサーバーを待たないからです。アプリは各リストのコピーをデバイスに保存し、そこから画面をすぐに描画して、サーバーの応答が届いたら置き換えます。メモ一覧の検索と絞り込みはデバイス上で動きます。アプリを開くときはまずサーバーでログイン状態を確認し、初回の訪問ではデータをダウンロードし、変更の保存はサーバーを待ちます。",
  "HomeFaq.freeQuestion": "Seedは本当に無料ですか？",
  "HomeFaq.freeAnswer":
    "はい。MITライセンスなので、商用・非商用を問わずいくつのプロダクトにも使えますし、フォークの公開も自由で、アカウントも不要です。かかる費用は、借りるサーバー1台分と、Stripeやメール配信サービスなど自分で有効にしたサービスの料金だけです。",
  "HomeFaq.stackQuestion": "なぜNext.jsではなくHonoとPreactなのですか？",
  "HomeFaq.stackAnswer":
    "Web標準（<code>fetch</code>、<code>Request</code>、Web Crypto、ESモジュール）の上で動き、起動が速く、依存関係も少ないため、更新するものも壊れるものも少なくて済みます。Next.jsのエコシステムで開発しているなら、Next.jsのスターターのほうが合っているでしょう。おすすめは<compare>比較ページ</compare>で紹介しています。",
  "HomeFaq.clientQuestion": "受託開発に使えますか？",
  "HomeFaq.clientAnswer":
    "はい。MITライセンスで認められていますし、私自身もそうして使っています。クライアント側で別途ライセンスを用意する必要はありません。",
  "HomeFaq.productionQuestion": "本番環境で使えますか？",
  "HomeFaq.productionAnswer":
    "はい。私自身の2つのプロダクト、PursekinとIssuemillをSeedで動かしています。すべての変更は、取り込む前と後にテストしています。まだできていない部分もいくつかあります：<status>一覧を見る</status>。",
  "HomeFaq.buildQuestion": "開発者ではありません。代わりに作ってもらえますか？",
  "HomeFaq.buildAnswer":
    "はい。Seedを使ったプロダクト開発を{price}からお引き受けします。すべてあなたの名義です。<link>含まれる内容を見る</link>。",
  "HomeHero.title": "最初の機能を作る前に必要なものは、すべてそろっています",
  "HomeHero.lead":
    "Seedは、実際のプロダクトが動いている無料のSaaSスターターです。新規登録、決済、グループ、管理画面はもう動くので、作るのはあなたのプロダクトならではの部分だけです。",
  "HomeHero.founders":
    "開発者でなくても大丈夫です。創業者の方のために、私がSeedでプロダクトを作ります。<link>内容と料金を見る</link>。",
  "HomeHero.stack": "MITライセンス・Deno、Node、Bunに対応・Docker Composeでサーバー1台",
  "HomeHero.github": "GitHubで見る",
  "HomeHero.demoTitle": "1分でわかるSeed：git cloneから管理画面まで",
  "HomeHero.demoCaption":
    "字幕と音楽付きの1分デモ：クローンして起動し、メモを書き、管理画面を開きます。",
  "HomeHero.aiPrompt":
    "https://github.com/spy4x/seedから新しいプロダクト「Acme」を作成して、ローカルで動かして",
  "HomeFeatures.eyebrow": "含まれるもの",
  "HomeFeatures.title": "すでに動いているもの",
  "HomeFeatures.lead":
    "以下の各機能はすでに動作し、CIでテストされています。GoogleとGitHubでのログイン、Stripe課金には自分のキーが必要なため、デモではオフになっています。",
  "HomeFeatures.signInTitle": "新規登録とログイン",
  "HomeFeatures.signInLink": "ログインのしくみ",
  "HomeFeatures.signInAlt":
    "プロフィールのセキュリティページ。パスワード、「パスキーを追加」ボタン、オンになった2段階認証、ログイン中のデバイス一覧の上部が見えます。",
  "HomeFeatures.signInText":
    "メールアドレス、Google、GitHub、パスキーでログインできます。認証アプリを設定したり、リカバリーコードを保存したり、どのデバイスでもログアウトさせたりできます。",
  "HomeFeatures.billingTitle": "決済",
  "HomeFeatures.billingLink": "課金のしくみ",
  "HomeFeatures.billingText":
    "各グループは、Stripeを通じてメンバーの人数分を支払います。無料プランと無料トライアルがあり、カード決済が失敗したときは猶予期間もあります。オーナーは人を招待する前に、新しい料金を確認できます。",
  "HomeFeatures.realtimeTitle": "すぐに反映、オフラインでも",
  "HomeFeatures.realtimeLink": "リアルタイムとオフラインのしくみ",
  "HomeFeatures.realtimeText":
    "変更は、開いているすべての画面にすぐ表示されます。アプリはスマートフォンやパソコンにインストールでき、インターネットがなくても開けて、接続が戻ると変更を送ります。",
  "HomeFeatures.groupsTitle": "ロール付きのグループ",
  "HomeFeatures.groupsLink": "グループのしくみ",
  "HomeFeatures.groupsText":
    "どのアカウントも、グループ1つから始まります。人を招待して、閲覧者からオーナーまでのロールを一人ひとりに割り当てられます。削除したグループも30日以内なら復元できます。",
  "HomeFeatures.adminTitle": "管理画面",
  "HomeFeatures.adminLink": "管理画面のツアーを見る",
  "HomeFeatures.adminText":
    "どのユーザーでも探し出して、そのアカウントで何があったかを確認し、返金やブロックができます。リスクのある操作は実行前に確認を求め、すべての操作が記録されます。",
  "HomeFeatures.websiteTitle": "公開用Webサイト",
  "HomeFeatures.websiteLink": "Webサイトに含まれるもの",
  "HomeFeatures.websiteText":
    "このサイトがその例です。トップページ、料金ページ、法務ページ、コメントを自分で承認してから公開できるブログ、ニュースレターを9言語でそろえています。",
  "HomeFeatures.all": "すべての機能（スクリーンショットと対応状況付き）",
  "HomeServer.text":
    "Docker ComposeがAPI、ワーカー、Webアプリ、Postgres、Valkey、そして証明書を自動で取得するTraefikを起動します。メトリクスとログはVictoriaMetricsとVictoriaLogsに送られ、Grafanaで見られます。バックアップ用のコンテナが毎日データベースの暗号化コピーを保存します。リクエストごとの課金はないので、アクセスが急増しても追加費用はかかりません。",
  "HomeServer.skip":
    "サーバーレス関数やVercelを使いたいなら、Seedは向いていません。自分で管理するサーバー向けに作られています。",
  "HomeQuickStart.agent": "AIエージェントに頼むこともできます：<prompt></prompt>。",
  "HomeQuickStart.terminal": "ターミナル",
  "HomeQuickStart.guide": "手順ガイドを読む",
  "HomeStatus.eyebrow": "正直な現状",
  "HomeStatus.title": "今どこまでできているか",
  "HomeStatus.lead":
    "Seedは私1人で作っていて、私自身の2つのプロダクトもSeedで動いています。動いているもの（すべてCIでテスト済み）と、まだできていないものはこちらです。",
  "HomeStatus.works": "現在使えるもの",
  "HomeStatus.notBuilt": "まだないもの",
  "HomeStatus.follow": "GitHubで進捗を追う",
  "HomeWho.eyebrow": "Seedを作っている人",
  "HomeWho.title": "実際の受託開発のために、エンジニア1人が作っています",
  "HomeWho.text":
    "Anton Shubinです。シニアフルスタックエンジニア兼テックリードとして、2013年からシンガポールの自分の会社NeatSoftを通じてフリーランスで活動しています。Seedは、クライアントのために何度も作り直してきた土台を1か所にまとめたものです。自分のプロダクトもSeedで動かしているので、何かが壊れれば私が直します。",
  "HomeWho.build": "プロダクト開発を私に依頼する",
  "HomeWho.about": "自己紹介",
  "HomeWho.upwork": "Upworkのプロフィール",
  "HomeWho.issues": "GitHubのissue",
  "HomeFaq.eyebrow": "よくある質問",
  "HomeFaq.title": "始める前に",
  "Hire.weeks": {
    "other": "{count}週間",
  },
  "Hire.seedFree": "私に依頼してもしなくても、Seedは無料のまま、MITライセンスのままです。",
  "BuiltOnSeed.eyebrow": "Seedで作ったプロダクト",
  "BuiltOnSeed.title": "私自身のプロダクトも2つ、Seedで作っています",
  "BuiltOnSeed.pursekin":
    "個人や家族のための家計管理アプリで、複数の通貨を自由に組み合わせて使えます。デモはアカウントなしで開け、登録はどなたでもできます。",
  "BuiltOnSeed.pursekinDemo": "Pursekinのデモを開く",
  "BuiltOnSeed.issuemill":
    "GitHubのissueをもとに私のAIコーディングエージェントを動かし、すべての変更を取り込む前にレビューします。私は毎日使っていますが、新しいユーザーはまだ受け付けていません。",
  "BuiltOnSeed.issuemillLink": "Issuemillについて",
  "BuiltOnSeed.status": "今動いているもの、まだできていないもの",
  "BuiltOnSeed.all": "Seedで作ったプロダクトをすべて見る",
  "BuiltWith.title": "Seedで作ったプロダクト：実際に動いているサービス",
  "BuiltWith.description":
    "私自身のプロダクトであるPursekinとIssuemillは、無料のSaaSスターターSeedで作られています。Seedが何を提供し、それぞれが何を加えたかを紹介します。",
  "BuiltWith.crumb": "Seedで作ったプロダクト",
  "BuiltWith.heading": "Seedで作ったプロダクト",
  "BuiltWith.lead":
    "ここにあるプロダクトはどちらも私のものです。Seedの上に作っているので、足りないところに気づいたら、まずSeedで直します。それぞれがSeedから何を受け取り、何を加えたかを紹介します。",
  "BuiltWith.gave": "Seedが提供したもの",
  "BuiltWith.added": "独自に加えたもの",
  "BuiltWith.visit": "<name>{site}</name>を見る",
  "BuiltWith.demo": "デモを開く",
  "BuiltWith.code": "GitHubでソースを見る",
  "BuiltWith.end": "自分のプロダクトを作りませんか？<link>Seedでプロダクトを始める</link>",
  "BuiltWith.pursekin":
    "個人や家族のための家計管理アプリで、複数の通貨を自由に組み合わせて使えます。",
  "BuiltWith.pursekinStatus":
    "デモはアカウントなしで開けます。有料のクラウド版には、どなたでも登録できます。",
  "BuiltWith.pursekinGave":
    "ログイン、ロール付きのグループとしての世帯、すべての端末でのリアルタイム同期、オフラインアプリ、9言語対応、管理画面、1台のサーバーへのデプロイ。",
  "BuiltWith.pursekinAdded":
    "どの通貨でも使えて合計をまとめて見られる口座、予算、振替、定期的な支払い、スプレッドシートへの書き出し、Telegramボット。",
  "BuiltWith.pursekinAlt":
    "サンプル世帯の過去30日間を表示したPursekinの概要画面：収入€3,800.00、支出€1,534.20、残り€2,265.80。",
  "BuiltWith.issuemill":
    "GitHubのissueをもとに私のAIコーディングエージェントを動かし、すべての変更を取り込む前にレビューします。",
  "BuiltWith.issuemillStatus":
    "私は毎日使っています。新しいユーザーはまだ受け付けておらず、コードは非公開です。",
  "BuiltWith.issuemillGave": "ログイン、管理画面、9言語のWebサイト、1台のサーバーへのデプロイ。",
  "BuiltWith.issuemillAdded":
    "issueの取得、エージェントの実行、マージ前のレビュー、すべての実行を一覧できるダッシュボード。",
  "TwoPaths.title": "始め方は2つ",
  "TwoPaths.selfTitle": "自分で作る",
  "TwoPaths.selfText": "MITライセンスで無料。すべての機能が使えます。",
  "TwoPaths.tests": {
    "other": "テストファイル{count}個、すべてCIで実行",
  },
  "TwoPaths.hireTitle": "私に開発を任せる",
  "TwoPaths.hirePrice":
    "Seedで作るあなたのプロダクト、{price}から。最初のバージョンは{weeks}から。",
  "TwoPaths.hireOwned": "コード、アカウント、サーバーは初日からあなたの名義",
  "TwoPaths.hireRefund": "最初の5日間でうまくいかなければ返金",
  "TwoPaths.hireFixes": "30日間はバグを無料で修正",
  "TwoPaths.hireAction": "含まれる内容を見る",
  "FeatureTierSettled.eyebrow": "面倒な部分は解決済み",
  "FeatureTierSettled.title": "グループと課金が最初から組み込まれたSaaSスターター",
  "FeatureTierSettled.lead":
    "アカウント、グループ、お金。どのプロダクトでも最初の機能より前に必要で、しかも一番間違えやすい部分です。",
  "FeatureTierSettled.status":
    "CIでテスト済み。GoogleとGitHubでのログイン、Stripeには自分のキーが必要なため、デモではオフになっています。",
  "FeatureTierReady.eyebrow": "必要になったときに、すぐ使える",
  "FeatureTierReady.title": "リアルタイム、オフライン、バックグラウンド処理",
  "FeatureTierReady.lead":
    "難しいがゆえに多くのスターターが省いている部分です。ライブ更新、ネットワークなしで動くアプリ、そして失われてはならない処理。",
  "FeatureTierReady.status":
    "オフラインでの書き込みはメモとタグに対応。そのほかのリストは、オフラインでも最後に表示した内容で開きます。",
  "FeatureTierRuntime.eyebrow": "ランタイム",
  "FeatureTierRuntime.nav": "ランタイム",
  "FeatureTierRuntime.title": "Deno・Node・Bunで動作",
  "FeatureTierRuntime.lead":
    "API、ワーカー、WebサイトはDeno・Node・Bunのどれでもそのまま動き、CIは変更のたびに3つすべてで起動を確認しています。ランタイムはenvファイルの1行（APP_RUNTIME）で選べます。コードはWeb標準（fetch、Request、Web Crypto、WebSocket、ESモジュール）の上に作られています。Seed自体のタスクとテストはDenoで動きますが、DenoはnpmやBunが自動でインストールします。2026年10月、Denoチームはあと1年間サポートを続け、毎月バグ修正とセキュリティのリリースを出したうえで、開発を終了すると<announced>発表</announced>しました。Denoはオープンソースのまま残ります。",
  "FeatureTierRuntime.pick": "ランタイムの選び方",
  "FeatureTierOperations.eyebrow": "運用",
  "FeatureTierOperations.title": "動かして、見守って、ユーザーをサポートする",
  "FeatureTierOperations.lead":
    "借りたサーバー1台、その動きを把握するためのツール、そしてオペレーターがプロダクトのユーザーを手助けするための管理画面。",
  "FeatureTierOperations.status":
    "以下のモジュールはすべて現在提供中です。まだないものは各モジュールの下に記載しています。",
  "FeatureVisuals.deployCaption":
    "一部省略：各ステップの間のrsyncとComposeの出力は割愛しています。",
  "FeatureVisuals.services": "サーバー上のサービス",
  "FeatureVisuals.serviceFiles": "Garageファイルストレージ",
  "FeatureVisuals.serviceBackups": "resticバックアップ",
  "Loops.realtimeName": "リアルタイム同期",
  "Loops.realtimeTitle":
    "左のウィンドウで保存したメモが、再読み込みなしで1秒以内に右のウィンドウに表示されます。",
  "Loops.realtimeCaption":
    "2つのウィンドウ、1つのアカウント。片方で保存すると、もう片方が自動で更新されます。",
  "Loops.offlineName": "オフライン編集",
  "Loops.offlineTitle":
    "アプリがオフラインになり、メモを編集し、再接続すると競合の選択画面がどちらのバージョンを残すかを尋ねます。",
  "Loops.offlineCaption":
    "オフラインの編集は送信待ちの箱で待機します。誰かが同じメモを変更していたら、残すバージョンを選べます。",
  "Loops.shortcutsName": "キーボードショートカット",
  "Loops.shortcutsTitle":
    "Ctrl+Kでコマンドパレットが開きます。打ち間違えた検索、キリル文字の検索、間違ったキーボード配列での検索が、どれも同じアクションを見つけて実行します。",
  "Loops.shortcutsCaption":
    "Ctrl+K（Macでは⌘K）を押します。検索は打ち間違い、キリル文字、間違ったキーボード配列も受け付けます。",
  "Loops.speedName": "すぐに開く画面",
  "Loops.speedTitle":
    "2つのウィンドウで同じクリック。左の一般的なアプリはメモを開くたびにローディング表示が出ますが、右のSeedはどのメモもすぐに開きます。",
  "Loops.speedCaption":
    "両方のウィンドウで同じクリック。一般的なアプリは毎回サーバーを待ちますが、Seedはデバイス上のコピーからメモを開きます。",
  "Loops.speedUsualLabel": "一般的なアプリ",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog

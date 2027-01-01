import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "アカウントとログイン",
  "FeatureSignIn.title": "ログインは完成済み",
  "FeatureSignIn.lead":
    "ユーザーはメールアドレスとパスワードで登録し、コードでメールアドレスを確認します。忘れたパスワードの再設定、GoogleやGitHubでのログイン、パスキーでのログイン、そして登録も兼ねるメールのログインコードにも対応。まずゲストアカウントでアプリを試して、あとからログイン方法を追加することもできます。認証アプリで2段階認証（2FA）を有効にすると、1回ずつ使えるリカバリーコードが発行されます。ログイン中のデバイスはすべて一覧で確認でき、ほかのデバイスをログアウトさせることもできます。ログイン方法を変更するときは本人確認を求め、メールで通知します。",
  "FeatureSignIn.fact1": "パスワードはWeb CryptoのPBKDF2-SHA-256でハッシュ化（デフォルトで60万回）",
  "FeatureSignIn.fact2": "署名付きのセッションCookieと、すべてのログインイベントの監査ログ",
  "FeatureSignIn.fact3": "個人用APIトークンは鍵付きハッシュとしてのみ保存",
  "FeatureSignIn.mcp":
    "MCPエンドポイント<code>/api/v1/mcp</code>：ClaudeやGeminiを1つのグループに対して承認し、いつでも取り消せます。<guide>設定方法を見る</guide>",
  "FeatureSignIn.fact4": "パスキー：保存するのは公開鍵だけで、ログインのチャレンジは1回限り有効",
  "FeatureSignIn.fact5":
    "メールのログインコード：8文字のコードでログインも登録もでき、1回限り・10分間、リクエストしたブラウザでのみ有効で、ハッシュとしてのみ保存",
  "FeatureSignIn.fact6":
    "ゲストアカウント（匿名ログイン）：訪問者はログイン方法なしでワンクリックで始め、あとから同じアカウントにメールアドレスとパスワード、Google、GitHub、パスキーを追加できます",
  "FeatureSignIn.fact7":
    "パスワードの誤入力は、ネットワークアドレスをまたいでログイン名ごとに数え、上限を超えると短時間ロック",
  "FeatureSignIn.code": "ログインのコードを読む",
  "FeatureTeams.nav": "グループとロール",
  "FeatureTeams.title": "最初の1分から、ロール付きのグループ",
  "FeatureTeams.lead":
    "すべてのアカウントに、登録時に個人用のグループが作られます。共有グループを作ってほかの人を招待し、閲覧者からオーナーまでのロールを割り当て、オーナー権限もワンステップで譲渡できます。削除したグループは30日以内なら復元でき、各グループにはアクティビティログが残ります。",
  "FeatureTeams.fact1":
    "テナントの境界はグループだけ。個人のデータも共有のデータも同じチェックを通ります",
  "FeatureTeams.fact2": "アプリでも、コードでも、このサイトでも、呼び名は「グループ」で統一",
  "FeatureTeams.fact3": "権限モデルは1つだけ。2つ目と同期させ続ける手間はありません",
  "FeatureTeams.fact4": "招待、ロール変更、オーナー権限の譲渡には、それぞれ専用のテスト",
  "FeatureTeams.code": "グループのドメインを読む",
  "FeatureOverview.nav": "グループの概要",
  "FeatureOverview.title": "グループごとの概要画面",
  "FeatureOverview.lead":
    "任意の期間の主要な数値とグラフ。ウィジェットの表示・非表示や並び順は人ごとに変えられ、そのレイアウトはほかのデバイスにも引き継がれます。",
  "FeatureOverview.fact1": "各数値は前の期間と比較し、赤や緑で良し悪しを決めつけません",
  "FeatureOverview.fact2": "表示するのは件数だけ。メモの本文や人のランキングは出しません",
  "FeatureOverview.fact3": "読み込み、エラー、再試行はウィジェットごとに独立",
  "FeatureOverview.fact4": "新しい集約は独自のウィジェットを追加でき、管理画面にも表示されます",
  "FeatureOverview.code": "概要ウィジェットのコードを読む",
  "FeatureBilling.nav": "メンバー単位の課金",
  "FeatureBilling.title": "Stripeによるメンバー単位の課金",
  "FeatureBilling.lead":
    "ユーザーには料金表、制限付きの無料プラン、有料プランの14日間無料トライアルが表示されます。オーナーは招待の前にメンバーを1人増やすといくらかかるかを確認でき、カード決済が失敗したときは期日入りのわかりやすい通知が届きます。",
  "FeatureBilling.fact1": "Stripe Checkoutとカスタマーポータル。プランの情報源はWebhookだけ",
  "FeatureBilling.fact2": "メンバー数に連動する数量",
  "FeatureBilling.fact3": "支払い失敗後の猶予期間（デフォルトで7日間）",
  "FeatureBilling.fact4": "プランの上限はアプリだけでなくサーバーでもチェック",
  "FeatureBilling.fact5": "クレジットパックなどの買い切り商品も、同じStripe Checkoutで販売",
  "FeatureBilling.fact6":
    "Stripe Managed Payments（任意）：審査に通れば、Stripeが販売者（Merchant of Record）として販売し、税の申告も代行",
  "FeatureBilling.referral":
    "紹介特典：リンクをシェアすると、友だちの支払い後に双方のグループが1か月無料になります",
  "FeatureBilling.notYet1": "Stripe以外の決済サービス",
  "FeatureBilling.code": "課金ガイドを読む",
  "FeaturePrivacy.nav": "プライバシー",
  "FeaturePrivacy.title": "いつでも離れられるアカウント",
  "FeaturePrivacy.lead":
    "ユーザーはプロフィールから自分のデータのコピーをダウンロードし、アカウントを削除できます。削除には7日間の猶予があります。既読の通知は90日後に削除されます。",
  "FeaturePrivacy.fact1":
    "データのダウンロード：JSONとCSVファイルのZIPをバックグラウンドで作成し、7日間保管",
  "FeaturePrivacy.fact2": "削除は7日後に実行。もう一度ログインすると取り消されます",
  "FeaturePrivacy.fact3": "既読の通知、無効になった招待、古い監査イベントを毎晩クリーンアップ",
  "FeaturePrivacy.code": "アカウント削除のコードを読む",
  "FeatureExport.nav": "エクスポートとインポート",
  "FeatureExport.title": "データは自分のもの",
  "FeatureExport.lead":
    "どのグループもオープンなJSONファイルにエクスポートでき、あとから新しいグループとしてインポートできます。表計算ファイルとしてダウンロードすることもできます。元のグループが上書きされることはありません。",
  "FeatureExport.fact1":
    "エクスポートはオーナーが行い、グループを作成できる人なら誰でもインポートできます",
  "FeatureExport.fact2": "書き込む前にファイル全体をチェックし、1ステップでインポート",
  "FeatureExport.fact3":
    "メモとタグにはすべて新しいIDが振られるので、インポートしても既存のデータと衝突しません",
  "FeatureExport.fact4": "各集約がファイル内の自分の担当部分を登録します",
  "FeatureExport.fact5":
    "メモはCSVからもインポートできます。列を対応づけ、拒否された行をすべて確認し、1つのまとまりとして保存し、1回の操作で取り消せます",
  "FeatureExport.code": "エクスポートのコードを読む",
  "FeatureLanguages.nav": "言語",
  "FeatureLanguages.title": "最初から9言語に対応",
  "FeatureLanguages.lead":
    "アプリ、管理画面、このWebサイトは{languages}に対応しています。言語はアプリ内で選べて、アカウントに保存されます。このWebサイトの各ページは、言語ごとに専用のアドレスを持っています。",
  "FeatureLanguages.fact1":
    "言語ごとにTypeScriptのカタログが1つ。足りないメッセージや古くなったメッセージはテストがすべて指摘します",
  "FeatureLanguages.fact2":
    "複数形、数値、日付はプラットフォーム標準のIntlで処理。i18nライブラリは不要です",
  "FeatureLanguages.fact3": "Webサイトの全ページにhreflangリンク、各言語を載せたサイトマップ",
  "FeatureLanguages.fact4": "アラビア語のページは右から左に表示",
  "FeatureLanguages.fact5": "メールは受信者の言語で届きます",
  "FeatureLanguages.code": "翻訳ガイドを読む",
  "FeatureRealtime.nav": "リアルタイム",
  "FeatureRealtime.title": "再読み込みなしで変更が反映",
  "FeatureRealtime.lead":
    "メンバーの変更は、そのグループを開いているすべてのタブに表示されます。スリープから復帰したノートPCも、見逃した変更に追いつきます。",
  "FeatureRealtime.fact1": "標準のWebSocketで、すべての変更に連番付き",
  "FeatureRealtime.fact2": "スリープから復帰したタブは再接続し、見逃した分を取得",
  "FeatureRealtime.fact3":
    "リアルタイムはオフにもできます。その場合アプリは一定間隔でポーリングし、同じように動きます",
  "FeatureRealtime.code": "リアルタイムの設計を読む",
  "FeatureFast.nav": "最初から速い",
  "FeatureFast.title": "画面はデバイスから開き、あとからサーバーに追いつきます",
  "FeatureFast.lead":
    "アプリが一度表示したリストは、削除済みのメモとグループを除いてすべてデバイスに保存されます。画面はそのコピーをすぐに描画し、サーバーの応答が届いたら差し替えるので、開いたアプリの中での移動はサーバーとの往復を待ちません。ただしアプリを開くときはまずサーバーでログイン状態を確認し、初回の訪問ではデータをダウンロードし、いくつかの画面は常にサーバーに問い合わせます。",
  "FeatureFast.fact1":
    "まずデバイスのコピーを描画し、サーバーの応答で置き換えます（IndexedDB上のcachedRead）",
  "FeatureFast.fact2":
    "メモ一覧の検索と絞り込みはデバイス上のリストに対して行い、キー入力ごとのリクエストはありません",
  "FeatureFast.fact3":
    "今もサーバーを待つもの：アプリを開くときのログイン確認、削除済みのメモとグループ、そしてプランの変更や招待の送信などすべての保存",
  "FeatureFast.fact4": "ネットワークがないときは、メモやタグの変更は接続が戻るまでキューで待ちます",
  "FeatureFast.code": "デバイス上のコピーの仕組みを読む",
  "FeatureOffline.nav": "オフラインアプリ",
  "FeatureOffline.title": "ネットワークなしで開けるアプリ",
  "FeatureOffline.lead":
    "アプリはネイティブアプリのようにインストールでき、ネットワークなしでも開けて、接続が戻るとためておいた変更を送信します。古くなった変更は解決すべき競合として表示し、黙って上書きすることはありません。",
  "FeatureOffline.fact1": "各リストのIndexedDBコピーと、冪等キー付きの書き込みキュー",
  "FeatureOffline.fact2": "競合ごとに「自分のバージョンを残す」か「サーバーの内容を使う」かを選択",
  "FeatureOffline.fact3":
    "設定1つでオフにでき、取り除くこともできます。フォルダを1つ削除し、用意されたチェックリストに従うだけです",
  "FeatureOffline.code": "オフラインガイドを読む",
  "FeatureShortcuts.nav": "キーボードショートカット",
  "FeatureShortcuts.title": "アプリと管理画面のキーボードショートカット",
  "FeatureShortcuts.lead":
    "?キーを押すと、すべてのショートカットが表示されます。Nキーでどのページからでもその場でメモを追加でき、Gキーに続けて文字キーを押すと各セクションが開きます。入力欄に入力している間は、ショートカットは邪魔をしません。",
  "FeatureShortcuts.fact1": "Ctrl K（Macでは⌘K）または/で検索を開く",
  "FeatureShortcuts.fact2":
    "アプリごとに1つのリストがキーを割り当て、?のダイアログにも表示するので、効かないキーが表示されることはありません",
  "FeatureShortcuts.fact3":
    "1キーのショートカットはデバイスごとにオフにでき、その場合もCtrl KとEscは使えます",
  "FeatureShortcuts.fact4": "管理画面では、Gキーに続けて文字キーを押すと各モジュールが開きます",
  "FeatureShortcuts.code": "ショートカットのコードを読む",
  "FeaturePush.nav": "通知",
  "FeaturePush.title": "アプリ、スマホ、デスクトップ、Telegramへの通知と、週次ダイジェスト",
  "FeaturePush.lead":
    "招待されたとき、新しいロールを割り当てられたとき、グループを譲渡されたときに通知が届きます。アプリ内、スマホやデスクトップへのWebプッシュ、そして連携していればTelegramにも。",
  "FeaturePush.fact1": "自分の鍵を使うWebプッシュ。鍵はタスク1つで作成：deno task vapid-key:create",
  "FeaturePush.fact2": "アプリ内の未読件数と「すべて既読にする」",
  "FeaturePush.fact3": "各デバイスのプッシュ購読をプロフィールに一覧表示",
  "FeaturePush.fact4":
    "Telegramボットはトークンを設定するまでオフ。ワンタイムコードで連携し、プロダクト独自のコマンドは1ファイルで追加できます",
  "FeaturePush.fact5":
    "グループの変更をまとめた週次ダイジェストメール。本人がオンにするまでオフで、曜日・時刻・タイムゾーンはプロフィールで選べます",
  "FeaturePush.code": "Webプッシュのサービスを読む",
  "FeatureWorker.nav": "バックグラウンド処理",
  "FeatureWorker.title": "クラッシュしても失われない処理",
  "FeatureWorker.lead":
    "処理は実行前に保存されるので、サーバーが途中で再起動してもメールや通知はきちんと送られます。独自のジョブも、即時、あとで、またはスケジュールに沿って実行できます。",
  "FeatureWorker.fact1":
    "各コマンドは、変更と同じデータベーストランザクションでイベントを書き込みます",
  "FeatureWorker.fact2": "ワーカーがそのアウトボックスを処理し、メール、プッシュ、ライブ更新を送信",
  "FeatureWorker.fact3": "ジョブは1つの定義だけ：名前、ハンドラー、繰り返すならそのスケジュール",
  "FeatureWorker.fact4":
    "失敗した試行は間隔を広げながら再試行。オペレーターは管理画面ですべての実行を確認できます",
  "FeatureWorker.code": "docs/jobs.mdを読む",
  "FeatureCatalog.nav": "カタログ",
  "FeatureCatalog.title": "ショップ、メニュー、レンタル向けのカタログ",
  "FeatureCatalog.lead":
    "オペレーターが管理画面で写真・カラー・サイズ付きの商品を登録すると、サイトが検索エンジンにも伝わるページで表示し、売り切れも示します。",
  "FeatureCatalog.fact1": "CATALOG=trueを設定するまではオフです。通貨と言語も設定できます",
  "FeatureCatalog.fact2":
    "価格は最小通貨単位、テキストは対応する言語ごと、売り切れはカラーとサイズごとに管理",
  "FeatureCatalog.fact3":
    "ワーカーが写真をAVIFとWebPに変換し、管理画面での変更はすべて監査ログに残ります",
  "FeatureCatalog.fact4":
    "商品をシェアする場所ごとにトラッキングリンクを作り、Umamiで集計：<guide>カタログのガイドを読む</guide>",
  "FeatureCatalog.code": "カタログのコードを読む",
  "FeatureYourFeature.nav": "独自の機能",
  "FeatureYourFeature.title": "既存の機能をコピーして、新しい機能を追加",
  "FeatureYourFeature.lead":
    "メモ機能は、データベース、API、画面、オフライン、テストまで、すべての層がそろった完全な機能です。新しい機能は、各ファイルを順番に挙げたリストに沿って、それをファイルごとにコピーして作ります。",
  "FeatureYourFeature.fact1": "どの機能も同じ形なので、コードを探しやすいまま保てます",
  "FeatureYourFeature.fact2": "各層には、一緒にコピーできる専用のテストがあります",
  "FeatureYourFeature.fact3": "IDはすべて時系列順のUUID（バージョン7）",
  "FeatureYourFeature.code": "docs/aggregates.mdを読む",
  "FeatureAdmin.nav": "管理画面",
  "FeatureAdmin.title": "オペレーターのための管理画面",
  "FeatureAdmin.lead":
    "オペレーターは名前やメールアドレスでユーザーを検索し、そのログイン方法、セッション、グループ、履歴を確認できます。同じ場所から、グループの管理、返金、ニュースレター購読者の管理、すべてのバックグラウンドジョブの確認、失敗したジョブの再実行、システムの状態確認ができます。",
  "FeatureAdmin.watch": "{seconds}秒の動画で見る",
  "FeatureAdmin.fact1": "専用のホストで動く独立したアプリで、セッションCookieも別",
  "FeatureAdmin.fact2": {
    "other": "ダッシュボードからAPIトークンまで、{count}個のモジュール",
  },
  "FeatureAdmin.fact3": "リスクのある操作は事前に確認を求め、すべての操作を監査ログに記録",
  "FeatureAdmin.fact4": "アプリ内フィードバック。F キーで送られた声に、管理画面からメールで返信",
  "FeatureAdmin.fact5":
    "サポート時に、ユーザーが見ているとおりのアプリを表示可能。閲覧専用なので、アカウントの内容は何も変わらない",
  "FeatureAdmin.code": "管理画面アプリを読む",
  "FeatureDeploy.nav": "デプロイと監視",
  "FeatureDeploy.title": "サーバー1台、コマンド1つ",
  "FeatureDeploy.lead":
    "Seedは借りたLinuxサーバーならどこでも動き、開発でも本番でもDocker Composeを使います。複数のプロダクトで1台のサーバーを共有できます。",
  "FeatureDeploy.fact1": "前段に証明書を自動取得するTraefik",
  "FeatureDeploy.fact2": "アプリと並んで動くPostgresとValkey",
  "FeatureDeploy.fact3":
    "S3互換のファイルストレージGarageに、メモの画像やPDF、プロフィール写真を保存。アップロードは署名付きリンク経由で、中身でチェックします。写真（HEICを含む）は、位置情報などのメタデータを取り除いた小さなAVIFとWebPに変換されます",
  "FeatureDeploy.fact4": "VictoriaMetrics、VictoriaLogs、Grafanaとアラート",
  "FeatureDeploy.fact5":
    "オプトインで毎日取れる、データベースの暗号化resticバックアップと、文書化された復元手順",
  "FeatureDeploy.fact6": "バージョンタグをプッシュすると、CIからリリースイメージを公開",
  "FeatureDeploy.code": "Composeファイルを読む",
  "FeatureWebsite.nav": "公開用Webサイト",
  "FeatureWebsite.title": "自分用に手を加えられる公開Webサイト",
  "FeatureWebsite.lead":
    "このサイトのことです。高速で、サーバーでレンダリングされ、JavaScriptがオフでも使えます。料金ページ、法務ページ、ブログ、ニュースレター付き。",
  "FeatureWebsite.fact1": "サーバー側はPreact、ビルドはVite。すべての操作が本物のリンクかフォーム",
  "FeatureWebsite.fact2":
    "アプリのプランカタログから読み込むプラン表。料金ページにそのまま使えます",
  "FeatureWebsite.fact3":
    "ダブルオプトイン、ワンクリック購読解除、受信者の言語で届くメールに対応したニュースレター",
  "FeatureWebsite.fact4":
    "管理画面で書けるブログ。言語ごとの記事とその翻訳、トピック、読者が試せるインタラクティブな図、オペレーターの承認後に記事の下に表示されるコメント、RSSフィード、記事の構造化データ、URLを変えても新しいURLへ転送される古いリンク、記事一覧のカバー画像、エディターからアップロードする画像、元記事を示すDev.toへの任意の転載、Telegram・Mastodon・Bluesky・Hashnode・LinkedInへの自動投稿、新しい記事や更新した記事をすぐBingなどの検索エンジンに知らせるIndexNow通知（キーを設定するまでオフ）に対応",
  "FeatureWebsite.fact5": "連絡先リンクは管理画面で設定し、フッターと構造化データに表示",
  "FeatureWebsite.fact6":
    "ショップ用のオプションのカタログを管理画面で編集：写真、カラー、サイズ、サイズ表、売り切れのサイズを持つアイテムを、販売するすべての言語で。アイテムと共有先ごとに短いトラッキングリンクも作れます",
  "FeatureWebsite.fact7": "sitemap.xml、robots.txt、canonicalリンク、Open Graph画像",
  "FeatureWebsite.fact8":
    "自分のUmamiを使ったCookie不要のアクセス解析（任意）。すべてのCTAにイベントを付け、管理画面の統計ページで、ソース別・アイテム別の訪問数と注文クリック数、アプリでの新規登録からアップグレードまでのステップを確認できます",
  "FeatureWebsite.code": "Webサイトのコードを読む",
  "FeatureQuality.nav": "テスト",
  "FeatureQuality.title": "大事なところをテスト",
  "FeatureQuality.lead": {
    "other":
      "アプリのブラウザテストスイートが{count}個、加えてユニットテストと画面テストがあり、すべてCIで実行されます。すべての変更は、プルリクエストとレビューを経てからマージされます。",
  },
  "FeatureQuality.leadUncounted":
    "アプリのブラウザテストスイートに加えてユニットテストと画面テストがあり、すべてCIで実行されます。すべての変更は、プルリクエストとレビューを経てからマージされます。",
  "FeatureQuality.fact1": "Playwrightによるブラウザテストを、本物のAPIとデータベースに対して実行",
  "FeatureQuality.fact2": "ユニットテストと画面テストは、テスト対象のコードのすぐ隣に",
  "FeatureQuality.fact3": "Postgresに対する結合テスト",
  "FeatureQuality.code": "ブラウザテストを読む",
  "FeaturesFaq.serverlessQuestion": "SeedはVercelやサーバーレス関数で動きますか？",
  "FeaturesFaq.serverlessAnswer":
    "いいえ。Seedは、借りたLinuxサーバー1台の上でDocker Composeによる常駐コンテナとして動きます。APIがWebSocket接続を開いたままにし、ワーカーがキューを処理するためです。",
  "FeaturesFaq.runtimeQuestion": "SeedはNode.jsやBunで動きますか？",
  "FeaturesFaq.runtimeAnswer":
    "はい。API、バックグラウンドのワーカー、WebサイトはDeno・Node・Bunのどれでも動きます。ランタイムはenvファイルの設定ひとつ（APP_RUNTIME）で選べます。Seed自体のタスクとテストはDenoで動きますが、DenoはnpmやBunが自動でインストールするので、別途入れる必要はありません。",
  "FeaturesFaq.databaseQuestion": "Postgres以外のデータベースを使えますか？",
  "FeaturesFaq.databaseAnswer":
    "いいえ。SeedはPostgresを前提に作られていて、マイグレーション、クエリ、結合テストもPostgresを想定しています。",
  "FeaturesFaq.nativeQuestion": "Seedをモバイルアプリやデスクトップアプリとして配布できますか？",
  "FeaturesFaq.nativeAnswer":
    "はい、スマホ向けには対応しています。Seedには、ホストしているWebアプリを開くAndroidアプリとiOSアプリが付属しています。リポジトリからビルドし、自分の名前でGoogle PlayとApp Storeに公開できます。Webアプリもスマホやデスクトップのブラウザからインストールでき、ネットワークなしでも開けます。デスクトップアプリは計画中です。",
  "FeatureWebsite.fact9":
    "すべてのページが9言語に対応し、それぞれ専用のアドレスとhreflangリンクを持ちます。法務ページは英語のままです",
  "FeatureTeams.alt":
    "グループのアクティビティログ。誰がどのメモやタグをいつ追加したかが並び、各メモを開くリンクがあります。",
  "FeatureBilling.alt":
    "サンプルグループの「請求」タブ（デモ用の価格例）。更新日の入ったProプランで、月額€36.00、オーナーを含む4人のメンバー×各€9.00。カードの変更、請求書の表示、プランの解約のボタンがあります。",
  "FeaturePush.alt":
    "通知ページ。新しいグループオーナー、ロールの変更、招待についての未読のお知らせが3件あり、各行から該当する内容を開けます。",
  "FeatureBilling.catalog":
    "プランは1つのカタログファイルにまとまっていて、<pricing>下のプラン表</pricing>はそこから作られています",
  "Features.title": "Seedの機能：認証、グループ、課金、オフライン、管理画面",
  "Features.description":
    "Seedに含まれるもの：2段階認証とソーシャルログイン、ロール付きグループ、メンバー単位のStripe課金、リアルタイム、オフラインアプリ、管理画面、監視、バックアップ。",
  "FeaturesHero.title": "Seedに含まれるもの、まだないもの",
  "FeaturesHero.lead":
    "Seedは無料でMITライセンスのSaaSスターターです。メールアドレス、Google、GitHubでのログイン、パスキー、メールのログインコード、ゲストアカウント、2段階認証、ロール付きグループ、メンバー単位のStripe課金、リアルタイム更新、オフラインアプリ、管理画面、監視、そして任意で毎日の暗号化バックアップを備えています。以下の各セクションから、そのコードにリンクしています。",
  "FeaturesHero.note":
    "Seedは今すぐ使えて、公開しながら開発中です。足りないものは、影響する機能の横に「まだないもの」と記し、issueがあればそのリンクも載せています。",
  "Features.compare": "Seedとほかのスターターの比較",
  "FeaturesFaq.title": "Seedでこんなことはできる？",
  "FeatureSection.issue": "issue #{number}",
  "FeatureSection.forDevelopers": "開発者向け",
} satisfies Catalog

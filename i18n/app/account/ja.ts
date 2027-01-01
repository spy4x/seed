import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "NotificationsScreen.loadFailed": "通知を読み込めませんでした",
  "NotificationsScreen.loadMoreFailed": "続きの通知を読み込めませんでした",
  "NotificationsScreen.readFailed": "既読にできませんでした",
  "NotificationsScreen.readAllFailed": "すべて既読にできませんでした",
  "NotificationsScreen.invitedViewer": "「<group>{group}</group>」に閲覧者として招待されました。",
  "NotificationsScreen.invitedEditor": "「<group>{group}</group>」に編集者として招待されました。",
  "NotificationsScreen.invitedAdmin": "「<group>{group}</group>」に管理者として招待されました。",
  "NotificationsScreen.invitedOwner": "「<group>{group}</group>」にオーナーとして招待されました。",
  "NotificationsScreen.invitedMember": "「<group>{group}</group>」にメンバーとして招待されました。",
  "NotificationsScreen.roleViewer": "「<group>{group}</group>」の閲覧者になりました。",
  "NotificationsScreen.roleEditor": "「<group>{group}</group>」の編集者になりました。",
  "NotificationsScreen.roleAdmin": "「<group>{group}</group>」の管理者になりました。",
  "NotificationsScreen.roleOwner": "「<group>{group}</group>」のオーナーになりました。",
  "NotificationsScreen.roleMember": "「<group>{group}</group>」のメンバーになりました。",
  "NotificationsScreen.invited": "「<group>{group}</group>」に招待されました。",
  "NotificationsScreen.invitedUnnamed": "グループに招待されました。",
  "NotificationsScreen.roleChanged": "「<group>{group}</group>」でのロールが変更されました。",
  "NotificationsScreen.roleChangedUnnamed": "グループでのロールが変更されました。",
  "NotificationsScreen.removed": "「<group>{group}</group>」から外されました。",
  "NotificationsScreen.removedUnnamed": "グループから外されました。",
  "NotificationsScreen.owned": "「<group>{group}</group>」のオーナーになりました。",
  "NotificationsScreen.ownedUnnamed": "グループのオーナーになりました。",
  "NotificationsScreen.reminderFirstNote":
    "書いたばかりのメモを残しておきましょう。今はこのブラウザにしか保存されていません。ログイン方法を追加すると、どのデバイスからでも開けます。",
  "NotificationsScreen.reminderThirdVisit":
    "このアカウントを他のデバイスでも使いませんか？今はこのブラウザからしか開けません。ログイン方法を追加すれば、どこからでも使えます。",
  "NotificationsScreen.reminderInvite":
    "メンバーを招待するには、ログイン方法を追加してください。招待された人には、誰から招待されたかが表示されます。その後、グループの設定から招待できます。",
  "NotificationsScreen.reminderKeep": "アカウントを残すには、ログイン方法を追加してください。",
  "NotificationsScreen.exportReady":
    "データの準備ができました。プロフィールからダウンロードしてください。",
  "NotificationsScreen.exportReadyUntil":
    "データの準備ができました。{date}までにプロフィールからダウンロードしてください。",
  "NotificationsScreen.unknown": "新しい通知があります。",
  "NotificationsScreen.title": "通知",
  "NotificationsScreen.unread": {
    "other": "未読{count}件",
  },
  "NotificationsScreen.readAll": "すべて既読にする",
  "NotificationsScreen.loading": "読み込んでいます…",
  "NotificationsScreen.empty": "新しい通知はありません。",
  "NotificationsScreen.emptyText": "招待やグループの変更がここに表示されます。",
  "NotificationsScreen.loadMore": "さらに読み込む",
  "NotificationsScreen.unreadMark": "未読：",
  "Preferences.example": "日付と時刻はこのように表示されます：<value>{date}</value>。",
  "Preferences.conflict":
    "別のデバイスでこの設定が変更されました。そのデバイスで保存された値を表示しています。",
  "Preferences.language": "言語",
  "Preferences.changeLanguage": "言語を変更",
  "Preferences.formats": "表示形式",
  "Preferences.formatsHint": "日付、時刻、数値の表示形式です。言語は変わりません。",
  "Preferences.formatsPlaceholder": "言語または国で検索",
  "Preferences.formatsEmpty": "「{query}」に一致する表示形式はありません。",
  "Preferences.automatic": "自動：{value}",
  "Preferences.automaticSearch": "自動 デバイス",
  "Preferences.timeZone": "タイムゾーン",
  "Preferences.timeZoneHint":
    "選んだタイムゾーンはすべてのデバイスに適用されます。「自動」では各デバイスの設定を使います。",
  "Preferences.timeZonePlaceholder": "都市名で検索",
  "Preferences.timeZoneEmpty":
    "「{query}」に一致するタイムゾーンはありません。都市名か、GMT+2のような時差で検索してください。",
  "Preferences.clock": "時刻表示",
  "Preferences.clockFromFormat": "表示形式に合わせる（{clock}）",
  "Preferences.clock12": "12時間制",
  "Preferences.clock24": "24時間制",
  "Preferences.firstDay": "週の始まり",
  "Preferences.firstDayFromFormat": "表示形式に合わせる（{day}）",
  "Preferences.deviceZone": "このデバイスは{city}時間（{offset}）に設定されています。",
  "Preferences.useZone": "{city}時間を使う",
  "Preferences.keepZone": "{city}時間のままにする",
  "Preferences.theme": "テーマ",
  "Preferences.themeSystem": "システム",
  "Preferences.themeLight": "ライト",
  "Preferences.themeDark": "ダーク",
  "Preferences.themeSystemLight": "システム（このデバイスではライト）",
  "Preferences.themeSystemDark": "システム（このデバイスではダーク）",
  "Preferences.failedNetwork":
    "変更を保存できませんでした。接続を確認して、もう一度お試しください。",
  "Preferences.failedOffline":
    "オフラインのため、何も保存されませんでした。オンラインに戻ってから、もう一度お試しください。",
  "Preferences.failedInvalid": "それぞれの値をリストから選んでください。",
  "Preferences.updatedElsewhere": "別のデバイスから設定が更新されました。",
  "Preferences.saved": "保存しました",
  "ProfileAccount.name": "名前",
  "ProfileAccount.notSet": "未設定",
  "ProfileAccount.editName": "<hidden>名前を</hidden>編集",
  "ProfileAccount.email": "メールアドレス",
  "ProfileAccount.addEmail": "<hidden>メールアドレスを</hidden>追加",
  "ProfileAccount.changeEmail": "<hidden>メールアドレスを</hidden>変更",
  "ProfileAccount.editTitle": "名前を編集",
  "ProfileAccount.firstName": "名",
  "ProfileAccount.lastName": "姓",
  "ProfileAccount.save": "保存",
  "ProfileAccount.noneUsername": "なし。ユーザー名でログインしています。",
  "ProfileAccount.none": "なし。",
  "ProfileAccount.noneProvider":
    "なし。{provider}から確認済みのメールアドレスが共有されませんでした。",
  "ProfileAccount.loadingEmail": "メールアドレスを読み込んでいます",
  "ProfileAccount.pendingEmail":
    "新しいメールアドレス<email>{email}</email>はコードの入力待ちです。",
  "ProfileExport.asking": "リクエストしています…",
  "ProfileExport.never":
    "プロフィール、グループ、メモを含むアカウントデータをJSONとCSVファイルにまとめたZIPです。作成には数分かかり、準備ができたらメールでお知らせします。",
  "ProfileExport.neverPlain":
    "プロフィールとグループを含むアカウントデータをJSONとCSVファイルにまとめたZIPです。作成には数分かかり、準備ができたらメールでお知らせします。",
  "ProfileExport.download": "データをダウンロード",
  "ProfileExport.preparing":
    "ファイルを準備しています。準備ができたら、メールと通知でお知らせします。",
  "ProfileExport.ready":
    "<hidden>ファイルの準備ができました。</hidden>準備完了：{size}、<day></day>まで。",
  "ProfileExport.changed": "その後に何か変更しましたか？<button>新しいファイルを準備する</button>",
  "ProfileExport.downloadZip": "ZIPをダウンロード",
  "ProfileExport.expired": "前回のファイルは<day></day>に期限切れになりました。",
  "ProfileExport.prepareNew": "新しいファイルを準備",
  "ProfileExport.failed": "ファイルを準備できませんでした。もう一度お試しください。",
  "ProfileExport.label": "自分のデータ",
  "ProfileExport.network":
    "ファイルをリクエストできませんでした。接続を確認して、もう一度お試しください。",
  "ProfileExport.tooSoonToday":
    "ファイルのリクエストは1日1回までです。今日の{time}以降にもう一度お試しください。",
  "ProfileExport.tooSoonTomorrow":
    "ファイルのリクエストは1日1回までです。明日の{time}以降にもう一度お試しください。",
  "DigestUnsubscribe.title": "週次ダイジェストを停止",
  "DigestUnsubscribe.question": "週次ダイジェストのメールを停止しますか？",
  "DigestUnsubscribe.submit": "ダイジェストを停止",
  "DigestUnsubscribe.unsubscribing": "停止しています…",
  "DigestUnsubscribe.unavailable":
    "現在ダイジェストを停止できません。しばらくしてからもう一度お試しください。",
  "DigestUnsubscribe.doneTitle": "ダイジェストを停止しました",
  "DigestUnsubscribe.doneText": "週次ダイジェストのメールは届かなくなります。",
  "DigestUnsubscribe.settings": "通知設定",
  "DigestUnsubscribe.invalidTitle": "このリンクは使えません",
  "DigestUnsubscribe.invalidText":
    "リンクが不完全か、すでに無効です。最新のダイジェストメールにあるリンクを開いてください。",
  "ProfileNotifications.emptyTitle": "まだデバイスがありません",
  "ProfileNotifications.emptyText": "このブラウザを追加すると、ここで通知を受け取れます。",
  "ProfileNotifications.unknownDevice": "不明なデバイス",
  "ProfileNotifications.thisDevice": "このデバイス",
  "ProfileNotifications.added": "{date}に追加",
  "ProfileNotifications.remove": "<hidden>{date}に追加した{device}を</hidden>削除",
  "ProfileNotifications.working": "処理しています…",
  "ProfileNotifications.add": "このデバイスを追加",
  "ProfileNotifications.unsupported": "このブラウザまたはアプリではプッシュ通知を受け取れません。",
  "ProfileWeeklyDigest.title": "週次ダイジェスト",
  "ProfileWeeklyDigest.on": "週次ダイジェストのメール",
  "ProfileWeeklyDigest.onHint": "グループで他の人が変更した内容を、週に1回お届けします。",
  "ProfileWeeklyDigest.weekday": "曜日",
  "ProfileWeeklyDigest.hour": "時刻",
  "ProfileWeeklyDigest.save": "保存",
  "ProfileWeeklyDigest.next": "次のダイジェスト: {date}",
  "ProfileWeeklyDigest.loadFailed":
    "ダイジェストの設定を今は読み込めません。しばらくしてからもう一度お試しください。",
  "ProfileWeeklyDigest.saveFailed":
    "ダイジェストの設定を今は保存できません。しばらくしてからもう一度お試しください。",
  "ProfilePicture.network":
    "写真をアップロードできませんでした。接続を確認して、もう一度お試しください。",
  "ProfilePicture.offline":
    "オフラインです。オンラインに戻ってから写真をアップロードしてください。",
  "ProfilePicture.removeFailed":
    "写真を削除できませんでした。接続を確認して、もう一度お試しください。",
  "ProfilePicture.type":
    "{name}はJPEG、PNG、WebP、HEIC画像ではありません。これらの形式から選んでください。",
  "ProfilePicture.size": "{name}のサイズは{size}です。{max}以下の画像を選んでください。",
  "ProfilePicture.content":
    "{name}は実際には画像ではないため、使用しませんでした。別のファイルを選んでください。",
  "ProfilePicture.pending": "現在のアップロードが終わってから、もう一度お試しください。",
  "ProfilePicture.budget":
    "1時間あたりのアップロード上限に達しました。しばらくしてからもう一度お試しください。",
  "ProfilePicture.saved": "プロフィール写真を保存しました。",
  "ProfilePicture.removed": "プロフィール写真を削除しました。",
  "ProfilePicture.preparing": "写真を準備しています…",
  "ProfilePicture.refused": "その写真は使用できませんでした。別の写真を選んでください。",
  "ProfilePicture.label": "プロフィール写真",
  "ProfilePicture.rule": "JPEG、PNG、WebP、HEIC（{max}まで）。",
  "ProfilePicture.changeHidden": "<hidden>プロフィール写真を</hidden>変更",
  "ProfilePicture.uploadHidden": "<hidden>プロフィール写真を</hidden>アップロード",
  "ProfilePicture.uploading": "アップロードしています…",
  "ProfilePicture.removeHidden": "<hidden>プロフィール写真を</hidden>削除",
  "ProfilePicture.removeTitle": "プロフィール写真を削除しますか？",
  "ProfilePicture.removeText":
    "代わりにイニシャルが、ここと所属するすべてのグループで表示されます。",
  "ProfilePicture.removeButton": "写真を削除",
  "ProfileScreen.profileFailed":
    "名前を保存できませんでした。接続を確認して、もう一度お試しください。",
  "ProfileScreen.passwordFailed":
    "パスワードを変更できませんでした。接続を確認して、もう一度お試しください。",
  "ProfileScreen.passwordSetFailed":
    "パスワードを設定できませんでした。接続を確認して、もう一度お試しください。",
  "ProfileScreen.totpFinishFailed":
    "2段階認証をオンにできませんでした。アプリのコードを確認して、もう一度お試しください。",
  "ProfileScreen.totpDisableFailed":
    "2段階認証をオフにできませんでした。接続を確認して、もう一度お試しください。",
  "ProfileScreen.pushFailed":
    "このデバイスを追加できませんでした。ブラウザでこのサイトの通知を許可してから、もう一度お試しください。",
  "ProfileScreen.pushRemoveFailed":
    "このデバイスを削除できませんでした。接続を確認して、もう一度お試しください。",
  "ProfileScreen.pushUnavailable":
    "現在このデバイスを追加できません。しばらくしてから、もう一度お試しください。",
  "ProfileScreen.account": "アカウント",
  "ProfileScreen.accountText": "写真、名前、メールアドレス、データのコピー。",
  "ProfileScreen.security": "ログインとセキュリティ",
  "ProfileScreen.securityText": "ログイン方法と、アカウントにログインしている場所。",
  "ProfileScreen.region": "言語と地域",
  "ProfileScreen.regionText": "使用する言語と、日付・時刻・数値の表示形式。",
  "ProfileScreen.appearance": "外観",
  "ProfileScreen.appearanceText": "このデバイスでのアプリの見た目。",
  "ProfileScreen.notifications": "通知",
  "ProfileScreen.notificationsText": "グループで変更があったときの通知先。",
  "ProfileScreen.apiTokens": "APIトークンとアプリ",
  "ProfileScreen.apiTokensText":
    "スクリプト、AIアシスタント、その他のサービスが、パスワードなしでグループの1つを使えるようにします。",
  "ProfileScreen.dangerZone": "アカウントを削除",
  "ProfileScreen.dangerZoneText": "アカウントと、自分だけが見られるすべてのデータを削除します。",
  "ProfileScreen.codeTitle": "ワンタイムコードを入力",
  "ProfileScreen.codeText": "プロフィールを開くには、認証アプリのコードを入力してください。",
  "ProfileScreen.signInTitle": "ログインしてプロフィールを表示",
  "ProfileScreen.signInText": "ログインすると、名前、パスワード、デバイスを確認できます。",
  "ProfileScreen.createAccount": "アカウントを作成",
  "ProfileScreen.twoFactorOn": "2段階認証オン",
  "ProfileScreen.twoFactorOff": "2段階認証オフ",
  "ProfileScreen.title": "プロフィール",
  "ProfileScreen.noName": "名前なし",
  "ProfileScreen.push": "プッシュ通知",
  "ProfileScreen.pushText": "アプリを閉じていても、ブラウザやスマートフォンに通知が届きます。",
  "ProfileScreen.passkeys": {
    "other": "パスキー",
  },
  "ProfileSecurity.setPasswordHidden": "<hidden>パスワードを</hidden>設定",
  "ProfileSecurity.changePasswordHidden": "<hidden>パスワードを</hidden>変更",
  "ProfileSecurity.noPassword": "なし。{names}でログインしています。",
  "ProfileSecurity.passwordAsked": "新しいデバイスでログインするときに入力を求められます。",
  "ProfileSecurity.twoFactor": "2段階認証",
  "ProfileSecurity.saveCodes": "リカバリーコードを保存",
  "ProfileSecurity.codesHint":
    "認証アプリが使えなくなったら、以下のコードのいずれかを使ってログインしてください。各コードは1回だけ使えます。この画面を閉じるとコードは再表示できません。安全な場所に保管してください。",
  "ProfileSecurity.downloadCodes": "コードをダウンロード",
  "ProfileSecurity.savedCodes": "コードを保存しました",
  "ProfileSecurity.twoFactorText":
    "ログイン時に認証アプリのコードも求められるため、パスワードが漏れただけではログインされません。",
  "ProfileSecurity.app": "認証アプリ",
  "ProfileSecurity.on": "オン",
  "ProfileSecurity.onText": "パスキーを使わない場合、ログイン時にコードが求められます。",
  "ProfileSecurity.off": "オフ",
  "ProfileSecurity.turnOffHidden": "<hidden>2段階認証を</hidden>オフにする",
  "ProfileSecurity.turnOnHidden": "<hidden>2段階認証を</hidden>オンにする",
  "ProfileSecurity.setTitle": "パスワードを設定",
  "ProfileSecurity.changeTitle": "パスワードを変更",
  "ProfileSecurity.setText": "パスワードを追加すると、メールアドレスでもログインできます。",
  "ProfileSecurity.setNeedsEmail":
    "パスワードでのログインにはメールアドレスが必要ですが、このアカウントにはまだメールアドレスがありません。先にメールアドレスを追加してから、ここに戻ってパスワードを設定してください。",
  "ProfileSecurity.setNeedsCode":
    "パスワードでのログインにはメールアドレスを使います。先に<email>{email}</email>に送ったコードでアドレスを確認してから、ここに戻ってパスワードを設定してください。",
  "ProfileSecurity.addEmail": "メールアドレスを追加",
  "ProfileSecurity.codeFromAuthenticator": "認証アプリのコード",
  "ProfileSecurity.updating": "更新しています…",
  "ProfileSecurity.setButton": "パスワードを設定",
  "ProfileSecurity.turnOnTitle": "2段階認証をオンにする",
  "ProfileSecurity.turnOnText":
    "オンにすると、ログイン時に認証アプリのコードも求められるようになり、他のデバイスからはログアウトされます。",
  "ProfileSecurity.turnOnPassword":
    "オンにすると、ログイン時に認証アプリのコードも求められるようになり、他のデバイスからはログアウトされます。本人確認のため、パスワードを入力してください。",
  "ProfileSecurity.preparing": "準備しています…",
  "ProfileSecurity.scan": "認証アプリでコードをスキャンし、表示された6桁の数字を入力してください。",
  "ProfileSecurity.qr": "認証アプリ用のQRコード",
  "ProfileSecurity.key": "スキャンできない場合は、このキーを入力してください：<key>{key}</key>",
  "ProfileSecurity.codeFromApp": "アプリのコード",
  "ProfileSecurity.turningOn": "オンにしています…",
  "ProfileSecurity.turnOn": "オンにする",
  "ProfileSecurity.turnOffTitle": "2段階認証をオフにしますか？",
  "ProfileSecurity.usePasskey": "直近のパスキーでのログインを使う",
  "ProfileSecurity.turnOffWarning": "ログイン時にコードが求められなくなります。",
  "ProfileSecurity.passkeyRetry":
    "前回のログインに別の方法を使った場合や、ログインから5分以上経っている場合は、パスキーでログインし直してください。その後、5分以内にここに戻ってもう一度お試しください。",
  "ProfileSecurity.turnOffCode":
    "ログイン時にコードが求められなくなります。本人確認のため、認証アプリのコードを入力してください。2段階認証はいつでもオンに戻せます。",
  "ProfileSecurity.turnOffPassword":
    "ログイン時にはパスワードだけが求められるようになります。本人確認のため、パスワードを入力してください。2段階認証はいつでもオンに戻せます。",
  "ProfileSecurity.turningOff": "オフにしています…",
  "ProfileSecurity.turnOff": "オフにする",
  "ProfileTelegram.title": "Telegram",
  "ProfileTelegram.statusFailed":
    "Telegramの連携状態を読み込めませんでした。接続を確認して、もう一度お試しください。",
  "ProfileTelegram.codeFailed":
    "連携コードを作成できませんでした。接続を確認して、もう一度お試しください。",
  "ProfileTelegram.unlinkFailed":
    "Telegramの連携を解除できませんでした。接続を確認して、もう一度お試しください。",
  "ProfileTelegram.theBot": "ボット",
  "ProfileTelegram.description": "{bot}とのチャットで通知を受け取り、そこでコマンドを使えます。",
  "ProfileTelegram.chat": "チャット",
  "ProfileTelegram.linked": "<day></day>に連携",
  "ProfileTelegram.notLinked": "未連携",
  "ProfileTelegram.unlinkHidden": "<hidden>Telegramの</hidden>連携を解除",
  "ProfileTelegram.link": "Telegramと連携",
  "ProfileTelegram.unlinkTitle": "Telegramの連携を解除しますか？",
  "ProfileTelegram.unlinkText":
    "Telegramに通知が届かなくなり、{bot}はそこで代わりに操作できなくなります。再び連携するには、新しいコードが必要です。",
  "ProfileTelegram.open":
    "<strong>{bot}</strong>とのチャットを開いて「START」を押し、続けて「{button}」を押してください。アカウントが連携されると、このウィンドウは閉じます。",
  "ProfileTelegram.openButton": "Telegramを開く",
  "ProfileTelegram.elsewhere":
    "Telegramを別のデバイスで使っていますか？{bot}に次のメッセージを送ってください：",
  "ProfileTelegram.message": "送信するメッセージ",
  "ProfileTelegram.copy": "メッセージをコピー",
  "ProfileTelegram.copied": "メッセージをコピーしました",
  "ProfileTelegram.waiting": {
    "other": "Telegramからの応答を待っています…コードは1回だけ、{count}分間有効です。",
  },
  "ProfileView.codeMissing": "認証アプリのコードを入力してください",
  "ProfileView.nameInvalid": "改行や不可視文字を含めず、1〜{max}文字で入力してください。",
  "ProfileView.telegramLinked": "Telegramと連携しました",
  "ProfileView.telegramLinkedBody": "今後、通知はTelegramに届きます。",
  "ProfileView.switched": "自分のアカウントにログインしました",
  "ProfileView.switchedMoved": {
    "other": "ゲストアカウントからグループ{count}件を移動しました。",
  },
  "ProfileView.switchedDeleted": "ゲストアカウントは削除されました。",
  "ProfileView.methodLinked": "ログイン方法を連携しました",
  "ProfileView.methodAlreadyLinked": "ログイン方法はすでに連携済みです",
  "ProfileView.methodNotLinked": "ログイン方法を連携できませんでした",
  "ProfileView.unlinked": "{method}の連携を解除しました",
  "ProfileView.methodUnlinked": "ログイン方法の連携を解除しました",
  "ProfileView.unlinkedBody": "この方法でログインしていたデバイスはログアウトされました。",
  "ProfileView.signedOut": "ログアウトしました",
  "ProfileView.deviceSignedOut": "そのデバイスはログアウトされました。",
  "ProfileView.othersSignedOut": "他のすべてのデバイスがログアウトされました。",
  "ProfileView.profileSaved": "プロフィールを保存しました",
  "ProfileView.profileSavedBody": "プロフィールを更新しました。",
  "ProfileView.passwordChanged": "パスワードを変更しました",
  "ProfileView.tokensRevoked": { "other": "APIトークンとアプリ{count}件を取り消しました。" },
  "ProfileView.usePassword": "次回のログインからは新しいパスワードを使ってください。",
  "ProfileView.passwordSet": "パスワードを設定しました",
  "ProfileView.passwordSetBody":
    "メールアドレスとこのパスワードでもログインできるようになりました。",
  "ProfileView.accountDeleted": "アカウントを削除しました",
  "ProfileView.accountDeletedBody":
    "{day}に完全に削除されます。アカウントを残したい場合は、それまでにログインしてください。",
  "ProfileView.guestDeleted": "ゲストアカウントを削除しました",
  "ProfileView.guestDeletedBody": "中のデータはすべて削除されました。",
  "ProfileView.emailVerified": "メールアドレスを確認しました",
  "ProfileView.emailVerifiedBody": "メールアドレスの確認が完了しました。",
  "ProfileView.tokenRevoked": "トークンを取り消しました",
  "ProfileView.tokenRevokedBody": "「{name}」はもう使えません。",
  "ProfileView.appRevoked": "アクセスを取り消しました",
  "ProfileView.appRevokedBody": "{app}はあなたのグループを使えなくなりました。",
  "ProfileView.credentialsDeleted": "認証情報を削除しました",
  "ProfileView.credentialsDeletedBody": "「{name}」は接続できなくなりました。",
  "TelegramNotification.open": "開く",
  "TelegramBot.linkButton": "連携する",
  "TelegramBot.confirmNameAddress":
    "このTelegramを{app}の{name}さんのアカウント（{address}）と連携しますか？ご自身のアカウントの場合のみ「{button}」を押してください。心当たりがない場合は、このメッセージを無視してください。",
  "TelegramBot.confirmName":
    "このTelegramを{app}の{name}さんのアカウントと連携しますか？ご自身のアカウントの場合のみ「{button}」を押してください。心当たりがない場合は、このメッセージを無視してください。",
  "TelegramBot.confirmAddress":
    "このTelegramを{app}のアカウント（{address}）と連携しますか？ご自身のアカウントの場合のみ「{button}」を押してください。心当たりがない場合は、このメッセージを無視してください。",
  "TelegramBot.confirmAnonymous":
    "このTelegramを、名前もメールアドレスもない{app}のアカウントと連携しますか？ご自身のアカウントの場合のみ「{button}」を押してください。心当たりがない場合は、このメッセージを無視してください。",
  "TelegramBot.linked":
    "完了しました。このチャットはアカウントと連携され、今後はここに通知が届きます。できることを確認するには/helpを送ってください。",
  "TelegramBot.already": "このTelegramアカウントは、すでにご自身のアカウントと連携されています。",
  "TelegramBot.taken":
    "このTelegramアカウントは別のアカウントと連携されています。先に/unlinkを送ってから、もう一度コードを送ってください。",
  "TelegramBot.invalid": {
    "other":
      "そのコードは使えません。入力ミスか、すでに使用済みか、発行から{count}分以上経っている可能性があります。アプリで新しいコードを作成してください。",
  },
  "TelegramBot.stale": {
    "other":
      "このボタンはもう使えません。すでに使用されたか、新しいボタンに置き換えられたか、発行から{count}分以上経ったか、アカウントのパスワードがリセットまたは変更されたか、アカウントが削除またはブロックされた可能性があります。このチャットを連携するには、アプリで新しいコードを作成してください。",
  },
  "TelegramBot.privateOnly": "それは個別チャットで送ってください。",
  "TelegramBot.codeSpent":
    "そのコードは他の人も読める場所に送られたため、使えなくなりました。アプリで新しいコードを作成し、個別チャットで送ってください。",
  "TelegramBot.unlinked":
    "連携を解除しました。このチャットには、アカウントからの通知は届かなくなります。",
  "TelegramBot.notLinked": "このTelegramアカウントは、どのアカウントとも連携されていません。",
  "TelegramBot.howToLink":
    "アカウントを連携するには、{url}を開いて「{action}」を選び、表示されたコードを送ってください。",
  "TelegramBot.hello":
    "こんにちは！アカウントは連携済みです。できることを確認するには/helpを送ってください。",
  "TelegramBot.helloName":
    "こんにちは、{name}さん！アカウントは連携済みです。できることを確認するには/helpを送ってください。",
  "AccountDelete.members": "まだ他の人が使っています。譲渡するか、メンバーを外してください。",
  "AccountDelete.subscription": "有料プランが残っています。先にプランを解約してください。",
  "AccountDelete.planEnding":
    "プランは解約済みですが、{day}まで続きます。終了するまでお待ちください。",
  "AccountDelete.planEndingPeriod":
    "プランは解約済みですが、期間の終わりまで続きます。終了するまでお待ちください。",
  "AccountDelete.title": "アカウントを削除",
  "AccountDelete.summary": {
    "other":
      "アカウントと、自分だけが使っているグループは、削除をリクエストしてから{count}日後に完全に削除されます。残したい場合は、それまでにログインしてください。",
  },
  "AccountDelete.copyFirst": "先にコピーを残しますか？<link>データをダウンロード</link>。",
  "AccountDelete.deleteHidden": "<hidden>アカウントを</hidden>削除",
  "AccountDelete.checking": "アカウントを確認しています…",
  "AccountDelete.explain": {
    "other":
      "すべてのデバイスからすぐにログアウトされます。アカウントと、自分だけが使っているグループは{count}日後に完全に削除されます。それまでにログインすれば、アカウントを復元できます。他の人のグループに書いたメモはそのまま残り、作成者は「削除されたユーザー」と表示されます。",
  },
  "AccountDelete.deleting": "削除しています…",
  "AccountDelete.blocked": "アカウントを削除する前に、以下の各項目に対応してください。",
  "AccountDelete.personalPlan": "個人プラン",
  "AccountDelete.personalSubscription": "先に個人プランを解約してください。",
  "AccountDelete.personalEnding":
    "プランは解約済みですが、{day}まで有効です。終了までお待ちください。",
  "AccountDelete.personalEndingPeriod":
    "プランは解約済みです。お支払い済みの期間が終了するまでお待ちください。",
} satisfies Catalog

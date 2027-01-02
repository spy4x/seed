import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "ログインできませんでした。もう一度お試しください。",
  "OAuthNotice.linked": "連携しました。今後はこの方法でログインできます。",
  "OAuthNotice.linkExists": "すでに連携済みです。これまでどおりログインできます。",
  "OAuthNotice.linkTaken":
    "連携できませんでした。そのアカウントは、ここの別のアカウントとすでに連携されています。",
  "OAuthNotice.busy": "試行回数が多すぎます。1分ほど待ってから、もう一度お試しください。",
  "OAuthNotice.kept":
    "ログイン方法を追加しました。今後はどのデバイスからでもこの方法でログインできます。",
  "OAuthNotice.guestTaken": "そのログイン方法は別のアカウントのものです。",
  "PasswordResetScreen.forgotFailed": "コードを送信できませんでした",
  "PasswordResetScreen.resetFailed": "パスワードを変更できませんでした",
  "PasswordResetScreen.sentTitle": "パスワード再設定コードを入力",
  "PasswordResetScreen.sent":
    "<email>{email}</email>で登録されたアカウントがあれば、そのアドレスにコードを送信しました。",
  "PasswordResetScreen.forgotDescription": {
    "other":
      "登録したメールアドレスを入力してください。新しいパスワードを設定するためのコードをお送りします。コードは{count}分間有効です。",
  },
  "PasswordResetScreen.remembered": "思い出しましたか？<link>ログインに戻る</link>",
  "PasswordResetScreen.send": "コードを送信",
  "PasswordResetScreen.doneTitle": "パスワードを変更しました",
  "PasswordResetScreen.done":
    "すべてのデバイスからログアウトしました。新しいパスワードでログインしてください。",
  "PasswordResetScreen.signIn": "ログイン",
  "PasswordResetScreen.chooseTitle": "新しいパスワードを設定",
  "PasswordResetScreen.choose":
    "<email>{email}</email>のパスワードです。保存すると、すべてのデバイスからログアウトされます。",
  "PasswordResetScreen.expired": "時間切れですか？<link>新しいコードを受け取る</link>",
  "PasswordResetScreen.tookTooLong": "時間切れです。新しいコードを受け取ってください。",
  "PasswordResetScreen.newPassword": "新しいパスワード",
  "PasswordResetScreen.newPasswordHint": "{min}〜{max}文字。",
  "PasswordResetScreen.saving": "保存しています…",
  "PasswordResetScreen.save": "新しいパスワードを保存",
  "ProviderProof.passkey": "パスキー",
  "ProviderProof.link": "メールのコード",
  "ProviderProof.fresh": "少し前に{methods}でログインしたため、パスワードは不要です。",
  "ProviderProof.needed": {
    "other":
      "このアカウントには、確認に使えるパスワードがありません。もう一度{methods}でログインしてから、{count}分以内にここに戻ってください。",
  },
  "ProviderProof.passkeyAgain": "もう一度パスキーでログイン",
  "ProviderProof.providerAgain": "もう一度{provider}でログイン",
  "SignInCodeScreen.sendFailed":
    "コードを送信できませんでした。少し待ってからもう一度お試しください。",
  "SignInCodeScreen.title": "メールのコードでログイン",
  "SignInCodeScreen.description":
    "ここに入力するコードをメールでお送りします。そのメールアドレスのアカウントがまだない場合は、コードで作成されます。",
  "SignInCodeScreen.ratherPassword": "パスワードを使いますか？<link>ログインに戻る</link>",
  "SignInCodeScreen.submit": "コードをメールで受け取る",
  "SignInCodeScreen.confirmTitle": "本人確認",
  "SignInCodeScreen.confirmDescription":
    "<email>{email}</email>にコードをお送りします。次の画面でそのコードを入力して、本人確認を完了してください。",
  "CodeStep.sent": "<email>{email}</email>にコードを送信しました。",
  "CodeStep.invalid":
    "コードは英字、数字、-、_ からなる8文字です。確認して、もう一度お試しください。",
  "SignInCodeScreen.guest":
    "ゲストとしてアプリを使っています。ログインすると、ここで作ったものはこのメールアドレスで保存されます。このメールアドレスのアカウントがすでにある場合は、先にお尋ねします。",
  "CodeStep.deadTitle": "このコードはもう使えません",
  "CodeStep.dead": {
    "other":
      "コードは{count}分間、1回だけ使えます。間違えられるのは数回までです。新しいコードを受け取り、いちばん新しいメールに記載されたコードを使ってください。",
  },
  "CodeStep.differentEmail": "別のメールアドレスを使う",
  "SignInMethods.failed": "ログイン方法を変更できませんでした",
  "SignInMethods.loadFailed":
    "ログイン方法を読み込めませんでした。接続を確認して、もう一度お試しください。",
  "SignInMethods.renameFailed": "名前を保存できませんでした。もう一度お試しください。",
  "SignInMethods.password": "パスワード",
  "SignInMethods.passkey": "パスキー",
  "SignInMethods.title": "ログイン方法",
  "SignInMethods.reloading": "ログイン方法を読み込んでいます…",
  "SignInMethods.loading": "ログイン方法を読み込んでいます…",
  "SignInMethods.removeNamed": "<name>{name}を</name>削除",
  "SignInMethods.unlinkNamed": "<name>{name}の</name>連携を解除",
  "SignInMethods.addPasskey": "パスキーを追加",
  "SignInMethods.link": "{provider}と連携",
  "SignInMethods.linkTitle": "連携",
  "SignInMethods.offline": "パスキーの追加にはインターネット接続が必要です。",
  "SignInMethods.cancelled": "パスキーは追加されませんでした。",
  "SignInMethods.added":
    "パスキーを「<name>{name}</name>」として追加しました。必要に応じて名前を変更できます。",
  "SignInMethods.passkeyAsks":
    "パスキーは新たなログイン方法になるため、先にパスワードの入力をお願いしています。",
  "SignInMethods.linkAsks":
    "連携したアカウントは新たなログイン方法になるため、先にパスワードの入力をお願いしています。",
  "SignInMethods.opening": "開いています…",
  "SignInMethods.continueTo": "{provider}に進む",
  "SignInMethods.removeTitle": "「{name}」を削除しますか？",
  "SignInMethods.unlinkTitle": "{name}の連携を解除しますか？",
  "SignInMethods.remove":
    "このパスキーではログインできなくなり、このパスキーでログインしていたすべてのデバイスがログアウトされます。パスワードマネージャーからも削除してください。",
  "SignInMethods.removeCurrent":
    "このパスキーではログインできなくなり、このデバイスを含め、このパスキーでログインしていたすべてのデバイスがログアウトされます。パスワードマネージャーからも削除してください。",
  "SignInMethods.unlinkCurrent":
    "このデバイスには{name}でログインしているため、この方法を使っていた他のすべてのデバイスとともに、このデバイスもログアウトされます。",
  "SignInMethods.unlink":
    "{name}でログインしていたすべてのデバイスがログアウトされます。このデバイスはログインしたままです。",
  "SignInMethods.removing": "削除しています…",
  "SignInMethods.unlinking": "連携を解除しています…",
  "SignInMethods.removePasskey": "パスキーを削除",
  "SignInMethods.unlinkButton": "連携を解除",
  "SignInMethods.rename": "{name}の名前を変更",
  "SignInMethods.passkeyName": "パスキーの名前",
  "SignInMethods.addedUsed": "<added></added>に追加 · 最終使用<used></used>",
  "SignInMethods.addedUnused": "<added></added>に追加 · 未使用",
  "SignInMethods.addedLinked": "<added></added>に追加",
  "SignInMethods.usedHere": "このデバイスで使用中",
  "SignInMethods.linkedAccount": "連携済みのアカウント",
  "SignInMethods.onlyPasskey": "これが唯一のログイン方法のため、削除できません。",
  "SignInMethods.onlyLinked": "これが唯一のログイン方法のため、連携を解除できません。",
  "SignInMethods.passkeyNotSaved": "パスキーを保存できませんでした。もう一度お試しください。",
  "SignInMethods.passkeyOnDevice": "このデバイスには、このアカウントのパスキーがすでにあります。",
  "SignInReview.notice":
    "パスワードを再設定しました。ほかの方法でも引き続きアカウントにアクセスできます。",
  "SignInReview.review": "確認",
  "SignInReview.title": "アカウントにアクセスするほかの方法",
  "SignInReview.intro":
    "<date></date>にパスワードを再設定しました。自分で追加したものは残してください。心当たりがなければ削除してください。後から追加し直せます。",
  "SignInReview.someInSecurity": "「セキュリティ」でログイン方法を管理",
  "SignInReview.removing":
    "削除すると、これらの方法でログインしたすべての端末でログアウトします。パスワードは引き続き使えます。",
  "SignInReview.removingCurrent":
    "削除すると、この端末を含め、これらの方法でログインしたすべての端末でログアウトします。パスワードでログインし直してください。",
  "SignInReview.passkeysToo": "削除したパスキーは、パスワードマネージャーからも削除してください。",
  "SignInReview.telegramToo":
    "あなたの代わりに操作できるTelegramチャットの連携も解除されます。チャットの連携だけを解除するには、プロフィールの「通知」を開いてください。",
  "SignInReview.telegramOnly":
    "削除すると、通知を受け取り、あなたの代わりに操作できるTelegramチャットの連携が解除されます。パスワードは引き続き使えます。チャットを再び使うには、プロフィールの「通知」で連携し直してください。",
  "SignInReview.password": "新しいパスワード",
  "SignInReview.passwordHint": "どちらを選ぶ場合もパスワードが必要です。",
  "SignInReview.removeAll": "すべて削除",
  "SignInReview.removeBusy": "削除しています…",
  "SignInReview.keepAll": "すべて残す",
  "SignInReview.keepBusy": "保存しています…",
  "SignInReview.failed": "選択内容を保存できませんでした。もう一度お試しください。",
  "SignInReview.removed": "アカウントから削除しました",
  "SignInReview.removedBody":
    "この方法でログインしていたデバイスはログアウトされました。パスワードは引き続き使えます。",
  "SignInReview.removedHere":
    "このデバイスもログアウトされました。パスワードでログインしてください。",
  "SignInReview.kept": "何も削除していません",
  "SignInReview.telegramRemoved":
    "Telegramチャットの連携を解除しました。パスワードは引き続き使えます。",
  "SignInReview.keptBody": "プロフィールでいつでも個別に削除できます。",
  "SignUpCodeScreen.checkFailed": "コードを確認できませんでした",
  "SignUpCodeScreen.offline": "サーバーに接続できません。もう一度お試しください。",
  "SignUpCodeScreen.title": "受信トレイを確認してください",
  "SignUpCodeScreen.loading": "読み込んでいます…",
  "SignUpCodeScreen.code": "コード",
  "SignUpCodeScreen.checking": "確認しています…",
  "SignUpCodeScreen.resend": "新しいコードを送信",
  "SignUpCodeScreen.resendFailed": "新しいコードを送信できませんでした",
  "SignUpCodeScreen.existsTitle": "すでにアカウントをお持ちです",
  "SignUpCodeScreen.exists":
    "<email>{email}</email>のアカウントはすでにあります。新しいアカウントは作成されていません。",
  "SignUpCodeScreen.existsWith":
    "<email>{email}</email>のアカウントはすでにあり、{providers}でログインします。新しいアカウントは作成されていません。",
  "SignUpCodeScreen.signInInstead": "ログインする",
  "SignUpCodeScreen.expiredTitle": "この登録手続きは期限切れです",
  "SignUpCodeScreen.expired": {
    "other": "{count}分以上かかったか、コードの入力ミスが多すぎました。何も作成されていません。",
  },
  "SignUpCodeScreen.startAgain": "最初からやり直す",
  "SignUpCodeScreen.label": "<label>{label}</label> のマークが付いたメールだけを使ってください。",
  "SignedInDevices.failed": "そのデバイスをログアウトできませんでした",
  "SignedInDevices.savedTitle": "保存されたデバイス一覧",
  "SignedInDevices.savedBody":
    "サーバーに接続できません。このデバイスに保存された一覧（{time}時点）を表示しています。それ以降にログインまたはログアウトしたデバイスは含まれていません。",
  "SignedInDevices.title": "ログイン中のデバイス",
  "SignedInDevices.description":
    "アカウントにログインしている場所です。心当たりのないデバイスはログアウトしてください。",
  "SignedInDevices.loading": "デバイスを読み込んでいます…",
  "SignedInDevices.signOutDevice": "<device>{device}から</device>ログアウト",
  "SignedInDevices.signingOut": "ログアウトしています…",
  "SignedInDevices.signOutOthers": "他のすべてのデバイスからログアウト",
  "SignedInDevices.othersTitle": "他のすべてのデバイスからログアウトしますか？",
  "SignedInDevices.othersMessage": {
    "other":
      "他のデバイス{count}台では、再びログインするのにパスワードが必要になります。このデバイスはログインしたままです。",
  },
  "SignedInDevices.signOut": "ログアウト",
  "SignedInDevices.oneTitle": "{device}からログアウトしますか？",
  "SignedInDevices.oneMessage": "そのデバイスで再びログインするには、パスワードが必要になります。",
  "SignedInDevices.thisDevice": "このデバイス",
  "SignedInDevices.lastActive": "最終アクティブ<when></when>",
  "SignedInDevices.ip": "<label>IPアドレス</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "{app}を接続 · {product}",
  "ApprovalPage.title": "{app}を{product}に接続しますか？",
  "ApprovalPage.selfNamed":
    "このアプリは「<name>{selfName}</name>」と名乗っています。この名前は確認していません。",
  "ApprovalPage.ownCredentials": "この認証情報は{date}にあなたが作成しました。",
  "ApprovalPage.signedInAs": "ログイン中のアカウント",
  "ApprovalPage.sendsBackTo": "戻り先",
  "ApprovalPage.thisComputer": "このコンピューター（{redirectHost}）",
  "ApprovalPage.accessEnds": "アクセス権の期限",
  "ApprovalPage.accessEndsValue": "{date}、または取り消すまで",
  "ApprovalPage.replaces":
    "{date}に{app}を承認済みです。アプリが再び接続すると、今回の承認が前回の承認に置き換わります。",
  "ApprovalPage.oneAccount":
    "1つのグループで使える{app}のアカウントは1つです。同じグループに2つ目のアカウントを接続すると、最初のアカウントは使えなくなります。",
  "ApprovalPage.oneGroup": "グループ「<name>{group}</name>」の中だけで動作します。",
  "ApprovalPage.group": "グループ",
  "ApprovalPage.groupHint": "このグループの中だけで動作します。",
  "ApprovalPage.access": "アクセス権",
  "ApprovalPage.accessHint": "<label>{label}。</label>{text}",
  "ApprovalPage.readOnlyHint": "グループのメモを閲覧できます。変更はできません。",
  "ApprovalPage.readWriteHint": "メモの追加と編集もできます。削除はできません。",
  "ApprovalPage.readOnlyDataHint": "グループのデータを閲覧できます。変更はできません。",
  "ApprovalPage.readWriteDataHint": "グループのデータの追加と編集もできます。",
  "ApprovalPage.cannot":
    "パスワード、プロフィール、ほかのグループの情報がアプリに渡ることはありません。",
  "ApprovalPage.data":
    "{app}が読み取った内容は、アプリの提供会社に送信され、その会社の規約に従って扱われます。アクセス権を取り消すと新たな読み取りは止まりますが、送信済みの内容は削除されません。",
  "ApprovalPage.loopbackTitle": "お使いのコンピューター上のプログラムを接続します",
  "ApprovalPage.loopback":
    "このコンピューターで今{app}を使っている場合だけ承認してください。別のプログラムがその名前を使っている可能性があります。",
  "ApprovalPage.startedByYou":
    "ご自身が{app}で今この操作を始めた場合だけ承認してください。このリンクが誰かから送られてきた場合は、キャンセルしてください。",
  "ApprovalPage.password": "パスワード",
  "ApprovalPage.passwordHint":
    "アプリに見られることはありません。ほかの人が勝手にアプリを承認できないようにするための確認です。",
  "ApprovalPage.code": "認証アプリのコード",
  "ApprovalPage.approve": "アクセスを承認",
  "ApprovalPage.cancel": "キャンセル",
  "ApprovalPage.groupMissing": "アプリを使うグループを選んでください。",
  "ApprovalPage.passwordMissing": "アクセスを承認するにはパスワードを入力してください。",
  "ApprovalPage.codeMissing": "パスワードをもう一度入力し、認証アプリのコードも入力してください。",
  "ApprovalPage.codeInvalid":
    "コードが正しくありません。パスワードをもう一度入力し、新しいコードを入力してください。",
  "ApprovalPage.lockedMinutes": {
    "other": "間違いが続きました。{count}分後にもう一度お試しください。",
  },
  "ApprovalPage.lockedHours": {
    "other": "間違いが続きました。{count}時間後にもう一度お試しください。",
  },
  "ApprovalPage.failed":
    "サーバー側で問題が発生しました。何も承認されていません。もう一度お試しください。",
  "ApprovalPage.expiredTitle": "このリクエストは期限切れです",
  "ApprovalPage.expiredText": "何も承認されていません。アプリに戻って、もう一度接続してください。",
  "ApprovalPage.unknownTitle": "このアプリを確認できません",
  "ApprovalPage.unknownText":
    "アプリに入力したClient IDを確認してください。認証情報を削除した場合は、新しく作成してください。",
  "ApprovalPage.unreachableTitle": "アプリの情報を取得できませんでした",
  "ApprovalPage.unreachableText":
    "{app}から必要な情報が届きませんでした。数分待ってから、アプリからもう一度接続してください。",
  "ApprovalPage.untrustedTitle": "このアプリはこの方法では接続できません",
  "ApprovalPage.untrustedText":
    "{app}は、このサーバーの信頼済みアプリの一覧にありません。アプリにClient IDとClient secretを入力できる場合は、プロフィールでこのアプリ用の認証情報を作成してください。",
  "ApprovalPage.redirectTitle": "リダイレクト先のアドレスが一致しません",
  "ApprovalPage.redirectText":
    "データを守るため、ここで処理を止めました。アプリからもう一度接続してください。何度も起こる場合は、アプリの開発元にお知らせください。",
  "ApprovalPage.redirectOwnText":
    "データを守るため、ここで処理を止めました。この認証情報を削除し、アプリに表示されているとおりのアドレスで新しく作成してください。",
  "ApprovalPage.notYoursTitle": "この認証情報は別のアカウントのものです",
  "ApprovalPage.notYoursText":
    "承認できるのは、作成したアカウントだけです。ご自身のアカウントの場合は、そのアカウントでログインして、もう一度接続してください。そうでない場合は、ご自身の認証情報を作成してください。",
  "ApprovalPage.noGroupTitle": "先にグループが必要です",
  "ApprovalPage.noGroupText":
    "アプリは1つのグループの中で動作しますが、まだどのグループにも参加していません。グループを作成してから、アプリからもう一度接続してください。",
  "ApprovalPage.noPasswordTitle": "先にパスワードを設定してください",
  "ApprovalPage.noPasswordText":
    "アプリの承認にはパスワードが必要ですが、このアカウントには設定されていません。プロフィールで設定してから、アプリからもう一度接続してください。",
  "ApprovalPage.limitTitle": "トークンとアプリの上限に達しました",
  "ApprovalPage.limitText":
    "同時に使えるのは{max}件までです。使わなくなったものを取り消してから、アプリからもう一度接続してください。",
  "ApprovalPage.brokenTitle": "このリンクは不完全です",
  "ApprovalPage.brokenText":
    "アプリに戻って、もう一度接続してください。コピーしたリンクは使わないでください。",
  "ApprovalPage.createGroup": "グループを作成",
  "ApprovalPage.openTokens": "APIトークンとアプリを開く",
  "ApprovalPage.openCredentials": "アプリの認証情報を開く",
  "ApprovalPage.openProduct": "{product}を開く",
  "AuthScreen.demoNote":
    "この公開デモは毎日消去されます。メールアドレスはほかの訪問者にも見えます。",
  "AuthScreen.demoMore": "デモについて詳しく",
  "AuthScreen.demoDetails":
    "新しいアカウントには、自由に試せるサンプルデータが入っています。デモの管理画面も公開されているため、次に消去されるまでは、ほかの訪問者もあなたのメールアドレスとIPアドレスを見られます。",
  "AuthScreen.demoGuestDetails":
    "ゲストかどうかにかかわらず、新しいアカウントにはすべて、自由に試せるサンプルデータが入っています。デモの管理画面も公開されているため、次に消去されるまでは、ほかの訪問者もあなたのメールアドレスとIPアドレスを見られます。",
  "AuthScreen.tryFirst": "まずはアプリを試すか、メールアドレスで新規登録してください。",
  "AuthScreen.invitedTitle": "グループに招待されています",
  "AuthScreen.invitedSignIn": "ログインして招待を確認し、参加してください。",
  "AuthScreen.invitedSignUp":
    "アカウントを作成して招待を確認し、参加してください。すでにアカウントをお持ちの場合は、ログインしてください。",
  "AuthScreen.inviteOnlyTitle": "招待が必要です",
  "AuthScreen.inviteOnly":
    "このサーバーでは、招待された方のみ新規登録できます。メンバーに招待リンクを送ってもらってください。",
  "AuthScreen.signIn": "ログイン",
  "AuthScreen.loginOrUsername": "メールアドレスまたはユーザー名",
  "AuthScreen.email": "メールアドレス",
  "AuthScreen.signInTitle": "おかえりなさい",
  "AuthScreen.signInDescription": "メールアドレスまたはユーザー名でログインしてください。",
  "AuthScreen.signInFailed": "ログインできませんでした。もう一度お試しください。",
  "AuthScreen.signUpTitle": "アカウントを作成",
  "AuthScreen.signUpDescription":
    "必要なのはメールアドレスとパスワードだけです。メールアドレスの確認用にコードをお送りします。",
  "AuthScreen.signUpFailed": "アカウントを作成できませんでした。もう一度お試しください。",
  "AuthScreen.codeTitle": "コードを入力",
  "AuthScreen.codeDescription": "認証アプリを開いて、表示された6桁のコードを入力してください。",
  "AuthScreen.codeFailed": "そのコードは使えませんでした。もう一度お試しください。",
  "AuthScreen.forgotten": "完了しました。このブラウザは前回のログイン方法を記憶しません。",
  "AuthScreen.lastPassword": "前回はパスワード<email>（{email}）</email>でログインしました。",
  "AuthScreen.lastPasskey": "前回はパスキー<email>（{email}）</email>でログインしました。",
  "AuthScreen.lastLink": "前回はメールのコードでログインしました<email>（{email}）</email>。",
  "AuthScreen.emailSignInCode": "ログインコードをメールで受け取る",
  "AuthScreen.emailSignUpCode": "登録コードをメールで受け取る",
  "AuthScreen.lastProvider": "前回は{provider}<email>（{email}）</email>でログインしました。",
  "AuthScreen.forget": "アカウントが違いますか？別のアカウントを使う",
  "AuthScreen.openProfile": "プロフィールを開く",
  "AuthScreen.noCodeTitle": "コードは不要です",
  "AuthScreen.noCodeText": "このログインにはコードは必要ありません。",
  "AuthScreen.signedInTitle": "ログイン済みです",
  "AuthScreen.signedInText": "ここで行う操作はありません。",
  "AuthScreen.newHere": "はじめてですか？<link>アカウントを作成</link>",
  "AuthScreen.haveAccount": "すでにアカウントをお持ちですか？<link>ログイン</link>",
  "AuthScreen.lostDevice": "デバイスをなくしましたか？リカバリーコードを使う",
  "AuthScreen.recoveryTitle": "リカバリーコードを使う",
  "AuthScreen.recoveryHint":
    "2段階認証の設定時に保存したコードを1つ入力してください。各コードは1回だけ使えます。",
  "AuthScreen.recoveryCode": "リカバリーコード",
  "AuthScreen.recoveryMissing": "リカバリーコードを入力してください。",
  "AuthScreen.recoveryRejected":
    "このコードは正しくないか、すでに使用済みです。入力内容を確認するか、別のリカバリーコードをお試しください。",
  "AuthScreen.useAuthenticator": "認証アプリのコードを使う",
  "AuthScreen.sending": "送信しています…",
  "AuthScreen.orCreate": "またはアカウントを作成",
  "AuthScreen.price": "無料プランから始まります。",
  "AuthScreen.seePricing": "料金を見る",
  "AuthScreen.dataProtection": "データの保護について",
  "AuthScreen.createAccount": "アカウントを作成",
  "AuthScreen.connectSignIn": "アプリの接続を続けるにはログインしてください。",
  "AuthScreen.connectSignUp": "アプリの接続を続けるにはアカウントを作成してください。",
  "AuthScreen.connectAgain": "アプリの接続を続けるには、もう一度ログインしてください。",
  "AuthScreen.continue": "続行",
  "AuthScreen.codeHint": "認証アプリに表示された6桁の数字。",
  "AuthScreen.forgotPassword": "パスワードをお忘れですか？",
  "AuthScreen.otherWays": "その他のログイン方法",
  "AuthScreen.waitingDevice": "デバイスの応答を待っています…",
  "AuthScreen.passkey": "パスキーでログイン",
  "AuthScreen.continueWith": "{provider}で続行",
  "Honeypot.label": "この欄は空欄のままにしてください",
  "ConfirmSignUpScreen.failed": "アカウントを作成できませんでした",
  "AppSignInScreen.title": "アプリで完了してください",
  "AppSignInScreen.openApp": "このログインはアプリで始まりました。アプリに戻って完了してください。",
  "AppSignInScreen.signInHere": "代わりにここでログイン",
  "AppSignInScreen.pending": "ログインしています…",
  "ConfirmSignUpScreen.title": "新しいアカウントを作成しますか？",
  "ConfirmSignUpScreen.goneTitle": "確認するものはありません",
  "ConfirmSignUpScreen.gone":
    "このリクエストは10分で期限切れになったか、すでに回答済みです。アカウントは作成されていません。",
  "ConfirmSignUpScreen.backToSignIn": "ログインに戻る",
  "ConfirmSignUpScreen.unknown":
    "この{provider}アカウントは、ここのどのアカウントとも連携されていません。",
  "ConfirmSignUpScreen.unknownColon":
    "この{provider}アカウントは、ここのどのアカウントとも連携されていません：",
  "ConfirmSignUpScreen.goBack":
    "すでにアカウントをお持ちですか？戻っていつもの方法でログインし、プロフィールで{provider}を連携してください。まだ何も作成されていません。",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>このメールアドレスを使っているアカウントがすでにありますが、アドレスが確認されていません。</strong>新しいアカウントを作成すると、そのアカウントはロックされます。パスワードは使えなくなり、ログイン中のデバイスはログアウトされます。そのアカウントを残すには、戻ってそのパスワードでログインし、お送りするコードでメールアドレスを確認してください。",
  "ConfirmSignUpScreen.back": "すでにアカウントがあります。ログインに戻る",
  "ConfirmSignUpScreen.creating": "アカウントを作成しています…",
  "ConfirmSignUpScreen.create": "新しいアカウントを作成",
  "EmailScreen.verifyFailed": "コードを確認できませんでした",
  "EmailScreen.sendFailed": "新しいコードを送信できませんでした",
  "EmailScreen.changeFailed": "メールアドレスを変更できませんでした",
  "EmailScreen.loadFailed": "メールアドレスを読み込めませんでした",
  "EmailScreen.enterCode": "コードを入力",
  "EmailScreen.banner":
    "<email>{email}</email>に送ったコードで、メールアドレスを確認してください。",
  "EmailScreen.tryAgain": "再試行",
  "EmailScreen.changeTitle": "メールアドレスを変更",
  "EmailScreen.addTitle": "メールアドレスを追加",
  "EmailScreen.close": "閉じる",
  "EmailScreen.cancel": "キャンセル",
  "EmailScreen.codeSent": {
    "other":
      "<email>{email}</email>宛てのメールに記載されたコードを入力してください。コードは1回だけ、{count}分間有効です。",
  },
  "EmailScreen.codeResent": "<email>{email}</email>に新しいコードを送信しました。",
  "EmailScreen.codeSentKeep": {
    "other":
      "<email>{email}</email>宛てのメールに記載されたコードを入力してください。コードは1回だけ、{count}分間有効です。それまでは<current>{current}</current>でログインできます。",
  },
  "EmailScreen.verify": "メールアドレスを確認",
  "EmailScreen.noMail": "届いていませんか？<button>新しいコードを送信</button>",
  "EmailScreen.changeProvider":
    "新しいメールアドレスにコードをお送りします。コードを入力すると、メールアドレスが変更されます。ログインには引き続き{providers}を使えます。",
  "EmailScreen.changeKeep":
    "新しいメールアドレスにコードをお送りします。コードを入力するまでは、<current>{current}</current>でログインできます。",
  "EmailScreen.changeNew":
    "新しいメールアドレスにコードをお送りします。コードを入力すると、そのメールアドレスでログインするようになります。",
  "EmailScreen.newAddress": "新しいメールアドレス",
  "EmailScreen.currentPassword": "現在のパスワード",
  "EmailScreen.sendCode": "コードを送信",
  "EmailScreen.verified": "確認済み",
  "EmailScreen.notVerified": "未確認",
} satisfies Catalog

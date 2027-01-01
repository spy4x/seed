import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "ApiDocsLink.newTab": "（新しいタブで開きます）",
  "ApiTokenNewScreen.title": "新しいAPIトークン",
  "ApiTokenNewScreen.copyTitle": "トークンをコピーしてください",
  "ApiTokenNewScreen.back": "APIトークンとアプリに戻る",
  "ApiTokenNewScreen.intro": "トークンを使うと、スクリプトがAPI経由で1つのグループを利用できます。",
  "ApiTokenNewScreen.docs": "APIドキュメントを読む",
  "ApiTokenNewScreen.loadingGroups": "グループを読み込んでいます…",
  "ApiTokenNewScreen.noGroup": "トークンを作成できるグループに参加していません。",
  "ApiTokenNewScreen.backToProfile": "プロフィールに戻る",
  "ApiTokenNewScreen.offlineTitle": "オフラインです",
  "ApiTokenNewScreen.offline":
    "トークンの作成にはインターネット接続が必要です。オンラインに戻ってから、もう一度お試しください。",
  "ApiTokenNewScreen.name": "名前",
  "ApiTokenNewScreen.nameHint":
    "「バックアップ用スクリプト」のように、トークンを見分けるための名前です。",
  "ApiTokenNewScreen.nameMissing": "名前を入力してください。",
  "ApiTokenNewScreen.group": "グループ",
  "ApiTokenNewScreen.access": "アクセス権限",
  "ApiTokenNewScreen.expiresAfter": "有効期限",
  "ApiTokenNewScreen.days": {
    "other": "{count}日",
  },
  "ApiTokenNewScreen.never": "無期限",
  "ApiTokenNewScreen.password": "現在のパスワード",
  "ApiTokenNewScreen.passwordHint":
    "トークンはパスワードなしで使えるため、作成する前にパスワードの入力をお願いしています。",
  "ApiTokenNewScreen.passwordMissing": "トークンを作成するには、パスワードを入力してください。",
  "ApiTokenNewScreen.createFailed": "トークンを作成できませんでした。もう一度お試しください。",
  "ApiTokenNewScreen.cancel": "キャンセル",
  "ApiTokenNewScreen.creating": "作成しています…",
  "ApiTokenNewScreen.create": "トークンを作成",
  "ApiTokenNewScreen.copyNow":
    "今すぐこのトークンをコピーして、安全な場所に保管してください。二度と表示できません。",
  "ApiTokenNewScreen.copy": "トークンをコピー",
  "ApiTokenNewScreen.copied": "トークンをコピーしました",
  "ApiTokenNewScreen.sendAs": "<code>{header}</code>として送信してください。",
  "ApiTokenNewScreen.yourToken": "トークン",
  "ApiTokenNewScreen.quickStart": "クイックスタートを見る",
  "ApiTokenNewScreen.done": "完了",
  "ApiTokenNewView.leaveTitle": "コピーせずに移動しますか？",
  "ApiTokenNewView.leaveMessage": "このトークンは二度と表示できません。",
  "ApiTokenNewView.leave": "移動する",
  "ApiTokenNewView.stay": "このままにする",
  "ApiTokenNewView.discardTitle": "変更を破棄しますか？",
  "ApiTokenNewView.discardMessage": "このトークンはまだ作成されていません。",
  "ApiTokenNewView.discard": "変更を破棄",
  "ApiTokenNewView.keepEditing": "編集を続ける",
  "ApiTokens.failed":
    "トークンとアプリを読み込めないか、変更できませんでした。もう一度お試しください。",
  "ApiTokens.savedCopyTitle": "保存されたトークンとアプリの一覧",
  "ApiTokens.savedCopyBody":
    "サーバーに接続できません。このデバイスに保存された一覧（{time}時点）を表示しています。それ以降に追加または取り消したものは含まれていません。",
  "ApiTokens.connectApp": "アプリを接続する",
  "ApiTokens.new": "新しいトークン",
  "ApiTokens.howToUse": "トークンの使い方",
  "ApiTokens.loading": "トークンとアプリを読み込んでいます…",
  "ApiTokens.emptyTitle": "アクセスを許可したものはまだありません",
  "ApiTokens.emptyText":
    "スクリプト用にトークンを作成するか、ClaudeやGeminiなどのアプリを接続します。どちらも1つのグループで動作します。",
  "ApiTokens.revokeFailed": "「{name}」を取り消せませんでした。{reason}",
  "ApiTokens.stillApproved":
    "このアプリは複数回承認されていて、まだアクセスできます。一覧で取り消してください。",
  "ApiTokens.alreadyEnded":
    "「{name}」にはもうアクセス権がありません。取り消すものは残っていません。",
  "ApiTokens.revokeNamed": "取り消す<name>：{name}</name>",
  "ApiTokens.appBadge": "アプリ",
  "ApiTokens.selfNamed": "「<name>{selfName}</name>」と名乗っています",
  "ApiTokens.passwordRevokes":
    "パスワードを変更または再設定すると、すべてのトークンとアプリが取り消されます。",
  "ApiTokens.revokeTitle": "「<name>{name}</name>」を取り消しますか？",
  "ApiTokens.revokeMessage":
    "このトークンを使っているものは、すぐに動かなくなります。この操作は元に戻せません。",
  "ApiTokens.revoke": "取り消す",
  "ApiTokens.revokeAppTitle": "「<name>{name}</name>」のアクセスを取り消しますか？",
  "ApiTokens.revokeAppMessage":
    "今後、あなたのグループを使えなくなります。すでに読み取った内容は、提供元の会社に残ります。もう一度使うには、接続し直してください。",
  "ApiTokens.revokeApp": "アクセスを取り消す",
  "ApiTokens.cancel": "キャンセル",
  "ApiTokens.readWrite": "読み書き",
  "ApiTokens.readOnly": "読み取り専用",
  "ApiTokens.expires": "有効期限<date>{date}</date>",
  "ApiTokens.neverExpires": "無期限",
  "ApiTokens.lastUsed": "最終使用<when>{when}</when>",
  "ApiTokens.neverUsed": "未使用",
  "AppCredentials.title": "アプリの認証情報",
  "AppCredentials.text": "アプリ用に作成したClient IDとClient secretです。",
  "AppCredentials.redirect": "戻り先：<host>{redirectHost}</host>",
  "AppCredentials.created": "<date>{date}</date>に作成",
  "AppCredentials.deleteFailed": "「{name}」を削除できませんでした。{reason}",
  "AppCredentials.alreadyDeleted": "認証情報「{name}」はすでに削除されています。",
  "AppCredentials.deleteNamed": "削除<name>：{name}</name>",
  "AppCredentials.deleteTitle": "認証情報「<name>{name}</name>」を削除しますか？",
  "AppCredentials.deleteMessage":
    "これを使っているアプリはすぐにアクセスできなくなります。元に戻せませんが、新しく作成できます。",
  "AppCredentials.delete": "認証情報を削除",
  "AppCredentials.cancel": "キャンセル",
  "AppCredentials.failed":
    "アプリの認証情報を読み込めないか、削除できませんでした。もう一度お試しください。",
  "AppNewScreen.title": "アプリを接続する",
  "AppNewScreen.back": "APIトークンとアプリに戻る",
  "AppNewScreen.intro":
    "ClaudeやGeminiなどのAIアシスタントが、グループの1つを使えるようにします。承認するまで、アシスタントは何も読み取れません。",
  "AppNewScreen.docs": "アプリの接続方法",
  "AppNewScreen.noGroupText":
    "アプリは1つのグループで動作しますが、参加しているグループがありません。",
  "AppNewScreen.addressTitle": "1. サーバーのアドレスをコピーする",
  "AppNewScreen.addressText": "アプリでサーバーのアドレスまたはURLを求められた欄に貼り付けます。",
  "AppNewScreen.address": "サーバーのアドレス",
  "AppNewScreen.copyAddress": "アドレスをコピー",
  "AppNewScreen.addressEnough":
    "アプリが他に何も求めない場合、ここでの作業は完了です。アプリを承認するページに移動します。",
  "AppNewScreen.credentialsTitle": "2. アプリが求める場合は認証情報を作成する",
  "AppNewScreen.credentialsText": "Geminiなど一部のアプリは、Client IDとClient secretも求めます。",
  "AppNewScreen.name": "名前",
  "AppNewScreen.nameHint": "接続するアプリの名前（例：「Gemini」）。",
  "AppNewScreen.nameMissing": "名前を入力してください。",
  "AppNewScreen.redirect": "リダイレクト先のアドレス",
  "AppNewScreen.redirectHint":
    "アプリに「Redirect URI」などとして表示されます。そのまま正確にコピーしてください。",
  "AppNewScreen.redirectMissing": "アプリに表示されたリダイレクト先のアドレスを入力してください。",
  "AppNewScreen.redirectInvalid": "https://で始まる完全なアドレスを入力してください。",
  "AppNewScreen.password": "パスワード",
  "AppNewScreen.passwordHint": "認証情報を作成する前に、本人確認を行います。",
  "AppNewScreen.passwordMissing": "認証情報を作成するには、パスワードを入力してください。",
  "AppNewScreen.noPassword":
    "このアカウントにはパスワードがありません。先にプロフィールで設定してください。",
  "AppNewScreen.cancel": "キャンセル",
  "AppNewScreen.create": "認証情報を作成",
  "AppNewScreen.creating": "作成しています…",
  "AppNewScreen.limit":
    "認証情報は同時に{max}組まで作成できます。使わなくなったものを削除してから、もう一度お試しください。",
  "AppNewScreen.createFailed": "認証情報を作成できませんでした。もう一度お試しください。",
  "AppNewScreen.answerLost":
    "サーバーから応答がありません。認証情報はすでに作成されている可能性があります。もう一度試す前に、プロフィールを確認してください。",
  "AppNewScreen.offline":
    "認証情報を作成するには接続が必要です。オンラインに戻ってから、もう一度お試しください。",
  "AppNewScreen.copyTitle": "認証情報をコピーする",
  "AppNewScreen.copyNow":
    "Client secretを今すぐコピーしてください。後からもう一度見ることはできません。",
  "AppNewScreen.clientId": "Client ID",
  "AppNewScreen.copyId": "Client IDをコピー",
  "AppNewScreen.clientSecret": "Client secret",
  "AppNewScreen.copySecret": "Client secretをコピー",
  "AppNewScreen.copied": "コピーしました",
  "AppNewScreen.copyFailed": "コピーできませんでした。テキストを選択して手動でコピーしてください。",
  "AppNewScreen.next":
    "3つすべてをアプリに貼り付けて接続します。アプリを承認するページに移動します。",
  "AppNewScreen.lostSecret":
    "後でsecretをなくした場合は、この認証情報を削除して新しく作成してください。",
  "AppNewScreen.done": "完了",
  "AppNewView.leaveMessage":
    "Client secretは二度と表示できません。控えていない場合は、この認証情報を削除して新しく作成する必要があります。",
  "AppNewView.discardMessage": "この認証情報はまだ作成されていません。",
} satisfies Catalog

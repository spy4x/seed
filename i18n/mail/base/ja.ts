import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Mail.sentBy": "— 送信元：",
  "Mail.signIn": "ログイン",
  "Mail.openProfile": "プロフィールを開く",
  "Mail.openGroup": "グループを開く",
  "Mail.dontShare":
    "このコードは誰にも教えないでください。{host}からコードをお尋ねすることはありません。",
  "PasswordResetMail.subject": "パスワード再設定用のコード",
  "PasswordResetMail.asked":
    "{host}のアカウントで、パスワードの再設定がリクエストされました。リクエストしたブラウザのタブで、次のコードを入力してください。",
  "PasswordResetMail.valid": {
    "other":
      "このコードは{count}分間、1回だけ使えます。使うと、すべてのデバイスでログアウトされます。",
  },
  "PasswordResetMail.ignore":
    "お心当たりがない場合は、このメールを無視してください。パスワードは変更されません。",
  "PasswordResetNoticeMail.subject": "パスワードの再設定",
  "PasswordResetNoticeMail.asked":
    "{host}の運営チームから、アカウントの新しいパスワードを設定していただくためにお送りしています。",
  "PasswordResetNoticeMail.how":
    "下のページを開いて、このメールアドレスを入力してください。そこでコードをお送りしますので、新しいパスワードを設定してください。",
  "PasswordResetNoticeMail.button": "パスワードを再設定",
  "PasswordResetNoticeMail.ignore":
    "新しいパスワードが不要な場合は、このメールを無視してください。パスワードは変更されません。",
  "SignInCodeMail.subject": "{host}のログインコード",
  "SignInCodeMail.asked":
    "{when}に、このメールアドレスで{host}へのログインがリクエストされました。リクエストしたブラウザのタブで、次のコードを入力してください。",
  "SignInCodeMail.valid": {
    "other":
      "このコードは{count}分間、1回だけ使えます。このメールアドレスのアカウントがまだない場合は、新しく作成されます。",
  },
  "SignInCodeMail.ignore":
    "お心当たりがない場合は、このメールを無視してください。コードがなければ誰もログインできません。",
  "EmailCodeMail.subject": "メールアドレス確認用のコード",
  "EmailCodeMail.asked": "メールアドレスを確認するには、{host}でこのコードを入力してください。",
  "EmailCodeMail.valid": {
    "other": "コードは1回だけ、{count}分間有効です。",
  },
  "EmailCodeMail.ignore":
    "お心当たりがない場合は、このメールを無視してください。何も変更されません。",
  "EmailCodeMail.label":
    "このコードは、{label} のマークが付いた登録用です。登録ページに同じマークが表示されている場合にのみ使ってください。",
  "InvitationMail.subject": "「{group}」への招待が届いています",
  "InvitationMail.invited":
    "<strong>{who}</strong>さんから、{host}の「{group}」に{role}として招待されました。",
  "InvitationMail.invitedNoName": "{host}の「{group}」に{role}として招待されました。",
  "InvitationMail.open": {
    "other": "{count}日以内に招待を開いて、参加するか辞退するかを選んでください。",
  },
  "InvitationMail.button": "招待を開く",
  "InvitationMail.account":
    "この招待はこのメールアドレス宛てです。このメールアドレスを使っているアカウントで承認してください。",
  "InvitationMail.ignore": "参加しない場合は、このメールを無視してください。",
  "AccountDeletionMail.subject": "アカウントは{date}に削除されます",
  "AccountDeletionMail.asked":
    "ご依頼どおり、{host}のアカウントは<strong>{date}</strong>に完全に削除されます。",
  "AccountDeletionMail.keep":
    "気が変わりましたか？それまでにログインすれば、アカウントはそのまま残ります。",
  "AccountDeletionMail.notYou":
    "お心当たりがない場合は、今すぐログインしてアカウントを残し、パスワードを変更してください。",
  "AccountRestoredMail.subject": "アカウントの削除は取り消されました",
  "AccountRestoredMail.restored":
    "{host}のアカウントにログインがあったため、アカウントは削除されなくなりました。",
  "AccountRestoredMail.notYou":
    "ご自身でない場合は、ログインしてパスワードを変更し、もう一度アカウントを削除してください。",
  "DataExportReadyMail.subject": "データの準備ができました",
  "DataExportReadyMail.ready":
    "<strong>{date}</strong>まで、プロフィールからダウンロードできます。",
  "DataExportReadyMail.notYou":
    "お心当たりがない場合は、パスワードを変更し、ほかのデバイスからログアウトしてください。",
  "SignInMethodMail.passkeyAddedSubject": "アカウントにパスキーが追加されました",
  "SignInMethodMail.passkeyAdded":
    "{when}に、{host}のアカウントにパスキーが追加されました。今後はこのパスキーでログインできます。",
  "SignInMethodMail.passkeyAddedNotYou":
    "ご自身でない場合は、プロフィールでパスキーを削除し、パスワードを変更してください。",
  "SignInMethodMail.passkeyRemovedSubject": "アカウントからパスキーが削除されました",
  "SignInMethodMail.passkeyRemoved":
    "{when}に、{host}のアカウントからパスキーが削除されました。このパスキーではもうログインできません。",
  "SignInMethodMail.passkeyRemovedNotYou":
    "ご自身でない場合は、ログインしてパスワードを変更し、パスキーをもう一度追加してください。",
  "SignInMethodMail.linkedSubject": "アカウントに{provider}が連携されました",
  "SignInMethodMail.linked":
    "{when}に、{host}のアカウントに{provider}が連携されました。今後はこの方法でもログインできます。",
  "SignInMethodMail.linkedNotYou":
    "ご自身でない場合は、プロフィールで{provider}の連携を解除し、パスワードを変更してください。",
  "SignInMethodMail.unlinkedSubject": "アカウントと{provider}の連携が解除されました",
  "SignInMethodMail.unlinked":
    "{when}に、{host}のアカウントと{provider}の連携が解除されました。今後はこの方法ではログインできません。",
  "SignInMethodMail.unlinkedNotYou":
    "ご自身でない場合は、ログインしてパスワードを変更し、{provider}をもう一度連携してください。",
  "EmailChangedMail.subject": "ログイン用メールアドレスが変更されました",
  "EmailChangedMail.changed":
    "{when}に、{host}のアカウントのログイン用メールアドレスが変更されました。",
  "EmailChangedMail.notYou":
    "ご自身でない場合は、別の方法でログインして元のメールアドレスに戻し、パスワードを変更するか、{host}の運営チームまでご連絡ください。",
  "ApiTokenMail.subject": "新しいAPIトークンが作成されました",
  "ApiTokenMail.created":
    "{host}のアカウントで、「{name}」という名前のAPIトークンが作成されました。",
  "ApiTokenMail.readUntil":
    "このトークンはグループ「{group}」を閲覧でき、{date}に期限切れになります。",
  "ApiTokenMail.readForever": "このトークンはグループ「{group}」を閲覧でき、有効期限はありません。",
  "ApiTokenMail.writeUntil":
    "このトークンはグループ「{group}」を閲覧・変更でき、{date}に期限切れになります。",
  "ApiTokenMail.writeForever":
    "このトークンはグループ「{group}」を閲覧・変更でき、有効期限はありません。",
  "ApiTokenMail.notYou":
    "ご自身でない場合は、プロフィールでトークンを取り消し、パスワードを変更してください。パスワードを変更すると、すべてのAPIトークンとアプリのアクセス権が取り消されます。",
  "AppApprovedMail.subject": "アカウントでアプリの利用が承認されました",
  "AppApprovedMail.approved": "{when}に、{host}のアカウントで{app}の利用が承認されました。",
  "AppApprovedMail.read": "このアプリは{date}までグループ「{group}」を閲覧できます。",
  "AppApprovedMail.write": "このアプリは{date}までグループ「{group}」を閲覧・変更できます。",
  "AppApprovedMail.data": "アプリが読み取った内容は、アプリの提供会社に送信されます。",
  "AppApprovedMail.notYou":
    "ご自身でない場合は、プロフィールでアプリのアクセス権を取り消し、パスワードを変更してください。パスワードを変更すると、すべてのAPIトークンとアプリのアクセス権が取り消されます。",
  "AppCredentialsMail.subject": "{host}のアカウントに新しいアプリの認証情報が作成されました",
  "AppCredentialsMail.created":
    "{date}に「{name}」という名前の認証情報が作成されました。アプリはこれを使って、アカウントへのアクセスを求めることができます。あなたが承認するまで、データが読み取られることはありません。",
  "AppCredentialsMail.sendsBackTo": "アプリは{host}に戻ります。",
  "AppCredentialsMail.notYou":
    "ご自身でない場合は、パスワードを変更し、プロフィールで認証情報を削除してください。",
  "PersonalBillingMail.trialWhat":
    "{plan}プランの無料トライアルは<strong>{date}</strong>に終了します。",
  "PersonalBillingMail.trialWithCard":
    "終了後はサブスクリプションが始まり、カードに請求されます。止めるには、それまでにプロフィールで解約してください。",
  "PersonalBillingMail.trialWithoutCard":
    "プランを続けるには、それまでにプロフィールでカードを登録してください。カードを登録した場合、無料トライアルの終了時にサブスクリプションが始まり、カードに請求されます。カードを登録しない場合、無料プランに切り替わります。",
  "PersonalBillingMail.paymentWhat": "{plan}プランのお支払いに失敗しました。",
  "PersonalBillingMail.paymentKept":
    "お支払いを再試行している間、<strong>{date}</strong>まではプランをそのままご利用いただけます。その後も続けるには、プロフィールでカード情報を更新してください。",
  "PersonalBillingMail.paymentFree":
    "無料プランに切り替わりました。プランを元に戻すには、プロフィールでカード情報を更新してください。",
  "PersonalBillingMail.planWhat":
    "{plan}プランは解約され、<strong>{date}</strong>に終了します。その後、無料プランに切り替わります。",
  "PersonalBillingMail.planNext": "気が変わりましたか？それまでにプロフィールで更新できます。",

  "BillingNoticeMail.paidPlan": "有料",
  "BillingNoticeMail.trialSubject": "{plan}プランの無料トライアルは{date}に終了します",
  "BillingNoticeMail.trialWhat":
    "「{group}」の{plan}プランの無料トライアルは<strong>{date}</strong>に終了します。",
  "BillingNoticeMail.trialWithCard":
    "終了後はサブスクリプションが始まり、カードに請求されます。止めるには、それまでにグループのページで解約してください。",
  "BillingNoticeMail.trialWithoutCard":
    "プランを続けるには、それまでにグループのページでカードを登録してください。カードを登録した場合、無料トライアルの終了時にサブスクリプションが始まり、カードに請求されます。カードを登録しない場合、グループは無料プランに切り替わります。",
  "BillingNoticeMail.paymentSubject": "{plan}プランのお支払いに失敗しました",
  "BillingNoticeMail.paymentWhat": "「{group}」の{plan}プランのお支払いに失敗しました。",
  "BillingNoticeMail.paymentKept":
    "お支払いを再試行している間、<strong>{date}</strong>まではプランをそのままご利用いただけます。その後も続けるには、グループのページでカード情報を更新してください。",
  "BillingNoticeMail.paymentFree":
    "グループは無料プランに切り替わりました。プランを元に戻すには、グループのページでカード情報を更新してください。",
  "BillingNoticeMail.planSubject": "{plan}プランは{date}に終了します",
  "BillingNoticeMail.planWhat":
    "「{group}」の{plan}プランは解約され、<strong>{date}</strong>に終了します。その後、グループは無料プランに切り替わります。",
  "BillingNoticeMail.planNext": "気が変わりましたか？それまでにグループのページで更新できます。",
  "GiftEndingMail.subject": "ギフトの{plan}プランは{date}に終了します",
  "GiftEndingMail.what":
    "「{group}」の{plan}プランは無料のギフトとして提供されており、<strong>{date}</strong>に終了します。",
  "GiftEndingMail.next":
    "その後、グループは元のプランに戻ります。グループのページで購読しない限り、無料プランになります。",
  "FeedbackReplyMail.subject": "{host}へのフィードバックに返信しました",
  "FeedbackReplyMail.intro": "{host}からお送りいただいたフィードバックへの返信です。",
  "FeedbackReplyMail.yours": "お送りいただいた内容：",
  "SubscriberConfirmMail.subject": "{host}の購読を確認してください",
  "SubscriberConfirmMail.asked":
    "このメールアドレスで、{host}からのお知らせの購読が申し込まれました。",
  "SubscriberConfirmMail.within": "3日以内に確認すると、配信が始まります。",
  "SubscriberConfirmMail.button": "購読を確認",
  "SubscriberConfirmMail.ignore":
    "お心当たりがない場合は、このメールを無視してください。今後メールが届くことはありません。",
  "SubscriberWelcomeMail.subject": "{host}の購読が完了しました",
  "SubscriberWelcomeMail.subscribed": "{host}からのお知らせの購読が完了しました。",
  "SubscriberWelcomeMail.reason": "このメールは、{host}で購読を申し込まれた方にお送りしています。",
  "SubscriberWelcomeMail.unsubscribe": "購読解除",
  "SubscriberIssue.reason": "このメールは、{host}で購読を申し込まれた方にお送りしています。",
  "SubscriberIssue.readPost": "記事を読む",
  "SubscriberIssue.inShort": "要点",
  "WeeklyDigestMail.subject": "今週のグループの動き",
  "WeeklyDigestMail.intro":
    "前回のダイジェスト以降に、{host}のグループであった、ほかのメンバーの動きをお知らせします。",
  "WeeklyDigestMail.group": "<strong>{group}</strong>：{changes}",
  "WeeklyDigestMail.created": {
    "other": "新しいメモ{count}件",
  },
  "WeeklyDigestMail.edited": {
    "other": "編集されたメモ{count}件",
  },
  "WeeklyDigestMail.joined": {
    "other": "新しいメンバー{count}人",
  },
  "WeeklyDigestMail.more": {
    "other": "ほかに{count}グループにも動きがありました。",
  },
  "WeeklyDigestMail.allGroups": "すべてのグループを見る",
  "WeeklyDigestMail.why":
    "このメールは、週次ダイジェストをオンにした方にお送りしています。ワンクリックでオフにできます：",
  "WeeklyDigestMail.unsubscribe": "週次ダイジェストをオフにする",
} satisfies Catalog

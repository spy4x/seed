import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FooterNewsletter.title": "ニュースレター",
  "FooterNewsletter.lead":
    "{site}に変更があったときに短いメールをお届けします。メールで一度確認するだけで登録でき、購読解除もワンクリックです。",
  "NewsletterForm.email": "メールアドレス",
  "NewsletterForm.placeholder": "you@example.com",
  "NewsletterForm.submit": "購読する",
  "NewsletterForm.honeypot": "この欄は空欄のままにしてください",
  "SubscribeFailure.subscribe": "リンクを送信できませんでした",
  "SubscribeFailure.confirm":
    "購読を確認できませんでした。少し時間をおいて、もう一度お試しください。",
  "SubscribeFailure.unsubscribe":
    "購読を解除できませんでした。少し時間をおいて、もう一度お試しください。",
  "SubscribeForm.sentTitle": "受信トレイを確認してください",
  "SubscribeForm.sentText":
    "購読を確認するためのリンクをお送りしました。リンクの有効期限は3日間です。",
  "SubscribeForm.title": "最新情報をメールで受け取る",
  "SubscribeForm.intro":
    "メールアドレスを入力してください。確認用のリンクをお送りします。どのメールにも購読解除のリンクが付いています。",
  "SubscribeForm.email": "メールアドレス",
  "SubscribeForm.sending": "送信中…",
  "SubscribeForm.submit": "購読する",
  "SubscribeForm.botCheckHandoff":
    "あと一歩です。下の確認が完了すると、このページが自動的に登録を送信します。何も起こらない場合は「購読する」を押してください。",
  "SubscribeForm.botCheckRefused": "人間であることを確認してから、もう一度お試しください。",
  "SubscribeForm.botCheckNoScript":
    "ボット対策の確認にはJavaScriptが必要です。購読するには、ブラウザでJavaScriptを有効にしてください。",
  "SubscribeForm.ticketRefused":
    "フォームの準備ができていなかったため、何も送信されませんでした。数秒待ってから、もう一度「購読する」を押してください。",
  "SubscriptionConfirm.askAgain": "新しいリンクをリクエスト",
  "SubscriptionConfirm.doneTitle": "購読が完了しました",
  "SubscriptionConfirm.doneText":
    "ありがとうございます！購読解除のリンク付きのウェルカムメールをお送りしました。",
  "SubscriptionConfirm.expiredTitle": "このリンクは期限切れです",
  "SubscriptionConfirm.expiredText":
    "確認リンクの有効期限は3日間です。新しいリンクをリクエストしてください。",
  "SubscriptionConfirm.invalidTitle": "このリンクは使えません",
  "SubscriptionConfirm.invalidText":
    "メールのリンクをもう一度開くか、新しいリンクをリクエストしてください。",
  "SubscriptionConfirm.title": "購読の確認",
  "SubscriptionConfirm.question": "{email}に最新情報を送りますか？",
  "SubscriptionConfirm.questionNoEmail": "お使いのメールアドレスに最新情報を送りますか？",
  "SubscriptionConfirm.confirming": "確認中…",
  "SubscriptionConfirm.submit": "確認する",
  "Unsubscribe.doneTitle": "購読を解除しました",
  "Unsubscribe.doneText": "このメールアドレスにお知らせを送ることはもうありません。",
  "Unsubscribe.again": "もう一度購読する",
  "Unsubscribe.invalidText":
    "このメールアドレスはすでに購読解除されている可能性があります。最新のメールにあるリンクを開いてください。",
  "Unsubscribe.title": "購読解除",
  "Unsubscribe.question": "{email}へのお知らせの送信を停止しますか？",
  "Unsubscribe.questionNoEmail": "お使いのメールアドレスへのお知らせの送信を停止しますか？",
  "Unsubscribe.unsubscribing": "購読を解除しています…",
  "Unsubscribe.submit": "購読を解除する",
  "NewsletterPage.title": "ニュースレター",
  "NewsletterPage.description": "{site}ニュースレターの購読を確認、または解除します。",
  "NewsletterPage.subscribeTitle": "{site}ニュースレター：最新情報を短いメールで",
  "NewsletterPage.subscribeDescription":
    "{site}に変更があったときに短いメールをお届けします。リリースした機能、壊れたもの、開発で学んだこと。ダブルオプトインで、購読解除はワンクリックです。",
  "NewsletterPage.about": "ニュースレターについて",
  "NewsletterPage.heading": "{site}の最新情報を短いメールで受け取る",
  "NewsletterPage.lead":
    "リリースした機能、壊れたもの、開発で学んだことを、私自身が書いてお届けします。それ以外のメールは送りません。",
  "NewsletterPage.promiseConfirm":
    "最初にリンクで確認するので、他人が勝手にあなたを登録することはできません。",
  "NewsletterPage.promiseUnsubscribe":
    "どのメールにも、ワンクリックで購読解除できるリンクが付いています。",
  "NewsletterPage.promisePrivate":
    "メールアドレスはこのニュースレターにのみ使い、ほかの用途には使いません。",
  "NewsletterOff.title": "{site}ニュースレター",
  "NewsletterOff.signupUnavailable":
    "現在、一時的に登録できません。1分後にもう一度お試しください。",
  "NewsletterOff.noticeTitle": "ニュースレターは停止中です",
  "NewsletterOff.notice":
    "このサイトでは現在、購読の受け付けとニュースレターの配信を停止しています。再開すれば、確認リンクと購読解除リンクも再び使えるようになります。",
  "NewsletterOff.lead":
    "{site}の変更を知りたい場合は、GitHubでリリースをウォッチしてください。今できることを見ることもできます。",
  "NewsletterOff.releases": "GitHubのリリース",
} satisfies Catalog

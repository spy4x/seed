import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FooterNewsletter.title": "Рассылка",
  "FooterNewsletter.lead":
    "Короткое письмо, когда в {site} что-то меняется. Подписка подтверждается один раз по почте, отписаться можно в один клик.",
  "NewsletterForm.email": "Почта",
  "NewsletterForm.placeholder": "you@example.com",
  "NewsletterForm.submit": "Подписаться",
  "NewsletterForm.honeypot": "Оставьте это поле пустым",
  "SubscribeFailure.subscribe": "Не удалось отправить ссылку",
  "SubscribeFailure.confirm": "Не удалось подтвердить подписку. Попробуйте ещё раз через минуту.",
  "SubscribeFailure.unsubscribe": "Не удалось отписать вас. Попробуйте ещё раз через минуту.",
  "SubscribeForm.sentTitle": "Проверьте почту",
  "SubscribeForm.sentText":
    "Мы отправили ссылку для подтверждения подписки. Она действует три дня.",
  "SubscribeForm.title": "Новости на почту",
  "SubscribeForm.intro":
    "Укажите почту — мы пришлём ссылку, чтобы её подтвердить. В каждом письме есть ссылка, чтобы отписаться.",
  "SubscribeForm.email": "Почта",
  "SubscribeForm.sending": "Отправляем…",
  "SubscribeForm.submit": "Подписаться",
  "SubscribeForm.botCheckHandoff":
    "Ещё один шаг: когда проверка ниже будет пройдена, страница сама отправит вашу подписку. Если ничего не произойдёт, нажмите «Подписаться».",
  "SubscribeForm.botCheckRefused": "Подтвердите, что вы человек, и попробуйте ещё раз.",
  "SubscribeForm.botCheckNoScript":
    "Для проверки на робота нужен JavaScript. Включите его в браузере, чтобы подписаться.",
  "SubscribeForm.ticketRefused":
    "Форма ещё не была готова, поэтому ничего не отправлено. Подождите несколько секунд и снова нажмите «Подписаться».",
  "SubscriptionConfirm.askAgain": "Получить новую ссылку",
  "SubscriptionConfirm.doneTitle": "Вы подписались",
  "SubscriptionConfirm.doneText":
    "Спасибо! Приветственное письмо уже в пути, в нём есть ссылка, чтобы отписаться.",
  "SubscriptionConfirm.expiredTitle": "Срок действия ссылки истёк",
  "SubscriptionConfirm.expiredText": "Ссылка для подтверждения действует три дня. Запросите новую.",
  "SubscriptionConfirm.invalidTitle": "Ссылка не работает",
  "SubscriptionConfirm.invalidText": "Откройте ссылку из письма ещё раз или запросите новую.",
  "SubscriptionConfirm.title": "Подтвердите подписку",
  "SubscriptionConfirm.question": "Присылать новости на {email}?",
  "SubscriptionConfirm.questionNoEmail": "Присылать новости на вашу почту?",
  "SubscriptionConfirm.confirming": "Подтверждаем…",
  "SubscriptionConfirm.submit": "Подтвердить",
  "Unsubscribe.doneTitle": "Вы отписались",
  "Unsubscribe.doneText": "Больше не будем присылать новости на эту почту.",
  "Unsubscribe.again": "Подписаться снова",
  "Unsubscribe.invalidText":
    "Возможно, эта почта уже отписана. Откройте ссылку из последнего письма.",
  "Unsubscribe.title": "Отписка",
  "Unsubscribe.question": "Больше не присылать новости на {email}?",
  "Unsubscribe.questionNoEmail": "Больше не присылать новости на вашу почту?",
  "Unsubscribe.unsubscribing": "Отписываем…",
  "Unsubscribe.submit": "Отписаться",
  "NewsletterPage.title": "Рассылка",
  "NewsletterPage.description": "Подтвердите или отмените подписку на рассылку {site}.",
  "NewsletterPage.subscribeTitle": "Рассылка {site}: короткие новости на почту",
  "NewsletterPage.subscribeDescription":
    "Короткое письмо, когда в {site} что-то меняется: что вышло, что сломалось и чему я научился по ходу. Подписка с подтверждением, отписка в один клик.",
  "NewsletterPage.about": "О рассылке",
  "NewsletterPage.heading": "Получайте короткое письмо, когда у {site} появляются новости",
  "NewsletterPage.lead":
    "Что вышло, что сломалось и чему я научился по ходу. Пишу сам. Других писем не будет.",
  "NewsletterPage.promiseConfirm":
    "Сначала вы подтверждаете подписку по ссылке, так что подписать вас без спроса никто не сможет.",
  "NewsletterPage.promiseUnsubscribe": "В каждом письме есть ссылка, чтобы отписаться в один клик.",
  "NewsletterPage.promisePrivate":
    "Ваша почта нужна только для этой рассылки и ни для чего больше.",
  "NewsletterOff.title": "Рассылка {site}",
  "NewsletterOff.signupUnavailable":
    "Подписка временно недоступна. Попробуйте ещё раз через минуту.",
  "NewsletterOff.noticeTitle": "Рассылка выключена",
  "NewsletterOff.notice":
    "Сейчас сайт не принимает подписки и не отправляет рассылку. Ссылки для подтверждения и отписки снова заработают, когда её включат.",
  "NewsletterOff.lead":
    "Чтобы узнавать об изменениях в {site}, следите за релизами на GitHub. Или посмотрите, что он умеет уже сейчас.",
  "NewsletterOff.releases": "Релизы на GitHub",
} satisfies Catalog

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "Бесплатный",
  "GroupBillingPanel.noPlan": "<plan>Нет тарифа</plan>",
  "GroupBillingPanel.paymentFailed": {
    "one":
      "Платёж не прошёл. Чтобы сохранить тариф {plan}, обновите карту кнопкой «Сменить карту» до {date} (остался {count} день).",
    "few":
      "Платёж не прошёл. Чтобы сохранить тариф {plan}, обновите карту кнопкой «Сменить карту» до {date} (осталось {count} дня).",
    "many":
      "Платёж не прошёл. Чтобы сохранить тариф {plan}, обновите карту кнопкой «Сменить карту» до {date} (осталось {count} дней).",
    "other":
      "Платёж не прошёл. Чтобы сохранить тариф {plan}, обновите карту кнопкой «Сменить карту» до {date} (осталось {count} дня).",
  },
  "GroupBillingPanel.paymentFailedFree":
    "Платёж не прошёл, и группа перешла на бесплатный тариф. Чтобы вернуть {plan}, обновите карту кнопкой «Сменить карту».",
  "GroupBillingPanel.paymentFailedNoPlan":
    "Платёж не прошёл, и группа осталась без тарифа. Чтобы вернуть {plan}, обновите карту кнопкой «Сменить карту».",
  "GroupBillingPanel.offline": "Сервер недоступен. Попробуйте ещё раз.",
  "GroupBillingPanel.unreadable": "Не удалось загрузить тариф",
  "GroupBillingPanel.unsafePage":
    "Платёжный сервис вернул адрес, который приложение не станет открывать.",
  "GroupBillingPanel.checkoutUnreachable":
    "Не удалось открыть страницу оплаты Stripe. Проверьте подключение к интернету и попробуйте ещё раз.",
  "GroupBillingPanel.portalUnreachable":
    "Не удалось открыть платёжный кабинет Stripe. Проверьте подключение к интернету и попробуйте ещё раз.",
  "GroupBillingPanel.title": "Оплата",
  "GroupBillingPanel.description":
    "Сколько платит группа <group>{group}</group>. Оплатой занимается Stripe.",
  "GroupBillingPanel.loading": "Загружаем тариф",
  "GroupBillingPanel.statusTrial": "Пробный период",
  "GroupBillingPanel.statusRenews": "Продлится {date}",
  "GroupBillingPanel.statusEnds": "Закончится {date}",
  "GroupBillingPanel.statusPaymentFailed": "Платёж не прошёл",
  "GroupBillingPanel.off": "Все группы на бесплатном тарифе.",
  "GroupBillingPanel.ownerOnly":
    "Менять тариф и смотреть счета может только владелец группы — <name>{name}</name>.",
  "GroupBillingPanel.ownerOnlyUnknown":
    "Менять тариф и смотреть счета может только владелец группы.",
  "GroupBillingPanel.price": "Тариф {plan} — {price} в месяц за участника.",
  "GroupBillingPanel.priceForGroup": {
    "one": "С {count} участником группа <group>{group}</group> будет платить {total} в месяц.",
    "few": "С {count} участниками группа <group>{group}</group> будет платить {total} в месяц.",
    "many": "С {count} участниками группа <group>{group}</group> будет платить {total} в месяц.",
    "other": "С {count} участниками группа <group>{group}</group> будет платить {total} в месяц.",
  },
  "GroupBillingPanel.opening": "Открываем Stripe…",
  "GroupBillingPanel.opensStripe": "(откроется Stripe)",
  "GroupBillingPanel.startTrial": {
    "one": "Попробовать бесплатно {count} день",
    "few": "Попробовать бесплатно {count} дня",
    "many": "Попробовать бесплатно {count} дней",
    "other": "Попробовать бесплатно {count} дня",
  },
  "GroupBillingPanel.upgrade": "Перейти на {plan}",
  "GroupBillingPanel.trialUsed": "Вы уже использовали пробный период в другой группе.",
  "GroupBillingPanel.trialUsedOn":
    "Вы уже использовали пробный период в группе «<name>{name}</name>».",
  "GroupBillingPanel.finePrint":
    "Оплата ежемесячно за каждого участника. Отменить можно в любой момент — {plan} останется до конца оплаченного периода.",
  "GroupBillingPanel.trialEnds": {
    "one": "Пробный период закончится {date}, через {count} день.",
    "few": "Пробный период закончится {date}, через {count} дня.",
    "many": "Пробный период закончится {date}, через {count} дней.",
    "other": "Пробный период закончится {date}, через {count} дня.",
  },
  "GroupBillingPanel.trialThen":
    "Затем группа <group>{group}</group> будет платить {total} в месяц, если вы не отмените подписку.",
  "GroupBillingPanel.seats": {
    "one": "{total} в месяц: {count} участник по {price}, включая владельца.",
    "few": "{total} в месяц: {count} участника по {price}, включая владельца.",
    "many": "{total} в месяц: {count} участников по {price}, включая владельца.",
    "other": "{total} в месяц: {count} участника по {price}, включая владельца.",
  },
  "GroupBillingPanel.ending": "Тариф {plan} закончится {date}, и группа перейдёт на бесплатный.",
  "GroupBillingPanel.endingNoDate":
    "Тариф {plan} закончится вместе с текущим периодом, и группа перейдёт на бесплатный.",
  "GroupBillingPanel.endingNoPlan":
    "Тариф {plan} закончится {date}, и группа останется без тарифа.",
  "GroupBillingPanel.endingNoDateNoPlan":
    "Тариф {plan} закончится вместе с текущим периодом, и группа останется без тарифа.",
  "GroupBillingPanel.renew": "Продлить {plan}",
  "GroupBillingPanel.gift": "До {date} этот тариф у вас в подарок.",
  "GroupBillingPanel.giftNoEnd": "Этот тариф подарен вам бессрочно.",
  "GroupBillingPanel.planHeading": "Тариф <plan>{plan}</plan>",
  "GroupBillingPanel.confirming": "Stripe подтверждает оплату. Страница обновится сама.",
  "GroupBillingPanel.paymentMethod": "Способ оплаты",
  "GroupBillingPanel.paymentMethodText": "Карта, с которой Stripe списывает оплату за тариф.",
  "GroupBillingPanel.changeCard": "Сменить карту",
  "GroupBillingPanel.invoices": "Счета",
  "GroupBillingPanel.invoicesText": "Счета и чеки за тариф — посмотреть или скачать.",
  "GroupBillingPanel.viewInvoices": "Открыть счета",
  "GroupBillingPanel.cancelTitle": "Отменить {plan}",
  "GroupBillingPanel.cancelFree": "Если отмените до {date}, деньги не спишутся.",
  "GroupBillingPanel.cancelKeep": "Тариф {plan} останется до конца оплаченного периода.",
  "GroupBillingPanel.cancelPlan": "Отменить тариф",
  "GroupBillingPanel.periodTitle": "Период оплаты",
  "GroupBillingPanel.monthly": "Помесячно",
  "GroupBillingPanel.yearly": "На год",
  "GroupBillingPanel.priceYear": "Тариф {plan} — {price} в год за участника.",
  "GroupBillingPanel.priceForGroupYear": {
    "one": "С {count} участником группа <group>{group}</group> будет платить {total} в год.",
    "few": "С {count} участниками группа <group>{group}</group> будет платить {total} в год.",
    "many": "С {count} участниками группа <group>{group}</group> будет платить {total} в год.",
    "other": "С {count} участниками группа <group>{group}</group> будет платить {total} в год.",
  },
  "GroupBillingPanel.saving": "Это на {amount} меньше, чем при помесячной оплате.",
  "GroupBillingPanel.savingMember":
    "Это на {amount} меньше за каждого участника, чем при помесячной оплате.",
  "GroupBillingPanel.finePrintYear":
    "Оплата раз в год за каждого участника. Отменить можно в любой момент — {plan} останется до конца оплаченного периода.",
  "GroupBillingPanel.trialThenYear":
    "Затем группа <group>{group}</group> будет платить {total} в год, если вы не отмените подписку.",
  "GroupBillingPanel.seatsYear": {
    "one": "{total} в год: {count} участник по {price}, включая владельца.",
    "few": "{total} в год: {count} участника по {price}, включая владельца.",
    "many": "{total} в год: {count} участников по {price}, включая владельца.",
    "other": "{total} в год: {count} участника по {price}, включая владельца.",
  },
  "GroupBillingPanel.periodMonthly":
    "Вы платите помесячно. Оплата за год — {price}, на {saving} меньше.",
  "GroupBillingPanel.periodYearly": "Вы платите раз в год. Помесячно — {price} в месяц.",
  "GroupBillingPanel.periodHint":
    "Перед подтверждением Stripe покажет, сколько нужно заплатить сегодня.",
  "GroupBillingPanel.switchYearly": "Перейти на оплату за год",
  "GroupBillingPanel.switchMonthly": "Перейти на помесячную оплату",
  "GroupBillingPanel.startHeading": "Подключите тариф <plan>{plan}</plan>",
  "GroupBillingPanel.unitMonth": "в месяц",
  "GroupBillingPanel.unitYear": "в год",
  "GroupBillingPanel.unitMemberMonth": "в месяц за участника",
  "GroupBillingPanel.unitMemberYear": "в год за участника",
  "FoundingPrice.offer": "Цена для первых клиентов: осталось мест — {count} из {places}.",
  "FoundingPrice.offerKept":
    "Действует, пока у вас есть подписка с этим периодом оплаты. Если вы отмените подписку и тариф закончится или если вы смените период оплаты, эта цена пропадёт навсегда.",
  "FoundingPrice.regular": "обычная цена",
  "FoundingPrice.month": "{price} в месяц",
  "FoundingPrice.year": "{price} в год",
  "FoundingPrice.memberMonth": "{price} в месяц за участника",
  "FoundingPrice.memberYear": "{price} в год за участника",
  "FoundingPrice.keptMonth": "Цена для первых клиентов. Действует, пока вы платите помесячно.",
  "FoundingPrice.keptYear": "Цена для первых клиентов. Действует, пока вы платите за год.",
  "FoundingPrice.soldOutTitle": "Мест для первых клиентов не осталось",
  "FoundingPrice.soldOutText":
    "Последнее место заняли до того, как открылась ваша оплата. Теперь тариф {plan} стоит {amount}. Деньги не списаны.",
  "FoundingPrice.holdFailed": "Не удалось забронировать место. Попробуйте ещё раз.",
  "FoundingPrice.continueAt": "Продолжить за {amount}",
  "FoundingPrice.periodMonthly": "Вы платите помесячно. Оплата за год — {price}.",
  "FoundingPrice.switchWarning": "После перехода цена для первых клиентов пропадёт навсегда.",
  "FoundingPrice.cancelWarning": "Если позже подписаться снова, цена будет обычной.",
  "FoundingPrice.renew": "Продлите подписку до {date}, чтобы сохранить цену: {amount}.",
  "GroupBillingPanel.wholeGroup": {
    "one": "За всю группу, до {count} участника.",
    "few": "За всю группу, до {count} участников.",
    "many": "За всю группу, до {count} участников.",
    "other": "За всю группу, до {count} участника.",
  },
  "GroupBillingPanel.wholeGroupNoCap": "За всю группу.",
  "GroupBillingPanel.continueToPayment": "Перейти к оплате",
  "GroupBillingPanel.priceFlat": "Тариф {plan} — {price} в месяц за всю группу.",
  "GroupBillingPanel.priceFlatYear": "Тариф {plan} — {price} в год за всю группу.",
  "GroupBillingPanel.finePrintFlat":
    "Оплата ежемесячно. Отменить можно в любой момент — {plan} останется до конца оплаченного периода.",
  "GroupBillingPanel.finePrintFlatYear":
    "Оплата раз в год. Отменить можно в любой момент — {plan} останется до конца оплаченного периода.",
  "GroupBillingPanel.refund": {
    "one": "Передумали? Попросите о возврате в течение {count} дня — вернём всю сумму.",
    "few": "Передумали? Попросите о возврате в течение {count} дней — вернём всю сумму.",
    "many": "Передумали? Попросите о возврате в течение {count} дней — вернём всю сумму.",
    "other": "Передумали? Попросите о возврате в течение {count} дня — вернём всю сумму.",
  },
  "GroupBillingPanel.yearlyOffer": "Или {price} за год — на {amount} меньше.",
  "GroupBillingPanel.yearlyOfferMember":
    "Или {price} в год за участника — на {amount} меньше за каждого участника.",
  "GroupBillingPanel.continueToPaymentYear": "Перейти к оплате за год",
  "GroupBillingPanel.upgradeYear": "Перейти на {plan} с оплатой за год",
  "GroupBillingPanel.renewsYear":
    "Сегодня {amount}, затем {amount} каждый год, пока вы не отмените подписку.",
  "GroupBillingPanel.renewsYearTrial": {
    "one": "{count} день бесплатно, затем {amount} каждый год, пока вы не отмените подписку.",
    "few": "{count} дня бесплатно, затем {amount} каждый год, пока вы не отмените подписку.",
    "many": "{count} дней бесплатно, затем {amount} каждый год, пока вы не отмените подписку.",
    "other": "{count} дня бесплатно, затем {amount} каждый год, пока вы не отмените подписку.",
  },
  "GroupBillingPanel.renewsMonth":
    "Сегодня {amount}, затем {amount} каждый месяц, пока вы не отмените подписку.",
  "GroupBillingPanel.renewsMonthTrial": {
    "one": "{count} день бесплатно, затем {amount} каждый месяц, пока вы не отмените подписку.",
    "few": "{count} дня бесплатно, затем {amount} каждый месяц, пока вы не отмените подписку.",
    "many": "{count} дней бесплатно, затем {amount} каждый месяц, пока вы не отмените подписку.",
    "other": "{count} дня бесплатно, затем {amount} каждый месяц, пока вы не отмените подписку.",
  },
  "GroupBillingPanel.joinInstead":
    "Хотите присоединиться к чужой группе? Попросите её владельца прислать ссылку-приглашение — платить не нужно.",
  "ReferralLink.title": "Пригласите друга",
  "ReferralLink.description":
    "Поделитесь ссылкой. Когда друг зарегистрируется по ней и оплатит подписку, вы оба получите месяц бесплатно.",
  "ReferralLink.label": "Ваша реферальная ссылка",
  "ReferralLink.copy": "Скопировать ссылку",
  "ReferralLink.copied": "Ссылка скопирована",
  "GroupPurchases.title": "Разовые покупки",
  "GroupPurchases.description": "Вы платите один раз, и больше деньги не списываются.",
  "GroupPurchases.bought": "Покупки группы <group>{group}</group>.",
  "GroupPurchases.boughtMember":
    "Покупки группы <group>{group}</group>. Покупать может только владелец группы.",
  "GroupPurchases.buy": "Купить",
  "GroupPurchases.buyLabel": "Купить: {product} (откроется Stripe)",
  "GroupPurchases.total": "Stripe покажет итоговую сумму до оплаты.",
  "GroupPurchases.history": "История покупок",
  "GroupPurchases.confirming":
    "Если вы заплатили, покупка появится здесь, когда Stripe подтвердит платёж. Это может занять несколько дней. Прежде чем платить снова, проверьте историю покупок.",
  "GroupPurchases.checkHistory": "Проверьте последние покупки группы «{group}».",
  "PurchaseList.credits": "Пакет кредитов",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "Возвращено {date}",
  "PlanOffer.heading": "{name}: один платёж",
  "PlanOffer.covers": {
    "one":
      "Всё, что есть в подписке, для всей группы, до {count} участника. Заплатите один раз, продление не нужно.",
    "few":
      "Всё, что есть в подписке, для всей группы, до {count} участников. Заплатите один раз, продление не нужно.",
    "many":
      "Всё, что есть в подписке, для всей группы, до {count} участников. Заплатите один раз, продление не нужно.",
    "other":
      "Всё, что есть в подписке, для всей группы, до {count} участника. Заплатите один раз, продление не нужно.",
  },
  "PlanOffer.coversNoCap":
    "Всё, что есть в подписке, для всей группы. Заплатите один раз, продление не нужно.",
  "PlanOffer.until": "{now} до {date} (UTC) включительно, затем {price}.",
  "PlanOffer.onSaleUntil": "{now} до {date} (UTC) включительно.",
  "PlanOffer.subscribed":
    "После покупки подписка закончится в конце текущего периода, и деньги по ней больше не спишутся.",
  "PlanOffer.subscribedUntil":
    "После покупки подписка закончится {date}, и деньги по ней больше не спишутся.",
  "PlanOffer.alreadyCancelled":
    "Подписка уже отменена: она закончится {date}, и деньги по ней больше не спишутся.",
  "PlanOffer.pastDue":
    "После покупки подписка закончится {date} и не продлится. До этого Stripe может ещё пытаться списать платёж, который не прошёл.",
  "PlanOffer.confirming":
    "Если вы заплатили, страница обновится сама, когда Stripe подтвердит платёж. Это может занять несколько дней, поэтому не платите повторно.",
  "PlanOffer.done": "Платёж подтверждён",
  "PlanOffer.doneText": "У группы «{group}» теперь тариф {plan}.",
  "PlanOffer.buy": "Купить: {product}",
  "OwnedPlan.text": "Тариф оплачен один раз, продление не нужно.",
  "OwnedPlan.ending": "Подписка закончится {date}, и деньги больше не спишутся.",
  "OwnedPlan.pastDue":
    "Подписка закончится {date} и не продлится. До этого Stripe может ещё пытаться списать платёж, который не прошёл.",
  "OwnedPlan.cancelTitle": "Отменить подписку",
  "OwnedPlan.cancelButton": "Отменить подписку",
  "OwnedPlan.cancelKeepsPlan":
    "У этой группы уже есть тариф {plan}, поэтому при отмене подписки ничего не пропадёт.",
  "PurchaseList.quantity": "Количество: {count}",
  "PurchaseList.limit": {
    "one": "Показана {count} последняя покупка.",
    "few": "Показаны {count} последние покупки.",
    "many": "Показаны {count} последних покупок.",
    "other": "Показаны {count} последней покупки.",
  },
  "GroupBillingView.trialStarted": {
    "one": "Начался пробный период {plan} на {count} день",
    "few": "Начался пробный период {plan} на {count} дня",
    "many": "Начался пробный период {plan} на {count} дней",
    "other": "Начался пробный период {plan} на {count} дня",
  },
  "GroupBillingView.trialUntil": "Группа «{group}» на тарифе {plan} до {date}",
  "GroupBillingView.paid": "Тариф {plan} подключён",
  "GroupBillingView.paidText": "Stripe подтвердил оплату для группы «{group}».",
  "PlanRefusalNotice.notesTitle": "Группа {group} достигла лимита заметок",
  "PlanRefusalNotice.notesTitleUnnamed": "Группа достигла лимита заметок",
  "PlanRefusalNotice.membersTitle": "Группа {group} достигла лимита участников",
  "PlanRefusalNotice.membersTitleUnnamed": "Группа достигла лимита участников",
  "PlanRefusalNotice.filesTitle": "Группа {group} достигла лимита файлов",
  "PlanRefusalNotice.filesTitleUnnamed": "Группа достигла лимита файлов",
  "PlanRefusalNotice.storageTitle": "В группе {group} закончилось место",
  "PlanRefusalNotice.storageTitleUnnamed": "В группе закончилось место",
  "PlanRefusalNotice.notesText": {
    "one":
      "Тариф группы позволяет до {count} заметки. Существующие заметки по-прежнему можно читать и редактировать.",
    "few":
      "Тариф группы позволяет до {count} заметок. Существующие заметки по-прежнему можно читать и редактировать.",
    "many":
      "Тариф группы позволяет до {count} заметок. Существующие заметки по-прежнему можно читать и редактировать.",
    "other":
      "Тариф группы позволяет до {count} заметки. Существующие заметки по-прежнему можно читать и редактировать.",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "В этом файле больше заметок, чем вмещает тариф группы {group}",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "В этом файле больше заметок, чем вмещает тариф этой группы",
  "PlanRefusalNotice.tooManyNotesText": {
    "one": "Тариф позволяет до {count} заметки. Ничего не импортировано.",
    "few": "Тариф позволяет до {count} заметок. Ничего не импортировано.",
    "many": "Тариф позволяет до {count} заметок. Ничего не импортировано.",
    "other": "Тариф позволяет до {count} заметки. Ничего не импортировано.",
  },
  "PlanRefusalNotice.membersText": {
    "one": "Тариф группы позволяет до {count} участника.",
    "few": "Тариф группы позволяет до {count} участников.",
    "many": "Тариф группы позволяет до {count} участников.",
    "other": "Тариф группы позволяет до {count} участника.",
  },
  "PlanRefusalNotice.filesText": {
    "one":
      "Тариф группы позволяет до {count} файла во всех заметках. Чтобы освободить место, уберите файл из любой заметки.",
    "few":
      "Тариф группы позволяет до {count} файлов во всех заметках. Чтобы освободить место, уберите файл из любой заметки.",
    "many":
      "Тариф группы позволяет до {count} файлов во всех заметках. Чтобы освободить место, уберите файл из любой заметки.",
    "other":
      "Тариф группы позволяет до {count} файла во всех заметках. Чтобы освободить место, уберите файл из любой заметки.",
  },
  "PlanRefusalNotice.storageText": "На тарифе группы больше нет места для файлов.",
  "PlanRefusalNotice.rolesTitle": "Повышать роли можно только на платном тарифе",
  "PlanRefusalNotice.rolesText":
    "На тарифе этой группы можно понизить роль участника или исключить его, но не повысить.",
  "PlanRefusalNotice.openBilling": "Открыть вкладку «Оплата»",
  "PlanRefusalNotice.askOwner": "Попросите владельца группы сменить тариф.",
  "PlanRefusalNotice.noNotesTitle": "Заметки не входят в тариф группы {group}",
  "PlanRefusalNotice.noNotesTitleUnnamed": "Заметки не входят в тариф этой группы",
  "PlanRefusalNotice.noNotesText": "Чтобы добавлять заметки, выберите тариф.",
  "PlanRefusalNotice.noMembersTitle":
    "Тариф группы {group} не позволяет добавлять других участников",
  "PlanRefusalNotice.noMembersTitleUnnamed":
    "Тариф этой группы не позволяет добавлять других участников",
  "PlanRefusalNotice.noMembersText": "Чтобы добавлять участников, выберите тариф.",
  "PlanRefusalNotice.noFilesTitle": "Файлы не входят в тариф группы {group}",
  "PlanRefusalNotice.noFilesTitleUnnamed": "Файлы не входят в тариф этой группы",
  "PlanRefusalNotice.noFilesText": "Чтобы добавлять файлы, выберите тариф.",
  "SeatPriceConfirm.hint":
    "Каждый новый участник добавляет {price} в месяц: с ещё одним участником стоимость группы вырастет с {now} до {next}. Разница за остаток текущего периода войдёт в следующий счёт.",
  "SeatPriceConfirm.hintYear":
    "Каждый новый участник добавляет {price} в год: с ещё одним участником стоимость группы вырастет с {now} до {next}. Разница за остаток текущего периода войдёт в следующий счёт.",
  "SeatPriceConfirm.accept": "Принимаю повышение цены за каждого нового участника",
  "SeatPriceConfirm.notInApp":
    "Каждый новый участник увеличивает счёт этой группы, поэтому пригласить участников в этом приложении нельзя.",
} satisfies Catalog

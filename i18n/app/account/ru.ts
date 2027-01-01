import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "NotificationsScreen.loadFailed": "Не удалось загрузить уведомления",
  "NotificationsScreen.loadMoreFailed": "Не удалось загрузить остальные уведомления",
  "NotificationsScreen.readFailed": "Не удалось отметить как прочитанное",
  "NotificationsScreen.readAllFailed": "Не удалось отметить все как прочитанные",
  "NotificationsScreen.invitedViewer":
    "Вас пригласили в группу «<group>{group}</group>» в роли читателя.",
  "NotificationsScreen.invitedEditor":
    "Вас пригласили в группу «<group>{group}</group>» в роли редактора.",
  "NotificationsScreen.invitedAdmin":
    "Вас пригласили в группу «<group>{group}</group>» в роли администратора.",
  "NotificationsScreen.invitedOwner":
    "Вас пригласили в группу «<group>{group}</group>» в роли владельца.",
  "NotificationsScreen.invitedMember":
    "Вас пригласили в группу «<group>{group}</group>» в роли участника.",
  "NotificationsScreen.roleViewer": "Теперь вы читатель в группе «<group>{group}</group>».",
  "NotificationsScreen.roleEditor": "Теперь вы редактор в группе «<group>{group}</group>».",
  "NotificationsScreen.roleAdmin": "Теперь вы администратор в группе «<group>{group}</group>».",
  "NotificationsScreen.roleOwner": "Теперь вы владелец группы «<group>{group}</group>».",
  "NotificationsScreen.roleMember": "Теперь вы участник группы «<group>{group}</group>».",
  "NotificationsScreen.invited": "Вас пригласили в группу «<group>{group}</group>».",
  "NotificationsScreen.invitedUnnamed": "Вас пригласили в группу.",
  "NotificationsScreen.roleChanged": "Ваша роль в группе «<group>{group}</group>» изменилась.",
  "NotificationsScreen.roleChangedUnnamed": "Ваша роль в группе изменилась.",
  "NotificationsScreen.removed": "Вас исключили из группы «<group>{group}</group>».",
  "NotificationsScreen.removedUnnamed": "Вас исключили из группы.",
  "NotificationsScreen.owned": "Теперь вы владелец группы «<group>{group}</group>».",
  "NotificationsScreen.ownedUnnamed": "Теперь вы владелец группы.",
  "NotificationsScreen.reminderFirstNote":
    "Сохраните заметку, которую только что написали: пока она есть только в этом браузере. Добавьте способ входа — и она откроется на любом устройстве.",
  "NotificationsScreen.reminderThirdVisit":
    "Хотите открывать аккаунт на других устройствах? Сейчас он доступен только в этом браузере. Добавьте способ входа, чтобы заходить откуда угодно.",
  "NotificationsScreen.reminderInvite":
    "Чтобы приглашать людей, добавьте способ входа: приглашённые видят, кто их пригласил. А потом пригласите их в настройках группы.",
  "NotificationsScreen.reminderKeep": "Добавьте способ входа, чтобы не потерять аккаунт.",
  "NotificationsScreen.exportReady": "Ваши данные готовы. Скачать их можно в профиле.",
  "NotificationsScreen.exportReadyUntil":
    "Ваши данные готовы. До {date} их можно скачать в профиле.",
  "NotificationsScreen.unknown": "У вас новое уведомление.",
  "NotificationsScreen.title": "Уведомления",
  "NotificationsScreen.unread": {
    "one": "Непрочитанных: {count}",
    "few": "Непрочитанных: {count}",
    "many": "Непрочитанных: {count}",
    "other": "Непрочитанных: {count}",
  },
  "NotificationsScreen.readAll": "Отметить все прочитанными",
  "NotificationsScreen.loading": "Загрузка…",
  "NotificationsScreen.empty": "Новых уведомлений нет.",
  "NotificationsScreen.emptyText": "Здесь появятся приглашения и изменения в ваших группах.",
  "NotificationsScreen.loadMore": "Показать ещё",
  "NotificationsScreen.unreadMark": "Не прочитано:",
  "Preferences.example": "Даты и время будут выглядеть так: <value>{date}</value>",
  "Preferences.conflict":
    "Эти настройки только что изменили на другом устройстве. Сейчас вы видите сохранённые там значения.",
  "Preferences.language": "Язык",
  "Preferences.changeLanguage": "Сменить язык",
  "Preferences.formats": "Форматы",
  "Preferences.formatsHint": "Как выглядят даты, время и числа. Язык от этого не меняется.",
  "Preferences.formatsPlaceholder": "Поиск по языку или стране",
  "Preferences.formatsEmpty": "Нет форматов по запросу «{query}».",
  "Preferences.automatic": "Автоматически: {value}",
  "Preferences.automaticSearch": "автоматически как на устройстве",
  "Preferences.timeZone": "Часовой пояс",
  "Preferences.timeZoneHint":
    "Выбранный часовой пояс действует на всех ваших устройствах. «Автоматически» — у каждого устройства свой.",
  "Preferences.timeZonePlaceholder": "Поиск по городу",
  "Preferences.timeZoneEmpty":
    "Нет часовых поясов по запросу «{query}». Попробуйте город или смещение, например GMT+2.",
  "Preferences.clock": "Формат времени",
  "Preferences.clockFromFormat": "Как в формате ({clock})",
  "Preferences.clock12": "12-часовой",
  "Preferences.clock24": "24-часовой",
  "Preferences.firstDay": "Первый день недели",
  "Preferences.firstDayFromFormat": "Как в формате ({day})",
  "Preferences.deviceZone": "Часовой пояс этого устройства: {city} ({offset}).",
  "Preferences.useZone": "Выбрать {city}",
  "Preferences.keepZone": "Оставить {city}",
  "Preferences.theme": "Тема",
  "Preferences.themeSystem": "Как в системе",
  "Preferences.themeLight": "Светлая",
  "Preferences.themeDark": "Тёмная",
  "Preferences.themeSystemLight": "Как в системе (сейчас светлая)",
  "Preferences.themeSystemDark": "Как в системе (сейчас тёмная)",
  "Preferences.failedNetwork":
    "Не удалось сохранить изменения. Проверьте подключение к интернету и попробуйте ещё раз.",
  "Preferences.failedOffline":
    "Нет сети, поэтому ничего не сохранено. Попробуйте, когда снова будете в сети.",
  "Preferences.failedInvalid": "Выберите каждое значение из списка.",
  "Preferences.updatedElsewhere": "Настройки обновлены с другого устройства.",
  "Preferences.saved": "Сохранено",
  "ProfileAccount.name": "Имя",
  "ProfileAccount.notSet": "Не указано",
  "ProfileAccount.editName": "Изменить<hidden> имя</hidden>",
  "ProfileAccount.email": "Почта",
  "ProfileAccount.addEmail": "Добавить<hidden> почту</hidden>",
  "ProfileAccount.changeEmail": "Изменить<hidden> почту</hidden>",
  "ProfileAccount.editTitle": "Изменить имя",
  "ProfileAccount.firstName": "Имя",
  "ProfileAccount.lastName": "Фамилия",
  "ProfileAccount.save": "Сохранить",
  "ProfileAccount.noneUsername": "Нет. Вы входите по логину.",
  "ProfileAccount.none": "Нет.",
  "ProfileAccount.noneProvider": "Нет. {provider} не передал подтверждённую почту.",
  "ProfileAccount.loadingEmail": "Загружаем ваш e-mail",
  "ProfileAccount.pendingEmail": "Новый адрес <email>{email}</email> ждёт кода подтверждения.",
  "ProfileExport.asking": "Запрашиваем…",
  "ProfileExport.never":
    "ZIP-архив с данными аккаунта в файлах JSON и CSV, включая профиль, группы и заметки. Подготовка займёт несколько минут — когда всё будет готово, пришлём письмо.",
  "ProfileExport.neverPlain":
    "ZIP-архив с данными аккаунта в файлах JSON и CSV, включая профиль и группы. Подготовка займёт несколько минут — когда всё будет готово, пришлём письмо.",
  "ProfileExport.download": "Скачать мои данные",
  "ProfileExport.preparing": "Готовим файл. Когда он будет готов, пришлём письмо и уведомление.",
  "ProfileExport.ready":
    "<hidden>Ваш файл готов. </hidden>Готово: {size}, доступно до <day></day>.",
  "ProfileExport.changed": "Что-то изменили с тех пор? <button>Подготовить новый файл.</button>",
  "ProfileExport.downloadZip": "Скачать ZIP",
  "ProfileExport.expired": "Срок хранения последнего файла истёк <day></day>.",
  "ProfileExport.prepareNew": "Подготовить новый файл",
  "ProfileExport.failed": "Не получилось подготовить файл. Попробуйте ещё раз.",
  "ProfileExport.label": "Ваши данные",
  "ProfileExport.network":
    "Не удалось запросить файл. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileExport.tooSoonToday":
    "Файл можно запрашивать раз в день. Попробуйте сегодня после {time}.",
  "ProfileExport.tooSoonTomorrow":
    "Файл можно запрашивать раз в день. Попробуйте завтра после {time}.",
  "DigestUnsubscribe.title": "Отключить недельную сводку",
  "DigestUnsubscribe.question": "Больше не получать недельную сводку на почту?",
  "DigestUnsubscribe.submit": "Отключить сводку",
  "DigestUnsubscribe.unsubscribing": "Отключаем…",
  "DigestUnsubscribe.unavailable": "Сейчас не удалось отключить сводку. Попробуйте позже.",
  "DigestUnsubscribe.doneTitle": "Сводка отключена",
  "DigestUnsubscribe.doneText": "Недельная сводка больше не будет приходить на почту.",
  "DigestUnsubscribe.settings": "Настройки уведомлений",
  "DigestUnsubscribe.invalidTitle": "Эта ссылка не работает",
  "DigestUnsubscribe.invalidText":
    "Ссылка неполная или больше не действует. Откройте ссылку из последнего письма со сводкой.",
  "ProfileNotifications.emptyTitle": "Устройств пока нет",
  "ProfileNotifications.emptyText": "Добавьте этот браузер, чтобы получать в нём уведомления.",
  "ProfileNotifications.unknownDevice": "Неизвестное устройство",
  "ProfileNotifications.thisDevice": "Это устройство",
  "ProfileNotifications.added": "Добавлено {date}",
  "ProfileNotifications.remove": "Убрать<hidden> {device}, добавлено {date}</hidden>",
  "ProfileNotifications.working": "Секунду…",
  "ProfileNotifications.add": "Добавить это устройство",
  "ProfileNotifications.unsupported":
    "Этот браузер или приложение не может получать push-уведомления.",
  "ProfileWeeklyDigest.title": "Недельная сводка",
  "ProfileWeeklyDigest.on": "Недельная сводка на почту",
  "ProfileWeeklyDigest.onHint": "Что другие изменили в ваших группах, раз в неделю.",
  "ProfileWeeklyDigest.weekday": "День",
  "ProfileWeeklyDigest.hour": "Время",
  "ProfileWeeklyDigest.save": "Сохранить",
  "ProfileWeeklyDigest.next": "Следующая сводка: {date}",
  "ProfileWeeklyDigest.loadFailed":
    "Сейчас не удаётся прочитать настройку сводки. Попробуйте позже.",
  "ProfileWeeklyDigest.saveFailed":
    "Сейчас не удаётся сохранить настройку сводки. Попробуйте позже.",
  "ProfilePicture.network":
    "Не удалось загрузить фото. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfilePicture.offline": "Нет сети. Загрузите фото, когда снова будете в сети.",
  "ProfilePicture.removeFailed":
    "Не удалось убрать фото. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfilePicture.type":
    "{name} — не изображение JPEG, PNG, WebP или HEIC. Выберите файл в одном из этих форматов.",
  "ProfilePicture.size": "{name} весит {size}. Выберите изображение до {max}.",
  "ProfilePicture.content":
    "{name} — на самом деле не изображение, поэтому мы его не взяли. Выберите другой файл.",
  "ProfilePicture.pending": "Дождитесь, пока загрузятся остальные файлы, и попробуйте снова.",
  "ProfilePicture.budget": "Вы исчерпали лимит загрузок на этот час. Попробуйте позже.",
  "ProfilePicture.saved": "Фото профиля сохранено.",
  "ProfilePicture.removed": "Фото профиля убрано.",
  "ProfilePicture.preparing": "Готовим фото…",
  "ProfilePicture.refused": "Это фото не подошло. Выберите другое.",
  "ProfilePicture.label": "Фото профиля",
  "ProfilePicture.rule": "JPEG, PNG, WebP или HEIC, до {max}.",
  "ProfilePicture.changeHidden": "Изменить<hidden> фото профиля</hidden>",
  "ProfilePicture.uploadHidden": "Загрузить<hidden> фото профиля</hidden>",
  "ProfilePicture.uploading": "Загружаем…",
  "ProfilePicture.removeHidden": "Убрать<hidden> фото профиля</hidden>",
  "ProfilePicture.removeTitle": "Убрать фото профиля?",
  "ProfilePicture.removeText": "Вместо него здесь и во всех группах будут ваши инициалы.",
  "ProfilePicture.removeButton": "Убрать фото",
  "ProfileScreen.profileFailed":
    "Не удалось сохранить имя. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileScreen.passwordFailed":
    "Не удалось сменить пароль. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileScreen.passwordSetFailed":
    "Не удалось задать пароль. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileScreen.totpFinishFailed":
    "Не удалось включить двухфакторную защиту. Проверьте код в приложении и попробуйте ещё раз.",
  "ProfileScreen.totpDisableFailed":
    "Не удалось отключить двухфакторную защиту. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileScreen.pushFailed":
    "Не удалось добавить это устройство. Разрешите уведомления для этого сайта в браузере и попробуйте ещё раз.",
  "ProfileScreen.pushRemoveFailed":
    "Не удалось убрать это устройство. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileScreen.pushUnavailable": "Сейчас не удаётся добавить это устройство. Попробуйте позже.",
  "ProfileScreen.account": "Аккаунт",
  "ProfileScreen.accountText": "Фото, имя, почта и копия ваших данных.",
  "ProfileScreen.security": "Вход и безопасность",
  "ProfileScreen.securityText": "Как вы входите и где открыт ваш аккаунт.",
  "ProfileScreen.region": "Язык и регион",
  "ProfileScreen.regionText": "Язык интерфейса и то, как выглядят даты, время и числа.",
  "ProfileScreen.appearance": "Оформление",
  "ProfileScreen.appearanceText": "Как приложение выглядит на этом устройстве.",
  "ProfileScreen.notifications": "Уведомления",
  "ProfileScreen.notificationsText": "Куда сообщать об изменениях в ваших группах.",
  "ProfileScreen.apiTokens": "API-токены и приложения",
  "ProfileScreen.apiTokensText":
    "Дайте скрипту, ИИ-помощнику или другому сервису доступ к одной из ваших групп без пароля.",
  "ProfileScreen.dangerZone": "Удаление аккаунта",
  "ProfileScreen.dangerZoneText": "Удалите аккаунт и всё, что видите только вы.",
  "ProfileScreen.codeTitle": "Введите одноразовый код",
  "ProfileScreen.codeText": "Чтобы открыть профиль, введите код из приложения-аутентификатора.",
  "ProfileScreen.signInTitle": "Войдите, чтобы открыть профиль",
  "ProfileScreen.signInText": "Войдите, чтобы увидеть своё имя, пароль и устройства.",
  "ProfileScreen.createAccount": "Создать аккаунт",
  "ProfileScreen.twoFactorOn": "2FA включена",
  "ProfileScreen.twoFactorOff": "2FA выключена",
  "ProfileScreen.title": "Профиль",
  "ProfileScreen.noName": "Без имени",
  "ProfileScreen.push": "Push-уведомления",
  "ProfileScreen.pushText":
    "Получайте уведомления в браузерах и на телефонах, даже когда приложение закрыто.",
  "ProfileScreen.passkeys": {
    "one": "ключ доступа",
    "few": "ключи доступа",
    "many": "ключи доступа",
    "other": "ключи доступа",
  },
  "ProfileSecurity.setPasswordHidden": "Задать<hidden> пароль</hidden>",
  "ProfileSecurity.changePasswordHidden": "Сменить<hidden> пароль</hidden>",
  "ProfileSecurity.noPassword": "Нет. Вы входите через {names}.",
  "ProfileSecurity.passwordAsked": "Нужен при входе на новом устройстве.",
  "ProfileSecurity.twoFactor": "Двухфакторная защита",
  "ProfileSecurity.saveCodes": "Сохраните резервные коды",
  "ProfileSecurity.codesHint":
    "Если потеряете доступ к приложению-аутентификатору, войдите с помощью одного из этих кодов. Каждый код можно использовать только один раз. Сохраните коды в надёжном месте. Больше вы их не увидите.",
  "ProfileSecurity.downloadCodes": "Скачать коды",
  "ProfileSecurity.savedCodes": "Коды у меня",
  "ProfileSecurity.twoFactorText":
    "При входе нужен ещё и код из приложения-аутентификатора, так что одного украденного пароля мало.",
  "ProfileSecurity.app": "Приложение-аутентификатор",
  "ProfileSecurity.on": "Включена",
  "ProfileSecurity.onText": "При входе нужен код — кроме входа по ключу доступа.",
  "ProfileSecurity.off": "Выключена",
  "ProfileSecurity.turnOffHidden": "Отключить<hidden> двухфакторную защиту</hidden>",
  "ProfileSecurity.turnOnHidden": "Включить<hidden> двухфакторную защиту</hidden>",
  "ProfileSecurity.setTitle": "Задать пароль",
  "ProfileSecurity.changeTitle": "Сменить пароль",
  "ProfileSecurity.setText": "Добавьте пароль, чтобы входить ещё и по почте.",
  "ProfileSecurity.setNeedsEmail":
    "Чтобы входить по паролю, нужна почта, а в этом аккаунте её пока нет. Добавьте почту, а потом вернитесь сюда и задайте пароль.",
  "ProfileSecurity.setNeedsCode":
    "Чтобы входить по паролю, нужна подтверждённая почта. Введите код, который мы отправили на <email>{email}</email>, а потом вернитесь сюда и задайте пароль.",
  "ProfileSecurity.addEmail": "Добавить почту",
  "ProfileSecurity.codeFromAuthenticator": "Код из приложения-аутентификатора",
  "ProfileSecurity.updating": "Сохраняем…",
  "ProfileSecurity.setButton": "Задать пароль",
  "ProfileSecurity.turnOnTitle": "Включить двухфакторную защиту",
  "ProfileSecurity.turnOnText":
    "После включения при входе понадобится ещё и код из приложения-аутентификатора, а на остальных устройствах вы выйдете из аккаунта.",
  "ProfileSecurity.turnOnPassword":
    "После включения при входе понадобится ещё и код из приложения-аутентификатора, а на остальных устройствах вы выйдете из аккаунта. Введите пароль, чтобы подтвердить, что это вы.",
  "ProfileSecurity.preparing": "Готовим…",
  "ProfileSecurity.scan":
    "Отсканируйте QR-код приложением-аутентификатором и введите шесть цифр, которые оно покажет.",
  "ProfileSecurity.qr": "QR-код для приложения-аутентификатора",
  "ProfileSecurity.key": "Не получается отсканировать? Введите этот ключ: <key>{key}</key>",
  "ProfileSecurity.codeFromApp": "Код из приложения",
  "ProfileSecurity.turningOn": "Включаем…",
  "ProfileSecurity.turnOn": "Включить",
  "ProfileSecurity.turnOffTitle": "Отключить двухфакторную защиту?",
  "ProfileSecurity.usePasskey": "Использовать недавний вход с ключом доступа",
  "ProfileSecurity.turnOffWarning": "Код при входе больше не понадобится.",
  "ProfileSecurity.passkeyRetry":
    "Если в последний раз вы вошли другим способом или больше пяти минут назад, войдите снова с ключом доступа. Затем вернитесь сюда и повторите попытку в течение пяти минут.",
  "ProfileSecurity.turnOffCode":
    "Код при входе больше не понадобится. Чтобы подтвердить, что это вы, введите код из приложения-аутентификатора. Включить защиту снова можно в любой момент.",
  "ProfileSecurity.turnOffPassword":
    "При входе понадобится только пароль. Чтобы подтвердить, что это вы, введите пароль. Включить защиту снова можно в любой момент.",
  "ProfileSecurity.turningOff": "Отключаем…",
  "ProfileSecurity.turnOff": "Отключить",
  "ProfileTelegram.title": "Telegram",
  "ProfileTelegram.statusFailed":
    "Не удалось загрузить привязку Telegram. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileTelegram.codeFailed":
    "Не удалось создать код привязки. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileTelegram.unlinkFailed":
    "Не удалось отвязать Telegram. Проверьте подключение к интернету и попробуйте ещё раз.",
  "ProfileTelegram.theBot": "нашим ботом",
  "ProfileTelegram.description":
    "Получайте уведомления в чате с {bot} и пользуйтесь там его командами.",
  "ProfileTelegram.chat": "Чат",
  "ProfileTelegram.linked": "Привязан <day></day>",
  "ProfileTelegram.notLinked": "Не привязан",
  "ProfileTelegram.unlinkHidden": "Отвязать<hidden> Telegram</hidden>",
  "ProfileTelegram.link": "Привязать Telegram",
  "ProfileTelegram.unlinkTitle": "Отвязать Telegram?",
  "ProfileTelegram.unlinkText":
    "Уведомления перестанут приходить в Telegram, а чат с {bot} больше не сможет действовать от вашего имени. Чтобы привязать его снова, понадобится новый код.",
  "ProfileTelegram.open":
    "Откройте чат с <strong>{bot}</strong>, нажмите «Запустить», а затем «{button}». Это окно закроется, как только аккаунт будет привязан.",
  "ProfileTelegram.openButton": "Открыть Telegram",
  "ProfileTelegram.elsewhere":
    "Telegram на другом устройстве? Отправьте в чат с {bot} это сообщение:",
  "ProfileTelegram.message": "Сообщение для отправки",
  "ProfileTelegram.copy": "Скопировать сообщение",
  "ProfileTelegram.copied": "Сообщение скопировано",
  "ProfileTelegram.waiting": {
    "one": "Ждём ответа от Telegram… Код сработает один раз и действует {count} минуту.",
    "few": "Ждём ответа от Telegram… Код сработает один раз и действует {count} минуты.",
    "many": "Ждём ответа от Telegram… Код сработает один раз и действует {count} минут.",
    "other": "Ждём ответа от Telegram… Код сработает один раз и действует {count} минуты.",
  },
  "ProfileView.codeMissing": "Введите код из приложения-аутентификатора",
  "ProfileView.nameInvalid": "От 1 до {max} символов в одну строку, без скрытых символов.",
  "ProfileView.telegramLinked": "Telegram привязан",
  "ProfileView.telegramLinkedBody": "Теперь уведомления приходят в Telegram.",
  "ProfileView.switched": "Вы вошли в свой аккаунт",
  "ProfileView.switchedMoved": {
    "one": "{count} группа перенесена из гостевого аккаунта.",
    "few": "{count} группы перенесены из гостевого аккаунта.",
    "many": "{count} групп перенесено из гостевого аккаунта.",
    "other": "{count} группы перенесено из гостевого аккаунта.",
  },
  "ProfileView.switchedDeleted": "Гостевой аккаунт удалён.",
  "ProfileView.methodLinked": "Способ входа привязан",
  "ProfileView.methodAlreadyLinked": "Способ входа уже привязан",
  "ProfileView.methodNotLinked": "Способ входа не привязан",
  "ProfileView.unlinked": "{method} отвязан",
  "ProfileView.methodUnlinked": "Способ входа отвязан",
  "ProfileView.unlinkedBody": "На устройствах, где вы входили через него, сеанс завершён.",
  "ProfileView.signedOut": "Вы вышли",
  "ProfileView.deviceSignedOut": "На том устройстве вы вышли из аккаунта.",
  "ProfileView.othersSignedOut": "На всех остальных устройствах вы вышли из аккаунта.",
  "ProfileView.profileSaved": "Профиль сохранён",
  "ProfileView.profileSavedBody": "Изменения в профиле сохранены.",
  "ProfileView.passwordChanged": "Пароль изменён",
  "ProfileView.tokensRevoked": {
    "one": "Отозван {count} API-токен или приложение.",
    "few": "Отозваны API-токены и приложения: {count}.",
    "many": "Отозваны API-токены и приложения: {count}.",
    "other": "Отозваны API-токены и приложения: {count}.",
  },
  "ProfileView.usePassword": "При следующем входе используйте новый пароль.",
  "ProfileView.passwordSet": "Пароль задан",
  "ProfileView.passwordSetBody": "Теперь можно входить ещё и по почте с этим паролем.",
  "ProfileView.accountDeleted": "Аккаунт удалён",
  "ProfileView.accountDeletedBody":
    "Он удалится навсегда {day} — чтобы его сохранить, войдите до этого дня.",
  "ProfileView.guestDeleted": "Гостевой аккаунт удалён",
  "ProfileView.guestDeletedBody": "Всё, что в нём было, удалено.",
  "ProfileView.emailVerified": "Почта подтверждена",
  "ProfileView.emailVerifiedBody": "Ваш адрес подтверждён.",
  "ProfileView.tokenRevoked": "Токен отозван",
  "ProfileView.tokenRevokedBody": "«{name}» больше не работает.",
  "ProfileView.appRevoked": "Доступ отозван",
  "ProfileView.appRevokedBody": "{app} больше не может работать с вашей группой.",
  "ProfileView.credentialsDeleted": "Учётные данные удалены",
  "ProfileView.credentialsDeletedBody": "«{name}» больше не сможет подключиться.",
  "TelegramNotification.open": "Открыть",
  "TelegramBot.linkButton": "Привязать",
  "TelegramBot.confirmNameAddress":
    "Привязать этот Telegram к аккаунту пользователя {name} в {app} ({address})? Нажимайте «{button}», только если это ваш аккаунт. Если вы ничего не запрашивали, просто не обращайте внимания на это сообщение.",
  "TelegramBot.confirmName":
    "Привязать этот Telegram к аккаунту пользователя {name} в {app}? Нажимайте «{button}», только если это ваш аккаунт. Если вы ничего не запрашивали, просто не обращайте внимания на это сообщение.",
  "TelegramBot.confirmAddress":
    "Привязать этот Telegram к аккаунту в {app} ({address})? Нажимайте «{button}», только если это ваш аккаунт. Если вы ничего не запрашивали, просто не обращайте внимания на это сообщение.",
  "TelegramBot.confirmAnonymous":
    "Привязать этот Telegram к аккаунту в {app} без имени и почты? Нажимайте «{button}», только если это ваш аккаунт. Если вы ничего не запрашивали, просто не обращайте внимания на это сообщение.",
  "TelegramBot.linked":
    "Готово: этот чат привязан к вашему аккаунту, и уведомления теперь будут приходить сюда. Отправьте /help, чтобы узнать, что я умею.",
  "TelegramBot.already": "Этот Telegram уже привязан к вашему аккаунту.",
  "TelegramBot.taken":
    "Этот Telegram привязан к другому аккаунту. Сначала отправьте /unlink, а потом снова код.",
  "TelegramBot.invalid": {
    "one":
      "Код не подходит: возможно, в нём опечатка, он уже использован или ему больше {count} минуты. Создайте новый в приложении.",
    "few":
      "Код не подходит: возможно, в нём опечатка, он уже использован или ему больше {count} минут. Создайте новый в приложении.",
    "many":
      "Код не подходит: возможно, в нём опечатка, он уже использован или ему больше {count} минут. Создайте новый в приложении.",
    "other":
      "Код не подходит: возможно, в нём опечатка, он уже использован или ему больше {count} минуты. Создайте новый в приложении.",
  },
  "TelegramBot.stale": {
    "one":
      "Эта кнопка больше не работает: её уже нажимали, её сменила более новая, ей больше {count} минуты, у аккаунта сбросили или сменили пароль, или аккаунт удалили либо заблокировали. Чтобы привязать этот чат, создайте новый код в приложении.",
    "few":
      "Эта кнопка больше не работает: её уже нажимали, её сменила более новая, ей больше {count} минут, у аккаунта сбросили или сменили пароль, или аккаунт удалили либо заблокировали. Чтобы привязать этот чат, создайте новый код в приложении.",
    "many":
      "Эта кнопка больше не работает: её уже нажимали, её сменила более новая, ей больше {count} минут, у аккаунта сбросили или сменили пароль, или аккаунт удалили либо заблокировали. Чтобы привязать этот чат, создайте новый код в приложении.",
    "other":
      "Эта кнопка больше не работает: её уже нажимали, её сменила более новая, ей больше {count} минуты, у аккаунта сбросили или сменили пароль, или аккаунт удалили либо заблокировали. Чтобы привязать этот чат, создайте новый код в приложении.",
  },
  "TelegramBot.privateOnly": "Отправьте мне это в личном чате.",
  "TelegramBot.codeSpent":
    "Этот код отправлен туда, где его могут прочитать другие, поэтому он больше не работает. Создайте новый в приложении и отправьте его мне в личном чате.",
  "TelegramBot.unlinked":
    "Отвязано. Уведомления из вашего аккаунта больше не будут приходить в этот чат.",
  "TelegramBot.notLinked": "Этот Telegram не привязан ни к одному аккаунту.",
  "TelegramBot.howToLink":
    "Чтобы привязать аккаунт, откройте {url}, выберите «{action}» и отправьте мне код, который там появится.",
  "TelegramBot.hello": "Привет! Ваш аккаунт привязан. Отправьте /help, чтобы узнать, что я умею.",
  "TelegramBot.helloName":
    "Привет, {name}! Ваш аккаунт привязан. Отправьте /help, чтобы узнать, что я умею.",
  "AccountDelete.members": "Ею пользуются другие люди. Передайте её или исключите их.",
  "AccountDelete.subscription": "У неё ещё действует платный тариф. Сначала отмените его.",
  "AccountDelete.planEnding": "Тариф отменён, но действует до {day} — дождитесь его окончания.",
  "AccountDelete.planEndingPeriod":
    "Тариф отменён, но действует до конца периода. Дождитесь его окончания.",
  "AccountDelete.title": "Удалить аккаунт",
  "AccountDelete.summary": {
    "one":
      "Ваш аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} день после запроса. Чтобы их сохранить, войдите до этого срока.",
    "few":
      "Ваш аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} дня после запроса. Чтобы их сохранить, войдите до этого срока.",
    "many":
      "Ваш аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} дней после запроса. Чтобы их сохранить, войдите до этого срока.",
    "other":
      "Ваш аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} дня после запроса. Чтобы их сохранить, войдите до этого срока.",
  },
  "AccountDelete.copyFirst": "Хотите сначала сохранить копию? <link>Скачайте свои данные</link>.",
  "AccountDelete.deleteHidden": "Удалить<hidden> мой аккаунт</hidden>",
  "AccountDelete.checking": "Проверяем ваш аккаунт…",
  "AccountDelete.explain": {
    "one":
      "Вы сразу выйдете из аккаунта на всех устройствах. Аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} день. Чтобы восстановить аккаунт, войдите до этого срока. Заметки, которые вы писали в чужих группах, останутся там с подписью «Удалённый пользователь».",
    "few":
      "Вы сразу выйдете из аккаунта на всех устройствах. Аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} дня. Чтобы восстановить аккаунт, войдите до этого срока. Заметки, которые вы писали в чужих группах, останутся там с подписью «Удалённый пользователь».",
    "many":
      "Вы сразу выйдете из аккаунта на всех устройствах. Аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} дней. Чтобы восстановить аккаунт, войдите до этого срока. Заметки, которые вы писали в чужих группах, останутся там с подписью «Удалённый пользователь».",
    "other":
      "Вы сразу выйдете из аккаунта на всех устройствах. Аккаунт и группы, которыми пользуетесь только вы, удалятся навсегда через {count} дня. Чтобы восстановить аккаунт, войдите до этого срока. Заметки, которые вы писали в чужих группах, останутся там с подписью «Удалённый пользователь».",
  },
  "AccountDelete.deleting": "Удаляем…",
  "AccountDelete.blocked": "Прежде чем удалить аккаунт, разберитесь с каждым пунктом ниже.",
  "AccountDelete.personalPlan": "Ваш личный тариф",
  "AccountDelete.personalSubscription": "Сначала отмените личный тариф.",
  "AccountDelete.personalEnding":
    "Ваш тариф отменён, но действует до {day} — дождитесь его окончания.",
  "AccountDelete.personalEndingPeriod": "Ваш тариф отменён. Дождитесь конца оплаченного периода.",
} satisfies Catalog

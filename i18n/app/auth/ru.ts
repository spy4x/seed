import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "Не удалось войти. Попробуйте ещё раз.",
  "OAuthNotice.linked": "Готово, аккаунт привязан. Теперь через него можно входить.",
  "OAuthNotice.linkExists": "Этот аккаунт уже привязан. Входите через него, как раньше.",
  "OAuthNotice.linkTaken": "Не привязано: этот аккаунт уже привязан к другому пользователю.",
  "OAuthNotice.busy": "Слишком много попыток. Подождите минуту и попробуйте снова.",
  "OAuthNotice.kept": "Способ входа добавлен. Теперь с ним можно входить на любом устройстве.",
  "OAuthNotice.guestTaken": "Этот способ входа уже привязан к другому аккаунту.",
  "PasswordResetScreen.forgotFailed": "Не удалось отправить код",
  "PasswordResetScreen.resetFailed": "Не удалось сменить пароль",
  "PasswordResetScreen.sentTitle": "Введите код для сброса пароля",
  "PasswordResetScreen.sent":
    "Если к <email>{email}</email> привязан аккаунт, мы отправили туда код.",
  "PasswordResetScreen.forgotDescription": {
    "one":
      "Введите почту, с которой регистрировались, и мы пришлём код, чтобы задать новый пароль. Код действует {count} минуту.",
    "few":
      "Введите почту, с которой регистрировались, и мы пришлём код, чтобы задать новый пароль. Код действует {count} минуты.",
    "many":
      "Введите почту, с которой регистрировались, и мы пришлём код, чтобы задать новый пароль. Код действует {count} минут.",
    "other":
      "Введите почту, с которой регистрировались, и мы пришлём код, чтобы задать новый пароль. Код действует {count} минуты.",
  },
  "PasswordResetScreen.remembered": "Вспомнили пароль? <link>Вернуться ко входу</link>",
  "PasswordResetScreen.send": "Прислать код",
  "PasswordResetScreen.doneTitle": "Пароль изменён",
  "PasswordResetScreen.done": "Мы вышли из аккаунта на всех устройствах. Войдите с новым паролем.",
  "PasswordResetScreen.signIn": "Войти",
  "PasswordResetScreen.chooseTitle": "Придумайте новый пароль",
  "PasswordResetScreen.choose":
    "Для <email>{email}</email>. После сохранения вы выйдете из аккаунта на всех устройствах.",
  "PasswordResetScreen.expired": "Не успели? <link>Запросить новый код</link>",
  "PasswordResetScreen.tookTooLong": "Прошло слишком много времени. Запросите новый код.",
  "PasswordResetScreen.newPassword": "Новый пароль",
  "PasswordResetScreen.newPasswordHint": "От {min} до {max} символов.",
  "PasswordResetScreen.saving": "Сохраняем…",
  "PasswordResetScreen.save": "Сохранить пароль",
  "ProviderProof.passkey": "ключ доступа",
  "ProviderProof.link": "код из письма",
  "ProviderProof.fresh": "Вы только что вошли через {methods}, поэтому пароль не нужен.",
  "ProviderProof.needed": {
    "one":
      "У этого аккаунта нет пароля, чтобы это подтвердить. Снова войдите через {methods} и вернитесь сюда в течение {count} минуты.",
    "few":
      "У этого аккаунта нет пароля, чтобы это подтвердить. Снова войдите через {methods} и вернитесь сюда в течение {count} минут.",
    "many":
      "У этого аккаунта нет пароля, чтобы это подтвердить. Снова войдите через {methods} и вернитесь сюда в течение {count} минут.",
    "other":
      "У этого аккаунта нет пароля, чтобы это подтвердить. Снова войдите через {methods} и вернитесь сюда в течение {count} минуты.",
  },
  "ProviderProof.passkeyAgain": "Снова войти по ключу доступа",
  "ProviderProof.providerAgain": "Снова войти через {provider}",
  "SignInCodeScreen.sendFailed": "Не удалось отправить код. Попробуйте чуть позже.",
  "SignInCodeScreen.title": "Вход по коду из письма",
  "SignInCodeScreen.description":
    "Мы пришлём на почту код — введите его здесь. Если аккаунта с этой почтой ещё нет, код его создаст.",
  "SignInCodeScreen.ratherPassword": "Удобнее с паролем? <link>Вернуться ко входу</link>",
  "SignInCodeScreen.submit": "Прислать код",
  "SignInCodeScreen.confirmTitle": "Подтвердите, что это вы",
  "SignInCodeScreen.confirmDescription":
    "Мы пришлём код на <email>{email}</email>. Введите его на следующем шаге, чтобы подтвердить, что это вы.",
  "CodeStep.sent": "Мы отправили код на <email>{email}</email>.",
  "CodeStep.invalid":
    "Код состоит из 8 символов: латинских букв, цифр, - или _. Проверьте его и попробуйте ещё раз.",
  "SignInCodeScreen.guest":
    "Вы пользуетесь приложением как гость. После входа всё, что вы здесь создали, сохранится под этой почтой. Если на неё уже есть аккаунт, мы сначала спросим вас.",
  "CodeStep.deadTitle": "Этот код больше не работает",
  "CodeStep.dead": {
    "one":
      "Код действует {count} минуту и только один раз, а ошибиться можно лишь несколько раз. Запросите новый и введите код из последнего письма.",
    "few":
      "Код действует {count} минуты и только один раз, а ошибиться можно лишь несколько раз. Запросите новый и введите код из последнего письма.",
    "many":
      "Код действует {count} минут и только один раз, а ошибиться можно лишь несколько раз. Запросите новый и введите код из последнего письма.",
    "other":
      "Код действует {count} минуты и только один раз, а ошибиться можно лишь несколько раз. Запросите новый и введите код из последнего письма.",
  },
  "CodeStep.differentEmail": "Указать другую почту",
  "SignInMethods.failed": "Не удалось изменить способы входа",
  "SignInMethods.loadFailed":
    "Не удалось загрузить способы входа. Проверьте подключение к интернету и попробуйте ещё раз.",
  "SignInMethods.renameFailed": "Не удалось сохранить название. Попробуйте ещё раз.",
  "SignInMethods.password": "Пароль",
  "SignInMethods.passkey": "Ключ доступа",
  "SignInMethods.title": "Способы входа",
  "SignInMethods.reloading": "Обновляем способы входа…",
  "SignInMethods.loading": "Загружаем способы входа…",
  "SignInMethods.removeNamed": "Убрать<name> {name}</name>",
  "SignInMethods.unlinkNamed": "Отвязать<name> {name}</name>",
  "SignInMethods.addPasskey": "Добавить ключ доступа",
  "SignInMethods.link": "Привязать {provider}",
  "SignInMethods.linkTitle": "Привязать",
  "SignInMethods.offline": "Чтобы добавить ключ доступа, нужен интернет.",
  "SignInMethods.cancelled": "Ключ доступа не добавлен.",
  "SignInMethods.added":
    "Ключ доступа добавлен под названием «<name>{name}</name>». Если хотите, переименуйте его.",
  "SignInMethods.passkeyAsks":
    "Ключ доступа — это ещё один способ входа, поэтому сначала мы спросим пароль.",
  "SignInMethods.linkAsks":
    "Привязанный аккаунт — это ещё один способ входа, поэтому сначала мы спросим пароль.",
  "SignInMethods.opening": "Открываем…",
  "SignInMethods.continueTo": "Продолжить в {provider}",
  "SignInMethods.removeTitle": "Убрать «{name}»?",
  "SignInMethods.unlinkTitle": "Отвязать {name}?",
  "SignInMethods.remove":
    "Входить с этим ключом доступа больше не получится, а на всех устройствах, где вы входили с ним, сеанс завершится. Удалите его и из менеджера паролей.",
  "SignInMethods.removeCurrent":
    "Входить с этим ключом доступа больше не получится, а на всех устройствах, где вы входили с ним, сеанс завершится — и на этом тоже. Удалите его и из менеджера паролей.",
  "SignInMethods.unlinkCurrent":
    "На этом устройстве вы вошли через {name}, поэтому сеанс завершится и здесь, и на всех других устройствах, где вы входили так же.",
  "SignInMethods.unlink":
    "На всех устройствах, где вы входили через {name}, сеанс завершится. На этом устройстве вы останетесь в аккаунте.",
  "SignInMethods.removing": "Убираем…",
  "SignInMethods.unlinking": "Отвязываем…",
  "SignInMethods.removePasskey": "Убрать ключ доступа",
  "SignInMethods.unlinkButton": "Отвязать",
  "SignInMethods.rename": "Переименовать {name}",
  "SignInMethods.passkeyName": "Название ключа доступа",
  "SignInMethods.addedUsed": "Добавлен <added></added> · последний вход <used></used>",
  "SignInMethods.addedUnused": "Добавлен <added></added> · ещё не использовался",
  "SignInMethods.addedLinked": "Добавлен <added></added>",
  "SignInMethods.usedHere": "Использован на этом устройстве",
  "SignInMethods.linkedAccount": "Привязанный аккаунт",
  "SignInMethods.onlyPasskey": "Это ваш единственный способ входа, поэтому его нельзя убрать.",
  "SignInMethods.onlyLinked": "Это ваш единственный способ входа, поэтому его нельзя отвязать.",
  "SignInMethods.passkeyNotSaved": "Не удалось сохранить ключ доступа. Попробуйте ещё раз.",
  "SignInMethods.passkeyOnDevice": "На этом устройстве уже есть ключ доступа к вашему аккаунту.",
  "SignInReview.notice":
    "Вы сбросили пароль. К вашему аккаунту по-прежнему можно получить доступ и другими способами.",
  "SignInReview.review": "Проверить",
  "SignInReview.title": "Другие способы доступа к аккаунту",
  "SignInReview.intro":
    "<date></date> вы сбросили пароль. Оставьте то, что добавили сами. Сомневаетесь? Уберите. Потом можно добавить снова.",
  "SignInReview.someInSecurity": "Управлять способами входа в разделе «Безопасность»",
  "SignInReview.removing":
    "При удалении завершатся сеансы на всех устройствах, где для входа использовали эти способы. Пароль по-прежнему действует.",
  "SignInReview.removingCurrent":
    "При удалении завершатся сеансы на всех устройствах, где для входа использовали эти способы, в том числе на этом устройстве. Войдите снова с паролем.",
  "SignInReview.passkeysToo": "Удалите убранные ключи доступа и из менеджера паролей.",
  "SignInReview.telegramToo":
    "Ваш чат в Telegram тоже будет отвязан. Он может действовать от вашего имени. Чтобы отвязать только чат, откройте «Уведомления» в профиле.",
  "SignInReview.telegramOnly":
    "При удалении вы отвяжете чат в Telegram, который получает уведомления и может действовать от вашего имени. Пароль по-прежнему действует. Чтобы снова пользоваться чатом, привяжите его в разделе «Уведомления» в профиле.",
  "SignInReview.password": "Ваш новый пароль",
  "SignInReview.passwordHint": "Для обоих вариантов нужен пароль.",
  "SignInReview.removeAll": "Убрать все",
  "SignInReview.removeBusy": "Убираем…",
  "SignInReview.keepAll": "Оставить все",
  "SignInReview.keepBusy": "Сохраняем…",
  "SignInReview.failed": "Не удалось сохранить ваш выбор. Попробуйте ещё раз.",
  "SignInReview.removed": "Убрано из вашего аккаунта",
  "SignInReview.removedBody":
    "На устройствах, где входили этими способами, сеанс завершён. Пароль по-прежнему работает.",
  "SignInReview.removedHere": "На этом устройстве сеанс тоже завершён. Войдите с паролем.",
  "SignInReview.kept": "Ничего не убрано",
  "SignInReview.telegramRemoved": "Чат в Telegram отвязан. Пароль по-прежнему действует.",
  "SignInReview.keptBody": "Любой из этих способов доступа можно в любой момент убрать в профиле.",
  "SignUpCodeScreen.checkFailed": "Не удалось проверить код",
  "SignUpCodeScreen.offline": "Сервер недоступен. Попробуйте ещё раз.",
  "SignUpCodeScreen.title": "Проверьте почту",
  "SignUpCodeScreen.loading": "Загрузка…",
  "SignUpCodeScreen.code": "Код",
  "SignUpCodeScreen.checking": "Проверяем…",
  "SignUpCodeScreen.resend": "Отправить новый код",
  "SignUpCodeScreen.resendFailed": "Не удалось отправить новый код",
  "SignUpCodeScreen.existsTitle": "У вас уже есть аккаунт",
  "SignUpCodeScreen.exists":
    "На <email>{email}</email> уже зарегистрирован аккаунт. Новый не создан.",
  "SignUpCodeScreen.existsWith":
    "На <email>{email}</email> уже зарегистрирован аккаунт, в который входят через {providers}. Новый не создан.",
  "SignUpCodeScreen.signInInstead": "Войти",
  "SignUpCodeScreen.expiredTitle": "Время на регистрацию вышло",
  "SignUpCodeScreen.expired": {
    "one":
      "Прошло больше {count} минуты или код слишком много раз ввели неверно. Аккаунт не создан.",
    "few":
      "Прошло больше {count} минут или код слишком много раз ввели неверно. Аккаунт не создан.",
    "many":
      "Прошло больше {count} минут или код слишком много раз ввели неверно. Аккаунт не создан.",
    "other":
      "Прошло больше {count} минуты или код слишком много раз ввели неверно. Аккаунт не создан.",
  },
  "SignUpCodeScreen.startAgain": "Начать заново",
  "SignUpCodeScreen.label": "Используйте только письмо с меткой <label>{label}</label>.",
  "SignedInDevices.failed": "Не удалось выйти из аккаунта на том устройстве",
  "SignedInDevices.savedTitle": "Сохранённый список устройств",
  "SignedInDevices.savedBody":
    "Сервер недоступен. Показываем список, сохранённый на этом устройстве: {time}. Устройств, на которых вы вошли или вышли после этого, в нём нет.",
  "SignedInDevices.title": "Ваши устройства",
  "SignedInDevices.description":
    "Где открыт ваш аккаунт. Если не узнаёте устройство, выйдите на нём из аккаунта.",
  "SignedInDevices.loading": "Загружаем устройства…",
  "SignedInDevices.signOutDevice": "Выйти<device> на устройстве {device}</device>",
  "SignedInDevices.signingOut": "Выходим…",
  "SignedInDevices.signOutOthers": "Выйти на всех других устройствах",
  "SignedInDevices.othersTitle": "Выйти на всех других устройствах?",
  "SignedInDevices.othersMessage": {
    "one":
      "Чтобы снова войти на {count} другом устройстве, понадобится пароль. На этом устройстве вы останетесь в аккаунте.",
    "few":
      "Чтобы снова войти на {count} других устройствах, понадобится пароль. На этом устройстве вы останетесь в аккаунте.",
    "many":
      "Чтобы снова войти на {count} других устройствах, понадобится пароль. На этом устройстве вы останетесь в аккаунте.",
    "other":
      "Чтобы снова войти на {count} других устройствах, понадобится пароль. На этом устройстве вы останетесь в аккаунте.",
  },
  "SignedInDevices.signOut": "Выйти",
  "SignedInDevices.oneTitle": "Выйти на устройстве {device}?",
  "SignedInDevices.oneMessage": "Чтобы снова войти на том устройстве, понадобится пароль.",
  "SignedInDevices.thisDevice": "Это устройство",
  "SignedInDevices.lastActive": "Последняя активность: <when></when>",
  "SignedInDevices.ip": "<label>IP-адрес</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "Подключение {app} · {product}",
  "ApprovalPage.title": "Подключить {app} к {product}?",
  "ApprovalPage.selfNamed":
    "Приложение называет себя «<name>{selfName}</name>». Это имя мы не проверяли.",
  "ApprovalPage.ownCredentials": "{date} вы создали эти учётные данные.",
  "ApprovalPage.signedInAs": "Вы вошли как",
  "ApprovalPage.sendsBackTo": "Куда вы вернётесь",
  "ApprovalPage.thisComputer": "Этот компьютер ({redirectHost})",
  "ApprovalPage.accessEnds": "Доступ закончится",
  "ApprovalPage.accessEndsValue": "{date} или когда вы его отзовёте",
  "ApprovalPage.replaces":
    "{date} вы уже разрешили доступ для {app}. Когда приложение подключится снова, новое разрешение заменит прежнее.",
  "ApprovalPage.oneAccount":
    "Группа работает с одним аккаунтом {app}. Если подключить к ней второй, первый перестанет работать.",
  "ApprovalPage.oneGroup":
    "Приложение будет работать только в вашей группе «<name>{group}</name>».",
  "ApprovalPage.group": "Группа",
  "ApprovalPage.groupHint": "Приложение будет работать только в этой группе.",
  "ApprovalPage.access": "Доступ",
  "ApprovalPage.accessHint": "<label>{label}.</label> {text}",
  "ApprovalPage.readOnlyHint":
    "Приложение может читать заметки группы, но ничего не может изменить.",
  "ApprovalPage.readWriteHint":
    "Ещё оно может добавлять и изменять заметки, но не может их удалять.",
  "ApprovalPage.readOnlyDataHint":
    "Приложение может читать данные группы, но ничего не может изменить.",
  "ApprovalPage.readWriteDataHint": "Ещё оно может добавлять и изменять данные группы.",
  "ApprovalPage.cannot":
    "Приложение никогда не получит ваш пароль, профиль и доступ к другим вашим группам.",
  "ApprovalPage.data":
    "Всё, что читает {app}, отправляется компании, которой принадлежит приложение, и обрабатывается по её условиям. Если отозвать доступ, приложение больше ничего не прочитает, но уже отправленное не удалится.",
  "ApprovalPage.loopbackTitle": "Подключается программа на вашем компьютере",
  "ApprovalPage.loopback":
    "Разрешайте доступ, только если приложение {app} прямо сейчас запущено на этом компьютере. Этим именем может пользоваться и другая программа.",
  "ApprovalPage.startedByYou":
    "Разрешайте доступ, только если вы сами только что начали подключение в {app}. Если эту ссылку вам прислали, нажмите «Отмена».",
  "ApprovalPage.password": "Ваш пароль",
  "ApprovalPage.passwordHint":
    "Приложение его не увидит. Мы спрашиваем пароль, чтобы никто другой не разрешил доступ за вас.",
  "ApprovalPage.code": "Код из приложения-аутентификатора",
  "ApprovalPage.approve": "Разрешить доступ",
  "ApprovalPage.cancel": "Отмена",
  "ApprovalPage.groupMissing": "Выберите группу, в которой будет работать приложение.",
  "ApprovalPage.passwordMissing": "Введите пароль, чтобы разрешить доступ.",
  "ApprovalPage.codeMissing": "Введите пароль ещё раз и код из приложения-аутентификатора.",
  "ApprovalPage.codeInvalid": "Код не подошёл. Введите пароль ещё раз и новый код.",
  "ApprovalPage.lockedMinutes": {
    "one": "Слишком много неверных попыток. Попробуйте ещё раз через {count} минуту.",
    "few": "Слишком много неверных попыток. Попробуйте ещё раз через {count} минуты.",
    "many": "Слишком много неверных попыток. Попробуйте ещё раз через {count} минут.",
    "other": "Слишком много неверных попыток. Попробуйте ещё раз через {count} минуты.",
  },
  "ApprovalPage.lockedHours": {
    "one": "Слишком много неверных попыток. Попробуйте ещё раз через {count} час.",
    "few": "Слишком много неверных попыток. Попробуйте ещё раз через {count} часа.",
    "many": "Слишком много неверных попыток. Попробуйте ещё раз через {count} часов.",
    "other": "Слишком много неверных попыток. Попробуйте ещё раз через {count} часа.",
  },
  "ApprovalPage.failed":
    "Что-то пошло не так на нашей стороне. Доступ не разрешён. Попробуйте ещё раз.",
  "ApprovalPage.expiredTitle": "Срок действия запроса истёк",
  "ApprovalPage.expiredText": "Доступ не разрешён. Вернитесь в приложение и подключите его снова.",
  "ApprovalPage.unknownTitle": "Мы не знаем это приложение",
  "ApprovalPage.unknownText":
    "Проверьте Client ID, который вы ввели в приложении. Если вы удалили его учётные данные, создайте новые.",
  "ApprovalPage.unreachableTitle": "Не удалось проверить приложение",
  "ApprovalPage.unreachableText":
    "Приложение {app} не прислало нужные нам данные. Подождите несколько минут и подключите его снова.",
  "ApprovalPage.untrustedTitle": "Это приложение нельзя подключить таким способом",
  "ApprovalPage.untrustedText":
    "Приложения {app} нет в списке доверенных на этом сервере. Если в нём можно ввести Client ID и Client secret, создайте для него учётные данные в профиле.",
  "ApprovalPage.redirectTitle": "Адрес перенаправления не совпадает",
  "ApprovalPage.redirectText":
    "Мы остановились здесь, чтобы защитить ваши данные. Подключите приложение снова. Если это повторяется, сообщите его разработчикам.",
  "ApprovalPage.redirectOwnText":
    "Мы остановились здесь, чтобы защитить ваши данные. Удалите эти учётные данные и создайте новые с точным адресом, который показывает приложение.",
  "ApprovalPage.notYoursTitle": "Эти учётные данные принадлежат другому аккаунту",
  "ApprovalPage.notYoursText":
    "Разрешить им доступ может только аккаунт, в котором они созданы. Если он ваш, войдите в него и подключите приложение снова. Если нет, создайте свои учётные данные.",
  "ApprovalPage.noGroupTitle": "Сначала нужна группа",
  "ApprovalPage.noGroupText":
    "Приложение работает в одной группе, а вы пока ни в одной не состоите. Создайте группу и подключите приложение снова.",
  "ApprovalPage.noPasswordTitle": "Сначала задайте пароль",
  "ApprovalPage.noPasswordText":
    "Чтобы разрешить доступ приложению, нужен пароль, а у этого аккаунта его нет. Задайте его в профиле и подключите приложение снова.",
  "ApprovalPage.limitTitle": "Достигнут лимит токенов и приложений",
  "ApprovalPage.limitText":
    "Одновременно можно иметь не больше {max}. Отзовите то, чем больше не пользуетесь, и подключите приложение снова.",
  "ApprovalPage.brokenTitle": "Ссылка неполная",
  "ApprovalPage.brokenText":
    "Вернитесь в приложение и подключите его снова. Не используйте скопированную ссылку.",
  "ApprovalPage.createGroup": "Создать группу",
  "ApprovalPage.openTokens": "Открыть API-токены и приложения",
  "ApprovalPage.openCredentials": "Открыть учётные данные приложений",
  "ApprovalPage.openProduct": "Открыть {product}",
  "AuthScreen.demoNote":
    "Это публичное демо очищается каждый день, и другие посетители видят ваш e-mail.",
  "AuthScreen.demoMore": "Подробнее о демо",
  "AuthScreen.demoDetails":
    "В новых аккаунтах уже есть демо-данные, чтобы всё посмотреть. Панель администратора демо тоже открыта всем, так что до следующей очистки другие посетители видят ваш e-mail и IP-адрес.",
  "AuthScreen.demoGuestDetails":
    "В каждом новом аккаунте, гостевом или обычном, уже есть демо-данные. Панель администратора демо тоже открыта всем, так что до следующей очистки другие посетители видят ваш e-mail и IP-адрес.",
  "AuthScreen.tryFirst": "Сначала попробуйте приложение или зарегистрируйтесь по почте.",
  "AuthScreen.invitedTitle": "Вас пригласили в группу",
  "AuthScreen.invitedSignIn": "Войдите, чтобы увидеть приглашение и вступить в группу.",
  "AuthScreen.invitedSignUp":
    "Создайте аккаунт, чтобы увидеть приглашение и вступить в группу. Уже есть аккаунт? Тогда войдите.",
  "AuthScreen.inviteOnlyTitle": "Нужно приглашение",
  "AuthScreen.inviteOnly":
    "На этом сервере зарегистрироваться можно только по приглашению. Попросите участника прислать вам ссылку-приглашение.",
  "AuthScreen.signIn": "Войти",
  "AuthScreen.loginOrUsername": "Почта или логин",
  "AuthScreen.email": "Почта",
  "AuthScreen.signInTitle": "С возвращением",
  "AuthScreen.signInDescription": "Войдите по почте или логину.",
  "AuthScreen.signInFailed": "Не удалось войти. Попробуйте ещё раз.",
  "AuthScreen.signUpTitle": "Создайте аккаунт",
  "AuthScreen.signUpDescription":
    "Нужны только почта и пароль. Мы пришлём код, чтобы подтвердить почту.",
  "AuthScreen.signUpFailed": "Не удалось создать аккаунт. Попробуйте ещё раз.",
  "AuthScreen.codeTitle": "Введите код",
  "AuthScreen.codeDescription": "Откройте приложение-аутентификатор и введите шестизначный код.",
  "AuthScreen.codeFailed": "Код не подошёл. Попробуйте ещё раз.",
  "AuthScreen.forgotten": "Готово. Этот браузер больше не помнит, как вы входили.",
  "AuthScreen.lastPassword": "В прошлый раз вы входили по паролю<email> ({email})</email>.",
  "AuthScreen.lastPasskey": "В прошлый раз вы входили по ключу доступа<email> ({email})</email>.",
  "AuthScreen.lastLink": "В прошлый раз вы входили по коду из письма<email> ({email})</email>.",
  "AuthScreen.emailSignInCode": "Прислать код для входа",
  "AuthScreen.emailSignUpCode": "Прислать код для регистрации",
  "AuthScreen.lastProvider": "В прошлый раз вы входили через {provider}<email> ({email})</email>.",
  "AuthScreen.forget": "Не вы? Войти в другой аккаунт",
  "AuthScreen.openProfile": "Открыть профиль",
  "AuthScreen.noCodeTitle": "Код не нужен",
  "AuthScreen.noCodeText": "Для этого входа код не требуется.",
  "AuthScreen.signedInTitle": "Вы уже вошли",
  "AuthScreen.signedInText": "Здесь ничего делать не нужно.",
  "AuthScreen.newHere": "Впервые здесь? <link>Создайте аккаунт</link>",
  "AuthScreen.haveAccount": "Уже есть аккаунт? <link>Войти</link>",
  "AuthScreen.lostDevice": "Потеряли устройство? Войти по резервному коду",
  "AuthScreen.recoveryTitle": "Вход по резервному коду",
  "AuthScreen.recoveryHint":
    "Введите один из кодов, которые вы сохранили при настройке двухфакторной защиты. Каждый код можно использовать только один раз.",
  "AuthScreen.recoveryCode": "Резервный код",
  "AuthScreen.recoveryMissing": "Введите резервный код.",
  "AuthScreen.recoveryRejected":
    "Код неверный или его уже использовали. Проверьте код или попробуйте другой резервный код.",
  "AuthScreen.useAuthenticator": "Войти по коду из приложения-аутентификатора",
  "AuthScreen.sending": "Отправляем…",
  "AuthScreen.orCreate": "или создайте аккаунт",
  "AuthScreen.price": "Вы начинаете с бесплатного тарифа.",
  "AuthScreen.seePricing": "Посмотреть цены",
  "AuthScreen.dataProtection": "Как защищены ваши данные",
  "AuthScreen.createAccount": "Создать аккаунт",
  "AuthScreen.connectSignIn": "Войдите, чтобы продолжить подключение приложения.",
  "AuthScreen.connectSignUp": "Создайте аккаунт, чтобы продолжить подключение приложения.",
  "AuthScreen.connectAgain": "Войдите ещё раз, чтобы продолжить подключение приложения.",
  "AuthScreen.continue": "Продолжить",
  "AuthScreen.codeHint": "Шесть цифр из приложения-аутентификатора.",
  "AuthScreen.forgotPassword": "Забыли пароль?",
  "AuthScreen.otherWays": "Другие способы входа",
  "AuthScreen.waitingDevice": "Ждём ответа от устройства…",
  "AuthScreen.passkey": "Войти по ключу доступа",
  "AuthScreen.continueWith": "Продолжить через {provider}",
  "Honeypot.label": "Оставьте это поле пустым",
  "ConfirmSignUpScreen.failed": "Не удалось создать аккаунт",
  "AppSignInScreen.title": "Завершите вход в приложении",
  "AppSignInScreen.openApp":
    "Вы начали этот вход в приложении. Вернитесь в приложение, чтобы его завершить.",
  "AppSignInScreen.signInHere": "Войти здесь",
  "AppSignInScreen.pending": "Выполняем вход…",
  "ConfirmSignUpScreen.title": "Создать новый аккаунт?",
  "ConfirmSignUpScreen.goneTitle": "Нечего подтверждать",
  "ConfirmSignUpScreen.gone":
    "Запрос истёк через десять минут или вы уже на него ответили. Аккаунт не создан.",
  "ConfirmSignUpScreen.backToSignIn": "Вернуться ко входу",
  "ConfirmSignUpScreen.unknown": "Этот аккаунт {provider} не привязан ни к одному аккаунту здесь.",
  "ConfirmSignUpScreen.unknownColon":
    "Этот аккаунт {provider} не привязан ни к одному аккаунту здесь:",
  "ConfirmSignUpScreen.goBack":
    "Уже есть аккаунт? Вернитесь, войдите как обычно, а потом привяжите {provider} в профиле. Пока ничего не создано.",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>Эта почта уже указана в другом аккаунте, но так и не подтверждена.</strong> Если создать новый аккаунт, тот будет заблокирован: его пароль перестанет работать, а на его устройствах завершатся сеансы. Чтобы сохранить его, вернитесь, войдите с его паролем и подтвердите почту кодом, который мы пришлём.",
  "ConfirmSignUpScreen.back": "У меня уже есть аккаунт. Вернуться ко входу",
  "ConfirmSignUpScreen.creating": "Создаём аккаунт…",
  "ConfirmSignUpScreen.create": "Создать новый аккаунт",
  "EmailScreen.verifyFailed": "Не удалось проверить код",
  "EmailScreen.sendFailed": "Не удалось отправить новый код",
  "EmailScreen.changeFailed": "Не удалось сменить почту",
  "EmailScreen.loadFailed": "Не удалось загрузить почту",
  "EmailScreen.enterCode": "Ввести код",
  "EmailScreen.banner": "Подтвердите <email>{email}</email> кодом из письма.",
  "EmailScreen.tryAgain": "Повторить",
  "EmailScreen.changeTitle": "Сменить почту",
  "EmailScreen.addTitle": "Добавить почту",
  "EmailScreen.close": "Закрыть",
  "EmailScreen.cancel": "Отмена",
  "EmailScreen.codeSent": {
    "one":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минуты.",
    "few":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минут.",
    "many":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минут.",
    "other":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минуты.",
  },
  "EmailScreen.codeResent": "Новый код отправлен на <email>{email}</email>.",
  "EmailScreen.codeSentKeep": {
    "one":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минуты. До тех пор вы входите с почтой <current>{current}</current>.",
    "few":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минут. До тех пор вы входите с почтой <current>{current}</current>.",
    "many":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минут. До тех пор вы входите с почтой <current>{current}</current>.",
    "other":
      "Введите код из письма, отправленного на <email>{email}</email>. Он сработает один раз в течение {count} минуты. До тех пор вы входите с почтой <current>{current}</current>.",
  },
  "EmailScreen.verify": "Подтвердить почту",
  "EmailScreen.noMail": "Письмо не пришло? <button>Отправить новый код</button>",
  "EmailScreen.changeProvider":
    "Мы отправим код на новую почту. Адрес сменится, как только вы его введёте. Входить вы по-прежнему будете через {providers}.",
  "EmailScreen.changeKeep":
    "Мы отправим код на новую почту. Пока вы его не введёте, вы входите с почтой <current>{current}</current>.",
  "EmailScreen.changeNew":
    "Мы отправим код на новую почту. Когда вы его введёте, входить нужно будет с этой почтой.",
  "EmailScreen.newAddress": "Новая почта",
  "EmailScreen.currentPassword": "Текущий пароль",
  "EmailScreen.sendCode": "Отправить код",
  "EmailScreen.verified": "Подтверждена",
  "EmailScreen.notVerified": "Не подтверждена",
} satisfies Catalog

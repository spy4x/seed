# Translating

Every word Seed's own screens show lives in a catalog: `i18n/<namespace>/<language>.ts`, with
`en.ts` as the source. Each catalog is a TypeScript module, `export default { … } satisfies
Catalog`, with its keys and messages in double quotes. The components of preact-components bring
their own catalogs; this folder holds only Seed's words.

| Namespace | What it holds                                                   | Loaded by      |
| --------- | --------------------------------------------------------------- | -------------- |
| `app`     | The product's screens (the SPA)                                 | the SPA        |
| `admin`   | The operator area                                               | the admin app  |
| `site`    | The public website (#276)                                       | the MPA        |
| `mail`    | E-mails (#277)                                                  | the worker     |
| `errors`  | The API's error codes, keyed by code, shown by both apps (#275) | the SPA, admin |

For `app` and `admin`, edit the feature's English file, for example `i18n/app/billing/en.ts` or
`i18n/admin/audit/en.ts`. For `errors` and `mail`, edit `i18n/errors/base/en.ts` or
`i18n/mail/base/en.ts`. Translations and their locks live beside each English file.
Each `i18n/<namespace>/<language>.ts` imports and spreads every folder in that namespace, with
`./overrides/<language>.ts` last, so the apps still load one module per language. For a new folder,
add a catalog for every language (an empty object until translated) and add it to every joining
file before `./overrides/<language>.ts`.

Every namespace also has an `overrides/` folder (`i18n/<namespace>/overrides/<language>.ts`),
empty in Seed. A product built on Seed puts its replacement sentences there and lists the explicit
folder paths `i18n/app/overrides/`, `i18n/admin/overrides/`, `i18n/site/overrides/`,
`i18n/mail/overrides/`, and `i18n/errors/overrides/` in `.seed/skip` (Git pathspecs do not treat
`i18n/*/overrides/` as a directory exclusion) so nightly Seed syncs never conflict with product
wording. Keys in `overrides/en.ts` must already exist in one of the namespace's non-override English
catalogs. To override a non-English sentence, add the same key in `overrides/en.ts` as well so
placeholder, tag, plural, and unknown-key checks still run.

The website follows the same pattern by page or area. Edit `i18n/site/home/en.ts` for the home
page, for example. The [product guide](../docs/start-a-product.md) lists the website folders.

The languages are `LANGUAGES` in `libs/domain/identity/preferences.ts`. Adding one is an entry
there, a file per namespace and feature here, and in each app a module listing its catalogs
(`apps/spa/src/i18n/<language>.ts`, `apps/admin/src/i18n/<language>.ts`) with a loader line for it
in `apps/spa/src/i18n.ts` and `apps/admin/src/i18n.ts`.

A key is `<Component>.<field>`, such as `Frame.signOut`. Keep keys unique within each
namespace, across all its features. Code names every key as a quoted literal, so the check below
can tell when a key is no longer used.

A `{name}` in a message is a value the code fills in: keep every one, spelled the same. `<value>…</value>`
marks a span the code draws, such as a link; keep the tags around the same words. A message that is
an object (`{ "one": …, "other": … }`) is a plural, with one form per plural category of the
language.

## The loop

A pull request changes `en.ts` alone and stops after step 2. Missing, stale, extra and orphan
translations pass on pull requests and `main` (screens fall back to English for missing keys);
empty messages and wrong placeholders, tags or plural forms still fail. Stale messages do not fall
back to English, so if you change a message's meaning or placeholders, give the English message a
new key instead of editing the existing one.

Translations land in a daily batch (one language per agent or person), and releases block until
every translation is current. `seed-translations.timer` runs `infra/scripts/seed-translations.sh`
every day at 18:00 local time. When any translations are pending on `main`, it opens or updates
one `p1-tooling` issue listing the per-language counts and tested commit. Each daily batch is one
pull request containing translations only: never edit `en.ts`, assign one agent per language, and
have a separate reader check each new message by back-translation. Run
`deno task i18n:stamp <language>` **before** merging `origin/main` in, never after.

1. Change the English in `en.ts`, and name the key in the code.
2. Run `deno task test`. `i18n/i18n.test.ts` fails on empty messages, mismatched placeholders, tags
   or plural forms, and any English key no code names.
3. Run `deno task i18n:pending` to list every pending translation (missing, stale, extra, orphan
   and blocking), grouped by language. Pass `--strict` to exit 1 when any remain.
4. Translate what it lists in the pass's language.
5. Run `deno task i18n:stamp <language>` (or `deno task i18n:stamp` for all languages). It records
   in `<language>.lock` which English each translation was made from.
6. Run `deno task i18n:pending --strict` and `deno task test`. Both pass once every language matches
   the English.

Stamp only after the translation is done: a stamp tells the check that the translation is current.
`rg` skips the translations and the `.lock` stamps (`.ignore`); `rg --no-ignore-dot` searches them.

## How to translate

Translate the situation, not the words. A translation made key by key from the catalog alone reads
like a machine made it, so:

1. Before translating a key, find where the code uses it (search for the quoted key) and read that
   screen or component: what the text sits next to (a button, a heading, a hint under a field, a
   toast) and what happens when a person acts on it.
2. Write what a native copywriter of the language would put in a modern, friendly app: natural word
   order, the phrasing well-known apps in that language use, no calques, no impersonal or
   bureaucratic passives, no literal noun chains.
3. Use the glossary below: one term per thing, on every screen.
4. Re-read the whole file as a user would, screen by screen, and fix anything that sounds
   translated.
5. A translation is done by an agent or person whose only task is that language, never as a side
   task of a code change. A change that adds or edits English leaves the other languages to that
   pass.
6. A second reader checks every new translation, Russian included: a separate agent that
   translates it back to English and compares the meaning with the source. Never ask the owner to
   read a translation; the owner reports one that reads badly.
7. In a new or edited French message, write each no-break space (before `:` `;` `!` `?` and inside
   guillemets) as the escape `\u00a0`: an editing tool can turn the character itself into a plain
   space unnoticed. Existing literal ones may stay.

## Glossary

One word for one thing, on every screen. Translate a term the same way everywhere, unless the
sentence needs another grammatical form of it.

| English                 | ru                        | es                          | de                       | pt-BR                             | ar                        | zh-CN           | ja                              | fr                        |
| ----------------------- | ------------------------- | --------------------------- | ------------------------ | --------------------------------- | ------------------------- | --------------- | ------------------------------- | ------------------------- |
| account                 | аккаунт                   | cuenta                      | Konto                    | conta                             | حساب                      | 账号            | アカウント                      | compte                    |
| sign in                 | войти / вход              | iniciar sesión              | anmelden / Anmeldung     | entrar                            | تسجيل الدخول              | 登录            | ログイン                        | se connecter / connexion  |
| sign out                | выйти                     | cerrar sesión               | abmelden                 | sair                              | تسجيل الخروج              | 退出登录        | ログアウト                      | se déconnecter            |
| sign up                 | зарегистрироваться        | registrarse                 | registrieren             | criar conta                       | إنشاء حساب                | 注册            | 新規登録                        | créer un compte           |
| username                | логин                     | nombre de usuario           | Benutzername             | nome de usuário                   | اسم المستخدم              | 用户名          | ユーザー名                      | nom d’utilisateur         |
| email                   | e-mail, почта             | correo electrónico          | E-Mail-Adresse           | e-mail                            | البريد الإلكتروني         | 邮箱            | メールアドレス                  | adresse e-mail            |
| password                | пароль                    | contraseña                  | Passwort                 | senha                             | كلمة المرور               | 密码            | パスワード                      | mot de passe              |
| passkey                 | ключ доступа              | llave de acceso             | Passkey                  | chave de acesso                   | مفتاح المرور              | 通行密钥        | パスキー                        | clé d’accès               |
| one-time code           | одноразовый код           | código de un solo uso       | Einmalcode               | código de uso único               | رمز لمرة واحدة            | 一次性验证码    | ワンタイムコード                | code à usage unique       |
| two-factor              | двухфакторная защита      | verificación en dos pasos   | Zwei-Faktor-Schutz       | verificação em duas etapas        | التحقق بخطوتين            | 双重验证        | 2段階認証                       | double authentification   |
| recovery codes          | резервные коды            | códigos de recuperación     | Wiederherstellungscodes  | códigos de recuperação            | رموز الاسترداد            | 恢复码          | リカバリーコード                | codes de récupération     |
| profile                 | профиль                   | perfil                      | Profil                   | perfil                            | الملف الشخصي              | 个人资料        | プロフィール                    | profil                    |
| settings                | настройки                 | ajustes                     | Einstellungen            | configurações                     | الإعدادات                 | 设置            | 設定                            | paramètres                |
| group                   | группа                    | grupo                       | Gruppe                   | grupo                             | مجموعة                    | 群组            | グループ                        | groupe                    |
| member                  | участник                  | miembro                     | Mitglied                 | membro                            | عضو                       | 成员            | メンバー                        | membre                    |
| owner (of a group)      | владелец                  | propietario                 | Inhaber                  | dono                              | المالك                    | 所有者          | オーナー                        | propriétaire              |
| role                    | роль                      | rol                         | Rolle                    | função                            | دور                       | 角色            | ロール                          | rôle                      |
| invitation              | приглашение               | invitación                  | Einladung                | convite                           | دعوة                      | 邀请            | 招待                            | invitation                |
| note                    | заметка                   | nota                        | Notiz                    | nota                              | ملاحظة                    | 笔记            | メモ                            | note                      |
| tag                     | метка                     | etiqueta                    | Tag                      | etiqueta                          | وسم                       | 标签            | タグ                            | étiquette                 |
| file / attachment       | файл                      | archivo                     | Datei                    | arquivo                           | ملف                       | 文件            | ファイル                        | fichier                   |
| device                  | устройство                | dispositivo                 | Gerät                    | dispositivo                       | جهاز                      | 设备            | デバイス                        | appareil                  |
| notification            | уведомление               | notificación                | Benachrichtigung         | notificação                       | إشعار                     | 通知            | 通知                            | notification              |
| plan                    | тариф                     | plan                        | Tarif                    | plano                             | خطة                       | 套餐            | プラン                          | forfait                   |
| free plan               | Бесплатный                | Gratis                      | Free                     | Gratuito                          | مجانية                    | 免费版          | 無料プラン                      | Gratuit                   |
| transfer (a group)      | передать                  | transferir                  | übertragen               | transferir                        | نقل                       | 转让            | 譲渡する                        | transférer                |
| link / unlink (account) | привязать / отвязать      | vincular / desvincular      | verknüpfen / trennen     | vincular / desvincular            | ربط / إلغاء الربط         | 关联 / 取消关联 | 連携 / 連携解除                 | associer / dissocier      |
| subscribe (newsletter)  | подписаться / отписаться  | suscribirse / darse de baja | abonnieren / abbestellen | inscrever-se / cancelar inscrição | الاشتراك / إلغاء الاشتراك | 订阅 / 退订     | 購読 / 購読解除                 | s’abonner / se désabonner |
| subscription / billing  | подписка / оплата         | suscripción / facturación   | Abo / Abrechnung         | assinatura / cobrança             | الاشتراك / الفوترة        | 订阅 / 账单     | サブスクリプション / 請求       | abonnement / facturation  |
| guest (account)         | гостевой аккаунт          | cuenta de invitado          | Gastkonto                | conta de visitante                | حساب ضيف                  | 访客账号        | ゲストアカウント                | compte invité             |
| demo data, sample data  | демо-данные               | datos de ejemplo            | Beispieldaten            | dados de exemplo                  | بيانات تجريبية            | 示例数据        | サンプルデータ                  | données d’exemple         |
| link (a URL)            | ссылка                    | enlace                      | Link                     | link                              | رابط                      | 链接            | リンク                          | lien                      |
| token (API)             | токен                     | token                       | das Token                | token                             | رمز مميز                  | 令牌            | トークン                        | jeton                     |
| operator (admin area)   | оператор                  | operador                    | Operator                 | operador                          | المشغّل                    | 运营人员        | オペレーター                    | opérateur                 |
| newsletter              | рассылка                  | boletín                     | Newsletter               | newsletter                        | النشرة البريدية           | 邮件简报        | ニュースレター                  | newsletter                |
| offline                 | офлайн, без сети          | sin conexión                | offline                  | offline                           | دون اتصال                 | 离线            | オフライン                      | hors ligne                |
| archive (verb / state)  | убрать в архив / в архиве | archivar / archivado        | archivieren / archiviert | arquivar / arquivado              | أرشفة / في الأرشيف        | 归档 / 已归档   | アーカイブする / アーカイブ済み | archiver / archivé        |
| delete (record)         | удалить                   | eliminar                    | löschen                  | excluir                           | حذف                       | 删除            | 削除                            | supprimer                 |
| remove (from a list)    | убрать                    | quitar                      | entfernen                | remover                           | إزالة                     | 移除            | 外す                            | retirer                   |
| restore                 | восстановить              | restaurar                   | wiederherstellen         | restaurar                         | استعادة                   | 恢复            | 復元                            | restaurer                 |
| upload                  | загрузить                 | subir                       | hochladen                | enviar                            | رفع                       | 上传            | アップロード                    | importer                  |
| sync                    | синхронизация             | sincronización              | Synchronisierung         | sincronização                     | المزامنة                  | 同步            | 同期                            | synchronisation           |
| conflict                | конфликт                  | conflicto                   | Konflikt                 | conflito                          | تعارض                     | 冲突            | 競合                            | conflit                   |
| theme                   | тема                      | tema                        | Design                   | tema                              | المظهر                    | 主题            | テーマ                          | thème                     |
| retry                   | повторить                 | reintentar                  | erneut versuchen         | tentar de novo                    | إعادة المحاولة            | 重试            | 再試行                          | réessayer                 |
| dismiss                 | скрыть / закрыть          | cerrar                      | schließen / ausblenden   | fechar                            | إخفاء                     | 关闭            | 閉じる                          | fermer                    |
| viewer (group role)     | читатель                  | lector                      | Betrachter               | leitor                            | قارئ                      | 查看者          | 閲覧者                          | lecteur                   |
| editor (group role)     | редактор                  | editor                      | Bearbeiter               | editor                            | محرر                      | 编辑者          | 編集者                          | éditeur                   |
| admin (group role)      | администратор             | administrador               | Admin                    | administrador                     | مسؤول                     | 管理员          | 管理者                          | administrateur            |
| session (signed-in)     | сеанс                     | sesión                      | Sitzung                  | sessão                            | جلسة                      | 会话            | セッション                      | session                   |
| audit log               | журнал аудита             | registro de auditoría       | Protokoll                | registro de auditoria             | سجل التدقيق               | 审计日志        | 監査ログ                        | journal d’audit           |
| job (background)        | задача                    | tarea                       | Job                      | tarefa                            | مهمة                      | 任务            | ジョブ                          | tâche                     |
| trial                   | пробный период            | prueba                      | Testphase                | teste                             | فترة تجريبية              | 试用期          | 無料トライアル                  | essai                     |
| past due                | просрочен                 | pago vencido                | überfällig               | em atraso                         | متأخر السداد              | 已逾期          | 支払い期限超過                  | impayé                    |
| refund                  | вернуть платёж            | reembolsar                  | erstatten                | reembolsar                        | استرداد المبلغ            | 退款            | 返金                            | rembourser                |
| revoke (token)          | отозвать                  | revocar                     | widerrufen               | revogar                           | إلغاء                     | 撤销            | 取り消す                        | révoquer                  |
| app (that connects)     | приложение                | app                         | App                      | app                               | تطبيق                     | 应用            | アプリ                          | application               |
| connect (an app)        | подключить                | conectar                    | verbinden                | conectar                          | توصيل                     | 连接            | 接続する                        | associer                  |
| credentials (of an app) | учётные данные            | credenciales                | Zugangsdaten             | credenciais                       | بيانات الاعتماد           | 凭据            | 認証情報                        | identifiants              |
| redirect address        | адрес перенаправления     | dirección de redirección    | Weiterleitungsadresse    | endereço de redirecionamento      | عنوان إعادة التوجيه       | 重定向地址      | リダイレクト先のアドレス        | adresse de redirection    |
| approve / approval      | разрешить / разрешение    | aprobar / aprobación        | freigeben / Freigabe     | aprovar / aprovação               | الموافقة على / موافقة     | 批准            | 承認する / 承認                 | approuver / approbation   |
| access (of an app)      | доступ                    | acceso                      | Zugriff                  | acesso                            | وصول                      | 访问权限        | アクセス権                      | accès                     |
| block (a person)        | заблокировать             | bloquear                    | sperren                  | bloquear                          | حظر                       | 封禁            | ブロック                        | bloquer                   |
| sign-in method          | способ входа              | método de inicio de sesión  | Anmeldemethode           | forma de entrar                   | طريقة تسجيل الدخول        | 登录方式        | ログイン方法                    | méthode de connexion      |
| trash                   | корзина                   | papelera                    | Papierkorb               | lixeira                           | سلة المهملات              | 回收站          | ゴミ箱                          | corbeille                 |

## Voice

Short, plain and friendly, as a person would say it, in the voice the components use:

| Language             | File       | Voice                                                                                       |
| -------------------- | ---------- | ------------------------------------------------------------------------------------------- |
| German               | `de.ts`    | `du`, lower-case. "Versuche es noch einmal." An ellipsis follows a space: "Wird geladen …". |
| Spanish              | `es.ts`    | `tú`, neutral Spanish, gender-neutral where it costs nothing.                               |
| Brazilian Portuguese | `pt-BR.ts` | `você`. "Tente de novo."                                                                    |
| Russian              | `ru.ts`    | `вы`, lower-case. "Попробуйте ещё раз."                                                     |
| Arabic               | `ar.ts`    | Modern Standard Arabic, addressing the reader directly.                                     |
| French               | `fr.ts`    | `vous`. "Réessayez."                                                                        |
| Japanese             | `ja.ts`    | Polite です/ます form, no 「あなた」. "もう一度お試しください。"                            |
| Simplified Chinese   | `zh-CN.ts` | Mainland terms, `你`, plain and warm. "请重试。"                                            |

A button says what it does, as a verb. An error says what happened and what to do next. Use the
quotes of the language: „…“ in German, «…» in Spanish, Russian and Arabic, “…” in Brazilian
Portuguese and Simplified Chinese, «…» with non-breaking spaces inside in French, 「…」 in Japanese.
French puts a non-breaking space before `: ; ! ?`. An editor or an agent's edit tool often saves a
typed non-breaking space as a plain one, so add it with GNU sed on the line you changed:
`sed -i '<line>s/ \([:;!?]\)/\xc2\xa0\1/g' i18n/app/<feature>/fr.ts`. Then run
`deno task test i18n/i18n.test.ts`: it names every French key that still has a plain space there.

Chinese and Japanese use full-width punctuation (，。：！？) and no space between words. Japanese adds
no space around a Latin word, a number or a `{placeholder}` either. Simplified Chinese puts a
half-width space between Chinese and a Latin word or a number ("按 Enter", "过去 24 小时"), and
around a placeholder whose value is Latin text or a number; none around one that holds Chinese
words, a date or a person's name. This is the rule of preact-components' `TRANSLATING.md`.

The operator area (`admin`) speaks of the person whose account it shows in the third person.

## Terms kept in English

- The product's name (Seed), brand names, and file formats.
- Key names on the keyboard: Enter, Tab, Esc, Shift, Ctrl, Alt, Command. German writes Ctrl as
  "Strg", as German keyboards print it.
- Offsets such as `GMT+2`.

## Length

The English length is the budget. Navigation entries (`Frame.overview` and its siblings) sit under
an icon in a 72 px rail: one word, about 12 characters. Buttons: about 1.5 times the English. Hints,
errors and announcements: no limit; say it fully.

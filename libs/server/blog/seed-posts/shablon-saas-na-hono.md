---
slug: shablon-saas-na-hono
language: ru
translationOf: hono-saas-starter
title: "Шаблон SaaS на Hono: что взять, когда фреймворк уже выбран"
seoTitle: "Шаблон SaaS на Hono: бесплатные стартеры и boilerplate"
description: "Hono — веб-фреймворк, а не шаблон SaaS. Вот бесплатные стартеры на Hono со входом, командами и оплатой, с источником у каждого факта, и когда лучше взять другой."
tldr:
  - Hono — веб-фреймворк. create-hono даёт сервер, но не вход, команды или оплату.
  - Для Cloudflare Workers самый крупный бесплатный стартер на Hono — React Starter Kit, MIT, с организациями и Stripe.
  - Для своего сервера есть Seed — бесплатный, MIT, Hono, Preact и Postgres, работает на Deno, Node или Bun.
  - Если команда пишет на Next.js, Django или Laravel, лучше взять шаблон на своём фреймворке.
topic: Вопросы
intro: "Вы выбрали Hono для API и хотите, чтобы скучное уже было готово: вход, команды, оплата, админка. Hono этого не даёт, и это сознательно. Вот кто даёт, и когда что брать."
coverAlt: "Фиолетовое пламя в каменной чаше на голой земле, а рядом стеклянная теплица с фиолетовыми растениями и таким же пламенем в центре."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono — это веб-фреймворк, а не шаблон SaaS: `npm create hono` даёт сервер с маршрутами и middleware, но без входа, команд и оплаты. Готовый стартер SaaS на Hono выбирайте по тому, где он будет работать. Под Cloudflare Workers самый крупный бесплатный вариант — React Starter Kit (MIT, организации, Stripe). На своём сервере подходят SaaSWeave и Seed, оба бесплатные и под MIT, и только у Seed один и тот же код запускается на Deno, Node или Bun.

Сразу честно: Seed делаю я, так что я не нейтрален. Каждый факт о чужом проекте ниже идёт со ссылкой на источник, всё проверено 7 декабря 2026 года. Что-то устарело? [Откройте issue](https://github.com/spy4x/seed/issues), я поправлю.

## Hono сам по себе — это шаблон SaaS?

Нет, и он не пытается им быть. [Hono](https://github.com/honojs/hono) описывает себя как маленький, простой и быстрый веб-фреймворк на веб-стандартах, и один и тот же код работает на Cloudflare Workers, Deno, Bun, Node.js и не только. Лицензия MIT, около 33 370 звёзд на GitHub.

Что Hono даёт для старта:

- [`create-hono`](https://github.com/honojs/create-hono), то есть команду `npm create hono@latest`. Она берёт один из [стартовых шаблонов](https://github.com/honojs/starter/tree/main/templates), их тринадцать, почти все под отдельную платформу: Cloudflare Workers, Bun, Deno, Node.js, Vercel, AWS Lambda и так далее. Каждый — небольшой сервер для своей платформы.
- [HonoX](https://github.com/honojs/honox), мета-фреймворк на Hono и Vite с роутингом по файлам и островами. В его README написано, что он в стадии альфы и ломающие изменения возможны внутри одной мажорной версии.

Основа хорошая, но ни там, ни там нет аккаунта, сессии или тарифа. Эту дыру и закрывает шаблон SaaS: недели на вход, команды, роли, оплату и админку до первой настоящей фичи.

## Какие бесплатные шаблоны SaaS на Hono есть?

Я поискал на GitHub «hono saas starter», «hono saas boilerplate», «hono saas template» и «hono boilerplate» в названиях, описаниях и README репозиториев и прочитал первые 30 результатов каждого поиска. В таблицу попал каждый шаблон SaaS оттуда, у которого API на Hono, есть вход и команды или оплата, открытая лицензия, не меньше пяти звёзд и коммит с сентября 2026 года. Seed в этих поисках не нашёлся; он здесь, потому что он мой. Выдача по «hono boilerplate» — в основном шаблоны API без входа и оплаты.

| Стартер                          | Где работает                    | Команды               | Оплата               | Звёзды | Последний коммит |
| -------------------------------- | ------------------------------- | --------------------- | -------------------- | ------ | ---------------- |
| React Starter Kit                | Cloudflare Workers              | Организации           | Stripe               | 23 738 | 2 октября 2026   |
| ZeroStarter                      | Bun, с Docker или Vercel        | Организации и команды | Не указана           | 65     | 5 декабря 2026   |
| Svelteflare                      | Cloudflare Workers              | Не указаны            | Stripe               | 58     | 24 сентября 2026 |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers              | Не указаны            | Stripe и кредиты     | 39     | 25 ноября 2026   |
| Seed                             | Свой сервер: Deno, Node или Bun | Группы с ролями       | Stripe, за участника | 32     | 7 декабря 2026   |
| Rocketflare                      | Cloudflare Workers              | Тенанты с ролями      | Нет, намеренно       | 18     | 6 декабря 2026   |
| Alchemist Template               | Deno, в контейнере              | Организации с ролями  | Stripe и кредиты     | 8      | 4 декабря 2026   |
| SaaSWeave                        | Свой сервер: Docker Compose     | Пространства с ролями | Stripe               | 7      | 8 ноября 2026    |

У всех восьми лицензия MIT. Источники — страницы на GitHub и README: [React Starter Kit](https://github.com/kriasoft/react-starter-kit), [ZeroStarter](https://github.com/nrjdalal/zerostarter), [Svelteflare](https://github.com/pinebasedev/svelteflare), [Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate), [Seed](https://github.com/spy4x/seed), [Rocketflare](https://github.com/rocketflare-dev/rocketflare), [Alchemist Template](https://github.com/chipp-ai/alchemist-template) и [SaaSWeave](https://github.com/mathias7799/SaaSWeave). «Не указаны» и «Не указана» значат, что в списке возможностей этого нет, а не что это нельзя добавить.

**React Starter Kit** — самый крупный. Это монорепозиторий из трёх Cloudflare Workers: React 19 на фронте, Hono с tRPC в API. Вход через Better Auth с кодами на почту, passkeys, Google и организациями, база — Neon Postgres через Drizzle, оплата — подписки Stripe.

**ZeroStarter** ставит API на Hono за фронт на Next.js 16, всё на Bun. Вход через Better Auth с GitHub и Google, организации и команды, база — Postgres. В комплекте конфиги для Docker и Vercel, а оплаты в списке возможностей нет.

**Svelteflare** — вариант для тех, кто пишет на Svelte: приложение на SvelteKit ходит в Worker на Hono через типизированный клиент, есть Better Auth, подписки Stripe и D1, всё на Cloudflare.

**Cloudflare Fullstack Boilerplate** ставит всё на Cloudflare: один Worker отдаёт и API, и React SPA, данные лежат в D1, фоновые задачи крутит Trigger.dev. В оплате подписки Stripe, система кредитов и счета.

**Rocketflare** сделан для бизнес-софта со многими тенантами: роли внутри тенанта, приглашения, админка и CLI. В README прямо сказано, что оплаты нет намеренно. Его брат [Rocketpod](https://github.com/rocketflare-dev/rocketpod) работает на Node в контейнере, без Cloudflare.

**Alchemist Template** — это Deno, Hono, Svelte 5, Postgres и Redis, с организациями, подписками Stripe и кредитами. С него начинается каждое приложение на платформе Chipp, и к нему приложены инструкции для агентов, которые пишут код.

**SaaSWeave** тоже работает на своём сервере: Hono с oRPC, фронт на TanStack Start, рабочие пространства с ролями и приглашениями, двухфакторный вход и SSO, подписки Stripe и воркеры BullMQ на Postgres и Redis, всё через Docker Compose.

## Где здесь Seed?

Seed для тех, кто хочет держать приложение на Hono на арендованном сервере и не привязываться к одному рантайму. Его API — обычное приложение Hono (`new Hono().basePath("/api")` в `apps/api/app.ts`), приложение и сайт на Preact, данные в Postgres. Всё поднимается через Docker Compose на одной машине, вместе с бэкапами.

Это единственный шаблон в таблице, где для одного и того же кода можно выбрать Deno, Node или Bun. API, воркер и сайт запускаются без изменений на каждом: одна строка в env-файле, `APP_RUNTIME=node` или `bun` ([документация](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). Инструменты и тесты пока требуют Deno, почему — я описал в [посте про переезд](/ru/blog/seed-rabotaet-na-deno-node-i-bun).

Что уже есть:

- вход по паролю, passkey, через Google, GitHub или код на почту, гостевые аккаунты и второй фактор;
- группы с ролями от наблюдателя до владельца и приглашения по почте;
- оплата Stripe за каждого участника, админка на отдельном домене с журналом действий;
- обновления в реальном времени, приложение, которое работает офлайн, и девять языков, включая арабский справа налево.

Слабые места, чтобы было честно: проект молодой, мейнтейнер один, звёзд мало, и на Cloudflare Workers он не работает.

## Когда лучше взять другой шаблон?

- **Вы деплоите на Cloudflare Workers.** Берите React Starter Kit, если нужны организации и Neon, или Cloudflare Fullstack Boilerplate, если хотите всё внутри Cloudflare, включая D1.
- **Вашим клиентам нужен SAML для единого входа.** У SaaSWeave в списке есть SSO с SAML, у Seed его нет.
- **Вы пишете на Svelte.** Svelteflare на Cloudflare или Alchemist Template на Deno оставят вас в нём.
- **Нужно большое сообщество.** У React Starter Kit звёзд в сотни раз больше, чем у Seed, так что на вашу ошибку уже кто-то наступал.
- **Нужен только API.** Хватит `create-hono` и шаблона под вашу платформу. Шаблон SaaS будет лишним грузом.
- **Команда сидит на Next.js.** Тогда Hono в лучшем случае API-роут, и шаблон на Next.js подойдёт лучше; их я сравнил в [альтернативах Next.js SaaS Starter](/ru/blog/alternativy-nextjs-saas-starter).
- **Вы пишете на Django или Laravel.** Оставайтесь в своём языке: у Laravel есть [свои стартовые наборы](https://laravel.com/docs/starter-kits), а для Django есть SaaS Pegasus и бесплатные основы, которые я разобрал в [альтернативах SaaS Pegasus](/ru/blog/alternativy-saas-pegasus).

Чтобы попробовать Seed без установки, откройте [живое демо](https://app.seedsaas.com): один клик — и вы в гостевом аккаунте с примерами данных. Что должно быть в бесплатном шаблоне, я перечислил в [гиде по бесплатным шаблонам SaaS](/ru/blog/besplatnyj-shablon-saas), а [страница сравнения](/ru/compare) ставит Seed рядом с ShipFast, Makerkit и другими.

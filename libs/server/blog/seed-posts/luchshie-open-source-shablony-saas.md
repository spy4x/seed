---
slug: luchshie-open-source-shablony-saas
language: ru
translationOf: best-open-source-saas-boilerplates
title: "Лучшие open-source шаблоны SaaS в 2026 году"
seoTitle: "Лучшие open-source шаблоны и boilerplate для SaaS, 2026"
description: "Десять open-source шаблонов SaaS, проверенных 19 декабря 2026: лицензия, стек, последний коммит и какой подойдёт для Next.js, Rails, Laravel или Django."
tldr:
  - Единственного лучшего open-source шаблона SaaS нет. Лучший тот, что жив и написан на стеке, который вы уже знаете.
  - Rails — Bullet Train. Laravel — Wave. Django — Apptension. React Router — Epic Stack. Wasp — Open SaaS. SAML SSO на Next.js — BoxyHQ.
  - В Next.js SaaS Starter и create-t3-app уже год нет ни одного коммита в основной ветке.
  - Seed, который делаю я, подходит командам, которые платят за участника, на своём сервере. У него 33 звезды и один мейнтейнер.
topic: Вопросы
intro: "Десять open-source шаблонов SaaS и один вопрос: какой лучший? Стек решает больше, чем звёзды, поэтому у каждого здесь лицензия, последний коммит и то, кому он подходит."
coverAlt: "Десять молодых растений разных видов, каждое в своём простом горшке, на изогнутой деревянной полке, а в середине фиолетовый росток в фиолетовом горшке."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Лучший open-source шаблон SaaS — тот, который ещё поддерживают и который написан на стеке, что вы
уже знаете. На 19 декабря 2026 года это Bullet Train для Rails, Wave для Laravel, Apptension SaaS
Boilerplate для Django, Epic Stack для React Router, Open SaaS для Wasp и BoxyHQ, если клиенты
JavaScript-команды требуют SAML SSO. Для Next.js ни один бесплатный шаблон не проходит все мои
проверки, ближе всех ixartz SaaS Boilerplate. Seed — выбор для продукта, где команды платят за
каждого участника, на вашем сервере.

Сразу честно: Seed делаю я, так что я не нейтрален. Каждый факт о чужом проекте идёт со ссылкой на
источник, всё проверено 19 декабря 2026 года. Что-то устарело?
[Откройте issue](https://github.com/spy4x/seed/issues), и я поправлю.

## По каким критериям я выбирал лучший?

Четыре вопроса, по порядку:

1. **Открыт ли весь шаблон?** Лицензия MIT или Apache-2.0, и вход, команды и оплата не спрятаны в
   платную версию.
2. **Есть ли в нём части SaaS?** Вход, команды или организации, оплата, админка.
3. **Он жив?** Коммит в основной ветке за последние шесть месяцев, и лучше от человека, а не только
   от бота, который обновляет зависимости.
4. **Сколько людей им пользуется?** Звёзды на GitHub — грубая оценка того, сколько людей наткнулись
   на ваш баг раньше вас.

Звёзды последние намеренно. Звезда стоит один клик, коммит — вечер.

Ниже десять open-source шаблонов, которые называют, когда всплывает этот вопрос. Платные, вроде
ShipFast и Makerkit, есть на [странице сравнения](/ru/compare). Чего не хватает каждому бесплатному
шаблону и какие бесплатные версии на деле пробник платной, я разобрал в
[гиде по бесплатным шаблонам SaaS](/ru/blog/besplatnyj-shablon-saas), здесь повторять не буду.

## Все десять рядом

Проверено 19 декабря 2026 года, по числу звёзд.

| Шаблон                             | Стек                                      | Лицензия   | Звёзды | Последний коммит          |
| ---------------------------------- | ----------------------------------------- | ---------- | ------ | ------------------------- |
| [create-t3-app][t3]                | [Next.js, tRPC, Prisma или Drizzle][t3-r] | MIT        | 29 264 | [13 декабря 2025][t3-c]   |
| [Open SaaS][os]                    | [Wasp: React, Node.js, Prisma][os-r]      | MIT        | 16 616 | [17 декабря 2026][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js, Postgres, Drizzle][next-r]      | MIT        | 16 302 | [11 декабря 2025][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js, Clerk, Drizzle][ix-r]           | MIT        | 7 506  | [21 августа 2026][ix-c]   |
| [Wave][wave]                       | [Laravel, Filament][wave-r]               | MIT        | 6 543  | [14 декабря 2026][wave-c] |
| [Epic Stack][epic]                 | [React Router, SQLite, Fly.io][epic-r]    | MIT        | 5 550  | [18 декабря 2026][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js, Prisma, Postgres][boxy-r]       | Apache-2.0 | 4 973  | [8 мая 2026][boxy-c]      |
| [Apptension SaaS Boilerplate][app] | [React, Django, GraphQL, AWS][app-r]      | MIT        | 3 036  | [18 декабря 2026][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                     | MIT        | 1 894  | [25 ноября 2026][bt-c]    |
| [Seed][seed]                       | [Hono, Preact, Postgres][seed-r]          | MIT        | 33     | [19 декабря 2026][seed-c] |

Лицензия и звёзды — со страницы репозитория на GitHub (ссылка в названии), стек — из README или
документации (ссылка в стеке), последний коммит — из списка коммитов основной ветки (ссылка в
дате). Я брал последний коммит, а не «last pushed» на GitHub: тот сдвигает пуш в любую боковую
ветку.

## Какие из них ещё живы?

У семи из десяти был коммит в основной ветке за последние полгода. Два молчат год:

- **Next.js SaaS Starter.** Последний коммит, 11 декабря 2025, обновил Next.js ради исправления
  уязвимости ([CVE-2025-55182][next-c]).
- **create-t3-app.** Последний коммит, 13 декабря 2025, обновил React и Next.js по безопасности.

Десятый, BoxyHQ, получил последний коммит 8 мая 2026 года, и это обновление от Dependabot — чуть за
моей чертой в полгода. У Wave последний коммит тоже от Dependabot, так что свежая дата ему немного
льстит.

Тихий репозиторий не значит мёртвый. Маленький шаблон, который копируют один раз, может быть просто
закончен. Но Next.js меняется каждые несколько месяцев, и стоящий на месте шаблон на Next.js вы
будете обновлять сами в первый же день.

Выходит, у Next.js, самого популярного стека здесь, нет явного победителя. Два его тихих шаблона
выше, BoxyHQ за чертой, а ixartz оставил оплату платным версиям.

## Какой лучше для вашего стека?

**Ruby on Rails: Bullet Train.** Он называет себя Rails-фреймворком под MIT, в нём команды с
приглашениями, роли, исходящие вебхуки и REST API ([сайт][bt-site]). Оплата живёт в отдельных
гемах, которые недавно открыли и которые пока ставят из Git ([документация по оплате][bt-bill]).
Если вы пишете на Rails, ничего ближе здесь нет. [Seed и Bullet Train](/ru/compare/bullet-train).

**Laravel: Wave.** Приложение на Laravel с тарифами, ролями и правами, админкой, блогом и API
([README][wave-r]); админка сделана на Filament ([composer.json][wave-comp]). Оплата идёт через
Stripe или Paddle, выбор в конфиге ([конфиг][wave-conf]).

**Django: Apptension SaaS Boilerplate.** Фронтенд на React поверх API на Django и GraphQL, с
тенантами, Stripe, единым входом по SAML и OIDC и админкой Django, деплой в AWS ([README][app-r]).
Для команды на Python это самый сильный бесплатный шаблон, который я знаю.

**React Router или Remix: Epic Stack.** Шаблон Кента Доддса со своим мнением обо всём: SQLite с
LiteFS, деплой на Fly.io, права по ролям ([возможности][epic-r]). В документации всё ещё Remix, а в
`package.json` React Router 7, которым [Remix и стал][remix]. Оплаты нет: Stripe в списке того, что,
скорее всего, появится позже.

**Wasp: Open SaaS.** React, Node.js и Prisma под фреймворком Wasp, со Stripe, Polar или Lemon
Squeezy, админ-панелью и деплоем на Railway или Fly.io одной командой ([README][os-r]). Выбор, если
вы продаёте одиночным пользователям и вам нравится Wasp. Lemon Squeezy больше не
регистрирует новых пользователей и [закроется 31 марта 2027 года][lemon].
[Seed и Open SaaS](/ru/compare/open-saas), а ещё
[альтернативы Open SaaS](/ru/blog/alternativy-open-saas).

**Корпоративные клиенты, которым нужен SSO: BoxyHQ SaaS Starter Kit.** Next.js, Prisma и Postgres,
с SAML SSO и синхронизацией каталога, вебхуками, журналом аудита и Stripe ([README][boxy-r]).
Единственный шаблон здесь под Apache-2.0. SAML есть и у Apptension, но на Django. JavaScript-команде,
которой надо пройти проверку безопасности у крупного клиента, BoxyHQ стоит его тихих месяцев.

**Next.js с командами и переводами: ixartz SaaS Boilerplate.** Вход через Clerk, организации с
ролями, переводы и Drizzle на PostgreSQL, SQLite или MySQL ([README][ix-r]). Stripe только в
платных версиях. [Seed и ixartz](/ru/compare/ixartz-saas-boilerplate).

**Next.js, маленький и понятный: Next.js SaaS Starter.** Postgres, Drizzle, Stripe Checkout и две
роли, Owner и Member ([README][next-r]). Читается за вечер, но помните про тихий год выше.
[Seed и Next.js SaaS Starter](/ru/compare/nextjs-saas-starter), а ещё
[альтернативы ему](/ru/blog/alternativy-nextjs-saas-starter).

**Любителям tRPC: create-t3-app.** Утилита командной строки, которая создаёт типобезопасное
приложение на Next.js, с выбором tRPC, Prisma или Drizzle и NextAuth.js ([README][t3-r]). Это
фундамент, а не шаблон SaaS: команды и оплату строите сами.
[Seed и create-t3-app](/ru/compare/create-t3-app).

## Где здесь Seed?

Seed — для продукта, за который платят команды, за каждого участника, на арендованном вами
сервере. API на Hono, приложение и сайт на Preact, данные в Postgres, всё в Docker Compose на одной
машине. Один и тот же код запускается на Deno, Node или Bun, выбор одной строкой в env-файле
([README][seed-r]).

Уже внутри: группы с ролями от наблюдателя до владельца, оплата через Stripe за участника с
бесплатным тарифом и 14-дневным пробным периодом, админка на своём хосте и девять языков, включая
арабский справа налево. Если вы уже выбрали Hono, [страница о шаблонах SaaS на Hono](/ru/blog/shablon-saas-na-hono)
сравнивает Seed с другими шаблонами на нём.

Слабые места: 33 звезды, один мейнтейнер (я) и короткая история. Stripe — единственный платёжный
провайдер, и нужен сервер, так что команде, которая деплоит на Vercel, лучше взять один из
шаблонов на Next.js выше.

Всё это можно прощёлкать в [живом демо](https://app.seedsaas.com) без регистрации или взять любой
из остальных девяти на вашем языке программирования. Рельсовики, я знаю, вы и так уже выбрали.

[t3]: https://github.com/t3-oss/create-t3-app
[t3-r]: https://github.com/t3-oss/create-t3-app#readme
[t3-c]: https://github.com/t3-oss/create-t3-app/commits/main
[os]: https://github.com/wasp-lang/open-saas
[os-r]: https://github.com/wasp-lang/open-saas#readme
[lemon]: https://www.lemonsqueezy.com/
[os-c]: https://github.com/wasp-lang/open-saas/commits/main
[next]: https://github.com/nextjs/saas-starter
[next-r]: https://github.com/nextjs/saas-starter#readme
[next-c]: https://github.com/nextjs/saas-starter/commits/main
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[ix-r]: https://github.com/ixartz/SaaS-Boilerplate#readme
[ix-c]: https://github.com/ixartz/SaaS-Boilerplate/commits/main
[wave]: https://github.com/thedevdojo/wave
[wave-r]: https://github.com/thedevdojo/wave#readme
[wave-c]: https://github.com/thedevdojo/wave/commits/main
[wave-conf]: https://github.com/thedevdojo/wave/blob/main/config/wave.php
[wave-comp]: https://github.com/thedevdojo/wave/blob/main/composer.json
[epic]: https://github.com/epicweb-dev/epic-stack
[epic-r]: https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md
[epic-c]: https://github.com/epicweb-dev/epic-stack/commits/main
[remix]: https://remix.run/blog/merging-remix-and-react-router
[boxy]: https://github.com/boxyhq/saas-starter-kit
[boxy-r]: https://github.com/boxyhq/saas-starter-kit#readme
[boxy-c]: https://github.com/boxyhq/saas-starter-kit/commits/main
[app]: https://github.com/apptension/saas-boilerplate
[app-r]: https://github.com/apptension/saas-boilerplate#readme
[app-c]: https://github.com/apptension/saas-boilerplate/commits/master
[bt]: https://github.com/bullet-train-co/bullet_train
[bt-r]: https://github.com/bullet-train-co/bullet_train#readme
[bt-c]: https://github.com/bullet-train-co/bullet_train/commits/main
[bt-site]: https://bullettrain.co/
[bt-bill]: https://bullettrain.co/docs/billing/stripe
[seed]: https://github.com/spy4x/seed
[seed-r]: https://github.com/spy4x/seed#readme
[seed-c]: https://github.com/spy4x/seed/commits/main

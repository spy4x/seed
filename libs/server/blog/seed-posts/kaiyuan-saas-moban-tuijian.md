---
slug: kaiyuan-saas-moban-tuijian
language: zh-CN
translationOf: best-open-source-saas-boilerplates
title: "2026 年开源 SaaS 模板推荐：哪个最好？"
seoTitle: "开源 SaaS 模板推荐 2026：十个脚手架对比"
description: "2026 年 12 月 19 日核对的十个开源 SaaS 模板：许可证、技术栈、星数、最后一次提交，以及 Next.js、Rails、Laravel、Django 团队各自适合哪一个。"
tldr:
  - 没有唯一最好的开源 SaaS 模板。最好的那个，是还在维护、用的又是你已经熟悉的技术栈的那个。
  - Rails 选 Bullet Train，Laravel 选 Wave，Django 选 Apptension，React Router 选 Epic Stack，Wasp 选 Open SaaS，Next.js 要 SAML 单点登录选 BoxyHQ。
  - Next.js SaaS Starter 和 create-t3-app 的默认分支已经一年没有提交了。
  - 我开发的 Seed 适合按成员付费的团队产品，跑在你自己的服务器上。它有 33 颗星，只有一个维护者。
topic: 问答
intro: "十个开源 SaaS 模板，一个问题：哪个最好？技术栈比星数更能决定答案，所以这里列出每一个的许可证、最后一次提交，以及它适合谁。"
coverAlt: "一块弯曲的木架上摆着十株不同种类的小植物，各自种在朴素的花盆里，正中间是一盆紫色花盆里的紫色幼苗。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

最好的开源 SaaS 模板，是还在维护、用的又是你已经熟悉的技术栈的那个。截至 2026 年 12 月 19 日：Rails 用 Bullet Train，Laravel 用 Wave，Django 用 Apptension SaaS Boilerplate，React Router 用 Epic Stack，Wasp 用 Open SaaS；JavaScript 团队的客户要求 SAML 单点登录时用 BoxyHQ。Next.js 没有一个免费模板能通过我全部的标准，最接近的是 ixartz SaaS Boilerplate。如果你的产品是团队按成员付费、跑在自己的服务器上，选 Seed。

Seed 是我开发的，所以我并不中立。关于其他项目的每条信息都链接了来源，我在 2026 年 12 月 19 日逐一核对过。发现过时的内容？[提个 issue](https://github.com/spy4x/seed/issues)，我会修正。

## 我按什么标准评“最好”？

四个问题，按这个顺序：

1. **整个模板都开源吗？** MIT 或 Apache-2.0 许可证，登录、团队和付费没有锁在付费版里。
2. **SaaS 该有的部件齐吗？** 登录、团队或组织、付费、管理后台。
3. **还活着吗？** 默认分支最近六个月内有提交，最好是人提交的，而不只是机器人在升级依赖。
4. **多少人在用？** GitHub 星数，大致说明在你之前有多少人踩过同一个坑。

星数故意放在最后。点一颗星只要一次点击，一次提交要花一个晚上。

下面这十个，是每次有人问这个问题时常被提到的开源模板。ShipFast、Makerkit 这类付费模板在[对比页](/zh-CN/compare)上。每个免费模板缺了什么、哪些免费版其实是付费版的试用，我在[免费开源 SaaS 模板指南](/zh-CN/blog/mianfei-kaiyuan-saas-moban)里写过，这里不再重复。

## 十个模板一览

2026 年 12 月 19 日核对，按星数排序。

| 模板                               | 技术栈                                   | 许可证     | 星数   | 最后一次提交         |
| ---------------------------------- | ---------------------------------------- | ---------- | ------ | -------------------- |
| [create-t3-app][t3]                | [Next.js、tRPC、Prisma 或 Drizzle][t3-r] | MIT        | 29,264 | [2025/12/13][t3-c]   |
| [Open SaaS][os]                    | [Wasp：React、Node.js、Prisma][os-r]     | MIT        | 16,616 | [2026/12/17][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js、Postgres、Drizzle][next-r]     | MIT        | 16,302 | [2025/12/11][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js、Clerk、Drizzle][ix-r]          | MIT        | 7,506  | [2026/8/21][ix-c]    |
| [Wave][wave]                       | [Laravel、Filament][wave-r]              | MIT        | 6,543  | [2026/12/14][wave-c] |
| [Epic Stack][epic]                 | [React Router、SQLite、Fly.io][epic-r]   | MIT        | 5,550  | [2026/12/18][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js、Prisma、Postgres][boxy-r]      | Apache-2.0 | 4,973  | [2026/5/8][boxy-c]   |
| [Apptension SaaS Boilerplate][app] | [React、Django、GraphQL、AWS][app-r]     | MIT        | 3,036  | [2026/12/18][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                    | MIT        | 1,894  | [2026/11/25][bt-c]   |
| [Seed][seed]                       | [Hono、Preact、Postgres][seed-r]         | MIT        | 33     | [2026/12/19][seed-c] |

许可证和星数来自各仓库的 GitHub 页面（名称上的链接），技术栈来自它的 README 或文档（技术栈上的链接），最后一次提交来自默认分支的提交列表（日期上的链接）。我用的是最后一次提交，而不是 GitHub 的“last pushed”，因为往任何一个旁支推送都会改变后者。

## 哪些还在维护？

十个里有七个在最近六个月内往默认分支提交过。有两个已经安静了一年：

- **Next.js SaaS Starter。** 最后一次提交在 2025 年 12 月 11 日，是为了安全漏洞升级 Next.js（[CVE-2025-55182][next-c]）。
- **create-t3-app。** 最后一次提交在 2025 年 12 月 13 日，是 React 和 Next.js 的安全升级。

剩下的 BoxyHQ，最后一次提交在 2026 年 5 月 8 日，是 Dependabot 的依赖升级，刚好越过我六个月的线。Wave 最新的一次提交也来自 Dependabot，所以它那个新鲜的日期要打点折扣。

安静的仓库不等于死掉的仓库。一个复制一次就用的小模板，可能只是已经做完了。但 Next.js 每隔几个月就变一次，一个停住不动的 Next.js 模板，第一天就得你自己去升级。

这样一来，名单上最流行的 Next.js 反而没有明确的赢家：两个安静的在上面，BoxyHQ 过了线，ixartz 把付费留给了它的付费版。

## 你的技术栈该选哪个？

**Ruby on Rails：Bullet Train。** 它自称 MIT 许可的 Rails 框架，带邀请制的团队、角色、对外 Webhook 和 REST API（[官网][bt-site]）。付费功能在单独的 gem 里，最近才开源，目前要从 Git 安装（[付费文档][bt-bill]）。写 Rails 的话，名单上没有别的能比。[Seed 与 Bullet Train 对比](/zh-CN/compare/bullet-train)。

**Laravel：Wave。** 一个 Laravel 应用，带订阅方案、角色和权限、管理后台、博客和 API（[README][wave-r]）；后台基于 Filament（[composer.json][wave-comp]）。付费走 Stripe 或 Paddle，在配置里选（[配置文件][wave-conf]）。

**Django：Apptension SaaS Boilerplate。** React 前端加 Django 和 GraphQL 的 API，带多租户、Stripe、SAML 和 OIDC 单点登录以及 Django 后台，部署到 AWS（[README][app-r]）。对 Python 团队来说，这是我知道的最完整的免费模板。

**React Router 或 Remix：Epic Stack。** Kent C. Dodds 主张鲜明的模板：SQLite 加 LiteFS，部署到 Fly.io，基于角色的权限（[功能列表][epic-r]）。它的文档还写着 Remix，而 `package.json` 用的是 React Router 7，也就是 [Remix 后来变成的样子][remix]。它没有付费：功能列表把 Stripe 放在“以后可能会加”的那一栏。

**Wasp：Open SaaS。** 基于 Wasp 框架的 React、Node.js 和 Prisma，支持 Stripe、Polar 或 Lemon Squeezy，带管理面板，一条命令部署到 Railway 或 Fly.io（[README][os-r]）。卖给个人用户、又喜欢 Wasp 的话就选它。不过 Lemon Squeezy 已不再接受新注册，[将于 2027 年 3 月 31 日关闭][lemon]。[Seed 与 Open SaaS 对比](/zh-CN/compare/open-saas)，还有 [Open SaaS 的替代品](/zh-CN/blog/open-saas-tidai)。

**企业客户要单点登录：BoxyHQ SaaS Starter Kit。** Next.js、Prisma 和 Postgres，带 SAML 单点登录和目录同步、Webhook、审计日志和 Stripe（[README][boxy-r]）。名单上唯一用 Apache-2.0 的。Apptension 也有 SAML，但它是 Django。对一个要通过大客户安全审查的 JavaScript 团队，BoxyHQ 值得你忍受它这几个月的安静。

**要团队和多语言的 Next.js：ixartz SaaS Boilerplate。** Clerk 登录、带角色的组织、多语言，Drizzle 支持 PostgreSQL、SQLite 或 MySQL（[README][ix-r]）。Stripe 只在付费版里。[Seed 与 ixartz 对比](/zh-CN/compare/ixartz-saas-boilerplate)。

**小而易读的 Next.js：Next.js SaaS Starter。** Postgres、Drizzle、Stripe Checkout，外加 Owner 和 Member 两个角色（[README][next-r]）。一个下午就能读完，但记住上面说的那一年安静。[Seed 与 Next.js SaaS Starter 对比](/zh-CN/compare/nextjs-saas-starter)，还有[它的替代品](/zh-CN/blog/nextjs-saas-starter-tidai)。

**tRPC 爱好者：create-t3-app。** 一个命令行工具，生成端到端类型安全的 Next.js 应用，tRPC、Prisma 或 Drizzle、NextAuth.js 可选（[README][t3-r]）。它是地基，不是 SaaS 模板：团队和付费要你自己做。[Seed 与 create-t3-app 对比](/zh-CN/compare/create-t3-app)。

## Seed 适合哪种情况？

Seed 适合团队按成员付费的产品，跑在你自己租的服务器上。API 是 Hono，应用和网站是 Preact，数据在 Postgres 里，全部用 Docker Compose 跑在一台机器上。同一份代码能在 Deno、Node 或 Bun 上跑，在 env 文件里改一行就能选（[README][seed-r]）。

已经内置：从查看者到所有者的分组角色，按成员计费的 Stripe 付费（带免费套餐和 14 天试用），独立域名上的管理后台，以及九种语言，包括从右到左的阿拉伯语。如果你已经选定了 Hono，[Hono SaaS 模板那一页](/zh-CN/blog/hono-saas-moban)把 Seed 和其他 Hono 模板做了对比。

它的短板：33 颗星，一个维护者（就是我），历史也短。Stripe 是唯一的支付渠道，而且需要一台服务器，所以部署在 Vercel 上的团队，用上面的 Next.js 模板会更合适。

你可以在[在线演示](https://app.seedsaas.com)里免注册把这些都点一遍，也可以从另外九个里挑一个说你那门语言的。写 Rails 的朋友，我知道你们本来就打算这么做。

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

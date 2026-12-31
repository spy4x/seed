---
slug: shipfast-supastarter-makerkit-duibi
language: zh-CN
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast、Supastarter 和 MakerKit 对比：买哪个，有没有免费的"
seoTitle: "ShipFast vs Supastarter vs MakerKit 对比：价格、许可证、技术栈"
description: "ShipFast、Supastarter 和 MakerKit 横向对比：价格、许可证、技术栈、登录、计费、团队和托管，每条事实都附来源。各自适合什么场景，以及一个免费选择。"
tldr:
  - ShipFast 一次性 199 到 299 美元，适合由个人付费的 Next.js 产品。
  - Supastarter（249 到 1499 美元）和 MakerKit（349 或 649 美元）面向团队，带组织、角色和按席位计费。
  - 三者都收费且闭源。Seed 免费、MIT 许可，带团队和按成员的 Stripe 计费，跑在你自己的服务器上。
  - 2026 年 12 月 18 日，三者中有两个在打折，下单当天请再看一眼价格。
topic: 问答
intro: "三个付费 SaaS 模板，一个问题：哪个值这个钱？我把 ShipFast、Supastarter 和 MakerKit 放进一张表，每条事实都有来源和日期，还加上了我自己做的免费模板。"
coverAlt: "木架上三个大小不一的合着的工具箱，每个都挂着空白价签，旁边是一个敞开的紫色种子袋和一株刚冒头的紫色幼苗。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

ShipFast、Supastarter 和 MakerKit 怎么选，关键看谁为你的产品付钱。付钱的是个人，ShipFast 就够了：它是 Next.js 模板，一次性 199 到 299 美元，没有团队功能。付钱的是公司，你就需要组织、角色和按席位计费，这些 Supastarter（249 到 1499 美元）和 MakerKit（标价 349 或 649 美元）都有。三者都收费、都闭源，买到的是一个私有 GitHub 仓库的访问权限。想要带团队和计费的免费方案，可以看 Seed：一个基于 Hono、Preact 和 Postgres 的 MIT 许可模板。

Seed 是我做的，难免王婆卖瓜。所以关于另外三家的每条事实都链接到厂商自己的页面，每家也都单独写了一节“什么时候它比 Seed 更合适”。所有页面我都在 2026 年 12 月 18 日核对过。如果后来有变化，[提个 issue](https://github.com/spy4x/seed/issues)，我来改。

## ShipFast、Supastarter、MakerKit 和 Seed 一张表看清

| 项目         | [ShipFast](https://shipfa.st/) | [Supastarter](https://supastarter.dev/pricing) | [MakerKit](https://makerkit.dev/pricing)                | [Seed](https://github.com/spy4x/seed)                |
| ------------ | ------------------------------ | ---------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| 价格         | 一次性 199、249 或 299 美元    | 一次性 249（促销）、799 或 1499 美元           | 一次性 349 或 649 美元（页面显示 226.85 或 421.85）     | 免费                                                 |
| 许可证       | 付费；不得转售或再分发模板     | 付费；不得再分发；公开仓库需作者许可           | 付费；不得开源；每个客户一份许可                        | MIT                                                  |
| 框架         | Next.js                        | Next.js 或 TanStack Start，分开出售            | Next.js 16、TanStack Start 或 React Router 8            | API 用 Hono，应用用 Preact；Deno、Node.js 或 Bun     |
| 数据库       | MongoDB 或 Supabase            | PostgreSQL，配 Prisma 或 Drizzle               | Supabase，或任意 Postgres 配 Drizzle 或 Prisma          | Postgres                                             |
| 登录         | Google 和魔法链接              | 密码、通行密钥、魔法链接、OAuth、2FA           | 密码、魔法链接、通行密钥、OAuth、MFA                    | 密码、通行密钥、Google、GitHub、邮箱验证码、第二因素 |
| 计费         | Stripe 或 Lemon Squeezy        | Stripe、Polar、Creem 或 Dodo Payments          | Stripe、Lemon Squeezy 或 Paddle（固定、按席位、按用量） | Stripe，按成员                                       |
| 团队和角色   | 未提及                         | 组织、角色、按席位计费                         | 团队、角色、邀请                                        | 群组、角色、邀请                                     |
| 语言（i18n） | 未提及                         | 有                                             | 有                                                      | 九种，阿拉伯语从右到左                               |
| 托管         | 提到 Vercel 可免费托管         | Vercel 和 serverless，或 Docker                | 视模板而定：Vercel、Cloudflare、Docker、VPS 或 Railway  | 一台 Linux 服务器，Docker Compose                    |
| 源码         | 私有仓库                       | 私有仓库                                       | 私有仓库；免费的 Lite 公开                              | 公开仓库                                             |
| GitHub 星标  | 私有仓库                       | 私有仓库                                       | 私有仓库（Lite：469）                                   | 33                                                   |

Lemon Squeezy 已不再接受新注册，[将于 2027 年 3 月 31 日关闭](https://www.lemonsqueezy.com/)。

以上信息核对于 2026 年 12 月 18 日。“未提及”是说厂商页面上没写，不代表加不上。许可证一行概括自 [ShipFast 许可证](https://shipfa.st/license)、[Supastarter 许可证](https://supastarter.dev/legal/license) 和 [MakerKit 定价页的常见问题](https://makerkit.dev/pricing)。MakerKit 的计费一行出自它的[计费文档](https://makerkit.dev/docs/next-supabase-turbo/billing/overview)，它的首页上还列出了 Polar。星标数来自 GitHub API：[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) 和 [Seed](https://github.com/spy4x/seed)。

## 每个模板实际要花多少钱？

三家的价格都常变，我核对那天有两家在促销。

- **ShipFast**：Starter 199 美元，All-in 249 美元，加上 Marc Lou 的 CodeFast 课程是 299 美元。每个价格旁边都有一个划掉的原价（299、349、648 美元）。付一次钱，做多少个项目都行。
- **Supastarter**：单人版 Solo 原价 349 美元，到 2026 年 12 月 31 日前降到 249 美元。Startup 799 美元，最多五名开发者；Agency 1499 美元，最多十名，可做白标和客户项目。一次付费，永久访问。
- **MakerKit**：标价 Pro（一名开发者）349 美元，Teams（最多五名）649 美元。但 12 月 18 日页面上显示的是 226.85 和 421.85 美元，没说为什么打折，也没说到哪天。另有一个 Cloudflare 版单独出售，起价 199 和 399 美元。没有订阅，也不按应用收费。

最便宜的入门是 ShipFast Starter，最贵的是 Supastarter Agency，差了 1300 美元。这笔差价买的是一个人单干和一个十人团队接客户项目之间的距离。

## 许可证允许你做什么？

三家都不允许你擅自把自己的项目开源。ShipFast 禁止把模板本身当作独立产品转售或再分发。Supastarter 允许你卖任意多个成品，但公开仓库要经过作者许可。最严的是 MakerKit：付费模板的代码不能公开，自由职业者每个客户都要单独买一份许可，源码购买不退款。

Seed 是 MIT 许可：可以卖、可以 fork、可以开源、可以交给客户。许可证这一节，到这里就讲完了。

## 该选哪个？

先说明，四个里有一个是我的。我的看法是：

- 卖给个人、用 Next.js、下周就想上线：**ShipFast**。最便宜、最轻，也不装作自己是别的东西。
- 给客户做项目，或者用 Creem、Dodo Payments 收款：**Supastarter**。
- 卖给公司、用 Supabase，或者想自己挑框架：**MakerKit**。
- 卖给公司，不想付许可费、不想用闭源代码，还想让托管费用固定：**Seed**。

想深入了解某一个模板，我把每个都和它的替代品比过：[ShipFast 替代品](/zh-CN/blog/shipfast-tidai)、[Supastarter 替代品](/zh-CN/blog/supastarter-tidai) 和 [MakerKit 替代品](/zh-CN/blog/makerkit-tidai)。Seed 与每一家的逐项功能对比在这里：[ShipFast](/zh-CN/compare/shipfast)、[Supastarter](/zh-CN/compare/supastarter)、[MakerKit](/zh-CN/compare/makerkit)。

## 什么情况下付费模板更合适？

**ShipFast** 适合想用 Next.js 及其生态、几天内上线落地页、支付和博客，并且身边有一大群人可以请教的你：页面上写着 8456 名开发者和一个 5000 多人的 Discord。四个里也只有它能用 MongoDB。

**Supastarter** 适合用 Creem 或 Dodo Payments 收款的你。它两者都支持，另外还有 Stripe 和 Polar；Seed 只支持 Stripe，而 [MakerKit 的文档](https://makerkit.dev/docs/next-supabase-turbo/billing/overview)列出的是 Stripe、Lemon Squeezy 和 Paddle。它也适合外包团队：Agency 许可覆盖客户项目和白标，最多十名开发者。它还能部署到 Vercel 或 serverless，Seed 做不到。

**MakerKit** 适合想用 Supabase、让权限同时在应用和数据库策略里校验的你，或者需要 Seed 没有的按用量计费。它可选的框架也最多（Next.js、TanStack Start、React Router），有带 Expo 移动应用的 Cloudflare 版，还为编程智能体准备了规则、skills 和 MCP 服务器。

## Seed 差在哪里？

天下没有免费的午餐。Seed 不收钱，但也有代价：

- 它还年轻，主要由一个人开发，就是我。GitHub 上 33 个星标，比起 ShipFast 的几千名买家实在不多。
- 计费只支持 Stripe。没有 Polar 或 Paddle，也没有按用量计费的套餐。
- 需要一台你自己掌控的服务器。不能用 Vercel，也不能用 serverless 函数。
- 它用的是 Hono 和 Preact，不是 Next.js。如果你的团队天天写 Next.js，表里其他任何一列都会更顺手。

换来的是：带角色的群组、按成员计费、通行密钥和第二因素、九种语言、管理后台和离线应用，全部 MIT 许可，一台服务器、每月固定费用。最快的判断办法是亲手点一遍：[app.seedsaas.com 上的演示](https://app.seedsaas.com)就是你第一天拿到的应用，只是里面的人是虚构的。

不过，四个模板都不会帮你找客户。我把所有页面翻了两遍，哪个套餐里都没有这一项。

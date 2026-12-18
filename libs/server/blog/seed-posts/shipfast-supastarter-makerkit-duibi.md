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
  - 2026 年 12 月 19 日，三者中有两个在打折，下单当天请再看一眼价格。
topic: 问答
intro: "三个付费 SaaS 模板，一个问题：哪个值这个钱？我把 ShipFast、Supastarter 和 MakerKit 放进一张表，每条事实都有来源和日期，还加上了我自己做的免费模板。"
coverAlt: "木架上三个大小不一的合着的工具箱，每个都挂着空白价签，旁边是一个敞开的紫色种子袋和一株刚冒头的紫色幼苗。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

ShipFast、Supastarter 和 MakerKit 怎么选，取决于谁给你付钱。ShipFast（一次性 199 到 299 美元）是给个人付费产品用的 Next.js 模板，页面上没有提团队功能。Supastarter（一次性 249 到 1499 美元）和 MakerKit（原价一次性 349 或 649 美元）面向卖给团队的产品，带组织、角色和按席位计费。三者都收费且不公开源码：你拿到的是一个私有 GitHub 仓库的访问权限。带团队和计费的免费替代是 Seed，一个基于 Hono、Preact 和 Postgres 的 MIT 许可模板。

Seed 是我做的，所以我并不中立。正因如此，关于这三个模板的每条事实都链接到厂商自己的页面，每个模板也都有一节讲它在什么情况下更合适。所有页面我都在 2026 年 12 月 19 日读过。有变化？[提个 issue](https://github.com/spy4x/seed/issues)，我来改。

## ShipFast、Supastarter、MakerKit 和 Seed 一览

|              | [ShipFast](https://shipfa.st/) | [Supastarter](https://supastarter.dev/pricing) | [MakerKit](https://makerkit.dev/pricing)               | [Seed](https://github.com/spy4x/seed)                |
| ------------ | ------------------------------ | ---------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------- |
| 价格         | 一次性 199、249 或 299 美元    | 一次性 249（促销）、799 或 1499 美元           | 一次性 349 或 649 美元（页面显示 226.85 或 421.85）    | 免费                                                 |
| 许可证       | 付费；不得转售或再分发模板     | 付费；不得再分发；公开仓库需作者许可           | 付费；不得开源；每个客户一份许可                       | MIT                                                  |
| 框架         | Next.js                        | Next.js 或 TanStack Start，分开出售            | Next.js 16、TanStack Start 或 React Router 8           | API 用 Hono，应用用 Preact；Deno、Node.js 或 Bun     |
| 数据库       | MongoDB 或 Supabase            | PostgreSQL，配 Prisma 或 Drizzle               | Supabase，或任意 Postgres 配 Drizzle 或 Prisma         | Postgres                                             |
| 登录         | Google 和魔法链接              | 密码、通行密钥、魔法链接、OAuth、2FA           | 密码、魔法链接、通行密钥、OAuth、MFA                   | 密码、通行密钥、Google、GitHub、邮箱验证码、第二因素 |
| 计费         | Stripe 或 Lemon Squeezy        | Stripe、Polar、Creem 或 Dodo Payments          | Stripe（固定、按席位或按用量）；提到 Polar             | Stripe，按成员                                       |
| 团队和角色   | 未提及                         | 组织、角色、按席位计费                         | 团队、角色、邀请                                       | 群组、角色、邀请                                     |
| 语言（i18n） | 未提及                         | 有                                             | 有                                                     | 九种，阿拉伯语从右到左                               |
| 托管         | 提到 Vercel 可免费托管         | Vercel 和 serverless，或 Docker                | 视模板而定：Vercel、Cloudflare、Docker、VPS 或 Railway | 一台 Linux 服务器，Docker Compose                    |
| 源码         | 私有仓库                       | 私有仓库                                       | 私有仓库；免费的 Lite 公开                             | 公开仓库                                             |
| GitHub 星标  | 私有仓库                       | 私有仓库                                       | 私有仓库（Lite：469）                                  | 33                                                   |

核对日期：2026 年 12 月 19 日。“未提及”指厂商页面没写，不代表加不上。许可证一行概括自 [ShipFast 许可证](https://shipfa.st/license)、[Supastarter 许可证](https://supastarter.dev/legal/license) 和 [MakerKit 价格页的常见问题](https://makerkit.dev/pricing)。星标数来自 GitHub API：[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) 和 [Seed](https://github.com/spy4x/seed)。

## 每个模板到底多少钱？

三个页面的价格都在变，我核对那天有两个在促销：

- **ShipFast**：Starter 199 美元，All-in 249 美元，加上 Marc Lou 的 CodeFast 课程 299 美元，每个旁边都有划掉的原价（299、349、648 美元）。付一次，项目不限。
- **Supastarter**：单人用的 Solo 在 2026 年 12 月 31 日前是 249 美元，原价 349。Startup 最多五人 799 美元，Agency 最多十人 1499 美元，可做白标和客户项目。一次性购买，终身更新。
- **MakerKit**：Pro（一名开发者）原价 349 美元，Teams（最多五人）649 美元，但 12 月 19 日页面显示的是 226.85 和 421.85 美元，没说为什么，也没说到哪天为止。另有一个 Cloudflare 模板，首发价 199 和 399 美元。不订阅，也不按应用收费。

最便宜的入口是 ShipFast Starter，最贵的是 Supastarter Agency。两者差 1300 美元：够喝很多咖啡，或者买一个非常自信的 logo。

## 许可证允许你做什么？

三者都不允许你不打招呼就把做出来的东西开源。ShipFast 的许可证禁止把模板当作独立产品转售或再分发。Supastarter 允许你卖任意多个最终产品，但公开仓库需要作者许可。最严的是 MakerKit：付费模板用的是不允许公开代码的商业许可证，自由职业者每个客户都要一份许可，购买源码不退款。

Seed 是 MIT：卖、fork、开源、交给客户都行。许可证这一节就这么多，这正是 MIT 的好处。

## 该选哪个？

我的结论，作为一个自己也有马在场上跑的人，尽量公平：

- 卖给个人、用 Next.js、想这个周末上线：**ShipFast**。最便宜、最小，也不假装自己更大。
- 卖给企业、想要最多的支付渠道：**Supastarter**。
- 卖给企业、用 Supabase，或想要最多的框架选择：**MakerKit**。
- 卖给企业、不想付许可费、不想要闭源代码、想要固定的托管账单：**Seed**。

想看某一个模板的更长名单，我把每个都和替代方案比过：[ShipFast 替代方案](/zh-CN/blog/shipfast-tidai)、[Supastarter 替代方案](/zh-CN/blog/supastarter-tidai) 和 [MakerKit 替代方案](/zh-CN/blog/makerkit-tidai)。还有 Seed 与每一个的逐项功能对比：[ShipFast](/zh-CN/compare/shipfast)、[Supastarter](/zh-CN/compare/supastarter)、[MakerKit](/zh-CN/compare/makerkit)。

## 什么情况下付费模板更合适？

**ShipFast** 更合适：你想要 Next.js 及其生态，想快速上线落地页、支付和博客，还想有一大群人可以请教。页面上写着 8456 位 maker，Discord 有 5000 多人。需要 Lemon Squeezy 或 MongoDB 时也选它。

**Supastarter** 更合适：你的支付渠道不是 Stripe。它还支持 Polar、Creem 和 Dodo Payments，而 Seed 只支持 Stripe，MakerKit 页面上写的是 Stripe 和 Polar。它也适合外包团队：Agency 许可覆盖客户项目和白标，最多十名开发者。它还能部署到 Vercel 或 serverless，Seed 不行。

**MakerKit** 更合适：你想用 Supabase，让权限同时在应用和数据库策略里生效；或者你需要按用量计费，而 Seed 没有。它的框架选择也最多（Next.js、TanStack Start、React Router），有带 Expo 移动应用的 Cloudflare 模板，还为编程智能体准备了规则、skills 和 MCP 服务器。

## Seed 差在哪里？

Seed 免费，但不是没有代价：

- 它还年轻，主要由一个人开发，就是我。33 个星标，和 ShipFast 的几千名买家比起来是个小圈子。
- 计费只支持 Stripe。没有 Lemon Squeezy、Polar 或 Paddle，也没有按用量的套餐。
- 需要一台你自己掌控的服务器。不能用 Vercel，也不能用 serverless 函数。
- 它是 Hono 和 Preact，不是 Next.js。如果你的团队天天写 Next.js，表里其他几列都离你更近。

换来的是：带角色的群组、按成员计费、通行密钥和第二因素、九种语言、管理后台和离线可用的应用，全部 MIT，跑在一台每月固定价格的服务器上。最快的判断办法是点进去用用：[app.seedsaas.com 上的演示](https://app.seedsaas.com)就是你第一天拿到的应用，里面是虚构的用户。

这四个模板都不会帮你找客户。我把每个页面都看了两遍，确实没有这一项。

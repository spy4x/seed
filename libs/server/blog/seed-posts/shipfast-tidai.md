---
slug: shipfast-tidai
language: zh-CN
translationOf: shipfast-alternatives
title: "ShipFast 替代方案：7 个免费和付费 SaaS 模板对比"
seoTitle: "ShipFast 替代方案：7 个 SaaS 模板对比（免费与付费）"
description: 想找 ShipFast 的替代品？按价格、许可证、技术栈、团队功能和部署方式对比 7 个 SaaS 模板，每条信息都注明来源和核对日期。
tldr:
  - ShipFast 一次性收费 199 到 299 美元，适合由个人付费的产品。
  - 免费且采用 MIT 许可证的有 Seed、Open SaaS、ShipFree 和 Next.js SaaS Starter。
  - 如果付费的是团队，选一个自带群组、角色和按成员计费的模板。
  - Stripe 不支持中国大陆的公司，但支持香港公司；选模板前先确认收款方式。
topic: 问答
intro: "ShipFast 是个好工具包，但它不是唯一的选择，也不免费。我从价格、许可证、技术栈、团队功能和托管方式比较了七个模板，每个事实都附有来源。"
coverAlt: "平静水面上排成一列的七艘形状各异的帆船，其中一艘是紫色的。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T09:00:00Z
newsletter: false
---

如果每位客户都给自己的账号付费，免费的 ShipFast 替代品里，我会先试 ShipFree。如果公司给整个团队付费，我会试试能按成员人数收费的 Seed。

比如，客户请会计来核账。能不能让会计只看账、不改账？只看账也要多付一个席位的钱吗？

我是 Seed 的开发者。包括开头摘要在内，文中的价格和社区人数都是我在 2026 年 11 月 3 日查到的。如果有变化，请[在 GitHub 上告诉我](https://github.com/spy4x/seed/issues)，我会更正。

## 买 ShipFast 能得到什么？

2026 年 11 月 3 日，Marc Lou 在 [ShipFast 销售页](https://shipfa.st/)上列出了以下买断价。CodeFast 是他开的课程。

| 版本             | 美元 |
| ---------------- | ---- |
| Starter          | 199  |
| All-in           | 249  |
| 含 CodeFast 课程 | 299  |

它的[许可证](https://shipfa.st/license)允许做任意数量的项目，包括商业项目，但禁止转售或再分发模板本身，代码的权利归 ShipFast 所有。许可证没有提到开源，发布基于它的代码前请先问清楚。

这套 Next.js 模板用 NextAuth 支持 Google 登录和邮件链接登录。数据库可选 MongoDB 或 Supabase，收款可选 Stripe 或 Lemon Squeezy，发邮件可选 Mailgun 或 Resend。不过 Lemon Squeezy 已不再接受新注册，[将于 2027 年 3 月 31 日关闭](https://www.lemonsqueezy.com/)。模板还带博客和 SEO 工具。

销售页上我没找到群组、组织和角色，也没看到双重验证、通行密钥、管理后台和翻译。如果给企业做应用，光补这些功能就够我忙上一个月。

## 哪些模板支持团队？

以下是我在 2026 年 11 月 3 日查到的价格和功能。“未提及”表示我在链接页面上没找到相关说明。你可以自己加。

| 模板                                                                  | 价格                      | 许可证              | 技术栈                                   | 团队与角色      | 部署                                    |
| --------------------------------------------------------------------- | ------------------------- | ------------------- | ---------------------------------------- | --------------- | --------------------------------------- |
| [ShipFast](https://shipfa.st/)                                        | 199 或 249 美元，一次性   | 付费，不可再分发    | Next.js；MongoDB 或 Supabase             | 未提及          | 以 Vercel 作为免费选项                  |
| [Seed](https://github.com/spy4x/seed)                                 | 免费                      | MIT                 | Deno、Hono、Preact；Postgres             | 有，按成员计费  | 一台自己的 Linux 服务器，Docker Compose |
| [Open SaaS](https://github.com/wasp-lang/open-saas)                   | 免费                      | MIT                 | Wasp（React、Node.js、Prisma）；Postgres | 未提及          | 一条命令部署到 Railway 或 Fly.io        |
| [ShipFree](https://github.com/revokslab/shipfree)                     | 免费                      | MIT                 | Next.js、Bun、Drizzle；Postgres          | 未提及          | Vercel 或 Docker                        |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)        | 免费                      | MIT                 | Next.js、Drizzle；Postgres               | Owner 和 Member | Vercel                                  |
| [Ixartz SaaS Boilerplate](https://github.com/ixartz/SaaS-Boilerplate) | 免费；另有付费版          | MIT（免费版）       | Next.js、Clerk、Drizzle                  | 有              | 未说明；Node.js 24+                     |
| [Makerkit](https://makerkit.dev/pricing)                              | 299 或 599 美元，一次性   | 付费；Lite 版为 MIT | Next.js、React Router 或 TanStack Start  | 有              | Vercel、Cloudflare、Docker 或 VPS       |
| [Supastarter](https://supastarter.dev/)                               | 349 到 1,499 美元，一次性 | 付费                | Next.js、Nuxt 或 TanStack Start          | 有，按席位计费  | Vercel、Serverless 或 Docker            |

2026 年 11 月 3 日，Makerkit 提供了以下折扣。Ixartz 的模板要买 Pro 或 Max 才有 Stripe 收款功能。

| Makerkit 原价（美元） | 折后价 |
| --------------------- | ------ |
| 349                   | 299    |
| 649                   | 599    |

## 在中国开发，收款怎么办？

2026 年 11 月 3 日，我在 [Stripe 支持的地区列表](https://stripe.com/global)里查到了中国香港，没查到中国大陆。常见做法是通过香港或海外公司收款。

Seed 和 Next.js SaaS Starter 只支持 Stripe。ShipFast 和 Ixartz 的付费版也主要用 Stripe。在 Seed 里，Stripe 自己就可以充当记录商户（Merchant of Record）：Stripe 批准你的账号后，通过 [Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments) 替你销售并申报销售税。如果 Stripe 不接受你公司所在的地区，这个办法就用不了。

Seed 可以部署在自己租的 Linux 服务器上，地区和云服务商都由你选。

## 哪个免费模板最接近 ShipFast？

ShipFree 把自己定位成 ShipFast 的替代品。你可以继续用 Next.js，配合 Bun、Drizzle 和 Better Auth。它支持 Stripe 和另外五家支付服务商，界面有英语、法语和西班牙语。

想在 Wasp 上用管理后台和 S3 文件上传，我会选 Open SaaS。它自带文档站，收款可选 Stripe、Polar 或 Lemon Squeezy。

Next.js SaaS Starter 的代码一个下午就能读完。它有邮箱登录、Stripe Checkout 和团队功能，角色分 Owner 和 Member。

这是我在 2026 年 11 月 3 日查到的社区规模。

| 项目                 | 社区规模                                 |
| -------------------- | ---------------------------------------- |
| ShipFast             | 约 8,400 名开发者，Discord 超过 5,000 人 |
| ShipFree             | GitHub 约 1,700 颗星                     |
| Open SaaS            | GitHub 约 16,200 颗星                    |
| Next.js SaaS Starter | GitHub 约 16,200 颗星                    |

## 该给会计什么权限？

用 Seed 的话，我会给会计分配查看者角色。每个人注册时都会成为自己群组的所有者。

在 Pro 套餐下，发出邀请不会增加席位。等会计接受邀请，Stripe 就会多算一个席位，哪怕会计只能查看账目。

付费模板里，Makerkit 和 Supastarter 也支持组织。Supastarter 支持四家支付服务商：Stripe、Polar、Creem 和 Dodo Payments。

登录可以用密码、通行密钥、邮件验证码、Google 或 GitHub，还能用身份验证器做二次验证。

要退款，在独立域名下的管理后台找到客户就能操作。每次操作都会写入审计日志。应用支持离线使用和实时更新，提供包括简体中文在内的九种语言。

我租了一台服务器，用 Docker Compose 把 Postgres 和监控一起跑起来。访问量上升时，[每月租金](/zh-CN/pricing)保持不变。

MIT 许可证允许你维护自己的分支、销售产品或公开源代码。[对比表](/zh-CN/compare)列出了六款模板的 20 项功能。

## 什么时候我会继续用 ShipFast？

如果我已经熟悉 Next.js 和 React，想趁周末上线面向个人用户的销售页、收款和博客，我会继续用 ShipFast。遇到问题可以在 Discord 上问，也可以把课程一起买下来。

要部署到 Vercel 或无服务器函数上，我也会选 ShipFast。Seed 需要一台自己能管理的服务器。

Seed 还年轻，只有我一个人维护。API、后台任务进程、迁移程序和网站都能原样跑在 Deno、Node.js 和 Bun 上。

## 十分钟能试什么？

先写下谁付钱。如果是有管理员的团队，划掉需要自己从头实现群组和角色的模板。选预算内的托管方案，再选一套半夜出问题也能调试的技术栈。

付款前，先试试演示版，或者在本地跑一下仓库里的代码。在 [Seed 登录页](https://app.seedsaas.com)选择以游客身份体验演示版，打开自己拥有的群组，看看成员列表。谁的角色正好适合这位会计？

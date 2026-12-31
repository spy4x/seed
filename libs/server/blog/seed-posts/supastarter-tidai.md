---
slug: supastarter-tidai
language: zh-CN
translationOf: supastarter-alternatives
title: "Supastarter 替代方案：面向团队的免费和付费 SaaS 模板"
seoTitle: "Supastarter 替代方案：面向团队的 SaaS 模板对比"
description: Supastarter 一次性收费 349 到 1499 美元。对比带组织和按席位计费的免费与付费替代品，每条信息都注明来源，并说明 Supastarter 在哪些情况下仍然更好。
tldr:
  - Supastarter 是面向 Next.js、Nuxt 或 TanStack Start 的付费套件，一次性 349、799 或 1499 美元。
  - Seed 是采用 MIT 许可证的免费替代品，自带群组、角色和 Stripe 按成员计费。
  - 最接近的付费对手是 Makerkit，最精简的免费选择是 Next.js SaaS Starter。
  - Stripe 不支持中国大陆公司，但支持香港公司；需要别的收款渠道时，Supastarter 提供的更多。
topic: 问答
intro: "Supastarter 是功能最全的付费 SaaS 套件之一，带组织、按席位计费和四家支付服务商，价格是 349 到 1499 美元。我把它和同样支持团队的免费、付费替代品做了对比，每个事实都附有来源。"
relatedFeature: groups
coverAlt: "一艘紫色的长划艇，桨很多、座位空着，系在码头上；旁边停着一艘挂着空白价签的灰色游艇。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

如果你按团队人数收费，免费的 Supastarter 替代品里我会先试 Seed。它自带群组和角色，能通过 Stripe 按成员收费。付费方案里最接近的是 Makerkit。

假设你独自开发一款应用，卖给一家设计公司。你只需要买一个开发者的许可。新设计师加入团队后，多出来的席位由设计公司付费。

我是 Seed 的开发者。包括开头摘要在内，文中的价格和 GitHub 星数都是我在 2026 年 11 月 4 日查到的。如果有变化，请[在 GitHub 上告诉我](https://github.com/spy4x/seed/issues)，我会更正。

## 该买哪种许可？

[Supastarter](https://supastarter.dev/) 在 2026 年 11 月 4 日列出了以下买断价，都含终身更新。

| 许可    | 美元  | 开发人数   | 不限数量的项目 | 其他权益                                        |
| ------- | ----- | ---------- | -------------- | ----------------------------------------------- |
| Solo    | 349   | 1 人       | 个人项目       | 可商用                                          |
| Startup | 799   | 最多 5 人  | 团队项目       | 60 分钟咨询和优先邮件支持                       |
| Agency  | 1,499 | 最多 10 人 | 客户项目       | 可用自己的品牌，与创始人沟通的专属 Discord 频道 |

[许可证](https://supastarter.dev/legal/license)允许你为自己或客户做任意多个产品并出售。不能再分发代码，不能共享许可证，公开仓库需要作者许可。我读过的页面里没有找到退款政策，购买前请先问清楚。

## 新设计师入职后怎么办？

设计公司可以在 Supastarter 里邀请她加入组织，分配角色，按席位付费。Supastarter 支持四家支付服务商：Stripe、Polar、Creem 和 Dodo Payments。

Better Auth 负责密码、通行密钥、邮件链接和 OAuth 登录，也支持双重验证。超级管理员可以用用户的身份登录。

模板还带翻译、MDX 博客和文档，以及 AI 聊天机器人示例。后台任务用 trigger.dev 或 QStash，文件存到 S3，报错用 Sentry 跟踪。

Prisma 或 Drizzle 默认连接 PostgreSQL。[部署文档](https://supastarter.dev/docs/nextjs)里有 Vercel、Render、Fly.io、Netlify、Docker、Coolify 和 Railway 的操作步骤。

## 哪些模板支持按席位收费？

以下是我在 2026 年 11 月 4 日查到的价格和功能。“未提及”表示我在链接页面上没找到相关说明。你可以自己加。

| 模板                                                           | 价格                             | 许可证              | 技术栈                                    | 团队与角色      | 托管                                 |
| -------------------------------------------------------------- | -------------------------------- | ------------------- | ----------------------------------------- | --------------- | ------------------------------------ |
| [Supastarter](https://supastarter.dev/)                        | 349、799 或 1499 美元            | 付费，禁止再分发    | Next.js、Nuxt 或 TanStack Start；Postgres | 有，按席位计费  | Vercel、Docker、Coolify 等           |
| [Seed](https://github.com/spy4x/seed)                          | 免费                             | MIT                 | Hono、Preact；Postgres                    | 有，按成员      | 你自己的服务器，Docker Compose       |
| [Makerkit](https://makerkit.dev/pricing)                       | 299 或 599 美元（标价 349、649） | 付费；Lite 版为 MIT | Next.js、React Router 或 TanStack Start   | 有，按席位      | 推荐 Vercel；Cloudflare、Docker、VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | 免费                             | MIT                 | Next.js、Drizzle；Postgres                | Owner 和 Member | Vercel                               |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | 免费                             | MIT                 | Wasp（React、Node.js、Prisma）；Postgres  | 未提及          | Railway 或 Fly.io，或任何主机        |

Makerkit 当时在打折，常见问题里写的还是价格页上划掉的原价。[对比表](/zh-CN/compare)列出了六款模板的 20 项功能。

## 在中国开发，收款怎么办？

2026 年 11 月 4 日，我在 [Stripe 支持的地区列表](https://stripe.com/global)里查到了中国香港，没查到中国大陆。Seed 只支持 Stripe。

想把销售税交给别人处理，用 Seed 就可以。Stripe 批准你的账号后，通过 [Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)，Stripe 会作为记录商户（Merchant of Record）替你销售并申报税款。如果 Stripe 不接受你公司所在的地区，这个办法就用不了。

[Polar](https://polar.sh/) 也自称是记录商户。要用 Polar，我会选 Supastarter，因为 Seed 只支持 Stripe。选之前，我会先确认它是否接受公司注册地所在的地区。

## 免费模板能做到哪一步？

Seed 的代码免费。设计公司注册后就有了自己的群组。

如果你启用计费并保留默认套餐，使用 Free 的公司只能邀请查看者。要邀请设计师担任编辑者，公司需要用 Pro。14 天试用期内也可以。

在 Pro 套餐下，发出邀请不会增加席位。等设计师接受邀请，哪怕只是以查看者的身份加入，Stripe 也会多算一个席位。扣款失败后还有宽限期。

登录可以用密码、通行密钥、邮件验证码、Google 或 GitHub，还能用身份验证器做二次验证。要退款，在独立域名下的管理后台找到客户就能操作。每次操作都会写入审计日志。

设计师离线时也能打开应用，把改动放进队列。实时更新通过 WebSocket 推送。

Seed 支持九种语言，包括从右往左排版的阿拉伯语。应用、管理后台、网站和邮件都有简体中文。我把备份和基于 VictoriaMetrics、Grafana 的监控都放进了 Docker Compose。

Next.js SaaS Starter 的代码一个下午就能读完。它有邮箱密码登录、Stripe Checkout 和 Owner、Member 两种团队角色。按席位收费要自己加。

Open SaaS 有管理后台、S3 上传和后台任务，收款可选 Stripe、Polar 或 Lemon Squeezy。不过 Lemon Squeezy 已不再接受新注册，[将于 2027 年 3 月 31 日关闭](https://www.lemonsqueezy.com/)。我没在 Open SaaS 的 README 里找到团队功能。

我查的时候，这两个项目在 GitHub 上各有约 16,300 颗星。

## 每月还要花多少托管费？

Supastarter 的部署指南从 Vercel 讲起，还介绍了用 Supabase 托管 Postgres 的方法。你也可以像我部署 Seed 那样，租台服务器用 Docker 跑 Supastarter。把运维交给别人，你愿意花多少钱？

这是我在 2026 年 11 月 4 日按一名开发者估算的月费。拖动滑块可以改变开发团队的人数。

<HostingCost server="cx23" developers={1} />

| Seed / Hetzner CX23 | Vercel Pro + Supabase Pro |
| ------------------- | ------------------------- |
| 12.48 欧元          | 45 美元                   |

具体步骤见 [Seed 部署指南](/zh-CN/docs/deploy)。

## 什么时候我会买 Supastarter？

用 Vue 的话，我会买 Nuxt 版。Seed 用 Preact，Makerkit 用 React。要部署到 Vercel 或无服务器平台上，我也会选 Supastarter，因为 Seed 需要一台自己能管理的服务器。

Supastarter 还支持按用量收费，并带聊天机器人示例。这两样在 Seed 里要自己加。Supastarter 能让客服以用户身份登录，Seed 则是以只读方式打开那个用户的应用。

想直接找卖家咨询，我会看 Startup 和 Agency。用 Seed 可以在 GitHub Issues 里找我。项目还年轻，只有我一个人维护。

[API 和后台任务进程](https://github.com/spy4x/seed/blob/main/docs/apps.md)可以跑在 Deno、Node.js 或 Bun 上。运行任务和测试仍然需要 Deno。

## 游客能试什么？

卖给个人用户的话，可以看看我比较的七款 [ShipFast 替代品](/zh-CN/blog/shipfast-tidai)。给设计公司选模板，我会在克隆[代码仓库](https://github.com/spy4x/seed)前花两分钟做个测试。

在 [Seed 登录页](https://app.seedsaas.com)选择以游客身份体验演示版。打开自己拥有的群组，看看成员列表。谁能编辑笔记，谁只能查看？

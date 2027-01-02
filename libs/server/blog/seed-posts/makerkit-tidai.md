---
slug: makerkit-tidai
language: zh-CN
translationOf: makerkit-alternatives
title: "Makerkit 替代方案：免费的 SaaS 模板，以及什么时候值得付钱"
seoTitle: "Makerkit 替代方案：免费开源的 SaaS 模板"
description: Makerkit 起价 349 美元，免费的 Lite 没有计费，也没有团队功能。这里有两样都具备的免费替代品，以及什么时候值得为 Makerkit 付钱。
tldr:
  - Makerkit 单人开发者 349 美元，团队 649 美元，一次付清，不退款。
  - 免费的 Lite 没有计费、团队和管理后台。
  - Seed 三样都有，采用 MIT 许可证，免费，跑在你自己的服务器上。
  - 想要 Supabase、Next.js、React Router 或 React Native 应用，就买 Makerkit。
topic: 问答
intro: "免费的 Makerkit 正好停在团队产品开始的地方：计费、团队账号和管理后台都在付费版里。这篇讲哪些可以免费用，以及换作我，什么时候会掏钱。"
relatedFeature: deploy
coverAlt: "一个敞开的紫色大工具箱，托盘里装满工具；旁边是一个上了挂锁、合着的灰色小工具箱。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

最接近 Makerkit 的免费替代品是 Seed。Makerkit 自家的免费版 Lite 缺的三样东西，它都有：团队、计费和管理后台。Seed 是我做的，所以我的建议请打个折再听。

想免费留在 Next.js 上，可以看 Next.js SaaS Starter。愿意付钱的话，拿 Makerkit 和 Supastarter 比一比。Makerkit 起价 349 美元，一次付清。

## Makerkit 提供什么，Lite 又缺什么？

付费的 [Makerkit](https://makerkit.dev/) 是一套现成的底座，适合卖给团队的产品。登录、带角色和邀请的团队账号、Stripe 计费都做好了。超级管理员可以封禁用户，也可以以某个用户的身份登录。博客、文档和多语言也都包含在内。

先选数据库这一侧：Supabase、Drizzle 或 Prisma。框架是 Next.js 或 TanStack Start，Supabase 版还可以选 React Router。另有一套较新的 [Cloudflare 版](https://makerkit.dev/cloudflare)，单独出售，里面带一个 React Native 应用。

[价格页](https://makerkit.dev/pricing)上有两种许可证，都是一次付清、终身更新。Pro 给一位开发者用，Teams 最多五位。

付钱之前先读[许可证](https://makerkit.dev/license)。有三条，换作我多半会踩坑：

- 给客户做项目要买 Teams，而且每个拿到代码的客户自己也要有一份许可证；
- 用付费版做的产品不能作为开源项目发布；
- 不退款。

[Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) 免费，采用 MIT，所以一分钱不花就能先读代码。里面有 Next.js、Supabase、登录、个人资料页、多语言和营销页面。

它的 README 也写明了哪些只有付费版才有：计费、团队账号、邮件、博客和超级管理后台。如果你的客户是团队，这份清单就是你头几周的活儿。

## 一张表看懂 Makerkit 和替代方案

| 模板                                                                      | 价格                            | 许可证                 | 技术栈                                  | 团队与计费                       | 托管                                        |
| ------------------------------------------------------------------------- | ------------------------------- | ---------------------- | --------------------------------------- | -------------------------------- | ------------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | 349 或 649 美元，一次付清       | 付费，不能开源         | Next.js、React Router 或 TanStack Start | 有，固定价、按席位或按用量       | 推荐 Vercel；也可用 Cloudflare、Docker、VPS |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | 免费                            | MIT                    | Next.js、Supabase                       | 没有                             | 未核对                                      |
| [Seed](https://github.com/spy4x/seed)                                     | 免费                            | MIT                    | Hono、Preact；Postgres                  | 有，按成员                       | 自己的服务器，Docker Compose                |
| [Supastarter](https://supastarter.dev/pricing)                            | 349、799 或 1499 美元，一次付清 | [付费，不得再分发][sl] | Next.js 或 TanStack Start               | 有，按席位                       | Vercel、Docker、Coolify 等                  |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | 免费                            | MIT                    | Next.js、Drizzle；Postgres              | Owner 和 Member；Stripe Checkout | Vercel                                      |

这里链接的每个页面我都在 2026 年 12 月 28 日读过，价格是不打折的标价。Makerkit 的托管信息来自它的[上线检查清单](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist)。哪里过时了？[提个 issue](https://github.com/spy4x/seed/issues)，我来改。

[完整对比表](/zh-CN/compare)里有更多模板，逐项功能并排比较。

## 在中国开发，收款怎么办？

[Stripe 的国家和地区列表](https://stripe.com/global)里有香港，没有中国大陆，而 Seed 只通过 Stripe 收款。所以用 Seed 收钱，需要一个在列表所含地区开通的 Stripe 账户。

Makerkit 还支持 Polar，它以 [merchant of record](https://polar.sh/)（记录商家）的身份替你销售。它收不收你所在地区的卖家，买模板之前先问清楚。语言方面不用操心，Seed 从应用到邮件都有简体中文。

## 哪个免费替代品补上了 Makerkit Lite 缺的东西？

是 Seed。每个人注册时都会得到一个群组，可以用邮件邀请别人加入，角色从查看者到所有者。Stripe 按成员收费，账单随群组人数变化。免费套餐里邀请来的人只能当查看者，其他角色要付费套餐才有。

管理后台有自己的地址。你在那里找到某个人，给他退款，审计日志会记下是你团队里谁操作的。

Seed 有两样东西，我在 Makerkit 首页上没找到。应用断网也能打开，改动稍后再发送。服务器监控和备份都写在 Compose 文件里。备份默认是关的，要[配好存储桶和它的密钥](https://github.com/spy4x/seed/blob/main/docs/backups.md)才会跑，请在第一个客户到来之前弄好。

MIT 许可证还省去了上面那番细读。把产品开源，或者给十个客户做十个产品，谁都不用再买第二份许可证。

再说弱点。Seed 还年轻，维护的人只有我一个。[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) 和 [iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) 应用显示的是网页版，桌面应用[还没做](https://github.com/spy4x/seed/issues/203)。

Next.js SaaS Starter 更小巧。它有 Owner 和 Member 组成的团队、Stripe Checkout 和 Customer Portal。登录用邮箱和密码，README 里没提管理后台。我查看时，最后一次提交已经是一年前，所以依赖包得自己更新。

## 托管还要另花多少？

Makerkit 的检查清单推荐 Vercel，主力版本跑在 Supabase 上。两边都有免费套餐，这里比的是 Pro 套餐，Vercel 按开发者人数收。Seed 只要一台租来的服务器。选一下服务器和团队人数：

<HostingCost server="cx23" developers={1} />

只有一位开发者时，Seed 用最小的服务器每月花 12.48 欧元，Vercel Pro 加 Supabase Pro 要 45 美元。服务器价格取自 2026 年 11 月 3 日的 Hetzner。

贵的那一对会自己更新和备份。自己的服务器总得有人装更新，这个人就是你。

怎么把 Seed 放上服务器，看[部署指南](/zh-CN/docs/deploy)。Makerkit 也能放在自己的服务器上，按它的清单，要多做些配置。

## 什么时候值得为 Makerkit 付钱？

换作我，这些情况会付：

- 你想用 Supabase。Makerkit 的主力版本就是围绕它做的，Seed 用自己的 Postgres 和自己的登录。
- 你想用 Next.js 或 React Router。Seed 全部是 Preact，连公开网站也是。
- 你想按用量收费，或者通过 Polar 收款。Seed 按成员收费，只支持 Stripe。
- 你需要客服以用户身份登录，并替用户操作。在 Seed 的管理后台，客服可以打开某个用户的应用，但只能看，不能改。
- 你想要 React Native 应用。Seed 的手机应用显示的是网页版。
- 你想让编程智能体通过 MCP 服务器学习这套模板。Seed 给它的是[书面说明和技能](/zh-CN/docs/ai-agents)。Seed 也有 MCP 服务器，不过是让 AI 助手使用正在运行的产品。
- 你看重年头。Makerkit 说自己从 2022 年起一直全职维护。

## 做决定前，怎么先试试 Seed？

打开[在线演示](https://app.seedsaas.com)，点一下就有一个带示例数据的访客账号。做一遍你的客户第一天会做的事：建团队，写一条笔记，打开计费页面。邀请别人需要带邮箱的账号，访客做不了。演示每晚清空，随便折腾，弄坏了我也不心疼。代码在[仓库](https://github.com/spy4x/seed)里。

然后把 Makerkit Lite 克隆下来，也给它一个小时。两个都不合适的话，[Supastarter 替代品](/zh-CN/blog/supastarter-tidai)里还有别的选择。

[sl]: https://supastarter.dev/legal/license

---
slug: nextjs-saas-starter-tidai
language: zh-CN
translationOf: nextjs-saas-starter-alternatives
title: "Next.js SaaS Starter 替代方案：不够用时选什么"
seoTitle: "Next.js SaaS Starter 替代方案：免费与付费模板对比"
description: "Next.js SaaS Starter 免费，而且故意做得很小：没有重置密码，也不发邀请邮件。需要这些功能时该用什么，免费的和付费的都有。"
tldr:
  - Next.js SaaS Starter 免费，MIT 许可证，带简单的团队和 Stripe Checkout。
  - 它不发任何邮件，邀请和重置密码都得自己写。
  - Seed 免费，两样都有，但它不是 Next.js。Makerkit 和 Supastarter 是 Next.js，要花钱。
  - 想找一份小代码来学习，就继续用它。
topic: 问答
intro: "Next.js SaaS Starter 是一个干净的小底座，它自己的 README 说这是学习资源。下面是它缺的东西，以及真要用到这些功能时我会选什么。"
relatedFeature: sign-in
coverAlt: "一株幼苗外围着一个小木框，后面是一座建好的、种满紫色植物的玻璃温室。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

想要免费、又把 Next.js SaaS Starter 缺的部分都做好的替代品，就是 Seed，不过它不用 Next.js。想留在 Next.js 上又省更多事，就在 Makerkit 和 Supastarter 里选，两个都要付费。

Seed 是我做的，看我的建议时请把这一点算进去。这个模板自己的 README 也把需要更多功能的人指向付费套件，Makerkit 就在其中。

## Next.js SaaS Starter 里有什么？

[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) 放在 GitHub 的 Next.js 组织下。README 列出了：

- 一个落地页，和一个打开 Stripe Checkout 的价格页；
- 邮箱和密码登录；
- 带团队的仪表盘，成员分所有者和普通成员；
- 在 Stripe 的 Customer Portal 里管理订阅；
- 活动日志。

它用的是 Next.js、Postgres 加 Drizzle，还有 shadcn/ui。一个下午就能从头读到尾，它就是为这个做的。

## 它缺什么？

首先是邮件。你邀请一位同事，邀请存下来了，却什么也没发出去。代码自己承认了：[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454)。重置密码也没有，忘了密码的人只能写信找你。

登录只有邮箱和密码。Google、通行密钥和两步验证都要自己加。

计费是每个团队一份订阅，[Checkout 从数量 1 开始](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts)。第十个成员加进来，账单还是老样子，直到有人去 Customer Portal 改数字。

它也停了一年。最后一次提交在 2025 年 12 月，是一个安全修复，把 Next.js 升到了预览版 `15.6.0-canary.59`。动手开发之前先把它升级。

作为学习资源，这些都没问题。但在向团队收费之前，缺的部分得你自己写完。

## 替代方案对比

| 功能       | Next.js SaaS Starter | Seed                            | Open SaaS                    | Makerkit                                    | Supastarter                                                  |
| ---------- | -------------------- | ------------------------------- | ---------------------------- | ------------------------------------------- | ------------------------------------------------------------ |
| 价格       | 免费                 | 免费                            | 免费                         | 一次性 349 或 649 美元                      | 一次性 349、799 或 1,499 美元                                |
| 许可证     | MIT                  | MIT                             | MIT                          | 付费；Lite 套件为 MIT                       | 付费                                                         |
| 技术栈     | Next.js、Drizzle     | Hono、Preact；Postgres          | Wasp（React、Node.js）       | Next.js、React Router 或 TanStack Start     | Next.js 或 TanStack Start                                    |
| 团队和角色 | 所有者和成员         | 从查看者到所有者                | 无                           | 有，带邀请                                  | 有，带邀请                                                   |
| 邀请邮件   | 不发送               | 有                              | 没有团队                     | 有                                          | [有](https://supastarter.dev/best-shipfast-alternative-2026) |
| 计费       | Stripe，每团队一个   | Stripe，按成员                  | Stripe、Polar、Lemon Squeezy | Stripe 或 Polar；固定、按席位或按用量       | Stripe、Polar、Creem、Dodo Payments；按席位                  |
| 托管       | Vercel               | 在你的服务器上用 Docker Compose | Fly.io 或 Railway            | 推荐 Vercel；也可用 Cloudflare、Docker、VPS | Vercel、Docker、Coolify 等                                   |

Lemon Squeezy 已不再接受新注册，[将于 2027 年 3 月 31 日关闭](https://www.lemonsqueezy.com/)。

资料来自 [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) 和 [Open SaaS](https://github.com/wasp-lang/open-saas) 的仓库、[Makerkit 的价格页](https://makerkit.dev/pricing)和[邮件文档](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration)、[Supastarter](https://supastarter.dev/) 和它的[支付文档](https://supastarter.dev/docs/nextjs/payments/overview)，以及 [Seed 的 README](https://github.com/spy4x/seed)。我在 2026 年 12 月 28 日读过这些页面，价格都是标价。有内容过时了？[提一个 issue](https://github.com/spy4x/seed/issues)，我来改。

[完整对比表](/zh-CN/compare)里有更多模板，逐项功能对照。

## 我该选哪个替代方案？

留在 Next.js 上，就买 Makerkit 或 Supastarter。产品用 Supabase，我会选 Makerkit；想在几家支付服务里挑，我会选 Supastarter。Makerkit 的免费套件 Lite 既没有团队也没有计费，等于拿一个小坑换一个大坑。

想免费，就用 Seed。每个账号都有一个群组，邀请通过邮件发出，Stripe 按成员收费，所以第十个成员会出现在账单上。免费套餐里邀请来的人只能当查看者，其他角色要付费套餐才有。

[登录](/zh-CN/features/sign-in)也做好了，除了密码还有通行密钥、Google、GitHub 和身份验证器应用。它有管理后台，主应用断网也能用。

代价是放弃 Next.js。Seed 用的是 Hono 和 Preact，我再热情也改变不了这一点。

如果你卖给个人用户，又喜欢让框架替你写好各处的衔接，可以看看 Open SaaS。它没有团队功能。我也比较过 [Open SaaS 的替代方案](/zh-CN/blog/open-saas-tidai)。

## 托管要花多少钱：Vercel 还是一台服务器？

这个模板的 README 部署到 Vercel，任何 Postgres 地址都能用。Seed 跑在一台租来的服务器上。下面把这台服务器和 Vercel Pro 加 Supabase Pro 放在一起。选一下服务器大小和团队人数：

<HostingCost server="cx23" developers={1} />

只有一位开发者时，Seed 用最小的服务器每月花 12.48 欧元，Vercel Pro 加 Supabase Pro 要 45 美元。服务器价格取自 2026 年 11 月 3 日的 Hetzner。

用托管的那一对，服务器有别人管，Supabase Pro 还会每天备份数据库。用自己的服务器，这两件事都归你。具体要做什么，连同每个价格的出处，都在[把 SaaS 部署到一台 Hetzner 服务器](/blog/deploy-saas-to-one-hetzner-server)（英文）里。

## 什么时候 Next.js SaaS Starter 仍是更好的选择？

- 你想用一份能完整读完的代码学习 App Router 和 Server Actions。
- 你会按自己的方式写登录和计费，不想先删一大堆东西。
- 你的团队熟悉 Next.js 和 React，并且部署到 Vercel。

Seed 也有自己的风险。它还年轻，维护的人只有我一个。API、worker 和网站改 [env 文件里的一行](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)也能跑在 Node 或 Bun 上，但开发工具需要 Deno。

## 决定之前怎么试用 Seed？

打开[在线演示](https://app.seedsaas.com)，点一下就有一个访客账号，里面的示例群组已经有人了。看看成员和他们的角色，再打开计费页面。邀请别人需要带邮箱的账号，访客做不了。

觉得合适，就克隆[仓库](https://github.com/spy4x/seed)。想看更多选择，还有 [ShipFast 替代方案](/zh-CN/blog/shipfast-tidai)。

还在犹豫？把那个 Next.js 模板跑起来，邀请你的另一个邮箱加入团队，然后等那封邮件。

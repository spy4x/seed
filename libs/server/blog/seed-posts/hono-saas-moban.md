---
slug: hono-saas-moban
language: zh-CN
translationOf: hono-saas-starter
title: "Hono SaaS 模板：选好 Hono 之后该用什么"
seoTitle: "Hono SaaS 模板与脚手架：免费开源方案对比"
description: "Hono 是 Web 框架，不是 SaaS 模板。这里对比几个带登录、团队和付费的免费 Hono SaaS 模板，每条信息都有来源，也写了什么时候换别的更合适。"
tldr:
  - Hono 是 Web 框架。create-hono 给你一个服务器，没有登录、团队和付费。
  - 部署在 Cloudflare Workers 上，最大的免费 Hono SaaS 模板是 React Starter Kit，MIT，带组织和 Stripe。
  - 部署在自己的服务器上，可以用 Seed：免费、MIT，Hono、Preact 加 Postgres，能跑在 Deno、Node 或 Bun 上。
  - 团队已经定了 Next.js、Django 或 Laravel 的话，用对应框架的模板更合适。
topic: 问答
intro: "你为 API 选了 Hono，接下来想把枯燥的部分直接拿现成的：登录、团队、付费、管理后台。Hono 故意不管这些。下面说说谁管，以及什么情况选哪个。"
coverAlt: "一团紫色火焰独自在空地上的石碗里燃烧，旁边是一座长满紫色植物的玻璃温室，温室中央燃着同样的火焰。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono 是 Web 框架，不是 SaaS 模板：`npm create hono` 给你一个带路由和中间件的服务器，没有登录、团队和付费。想要一个这些都做好的 Hono SaaS 模板，就看它要跑在哪里。跑在 Cloudflare Workers 上，最大的免费选择是 React Starter Kit（MIT，带组织和 Stripe）。跑在自己的服务器上，Seed 免费、MIT，用 Hono、Preact 和 Postgres，可以跑在 Deno、Node 或 Bun 上。

Seed 是我开发的，所以我并不中立。关于其他项目的每条信息都链接了来源，我在 2026 年 12 月 7 日逐一核对过。发现过时的内容？[提个 issue](https://github.com/spy4x/seed/issues)，我会修正。

## Hono 本身算 SaaS 模板吗？

不算，它也没打算当。[Hono](https://github.com/honojs/hono) 自称是基于 Web 标准的小巧、简单、快速的 Web 框架，同一份代码能跑在 Cloudflare Workers、Deno、Bun、Node.js 等平台上。MIT 许可证，GitHub 上约 33,370 颗星。

Hono 提供的起步工具：

- [`create-hono`](https://github.com/honojs/create-hono)，也就是 `npm create hono@latest` 命令。它从[起步模板](https://github.com/honojs/starter/tree/main/templates)里选一个，一共十三个，基本上每个平台一个：Cloudflare Workers、Bun、Deno、Node.js、Vercel、AWS Lambda 等。每个都是对应平台的一个小服务器。
- [HonoX](https://github.com/honojs/honox)，基于 Hono 和 Vite 的元框架，支持基于文件的路由和 islands。它的 README 写着目前处于 alpha 阶段，同一个大版本内也会有破坏性变更。

两者都是好地基，但都没有账号、会话或价格方案。SaaS 模板补的就是这块：在写第一个真正的功能之前，登录、团队、角色、付费和管理后台要花掉的那几周。

## Hono 有哪些免费的 SaaS 模板？

我在 GitHub 上搜了 “hono saas starter”“hono saas boilerplate”“hono saas template” 和 “hono boilerplate”，只留下真正算 SaaS 模板的：服务端用 Hono，开源许可证，今年秋天还有提交。大部分结果是没有登录和付费的 API 模板。

| 模板                             | 运行在                        | 团队         | 付费               | 星标   | 最近提交   |
| -------------------------------- | ----------------------------- | ------------ | ------------------ | ------ | ---------- |
| React Starter Kit                | Cloudflare Workers            | 组织         | Stripe             | 23,738 | 2026/10/2  |
| Seed                             | 自己的服务器：Deno、Node、Bun | 带角色的群组 | Stripe，按成员计费 | 32     | 2026/12/7  |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers            | 未列出       | Stripe 和积分      | 39     | 2026/11/25 |
| Rocketflare                      | Cloudflare Workers            | 带角色的租户 | 没有，有意为之     | 18     | 2026/12/6  |

四个都是 MIT 许可证。来源是 [React Starter Kit](https://github.com/kriasoft/react-starter-kit)、[Seed](https://github.com/spy4x/seed)、[Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate) 和 [Rocketflare](https://github.com/rocketflare-dev/rocketflare) 的 GitHub 页面与 README。“未列出”是指功能列表里没提团队，不是说加不上。

**React Starter Kit** 体量最大。它是由三个 Cloudflare Workers 组成的 monorepo，前端 React 19，API 是 Hono 加 tRPC。登录用 Better Auth，支持邮箱验证码、通行密钥、Google 和组织；数据库是通过 Drizzle 访问的 Neon Postgres；付费是 Stripe 订阅。

**Cloudflare Fullstack Boilerplate** 全押 Cloudflare：一个 Worker 同时提供 API 和 React SPA，数据放在 D1，后台任务交给 Trigger.dev。付费方面有 Stripe 订阅、积分系统和发票。

**Rocketflare** 面向多租户的企业软件：按租户分配角色、邀请、管理后台和一个 CLI。README 写明付费功能是有意不做的。它的兄弟项目 [Rocketpod](https://github.com/rocketflare-dev/rocketpod) 可以脱离 Cloudflare 运行。

## Seed 适合什么情况？

Seed 适合想把 Hono 应用放在租来的服务器上、每月固定花费的人。它的 API 就是一个普通的 Hono 应用（`apps/api/app.ts` 里的 `new Hono().basePath("/api")`），应用和官网用 Preact，数据在 Postgres。全部通过 Docker Compose 跑在一台机器上，备份也包含在内。

API、worker 和官网不改代码就能在 Deno、Node 或 Bun 上启动：env 文件里一行 `APP_RUNTIME=node` 或 `bun` 就能切换（[文档](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)）。工具链和测试目前还需要 Deno，原因写在[迁移那篇文章](/zh-CN/blog/seed-zhichi-deno-node-bun)里。

已经做好的：

- 密码、通行密钥、Google、GitHub 或邮箱验证码登录，访客账号和双因素认证；
- 从查看者到所有者的分级角色群组，以及邮件邀请；
- 按成员计费的 Stripe 付费，以及独立域名上带审计日志的管理后台；
- 实时更新、能离线使用的应用，以及包括从右到左阿拉伯语在内的九种语言。

它的短板也说清楚：项目还年轻，只有一个维护者，星标不多，而且不能跑在 Cloudflare Workers 上。

## 什么时候别的模板更合适？

- **你部署在 Cloudflare Workers 上。** 想要组织功能和 Neon，选 React Starter Kit；想把一切都放在 Cloudflare 里、包括 D1，选 Cloudflare Fullstack Boilerplate。
- **你想要一个大社区。** React Starter Kit 的星标是 Seed 的几百倍，你会遇到的 bug 多半已经有人踩过。
- **你只需要一个 API。** `create-hono` 加上你所在平台的模板就够了，SaaS 模板只会是多余的负担。
- **团队认准了 Next.js。** 那样 Hono 最多是一个 API 路由，用 Next.js 模板更合适；我在 [Next.js SaaS Starter 替代方案](/zh-CN/blog/nextjs-saas-starter-tidai)里做过对比。
- **你们用 Django 或 Laravel。** 留在自己的语言里：Laravel 有[官方的 starter kits](https://laravel.com/docs/starter-kits)，Django 有 SaaS Pegasus，还有我在 [SaaS Pegasus 替代方案](/zh-CN/blog/saas-pegasus-tidai)里对比过的免费基础模板。

想不装任何东西就试 Seed，打开[在线演示](https://app.seedsaas.com)：点一下就会进入一个带示例数据的访客账号。免费模板起码该有什么，写在[免费开源 SaaS 模板指南](/zh-CN/blog/mianfei-kaiyuan-saas-moban)里；[对比页](/zh-CN/compare)把 Seed 和 ShipFast、Makerkit 等放在一起比较。

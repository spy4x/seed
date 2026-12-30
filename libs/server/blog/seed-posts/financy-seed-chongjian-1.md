---
slug: financy-seed-chongjian-1
language: zh-CN
translationOf: rebuilding-financy-on-seed-part-1
title: "用 Seed 重建 Pursekin（一）：在 SaaS 模板上做一个真实产品"
seoTitle: "用 Seed 重建 Pursekin：在 SaaS 模板上做真实产品"
description: "真实的产品能不能从 SaaS 模板起步，之后还一直收到模板的更新？我正拿自己的开源记账应用 Pursekin 来试。"
tldr:
  - "可以。产品能从 Seed 的副本起步，之后继续接收 Seed 的更新。我的开源记账应用 Pursekin 就是这么做的。"
  - "到第一次同步时，Seed 已经改了 616 个文件，同步没有一处冲突，而那时 Pursekin 已经换了名字和颜色。"
  - "任何产品都用得上的东西，先在 Seed 里做。Pursekin 只留和钱有关的部分。"
  - "11 月 9 日时，它还没有地方录入一笔开支。现在能用了，演示也开放了。"
topic: 公开构建
intro: "我扔掉了开源记账应用 Pursekin 的代码，从一份 Seed 的副本重新开始。到第二天，Seed 已经改了 616 个文件。我同步了一次，没有一处冲突。这里写副本是怎么来的，哪些东西改放进了 Seed，还有我在自己的教程里发现的两个坑。"
coverAlt: "一株年轻的紫色植物从开裂的灰色花盆移进新的紫色花盆，旁边一株大的紫色植物在给它浇水。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-09T09:00:00Z
newsletter: true
devto: false
---

在 SaaS 模板上可以做出真实的产品，之后还能一直收到模板的更新。我正在用 [Pursekin](https://github.com/spy4x/pursekin) 这么做，它是我免费开源（AGPL-3.0）的记账应用，给个人或家庭用。2026 年 12 月 1 日之前，它叫 Financy。

2026 年 11 月 3 日，Pursekin 以 Seed 副本的身份重新开始。到第二天，Seed 已经改了 616 个文件。第一次同步，一处冲突都没有。

两个仓库都是公开的，数字对不对，你可以用 git 自己查。

## 为什么重建 Pursekin，而不是修修补补？

我从 2025 年 4 月开始开发第一版 Pursekin，前后一共提交了 157 次。它能管多种货币的账户，能在货币之间换算，也有端到端测试。

它也有很多我不再信任的代码。不少是用当时的 AI 模型赶出来的，一看就知道。结构、状态管理和同步，全都得改。

缺的东西也很多。一个给家庭用的记账应用，在有人记下第一笔开支之前，就需要双重验证登录、带角色的群组、实时更新、离线可用和管理后台。其中大部分，我刚好在 10 月[做进了 Seed](/blog/whats-new-in-seed-october-2026)（英文）。在 Pursekin 里再写一遍，正是 Seed 想帮人避开的错误。

所以旧代码冻结在 [`legacy`](https://github.com/spy4x/pursekin/tree/legacy) 分支上。我去那里只看 Pursekin 以前能做什么，一行都不搬，连小工具函数也不搬。在那里找到的金钱规则，先写成测试，再写成新代码。

## Pursekin 是怎么从 Seed 起步的？

靠一个拉取请求，[pursekin#83](https://github.com/spy4x/pursekin/pull/83)。里面是 Seed 的文件，其中 19 个不一样，让这份副本成为 Pursekin。这样可以列出来：

```sh
git fetch https://github.com/spy4x/seed main
git diff --stat "$(git show 3d267c6f:.seed/commit)" 3d267c6f
```

大多数你都猜得到：AGPL-3.0 许可证，旁边保留 Seed 的 MIT 声明；一份承认应用还没做好的 README；产品文档；给智能体的规则。有一处很容易忘。发布流水线换了自己的镜像名，这样 Pursekin 发版永远不会覆盖 Seed 的镜像。

同步靠两个小文件。`.seed/commit` 记着副本对应的是 Seed 的哪个提交。`.seed/skip` 列出 Pursekin 永远不从 Seed 拿的路径，比如 README。

之后的同步，就是从那个提交到 Seed 当前 `main` 的一次 `git diff`，再用三方合并应用进来。每一步都写在 [Start a product from Seed and keep getting its updates](/blog/start-a-product-from-seed-and-keep-its-updates)（英文）里。

## 第一次同步真的成功了吗？

成功了，而且那时 Pursekin 已经不是一份没动过的副本。[pursekin#123](https://github.com/spy4x/pursekin/pull/123) 给了它名字、钱包图标，还把 Seed 的紫色换成蓝色，一共改了 32 个文件。只有在你什么都没改时才管用的同步，说明不了什么。

接着 [pursekin#127](https://github.com/spy4x/pursekin/pull/127) 拿来了复制之后 Seed 合并的内容，`git apply --3way` 一句怨言都没有。Pursekin 得到了：

- 用邮件里的验证码登录；
- 可以在月价旁边再提供年价；
- 整个群组共用的时区；
- API 和后台任务除了 Deno，也能在 Node 和 Bun 上运行；
- 一个设置，决定产品的更新日志从哪里开始。

还有一步得手动做。Seed 当时刚加了 `AGENTS.seed.md`，那是它自己仓库的规则。Pursekin 把它删掉，写进 `.seed/skip`，以后的同步就不会再带回来。

后来的同步并不都这么顺。[12 月 28 日那次](https://github.com/spy4x/pursekin/pull/1109)在一个浏览器测试里起了冲突，Pursekin 保留了自己的版本。

## 什么该放进 Seed，而不是 Pursekin？

别的 SaaS 也会用到的一切。任何项目都能用的代码进共享库 `@spy4x/*`，任何基于 Seed 的产品都需要的代码进 Seed。Pursekin 只留和钱有关的：账户、交易、预算、汇率。

我不允许“以后再搬”的临时代码。分支就是从那个“以后”开始走远的。

上面清单里有三项就是这么来的。Pursekin 需要按年收费。一家人需要同一个时区，这样每个人的月底才在同一刻。更新日志也不该用我刚扔掉的那个应用的提交来开头。

重建还让我在自己的教程里发现了两个坑。教程让你记下 Seed 最新的提交，可它可能比你的副本还新，第一次同步就会一声不吭地跳过中间的提交。我列的那份“从 Seed 网站上删掉什么”的清单，也漏了好几个文件。

两个都[修好了](https://github.com/spy4x/seed/pull/811)，[指南](/zh-CN/docs/products)现在写明了怎样找到你的副本真正对应的提交。

## 还有什么没做完？

11 月 9 日时，大部分都没做完。Pursekin 有账户，也有全家的总额，却没有地方录入一笔交易。这个功能 11 月 13 日才在 [pursekin#214](https://github.com/spy4x/pursekin/pull/214) 里加上。

名字也得换。[pursekin#126](https://github.com/spy4x/pursekin/issues/126) 问要不要保留 Financy。11 月 8 日我说不要，12 月 1 日起它就叫 Pursekin。

到 12 月 28 日，它能用了，你可以到[演示](https://demo.pursekin.com)里随便点。正式上线的版本还在前面，挡路的东西都列在[未关闭的 issue](https://github.com/spy4x/pursekin/issues) 里。

## 继续关注

[关注仓库](https://github.com/spy4x/pursekin)，就能看到每个拉取请求进来。订阅博客，第二篇会用邮件发给你。

准备做自己的产品？Pursekin 照着做的就是[这份指南](/zh-CN/docs/products)。哪一步走不通，就[提一个 issue](https://github.com/spy4x/seed/issues)。里面有两个坑是我自己掉进去才发现的，下一个很乐意让给你。

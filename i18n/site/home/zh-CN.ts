import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "体验在线演示",
  "CtaBand.title": "一分钟看它跑起来",
  "CtaBand.signInTitle": "已有账号？",
  "CtaBand.invitation": "创建账号需要邀请。",
  "CtaBand.lead": "随意逛逛，看看它适不适合你。",
  "CtaBand.seedLead":
    "演示就是你第一天就能拿到的应用。无需注册即可打开：你的访客账号自带示例数据。",
  "CtaBand.signUp": "创建账号",
  "Architecture.webApp": "Web 应用",
  "Architecture.website": "网站",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "Worker",
  "Architecture.mail": "邮件、推送",
  "Architecture.webAppNote": "Preact，运行在浏览器中",
  "Architecture.websiteNote": "Preact，运行在服务端",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "每一次更改",
  "Architecture.workerNote": "耗时的工作",
  "Architecture.mailNote": "以及清理",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "事件，同一事务",
  "Architecture.caption": "全部运行在一台服务器上，由 Traefik 统一入口，搭配 Valkey 和 Grafana",
  "Architecture.captionTop": "全部运行在一台服务器上，由 Traefik 统一入口，",
  "Architecture.captionBottom": "搭配 Valkey 和 Grafana",
  "Architecture.label":
    "Seed 的整体结构：Web 应用和网站调用 API，API 把每一次更改及其事件写入 Postgres，Worker 根据这些事件发送邮件和推送。所有服务都运行在一台服务器上。",
  "Home.title": "Seed：基于 Web 标准的免费 SaaS 启动模板",
  "Home.description":
    "Seed 是一个免费、MIT 许可的 SaaS 启动模板：注册、群组、支付、管理后台和离线应用都已具备。Pursekin 和 Issuemill 就是基于它开发的。",
  "HomeStatus.signIn":
    "注册、登录、邮箱验证、重置密码、Google 和 GitHub 登录、通行密钥、邮箱登录验证码、支持身份验证器应用和恢复码的双重验证",
  "HomeStatus.guests": "访客账号：一键试用应用，添加一种登录方式即可保留账号",
  "HomeStatus.groups": "群组：成员、角色、邀请和所有权转让",
  "HomeStatus.export": "将群组导出为文件、将文件导入为新群组，以及从 CSV 导入笔记",
  "HomeStatus.attachments": "在笔记中添加图片和 PDF 附件，上限为各套餐的存储空间",
  "HomeStatus.billing": "通过 Stripe 按成员计费，支持试用期",
  "HomeStatus.account": "头像、已登录设备列表、下载个人数据，以及可在 7 天内撤销的账号删除",
  "HomeStatus.tokens": "个人 API 令牌，以及连接 Claude、Gemini 等 AI 助手",
  "HomeStatus.realtime": "实时同步、离线应用和 Web 推送",
  "HomeStatus.digest": "每周一封邮件摘要，汇总你的群组里有什么变化，本人开启之前保持关闭",
  "HomeStatus.telegram": "Telegram 机器人：在聊天中接收通知，在一个文件里编写你自己的命令",
  "HomeStatus.admin": "管理后台",
  "HomeStatus.website": "Outbox Worker、邮件简报和本网站",
  "HomeStatus.languages": "应用、管理后台和本网站支持九种语言：{languages}",
  "HomeStatus.notBuiltAndroid": "上架 Play 商店的 Android 应用",
  "HomeStatus.notBuiltDesktop": "适用于 Windows、macOS 和 Linux 的桌面应用",
  "Testimonials.eyebrow": "听听他们怎么说",
  "Testimonials.title": "试用过 Seed 的人这样评价",
  "Testimonials.lead": "从 Seed 应用里收到的反馈中挑选，经作者同意后全文刊出。",
  "Testimonials.pictureAlt": "评价者的头像",
  "HomeFaq.tryQuestion": "不注册账号能试用吗？",
  "HomeFaq.tryAnswer":
    "可以。点击“体验在线演示”，就会用一个带示例数据的访客账号打开应用，不需要邮箱或密码。你可以添加登录方式，但演示数据仍然每天清空。使用 Seed 本身完全不需要账号：直接从 GitHub 克隆即可。",
  "HomeFaq.fastQuestion": "为什么基于 Seed 的应用用起来这么快？",
  "HomeFaq.fastAnswer":
    "因为应用打开之后，显示你已经看过的内容不必等服务器。应用会在设备上保存每个列表的副本，立即用它显示页面，等服务器的回应到达后再替换。笔记列表的搜索和筛选都在设备上进行。打开应用时会先向服务器确认登录状态，首次访问会下载数据，保存更改也要等服务器。",
  "HomeFaq.freeQuestion": "Seed 真的免费吗？",
  "HomeFaq.freeAnswer":
    "是的。它采用 MIT 许可证：可以用于任意数量的产品，商用或非商用都行，也可以公开你的分支，无需任何账号。你只需为租用的一台服务器，以及你开启的服务（例如 Stripe 或邮件服务商）付费。",
  "HomeFaq.stackQuestion": "为什么选 Hono 和 Preact，而不是 Next.js？",
  "HomeFaq.stackAnswer":
    "它们基于 Web 标准（<code>fetch</code>、<code>Request</code>、Web Crypto、ES 模块），启动快、依赖少，所以需要更新的东西更少，出问题的地方也更少。如果你在 Next.js 生态里工作，Next.js 启动模板会更适合你；<compare>对比页面</compare>列出了一些不错的选择。",
  "HomeFaq.clientQuestion": "可以用来做客户项目吗？",
  "HomeFaq.clientAnswer":
    "可以。MIT 许可证允许这样做，我自己就是这么用的。你的客户也不需要单独获取许可。",
  "HomeFaq.productionQuestion": "可以用于生产环境吗？",
  "HomeFaq.productionAnswer":
    "可以。我自己的两款产品 Pursekin 和 Issuemill 就运行在它上面，每一处改动在合入前后都会经过测试。还有几个部分尚未完成：<status>查看清单</status>。",
  "HomeFaq.buildQuestion": "我不是开发者，你能帮我做吗？",
  "HomeFaq.buildAnswer":
    "可以。我基于 Seed 开发产品，{price} 起，一切都在你名下。<link>看看你能得到什么</link>。",
  "HomeHero.title": "开发第一个功能前所需的一切，都已备好",
  "HomeHero.lead":
    "Seed 是免费的 SaaS 启动模板，已经有真实的产品在用。注册、支付、群组和管理后台都已经能用，你只需开发你的产品独有的那部分。",
  "HomeHero.founders":
    "不是开发者？我为创业者基于 Seed 开发产品。<link>看看你能得到什么、要花多少钱</link>。",
  "HomeHero.stack": "MIT 许可证 · Deno、Node 或 Bun · 一台服务器，用 Docker Compose 部署",
  "HomeHero.github": "在 GitHub 上查看",
  "HomeHero.demoTitle": "一分钟了解 Seed：从 git clone 到管理后台",
  "HomeHero.demoCaption": "1 分钟演示，带字幕和音乐：克隆、运行、写一条笔记、打开管理后台。",
  "HomeHero.aiPrompt": "用 https://github.com/spy4x/seed 创建我的新产品“Acme”，并在本地运行",
  "HomeFeatures.eyebrow": "你能得到什么",
  "HomeFeatures.title": "已经能用的功能",
  "HomeFeatures.lead":
    "下面每一部分现在都能用，并且都在 CI 中测试过。Google 和 GitHub 登录以及 Stripe 计费需要你自己的密钥，所以在演示中是关闭的。",
  "HomeFeatures.signInTitle": "注册和登录",
  "HomeFeatures.signInLink": "登录的工作原理",
  "HomeFeatures.signInAlt":
    "个人资料的安全页面：密码、“添加通行密钥”按钮、已开启的双重验证，以及已登录设备列表的开头部分。",
  "HomeFeatures.signInText":
    "用户可以用邮箱、Google、GitHub 或通行密钥登录，还可以设置身份验证器应用、保存恢复码，并让任意设备退出登录。",
  "HomeFeatures.billingTitle": "支付",
  "HomeFeatures.billingLink": "计费的工作原理",
  "HomeFeatures.billingText":
    "每个群组通过 Stripe 按成员付费，有免费版和试用期，银行卡扣款失败时还会多给一些时间。所有者在邀请任何人之前，都会先看到新的价格。",
  "HomeFeatures.realtimeTitle": "实时更新，离线也能用",
  "HomeFeatures.realtimeLink": "实时同步和离线的工作原理",
  "HomeFeatures.realtimeText":
    "改动会立即出现在每个打开的页面上。应用可以安装到手机或电脑上，没有网络也能打开，等网络恢复后再把你的改动发送出去。",
  "HomeFeatures.groupsTitle": "带角色的群组",
  "HomeFeatures.groupsLink": "群组的工作原理",
  "HomeFeatures.groupsText":
    "每个账号一开始就有一个群组。你可以邀请他人，给每个人分配从查看者到所有者的角色，已删除的群组 30 天内还能恢复。",
  "HomeFeatures.adminTitle": "管理后台",
  "HomeFeatures.adminLink": "参观管理后台",
  "HomeFeatures.adminText":
    "查找任何人，查看其账号上发生过什么，为一笔付款退款，或者封禁对方。有风险的操作会先确认，每个操作都会记录下来。",
  "HomeFeatures.websiteTitle": "公开网站",
  "HomeFeatures.websiteLink": "网站包含哪些内容",
  "HomeFeatures.websiteText":
    "本站就是示例：首页、价格页、法律页面、评论经你审核后才显示的博客，以及邮件简报，支持九种语言。",
  "HomeFeatures.all": "全部功能，附截图和状态",
  "HomeServer.text":
    "Docker Compose 会启动 API、Worker、Web 应用、Postgres、Valkey，以及自动签发证书的 Traefik。指标和日志进入 VictoriaMetrics 和 VictoriaLogs，再用 Grafana 查看；备份容器每天保存一份加密的数据库副本。没有任何按请求计费的服务，所以流量突增也不会让你多花一分钱。",
  "HomeServer.skip":
    "如果你想用 Serverless 函数或 Vercel，那 Seed 不适合你：它是为你自己掌控的服务器而设计的。",
  "HomeQuickStart.agent": "也可以直接让你的 AI 编程助手来做：<prompt></prompt>。",
  "HomeQuickStart.terminal": "终端",
  "HomeQuickStart.guide": "阅读分步指南",
  "HomeStatus.eyebrow": "如实说明",
  "HomeStatus.title": "目前进展",
  "HomeStatus.lead":
    "Seed 由我一个人开发，我自己的两款产品也运行在它上面。下面列出了哪些已经能用（全部在 CI 中测试过），哪些还没做。",
  "HomeStatus.works": "目前可用",
  "HomeStatus.notBuilt": "尚未完成",
  "HomeStatus.follow": "在 GitHub 上关注进展",
  "HomeWho.eyebrow": "谁在开发 Seed",
  "HomeWho.title": "由一位工程师打造，用于真实的客户项目",
  "HomeWho.text":
    "我是 Anton Shubin，资深全栈工程师和技术负责人，2013 年起通过我在新加坡的公司 NeatSoft 从事自由职业。Seed 是我为客户一遍遍重新搭建的基础，如今集中在了一处。我自己的产品也运行在它上面，所以一出问题，我就会修好。",
  "HomeWho.build": "请我开发你的产品",
  "HomeWho.about": "关于我",
  "HomeWho.upwork": "Upwork 主页",
  "HomeWho.issues": "GitHub issues",
  "HomeFaq.eyebrow": "常见问题",
  "HomeFaq.title": "开始之前",
  "Hire.weeks": {
    "other": "{count} 周",
  },
  "Hire.seedFree": "无论你是否请我开发，Seed 都会一直免费，并采用 MIT 许可证。",
  "BuiltOnSeed.eyebrow": "基于 Seed 开发",
  "BuiltOnSeed.title": "我自己的两款产品就是基于它开发的",
  "BuiltOnSeed.pursekin":
    "面向个人或家庭的记账应用，可以随意混用多种货币。无需账号即可打开演示，任何人都可以注册。",
  "BuiltOnSeed.pursekinDemo": "打开 Pursekin 演示",
  "BuiltOnSeed.issuemill":
    "它让我的 AI 编程智能体处理 GitHub 上的 issue，每次改动合入前都会先经过审查。我每天都在用，目前暂不接受新用户。",
  "BuiltOnSeed.issuemillLink": "关于 Issuemill",
  "BuiltOnSeed.status": "哪些功能已经可用，哪些还没做",
  "BuiltOnSeed.all": "查看所有基于 Seed 开发的产品",
  "BuiltWith.title": "基于 Seed 开发的产品：已经在运行的真实项目",
  "BuiltWith.description":
    "Pursekin 和 Issuemill 是我自己的两款产品，都基于免费的 SaaS 启动模板 Seed 开发。看看 Seed 为它们提供了什么，它们又各自加了什么。",
  "BuiltWith.crumb": "基于 Seed 开发",
  "BuiltWith.heading": "基于 Seed 开发的产品",
  "BuiltWith.lead":
    "这里的两款产品都是我自己的。我在 Seed 上开发它们，所以遇到的每个短板都会先在 Seed 里补上。下面是它们各自从 Seed 得到了什么，又加了什么。",
  "BuiltWith.gave": "Seed 提供的",
  "BuiltWith.added": "自己加的",
  "BuiltWith.visit": "访问 <name>{site}</name>",
  "BuiltWith.demo": "打开演示",
  "BuiltWith.code": "在 GitHub 上查看源码",
  "BuiltWith.end": "想做你自己的产品？<link>用 Seed 开始一个产品</link>",
  "BuiltWith.pursekin": "面向个人或家庭的记账应用，可以随意混用多种货币。",
  "BuiltWith.pursekinStatus": "无需账号即可打开演示。任何人都可以注册其付费云版本。",
  "BuiltWith.pursekinGave":
    "登录、以群组和角色管理的家庭、所有设备实时同步、离线应用、九种语言、管理后台，以及部署到一台服务器。",
  "BuiltWith.pursekinAdded":
    "支持任意货币并能汇总的账户、预算、转账、定期付款、导出表格，以及一个 Telegram 机器人。",
  "BuiltWith.pursekinAlt":
    "Pursekin 的概览页，显示一个示例家庭最近 30 天的情况：收入 €3,800.00，支出 €1,534.20，结余 €2,265.80。",
  "BuiltWith.issuemill":
    "它让我的 AI 编程智能体处理 GitHub 上的 issue，每次改动合入前都会先经过审查。",
  "BuiltWith.issuemillStatus": "我每天都在用。目前暂不接受新用户，代码也不公开。",
  "BuiltWith.issuemillGave": "登录、管理后台、九种语言的网站，以及部署到一台服务器。",
  "BuiltWith.issuemillAdded":
    "领取 issue、运行智能体、每次合并前的审查，以及记录每次运行的仪表盘。",
  "TwoPaths.title": "两种开始方式",
  "TwoPaths.selfTitle": "自己动手开发",
  "TwoPaths.selfText": "基于 MIT 许可证免费使用，包含所有功能。",
  "TwoPaths.tests": {
    "other": "{count} 个测试文件，全部在 CI 中运行",
  },
  "TwoPaths.hireTitle": "请我来开发",
  "TwoPaths.hirePrice": "基于 Seed 打造你的产品，{price} 起。第一版最快 {weeks}交付。",
  "TwoPaths.hireOwned": "从第一天起，代码、账号和服务器都在你名下",
  "TwoPaths.hireRefund": "如果前五天内觉得行不通，可以退款",
  "TwoPaths.hireFixes": "30 天内免费修复 Bug",
  "TwoPaths.hireAction": "看看你能得到什么",
  "FeatureTierSettled.eyebrow": "替你搞定",
  "FeatureTierSettled.title": "群组和计费都已接好的 SaaS 启动模板",
  "FeatureTierSettled.lead":
    "账号、群组和收款：每个产品在开发第一个功能之前都需要，也是最容易出错的部分。",
  "FeatureTierSettled.status":
    "已在 CI 中测试。Google 和 GitHub 登录以及 Stripe 需要你自己的密钥，所以在演示中是关闭的。",
  "FeatureTierReady.eyebrow": "需要时随时可用",
  "FeatureTierReady.title": "实时同步、离线和后台任务",
  "FeatureTierReady.lead":
    "大多数启动模板因为太难而略过的部分：实时更新、没有网络也能用的应用，以及绝不能丢失的任务。",
  "FeatureTierReady.status": "离线写入支持笔记和标签；其他列表在离线时会显示上次加载的内容。",
  "FeatureTierRuntime.eyebrow": "运行时",
  "FeatureTierRuntime.nav": "运行时",
  "FeatureTierRuntime.title": "可运行在 Deno、Node 和 Bun 上",
  "FeatureTierRuntime.lead":
    "API、worker 和网站无需任何改动就能在 Deno、Node 和 Bun 上运行，每次改动 CI 都会在这三个运行时上分别启动它们。env 文件里的一行 APP_RUNTIME 决定用哪个运行时。代码基于 Web 标准（fetch、Request、Web Crypto、WebSocket、ES 模块）；Seed 自己的任务和测试运行在 Deno 上，npm 或 Bun 会替你装好 Deno。2026 年 10 月，Deno 团队<announced>宣布</announced>将再提供一年支持，每月发布错误修复和安全更新，之后不再继续开发它；Deno 仍然是开源的。",
  "FeatureTierRuntime.pick": "如何选择运行时",
  "FeatureTierOperations.eyebrow": "运维",
  "FeatureTierOperations.title": "运行它、监控它、支持它的用户",
  "FeatureTierOperations.lead":
    "一台你租用的服务器，看清它在做什么的工具，以及一个让运营人员帮助产品用户的后台。",
  "FeatureTierOperations.status": "下面每个模块现在都已上线。尚未完成的部分都列在对应模块下方。",
  "FeatureVisuals.deployCaption": "已精简：省略了各步骤之间 rsync 和 Compose 的输出。",
  "FeatureVisuals.services": "服务器上的服务",
  "FeatureVisuals.serviceFiles": "Garage 文件存储",
  "FeatureVisuals.serviceBackups": "restic 备份",
  "Loops.realtimeName": "实时同步",
  "Loops.realtimeTitle": "在左边窗口保存的笔记，一秒内就出现在右边窗口，无需刷新。",
  "Loops.realtimeCaption": "两个窗口，同一个账户。在一个窗口保存，另一个会自动更新。",
  "Loops.offlineName": "离线编辑",
  "Loops.offlineTitle": "应用断网后编辑一条笔记，重新连接时，冲突选择器会询问保留哪个版本。",
  "Loops.offlineCaption":
    "离线编辑会在发件箱里排队。如果有人改了同一条笔记，由你选择保留哪个版本。",
  "Loops.shortcutsName": "键盘快捷键",
  "Loops.shortcutsTitle":
    "Ctrl+K 打开命令面板。拼错的搜索、西里尔字母的搜索和用错键盘布局的搜索，都能找到同一个操作，然后执行它。",
  "Loops.shortcutsCaption":
    "按 Ctrl+K（Mac 上为 ⌘K）。搜索能容忍拼写错误、西里尔字母和用错的键盘布局。",
  "Loops.speedName": "页面即点即开",
  "Loops.speedTitle":
    "两个窗口里相同的点击。左边是一个常见的应用，每打开一条笔记都要先转圈等待；右边的 Seed 每条笔记都立即打开。",
  "Loops.speedCaption":
    "两个窗口点击完全相同。常见的应用每次都要等服务器；Seed 从设备上的副本打开笔记。",
  "Loops.speedUsualLabel": "常见的应用",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog

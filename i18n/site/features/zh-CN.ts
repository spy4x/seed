import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "账号与登录",
  "FeatureSignIn.title": "登录，已搞定",
  "FeatureSignIn.lead":
    "用户用邮箱和密码注册，并通过验证码验证邮箱。忘记密码可以重置，也可以用 Google 或 GitHub 继续、用通行密钥登录，或者通过邮箱获取登录验证码（没有账号时会顺便完成注册）。也可以先用访客账号试用应用，之后再添加登录方式。用身份验证器应用开启双重验证（2FA）后，用户会获得一组一次性恢复码。用户能看到当前登录的所有设备，并可以让其他设备退出登录。更改登录方式时需要验证身份，并会发送邮件通知。",
  "FeatureSignIn.fact1": "密码通过 Web Crypto 用 PBKDF2-SHA-256 哈希，默认 600,000 轮",
  "FeatureSignIn.fact2": "签名的会话 Cookie，每次登录事件都有审计记录",
  "FeatureSignIn.fact3": "个人 API 令牌，只以带密钥的哈希形式存储",
  "FeatureSignIn.mcp":
    "MCP 端点 <code>/api/v1/mcp</code>：用户可以批准 Claude 或 Gemini 访问一个群组，并随时撤销。<guide>查看设置方法</guide>",
  "FeatureSignIn.fact4": "通行密钥：只存储公钥，每次登录的挑战只能使用一次",
  "FeatureSignIn.fact5":
    "邮箱登录验证码：一个 8 位验证码即可登录或注册，只能使用一次，10 分钟内有效，仅限发起请求的浏览器使用，且只以哈希形式存储",
  "FeatureSignIn.fact6":
    "访客账号（匿名登录）：访客一键开始，无需任何登录方式，之后可以在同一个账号上添加邮箱和密码、Google、GitHub 或通行密钥",
  "FeatureSignIn.fact7": "按登录名统计所有网络地址上的密码错误次数，超过后短暂锁定",
  "FeatureSignIn.code": "阅读登录代码",
  "FeatureTeams.nav": "群组与角色",
  "FeatureTeams.title": "带角色的群组，从第一分钟就有",
  "FeatureTeams.lead":
    "每个账号注册时都会获得一个个人群组。用户可以创建共享群组、邀请他人、分配从查看者到所有者的角色，并一步完成所有权转让。已删除的群组可在 30 天内恢复，每个群组都有活动日志。",
  "FeatureTeams.fact1": "群组是唯一的租户边界：个人数据和共享数据经过同样的检查",
  "FeatureTeams.fact2": "应用、代码和本站都统一称它为群组",
  "FeatureTeams.fact3": "没有第二套权限模型需要与第一套保持同步",
  "FeatureTeams.fact4": "邀请、角色变更和所有权转让，各有独立的测试",
  "FeatureTeams.code": "阅读群组领域代码",
  "FeatureOverview.nav": "群组概览",
  "FeatureOverview.title": "每个群组的概览",
  "FeatureOverview.lead":
    "任意日期范围的关键数据和图表。每个人都可以隐藏和重新排列小组件，布局会同步到他们的其他设备。",
  "FeatureOverview.fact1": "每个数字都与上一周期对比，但不用红绿色下结论",
  "FeatureOverview.fact2": "只统计数量：不涉及笔记内容，也不给人排名",
  "FeatureOverview.fact3": "每个小组件独立加载、独立报错、独立重试",
  "FeatureOverview.fact4": "新增的聚合会带上自己的小组件，管理后台也会显示",
  "FeatureOverview.code": "阅读概览小组件代码",
  "FeatureBilling.nav": "按成员计费",
  "FeatureBilling.title": "通过 Stripe 按成员计费",
  "FeatureBilling.lead":
    "用户可以看到价格表、有使用限制的免费版，以及付费套餐的 14 天试用。所有者在邀请新成员之前就能看到多一位成员要多付多少钱；银行卡扣款失败时，会收到一条带日期的清晰提醒。",
  "FeatureBilling.fact1": "Stripe Checkout 和客户门户；webhook 是套餐状态的唯一来源",
  "FeatureBilling.fact2": "订阅数量随成员人数自动调整",
  "FeatureBilling.fact3": "付款失败后有宽限期，默认 7 天",
  "FeatureBilling.fact4": "套餐限制在服务器端检查，而不只是在应用里",
  "FeatureBilling.fact5": "一次性购买（例如点数包），同样通过 Stripe Checkout 付款",
  "FeatureBilling.fact6":
    "可选 Stripe Managed Payments：Stripe 批准账号后，由它作为记录商户（Merchant of Record）销售并申报税款",
  "FeatureBilling.referral": "推荐奖励：分享你的链接，好友付款后，双方群组都能免费获得一个月",
  "FeatureBilling.notYet1": "Stripe 以外的支付服务商",
  "FeatureBilling.code": "阅读计费指南",
  "FeaturePrivacy.nav": "隐私",
  "FeaturePrivacy.title": "用户可以随时离开的账号",
  "FeaturePrivacy.lead":
    "用户可以在个人资料中下载自己的数据副本，或删除账号，并有 7 天时间改变主意。已读通知会在 90 天后删除。",
  "FeaturePrivacy.fact1": "下载我的数据：一个包含 JSON 和 CSV 文件的 ZIP，在后台生成，保留 7 天",
  "FeaturePrivacy.fact2": "删除会等待 7 天；期间重新登录即可取消",
  "FeaturePrivacy.fact3": "每晚清理已读通知、失效邀请和旧的审计事件",
  "FeaturePrivacy.code": "阅读账号删除代码",
  "FeatureExport.nav": "导出与导入",
  "FeatureExport.title": "你的数据，随你带走",
  "FeatureExport.lead":
    "可以把任意群组导出为开放的 JSON 文件，之后再作为新群组导入，也可以下载为电子表格。原来的群组永远不会被覆盖。",
  "FeatureExport.fact1": "所有者负责导出；任何能创建群组的人都可以导入",
  "FeatureExport.fact2": "写入任何数据之前会先检查整个文件，然后一步完成导入",
  "FeatureExport.fact3": "每条笔记和每个标签都会获得新的 ID，因此导入永远不会与现有数据冲突",
  "FeatureExport.fact4": "每个聚合各自注册它在文件中的部分",
  "FeatureExport.fact5":
    "笔记也可以从 CSV 导入：匹配列、查看每一行被拒的原因、一次保存为一批，并可一步撤销",
  "FeatureExport.code": "阅读导出代码",
  "FeatureLanguages.nav": "多语言",
  "FeatureLanguages.title": "从一开始就支持九种语言",
  "FeatureLanguages.lead":
    "应用、管理后台和本网站支持{languages}。用户在应用中选择语言，选择会保存到账号中。本网站的每个页面在每种语言下都有独立的地址。",
  "FeatureLanguages.fact1":
    "每种语言一个 TypeScript 目录文件，由测试检查并列出所有缺失或过时的文案",
  "FeatureLanguages.fact2": "复数、数字和日期使用平台自带的 Intl，不依赖任何 i18n 库",
  "FeatureLanguages.fact3": "网站的每个页面都有 hreflang 链接，站点地图列出每种语言",
  "FeatureLanguages.fact4": "阿拉伯语页面从右向左排版",
  "FeatureLanguages.fact5": "邮件以收件人的语言发送",
  "FeatureLanguages.code": "阅读翻译指南",
  "FeatureRealtime.nav": "实时同步",
  "FeatureRealtime.title": "无需刷新，更改即时可见",
  "FeatureRealtime.lead":
    "一位成员的更改会出现在该群组每个打开的标签页中；笔记本从休眠中唤醒后，也会补上错过的内容。",
  "FeatureRealtime.fact1": "标准 WebSocket，每次更改都带有序号",
  "FeatureRealtime.fact2": "从休眠中唤醒的标签页会重新连接，并拉取错过的内容",
  "FeatureRealtime.fact3": "实时同步可以关闭：应用会改为定时轮询，使用体验不变",
  "FeatureRealtime.code": "阅读实时同步设计",
  "FeatureFast.nav": "天生就快",
  "FeatureFast.title": "页面先从设备打开，再与服务器同步",
  "FeatureFast.lead":
    "应用显示过的每个列表都会保存在设备上，已删除的笔记和群组除外。页面会立即显示这份副本，等服务器的回应到达后再换上，所以在打开的应用里切换页面不用等一次服务器往返。打开应用时会先向服务器确认登录状态，首次访问会下载数据，少数页面始终要询问服务器。",
  "FeatureFast.fact1": "先显示设备上的副本，再用服务器的回应替换（基于 IndexedDB 的 cachedRead）",
  "FeatureFast.fact2": "笔记列表的搜索和筛选在设备上的列表中进行，不会每按一个键就发一次请求",
  "FeatureFast.fact3":
    "仍要等服务器的：打开应用时的登录检查、已删除的笔记和群组，以及每次保存，比如更换套餐或发送邀请",
  "FeatureFast.fact4": "没有网络时，笔记或标签的更改会在队列中等待，直到网络恢复",
  "FeatureFast.code": "阅读设备副本的工作原理",
  "FeatureOffline.nav": "离线应用",
  "FeatureOffline.title": "没有网络也能打开的应用",
  "FeatureOffline.lead":
    "应用可以像原生应用一样安装，没有网络也能打开，网络恢复后会自动发送排队中的更改。过时的更改会显示为需要你处理的冲突，绝不会悄悄覆盖。",
  "FeatureOffline.fact1": "每个列表在 IndexedDB 中都有一份副本，写入队列带有幂等键",
  "FeatureOffline.fact2": "每个冲突都可以选择“保留我的版本”或“使用服务器版本”",
  "FeatureOffline.fact3": "改一项设置即可关闭，或者彻底移除：删除一个文件夹，再按书面清单操作",
  "FeatureOffline.code": "阅读离线指南",
  "FeatureShortcuts.nav": "键盘快捷键",
  "FeatureShortcuts.title": "应用和管理后台都支持键盘快捷键",
  "FeatureShortcuts.lead":
    "按 ? 查看所有快捷键。在任意页面按 N 即可添加笔记，无需离开当前页面；先按 G 再按一个字母即可打开对应栏目。在输入框中打字时，快捷键不会干扰你。",
  "FeatureShortcuts.fact1": "按 Ctrl K（Mac 上为 ⌘K）或 / 打开搜索",
  "FeatureShortcuts.fact2":
    "每个应用用一份列表绑定按键并生成 ? 对话框的内容，所以它绝不会显示一个按了没反应的键",
  "FeatureShortcuts.fact3": "可以在某台设备上关闭单键快捷键；Ctrl K 和 Esc 仍然有效",
  "FeatureShortcuts.fact4": "在管理后台中，先按 G 再按一个字母即可打开各个模块",
  "FeatureShortcuts.code": "阅读快捷键代码",
  "FeaturePush.nav": "通知",
  "FeaturePush.title": "应用内、手机、桌面和 Telegram 通知，以及每周摘要",
  "FeaturePush.lead":
    "用户在受到邀请、获得新角色或被转让群组时会收到通知：在应用内、通过手机或桌面上的 Web 推送，以及关联 Telegram 后在 Telegram 中。",
  "FeaturePush.fact1": "使用你自己密钥的 Web 推送，一条任务即可生成：deno task vapid-key:create",
  "FeaturePush.fact2": "应用内的未读数，以及“全部标为已读”",
  "FeaturePush.fact3": "个人资料中列出每台设备的推送订阅",
  "FeaturePush.fact4":
    "Telegram 机器人，设置令牌之前处于关闭状态：通过一次性验证码关联，你的产品自己的命令只需在一个文件中添加",
  "FeaturePush.fact5":
    "每周一封邮件摘要，汇总你的群组里有什么变化，本人开启之前保持关闭：星期几、几点和时区都在个人资料里选择",
  "FeaturePush.code": "阅读 Web 推送服务代码",
  "FeatureWorker.nav": "后台任务",
  "FeatureWorker.title": "崩溃也不会丢失的任务",
  "FeatureWorker.lead":
    "即使服务器中途重启，邮件和通知也照样会发出，因为任务在执行之前就已保存。你自己的任务可以立即运行、稍后运行或定时运行。",
  "FeatureWorker.fact1": "每个命令都在与更改相同的数据库事务中写入它的事件",
  "FeatureWorker.fact2": "Worker 消费这个 outbox，发送邮件、推送和实时更新",
  "FeatureWorker.fact3": "一个任务就是一个定义：名称、处理函数，如果需要重复执行，再加上调度计划",
  "FeatureWorker.fact4": "失败的尝试会以逐渐延长的间隔重试；运营人员可以在管理后台看到每一次运行",
  "FeatureWorker.code": "阅读 docs/jobs.md",
  "FeatureCatalog.nav": "商品目录",
  "FeatureCatalog.title": "适合网店、菜单或租赁的商品目录",
  "FeatureCatalog.lead":
    "运营人员在管理后台添加商品，配上照片、颜色和尺码；网站把它们展示在搜索引擎看得懂的页面上，并标出已售罄的款式。",
  "FeatureCatalog.fact1": "默认关闭，设置 CATALOG=true 即可开启；货币和语言另有两项设置",
  "FeatureCatalog.fact2":
    "价格以最小货币单位存储，文案支持你维护的每种语言，售罄按颜色和尺码分别记录",
  "FeatureCatalog.fact3": "Worker 把照片转成 AVIF 和 WebP，管理后台的每次修改都写入审计日志",
  "FeatureCatalog.fact4":
    "在每个分享商品的地方各用一个追踪链接，由 Umami 统计：<guide>阅读商品目录指南</guide>",
  "FeatureCatalog.code": "阅读商品目录代码",
  "FeatureYourFeature.nav": "你自己的功能",
  "FeatureYourFeature.title": "复制一个功能，就能添加一个新功能",
  "FeatureYourFeature.lead":
    "笔记是一个贯穿所有层的完整功能：数据库、API、界面、离线和测试。新功能照着它逐个文件复制即可，有一份清单按顺序列出了每个文件。",
  "FeatureYourFeature.fact1": "每个功能都是同一种结构，代码始终好找",
  "FeatureYourFeature.fact2": "每一层都有自己的测试，可以一并复制",
  "FeatureYourFeature.fact3": "每个 ID 都是按时间排序的 UUID（第 7 版）",
  "FeatureYourFeature.code": "阅读 docs/aggregates.md",
  "FeatureAdmin.nav": "管理后台",
  "FeatureAdmin.title": "给运营人员用的管理后台",
  "FeatureAdmin.lead":
    "运营人员可以按姓名或邮箱查找用户，查看其登录方式、会话、群组和历史记录。在同一个地方，他们还能管理群组、退款、维护邮件简报的订阅者、查看所有后台任务、重新运行失败的任务，以及检查系统健康状况。",
  "FeatureAdmin.watch": "{seconds} 秒看完演示",
  "FeatureAdmin.fact1": "独立的应用，运行在独立的域名上，使用独立的会话 Cookie",
  "FeatureAdmin.fact2": {
    "other": "{count} 个模块，从仪表盘到 API 令牌",
  },
  "FeatureAdmin.fact3": "有风险的操作会先确认，每个操作都会写入审计日志",
  "FeatureAdmin.fact4": "应用内反馈：用户按 F 发送，你在管理后台用邮件回复",
  "FeatureAdmin.fact5": "客服可以只读查看用户眼中的应用，对方账号里的内容不会有任何改动",
  "FeatureAdmin.code": "阅读管理后台代码",
  "FeatureDeploy.nav": "部署与监控",
  "FeatureDeploy.title": "一台服务器，一条命令",
  "FeatureDeploy.lead":
    "Seed 可以运行在你租用的任何 Linux 服务器上，开发和生产环境都使用 Docker Compose。多个产品可以共用一台服务器。",
  "FeatureDeploy.fact1": "Traefik 作为入口，自动签发证书",
  "FeatureDeploy.fact2": "Postgres 和 Valkey 与应用一起运行",
  "FeatureDeploy.fact3":
    "Garage（一个 S3 文件存储）用于存放笔记中的图片和 PDF 以及头像。上传通过签名链接进行，并按文件内容检查。照片（包括 HEIC）会被转换为体积小巧的 AVIF 和 WebP 版本，并移除位置等元数据",
  "FeatureDeploy.fact4": "VictoriaMetrics、VictoriaLogs 和 Grafana，带告警",
  "FeatureDeploy.fact5": "可选的每日 restic 加密数据库备份，以及书面的恢复步骤",
  "FeatureDeploy.fact6": "推送版本标签时，由 CI 发布正式版镜像",
  "FeatureDeploy.code": "阅读 Compose 文件",
  "FeatureWebsite.nav": "公开网站",
  "FeatureWebsite.title": "可直接改造的公开网站",
  "FeatureWebsite.lead":
    "就是本站：快速、服务端渲染，关闭 JavaScript 也能使用，包含价格页、法律页面、博客和邮件简报。",
  "FeatureWebsite.fact1": "服务端渲染 Preact，用 Vite 构建；每个操作都是真实的链接或表单",
  "FeatureWebsite.fact2": "从应用套餐目录读取的套餐表，可直接用在你的价格页上",
  "FeatureWebsite.fact3": "双重确认订阅的邮件简报，一键退订，邮件以收件人的语言发送",
  "FeatureWebsite.fact4":
    "在管理后台撰写的博客，支持每种语言的文章及其译文、主题、读者可动手试用的交互图表、经运营人员审核后才显示的文章评论、RSS 订阅源、文章结构化数据、文章网址变更后会自动跳转的旧链接、文章列表中的封面图、从编辑器上传的图片、注明原文地址的可选 Dev.to 转载、自动发布到 Telegram、Mastodon、Bluesky、Hashnode 和 LinkedIn，以及在文章发布或更新时立即通知 Bing 等搜索引擎的 IndexNow 推送（设置密钥之前处于关闭状态）",
  "FeatureWebsite.fact5": "在管理后台设置的联系方式，显示在页脚和结构化数据中",
  "FeatureWebsite.fact6":
    "可选的商品目录，适合网店，在管理后台编辑：商品照片、颜色、尺码、尺码表和售罄尺码，覆盖你销售的每种语言，并为每个商品和每个分享渠道生成一个短追踪链接",
  "FeatureWebsite.fact7": "sitemap.xml、robots.txt、规范链接和 Open Graph 图片",
  "FeatureWebsite.fact8":
    "可选的无 Cookie 统计，使用你自己的 Umami，每个行动号召都有事件记录，管理后台有统计页面：按来源和商品查看访问量和下单点击，以及应用中从注册到升级的各个步骤",
  "FeatureWebsite.code": "阅读网站代码",
  "FeatureQuality.nav": "测试",
  "FeatureQuality.title": "该测的地方都测了",
  "FeatureQuality.lead": {
    "other":
      "应用有 {count} 个浏览器测试套件，另有单元测试和界面测试，全部在 CI 中运行。每项更改在合并之前都要经过 pull request 和代码审查。",
  },
  "FeatureQuality.leadUncounted":
    "应用有浏览器测试套件，另有单元测试和界面测试，全部在 CI 中运行。每项更改在合并之前都要经过 pull request 和代码审查。",
  "FeatureQuality.fact1": "使用 Playwright 的浏览器测试，直接针对真实的 API 和数据库",
  "FeatureQuality.fact2": "单元测试和界面测试就放在被测代码旁边",
  "FeatureQuality.fact3": "针对 Postgres 的集成测试",
  "FeatureQuality.code": "阅读浏览器测试",
  "FeaturesFaq.serverlessQuestion": "Seed 能在 Vercel 或 Serverless 函数上运行吗？",
  "FeaturesFaq.serverlessAnswer":
    "不能。Seed 以常驻容器的形式，用 Docker Compose 运行在你租用的一台 Linux 服务器上，因为 API 需要保持 WebSocket 连接，Worker 需要持续消费队列。",
  "FeaturesFaq.runtimeQuestion": "Seed 能在 Node.js 或 Bun 上运行吗？",
  "FeaturesFaq.runtimeAnswer":
    "可以。API、后台 worker 和网站都能在 Deno、Node 或 Bun 上运行：env 文件里的一项设置 APP_RUNTIME 决定用哪个运行时。Seed 自己的任务和测试运行在 Deno 上，npm 或 Bun 会替你装好它，所以不用单独安装 Deno。",
  "FeaturesFaq.databaseQuestion": "Seed 能使用 Postgres 以外的数据库吗？",
  "FeaturesFaq.databaseAnswer":
    "不能。Seed 基于 Postgres 构建：它的迁移、查询和集成测试都以 Postgres 为前提。",
  "FeaturesFaq.nativeQuestion": "Seed 能发布为移动或桌面应用吗？",
  "FeaturesFaq.nativeAnswer":
    "可以，手机端已经支持。Seed 自带 Android 和 iOS 应用，它们打开你托管的 Web 应用：你从代码仓库构建它们，并以自己的名义发布到 Google Play 和 App Store。Web 应用也可以在手机和电脑上通过浏览器安装，没有网络也能打开。桌面应用已在计划中。",
  "FeatureWebsite.fact9":
    "每个页面都支持九种语言，各有独立地址和 hreflang 链接；法律页面保留英文版",
  "FeatureTeams.alt":
    "一个群组的活动日志：谁在什么时候添加了哪条笔记或哪个标签，每条笔记都有打开链接。",
  "FeatureBilling.alt":
    "一个示例群组的“账单”标签页，按演示用的示例价格显示：Pro 套餐及其续订日期，每月 €36.00，共 4 位成员，每人 €9.00，含所有者，还有更换银行卡、查看发票和取消套餐的按钮。",
  "FeaturePush.alt":
    "通知页面：三条未读通知，分别关于新的群组所有者、角色变更和一份邀请，点击每一行都会打开相关内容。",
  "FeatureBilling.catalog":
    "套餐保存在一个目录文件中，<pricing>下方的套餐表</pricing>就是根据它生成的",
  "Features.title": "Seed 功能：认证、群组、计费、离线、管理后台",
  "Features.description":
    "Seed 提供的功能：双重验证和社交账号登录、带角色的群组、按成员计费的 Stripe 订阅、实时同步、离线应用、管理后台、监控和备份。",
  "FeaturesHero.title": "Seed 提供的一切，以及还没有的部分",
  "FeaturesHero.lead":
    "Seed 是一个免费、MIT 许可的 SaaS 启动模板，提供邮箱、Google 和 GitHub 登录、通行密钥、邮箱登录验证码、访客账号、双重验证、带角色的群组、按成员计费的 Stripe 订阅、实时更新、离线应用、管理后台、监控，以及可选的每日加密备份。下面每个部分都附有代码链接。",
  "FeaturesHero.note":
    "Seed 现在就能用，并且在公开开发中。缺少的部分会在受影响的功能旁标注“尚未完成”，如有对应的 issue，也会附上链接。",
  "Features.compare": "Seed 与其他方案的对比",
  "FeaturesFaq.title": "Seed 能做到吗？",
  "FeatureSection.issue": "issue #{number}",
  "FeatureSection.forDevelopers": "面向开发者",
} satisfies Catalog

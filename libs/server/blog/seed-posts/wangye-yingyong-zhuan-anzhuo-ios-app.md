---
slug: wangye-yingyong-zhuan-anzhuo-ios-app
language: zh-CN
translationOf: turn-web-app-into-android-and-ios-apps
title: "网页/H5 怎么打包成安卓和 iOS App，而且不用重写"
seoTitle: "网页/H5 怎么打包成安卓和 iOS App，不用重写"
description: "网页/H5 打包成安卓和 iOS App：一个打开线上网站的小 Capacitor 壳就够了，登录、API 和部署都不变。另外还有一个 iOS 的坑。"
tldr:
  - "网页应用上架应用商店不需要重写。一个按网址打开线上应用的 Capacitor 壳，只有一个小配置文件和一个备用页面。"
  - "打开线上应用而不是把文件打包进去，Cookie 登录和现有 API 都不用改，每次部署都会立刻到达 App。"
  - "在 iOS 上，把你的域名写进 WKAppBoundDomains。不写的话 Service Worker 永远不会运行，App 完全不能离线使用。"
  - "缺口是有的：Google、GitHub 和通行密钥登录以及推送在壳里都不行，iOS App 什么都不卖，而且两家商店都可能拒绝一个几乎只是网站的 App。"
topic: 深入解析
intro: "Seed 现在有了安卓 App 和 iOS App，两个都不是重写的：它们都在一个小小的 Capacitor 壳里按网址打开网页应用。这里是壳的全部内容、决定它能不能离线的那个 iOS 设置，以及还不能用的东西。"
coverAlt: "一高一窄两个空木框立在花坛前的台沿上，透过高的那个能看到一株紫色植物。"
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
---

想把网页或 H5 打包成安卓 App，顺便再出一个 iOS App，又不想重写，办法是用 [Capacitor](https://capacitorjs.com) 包一层壳，再把线上应用的网址交给这个壳。这样 App 就是手机自带浏览器引擎外面的一层原生外壳，像浏览器一样打开你的网站。登录、API 和部署都原样不动。Seed 的 App 就是这么做的：安卓版是一个大约 4 MB 的调试版 APK，由一个配置文件和一个备用页面组成。不过，只是一个网站的 App，Google Play 和 App Store 都可能拒绝，被拒之后怎么办，本文后面会讲。

## 网页应用要变成手机 App，必须重写吗？

如果它在手机上已经好用，就不必。有人说"要在应用商店里有个 App"，标准答案是用 React Native 或 Flutter 重写：于是多了第二套代码库，要永远和第一套保持同步。Seed 的网页应用已经能在手机上用，已经[能离线工作](/blog/offline-first-preact-signals-local-database-sync)（英文），也已经能实时更新。只为了在商店里放一个图标就重写，感觉像是为了一个新钥匙扣再买一辆车。

没错，它就是个 WebView，而这正是关键：Seed 的 App 是壳。Capacitor 会生成安卓或 iOS 的原生项目，它唯一的界面是一个 WebView，也就是没有地址栏的系统浏览器引擎。加载什么由你决定，Seed 让它加载真正的应用。

如果你只想在主屏幕上有个图标，可安装的网页应用（PWA）不用任何商店就能做到。壳是为有人需要在 Google Play 或 App Store 上架 App 的那一天准备的。

## 壳里到底有什么？

几乎什么都没有。下面就是安卓 App 的全部 Capacitor 配置，[`apps/android/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/android/capacitor.config.json)：

```json
{
  "appId": "com.seedsaas.app",
  "appName": "Seed",
  "webDir": "www",
  "server": {
    "url": "https://app.seedsaas.com",
    "errorPath": "index.html"
  }
}
```

`server.url` 是 App 打开的网址。`webDir` 是 App 随身带着的文件目录，里面只有一个文件：`errorPath` 指向的 `www/index.html`。网址加载不出来时，App 就显示这个页面。它写着"Cannot reach the app"，请你检查网络，还有一个 Try again 按钮。算不上我最好的设计，但它从不撒谎。

剩下的是 `cap add android` 生成的原生项目，按 Capacitor 的建议提交进了仓库；Capacitor 的包在 App 自己的 `package.json` 里固定为 8.6.3。`deno task android:build` 把这些变成一个调试版 APK。在 CI 镜像里它是 4,120,489 字节（[#1162](https://github.com/spy4x/seed/pull/1162)），CI 每次推送到 `main` 都会重新构建。

`apps/ios` 里的 iOS App（[#1188](https://github.com/spy4x/seed/pull/1188)）是同一个壳，网址、ID 和名字都一样，有一个测试盯着两份配置不让它们走散。它多了两个设置，下面单独一节讲。

## 为什么打开线上应用，而不是把文件打包进去？

Capacitor 的常见用法正好相反：把构建好的网页应用复制进 `webDir`，从 App 内部提供。对 Seed 来说，按网址打开网站在三点上更好。

**登录照常工作。** Seed 用第一方 Cookie 让人登录。按网址打开时，App 和 API 在同一个站点上，Cookie 就只是普通的 Cookie。如果从 App 内部提供，页面来自一个本地地址，API 就成了另一个站点，得先把 Cookie 登录换掉。这件事有自己的 issue，[#1163](https://github.com/spy4x/seed/issues/1163)，而且不是小活。

**API 不用改。** 不需要专给 App 的令牌流程，也不需要第二种只有手机在用、也只在手机上坏掉的登录方式。

**每次部署立刻到达 App。** 网页应用的修复，下次加载时就已经在 App 里了。不用商店更新，也不用为了一个错别字排队等审核。

照抄之前有一件事你得知道。[Capacitor 的文档](https://capacitorjs.com/docs/config)写得明明白白：`server.url` 是给热重载开发服务器用的，不是给生产环境用的。我读过这句话，还是选了它，连要上架商店的构建也一样，因为只有这个设置能让 App 一直就是那个网站。剩下的代价在后面：第一次启动需要联网，而商店喜欢不只是网站的 App。

## 为什么 iOS 壳可能完全不能离线？

在安卓上，WebView 会运行网页应用的 Service Worker，所以第一次启动之后，App 打开的是网页应用缓存下来的内容（[`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)）。在 iOS 上，所有 App 的 WebView 都是 WKWebView，而 WKWebView 只在 [App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/) 上运行 Service Worker。在别的域名上，注册会这样失败：

```
TypeError: Job rejected for non app-bound domain
```

这一行来自 [WebKit 的 bug 227531](https://bugs.webkit.org/show_bug.cgi?id=227531)。没有 Service Worker 就没有缓存的应用，所以一个"离线优先"的网页应用放进普通的 iOS 壳，你一进电梯它就显示"Cannot reach the app"。苹果没有哪个页面把这件事讲清楚，证据在 WebKit 的博客和 bug 跟踪系统里。我是在一台连 iOS App 都编译不了的 Linux 机器上写的 iOS 壳，所以这个坑是在 bug 报告里碰到的，不是在模拟器里。便宜，就是不怎么英勇。

修法是两个设置。第一个在 [`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist) 里：

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

第二个是 [`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json) 里的 `ios` 部分：

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

列表里是 App 打开的域名，再加上 `localhost`，因为 Capacitor 从那里提供备用页面，[它的文档](https://capacitorjs.com/docs/config)也要求加上。WebKit 最多接受十个域名。`limitsNavigationsToAppBoundDomains` 打开这个限制。`appendUserAgent` 和离线无关：它告诉网页应用自己正运行在 iOS App 里，好把所有卖东西的部分藏起来。

换了域名却忘了改 plist，App 照样能打开，只是悄悄地只能在线使用。这种 bug 永远没人报告，因为它看起来就像 Wi-Fi 不好。所以 App 打开的域名不在列表里时，`tests/native-apps.test.ts` 会失败。细节在 [`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md) 里。

## 套壳的网页 App，Google Play 和 App Store 会让上架吗？

可能不会。苹果的审核指南 [4.2](https://developer.apple.com/app-store/review/guidelines/) 说，App 的功能、内容和界面要超出“重新包装的网站”（“a repackaged website”）。[Google Play 的政策](https://support.google.com/googleplay/android-developer/answer/9898783)不允许“功能和内容有限的应用”，只显示一个网站的 App 可能就算在里面。

如果商店说不，退路是不再打开网址，而是把网页应用的文件打包进 App。这要先有不靠 Cookie 的登录，又是 [#1163](https://github.com/spy4x/seed/issues/1163)。

Seed 本身是个模板，不在任何商店里，所以审核员会偏向哪边，要由第一个基于它做出来的产品去发现。

## 还有什么不能用？

下面是 `docs/android.md` 和 `docs/ios.md` 的"Known gaps"里目前列着的东西。

- **用 Google、GitHub 或通行密钥登录。** Capacitor 会在手机浏览器里打开任何其他主机，所以服务商的页面，以及它最后给的 Cookie，都留在浏览器里，而不是 App 里。另外 Google 拒绝在内嵌 WebView 里登录，App 的 WebView 也没有开启通行密钥。用密码或邮件验证码登录是可以的。
- **第一次启动需要联网。** 能离线用的，只是网页应用的 Service Worker 本来就存下的东西（[Seed 的离线功能](/zh-CN/features/offline)）。
- **没有推送通知。** 实时更新只在 App 打开时到达。
- **iOS App 里不能订阅。** 苹果对绕过应用内购买卖数字订阅的规定，各地区不一样，而且一直在变：美国区的 App 现在可以链接到网站上的付款页，其他大多数地区还不行（App 审核指南 [3.1.1 和 3.1.3](https://developer.apple.com/app-store/review/guidelines/)）。所以 Seed 的 iOS App 在哪个地区都不卖东西：大家在网站上订阅，再用账号登录 App。安卓 App 仍然就是网站，包括付费页面。

每个[从 Seed 起步的产品](/blog/start-a-product-from-seed-and-keep-its-updates)（英文）都会带上这两个 App，发布前要改哪些名字，文档里都写了。

## 怎么在我的手机上试？

`docs/android.md` 的 [Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk) 一节里有那条唯一的命令，还有一行给没装安卓 SDK 的机器用的 Docker 命令。用 `adb install -r` 装上 APK，打开一次，开飞行模式，再打开一次。看到了应用，说明 Service Worker 干完了它的活。看到"Cannot reach the app"，你刚刚认识了列表里的第一个缺口；要是在 iOS 上，你现在大概正要去检查 plist 里的一行。

APK 通过飞行模式测试之后，上架用的签名正式版怎么打，见 [Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play) 和 [Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store)。

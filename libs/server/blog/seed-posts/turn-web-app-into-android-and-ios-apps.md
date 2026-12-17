---
slug: turn-web-app-into-android-and-ios-apps
language: en
title: "How to turn your web app into Android and iOS apps without rewriting it"
seoTitle: "Turn a web app into an Android app (and iOS), no rewrite"
description: "Turn your web app into an Android and iOS app with a small Capacitor wrapper that opens the hosted site. Sign-in, API and deploys stay. And one iOS trap."
tldr:
  - A web app needs no rewrite to reach the stores. A Capacitor wrapper that opens the hosted app by its address is one small config file and one fallback page.
  - Opening the hosted app instead of bundling its files keeps cookie sign-in working and the API unchanged, and every deploy reaches the app at once.
  - On iOS, list your host in WKAppBoundDomains. Without it the service worker never runs, and the app has no offline at all.
  - Expect gaps. Social sign-in, passkeys and push don't work in the wrapper, the iOS app sells nothing, and both stores may refuse an app that is mostly a website.
topic: Deep dive
intro: "Seed now has an Android and an iOS app, and neither is a rewrite: both open the web app by its address inside a small Capacitor wrapper. Here is the whole wrapper, the one iOS setting that decides whether it works offline, and what doesn't work yet."
cover: covers/turn-web-app-into-android-and-ios-apps.webp
coverAlt: "Two empty wooden frames, a tall one and a narrow one, stand on a ledge in front of a garden bed, with one violet plant seen through the tall frame."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
devto: false
---

To turn a web app into an Android app, and an iOS one, without rewriting it, wrap it in
[Capacitor](https://capacitorjs.com) and point the wrapper at your hosted app's address. The app
is then a native shell around the phone's own browser engine, and it opens your site as a browser
would. Sign-in, the API and your deploys stay exactly as they are. That is how Seed's apps work:
the Android one is a debug APK of about 4 MB, built from one config file and one fallback page.
Google Play and the App Store may reject an app that is only a website, and this post covers what
to do then.

## Does a web app need a rewrite to be a mobile app?

Not if it already works well on a phone. Someone asks for "an app in the stores", and the classic
answer is a React Native or Flutter rewrite: a second codebase that you keep in step with the
first, forever. Seed's web app already works on a phone, already
[works offline](/blog/offline-first-preact-signals-local-database-sync) and already gets live
updates. Rewriting it to get an icon into a store felt like buying a second car for the new
keyring.

Yes, it is a webview, and that is the point: Seed's apps are wrappers. Capacitor generates a native
Android or iOS project whose only screen is a webview: the system's browser engine with no address bar. You tell it what to load, and Seed
tells it to load the real thing.

If all you want is an icon on the home screen, an installable web app gives you that without any
store. A wrapper is for the day someone needs the app to be in Google Play or the App Store.

## What does the wrapper actually contain?

Very little. This is the Android app's whole Capacitor config,
[`apps/android/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/android/capacitor.config.json):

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

`server.url` is the address the app opens. `webDir` is the folder of files the app carries, and it
holds exactly one: `www/index.html`, the page `errorPath` names. When the address can't load, the
app shows that page. It says "Cannot reach the app", asks you to check your connection, and has a
Try again button. It is not my finest design work, but it never lies.

The rest is the native project that `cap add android` generated, committed as Capacitor
recommends, and Capacitor's packages pinned at 8.6.3 in the app's own `package.json`.
`deno task android:build` turns it all into a debug APK. In the CI image it came out at 4,120,489
bytes ([#1162](https://github.com/spy4x/seed/pull/1162)), and CI builds it again on every push to
`main`.

The iOS app in `apps/ios` ([#1188](https://github.com/spy4x/seed/pull/1188)) is the same wrapper
with the same address, id and name, and a test keeps the two configs in agreement. It has two
extra settings, and they get a section of their own below.

## Why open the hosted app instead of bundling its files?

Capacitor's usual setup is the other way round: copy your built web app into `webDir` and serve
it from inside the app. For Seed, opening the hosted app by its address wins in three ways.

**Sign-in keeps working.** Seed signs people in with a first-party cookie. Opened by its address,
the app lives on the same site as the API, so the cookie is just a cookie. Served from inside the
app, the pages would come from a local address, the API would become another site, and cookie
sign-in would have to be replaced first. That replacement has an issue of its own,
[#1163](https://github.com/spy4x/seed/issues/1163), and it is not small.

**The API doesn't change.** No special token flow for the apps, no second way to sign in that only
phones use and only phones break.

**Every deploy reaches the app at once.** A fix to the web app is in the app the next time it
loads, with no store update and no review queue for a typo.

One thing you should know before you copy this. Capacitor's own
[config docs](https://capacitorjs.com/docs/config) say `server.url` "is intended for use with
live-reload servers" and "is not intended for use in production". I read that and chose it
anyway, for the builds that go to the stores too, because it is the one setting that lets the app
stay the website. The rest of the price is further down: the first start needs the
network, and the stores prefer apps that are more than a website.

## Why would an iOS wrapper have no offline at all?

On Android the webview runs the web app's service worker, so after the first start the app opens
whatever the web app cached ([`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)).
On iOS every app's webview is WKWebView, and WKWebView runs service workers only on an
[App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/). Anywhere else, registration
fails with this:

```
TypeError: Job rejected for non app-bound domain
```

That line is from [WebKit bug 227531](https://bugs.webkit.org/show_bug.cgi?id=227531). No service
worker means no cached app, so an "offline-first" web app inside a plain iOS wrapper shows "Cannot
reach the app" the moment you step into a lift. Apple has no page that says this outright: the
evidence is WebKit's blog and its bug tracker. I wrote the iOS wrapper on a Linux machine that
can't build iOS apps at all, so I met this trap in bug reports, not in a simulator. Cheaper, if
less heroic.

The fix is two settings. The first goes into
[`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist):

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

The second is the `ios` part of
[`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json):

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

The list holds the host the app opens, plus `localhost`, because Capacitor serves the fallback page
from there and [its config docs](https://capacitorjs.com/docs/config) ask for it. WebKit takes at
most ten domains. `limitsNavigationsToAppBoundDomains` turns the restriction on.
`appendUserAgent` has nothing to do with offline: it tells the web app that it runs inside the iOS
app, so it can hide everything that sells.

Change your domain and forget the plist, and the app still opens, but it quietly works only
online. Nobody ever reports that bug, because it looks like bad Wi-Fi. So `tests/native-apps.test.ts`
fails when the host the app opens is missing from the list. The details are in
[`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md).

## Will Google Play and the App Store accept a wrapped web app?

Maybe not. Apple's [guideline 4.2](https://developer.apple.com/app-store/review/guidelines/) says
an app "should include features, content, and UI that elevate it beyond a repackaged website".
Google Play's
[policy](https://support.google.com/googleplay/android-developer/answer/9898783) says "We do not
allow apps that only have limited functionality and content", and an app that only shows a website
can land there.

If a store says no, the fallback is to ship the web app's files inside the app instead of opening
the address. That needs sign-in without cookies first, [#1163](https://github.com/spy4x/seed/issues/1163)
again.

Seed itself is a starter and has no store listing, so the first product built on it will find out
which way the reviewers lean.

## What doesn't work yet?

These are the "Known gaps" of `docs/android.md` and `docs/ios.md` today.

- **Sign-in with Google, GitHub or a passkey.** Capacitor opens any other host in the phone's
  browser, so the provider's page, and the cookie it leads to, end up there instead of in the app.
  Google also refuses its sign-in inside an embedded webview, and passkeys are not turned on in the
  app's webview. Sign-in with a password or an email code works.
- **The first start needs the network.** Offline is what the web app's service worker already
  keeps ([how Seed works offline](/features/offline)), and nothing more.
- **No push notifications.** Live updates arrive while the app is open.
- **No subscribing in the iOS app.** Apple's rules on selling a digital subscription outside its
  in-app purchase differ by region and keep changing: an app on the US storefront may now link to
  a web checkout, and elsewhere it mostly may not (App Review guidelines
  [3.1.1 and 3.1.3](https://developer.apple.com/app-store/review/guidelines/)). So Seed's
  iOS app sells nothing, anywhere: people subscribe on the website and sign in to the app. The
  Android app is still the website, billing pages included.

Every product
[started from Seed](/blog/start-a-product-from-seed-and-keep-its-updates) gets both apps, and the
docs list what to rename before it publishes.

## How do I try it on my phone?

The [Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk)
section of `docs/android.md` has the one command, and a Docker line for a machine without the
Android SDK. Install the APK with `adb install -r`, open it once, then turn on airplane mode and
open it again. If you get the app, the service worker did its job. If you get "Cannot reach the
app", you just met the first gap on the list, and on iOS you would now go and check one line in a
plist.

Once the APK passes the airplane test, the signed release builds are in
[Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play)
and [Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store).

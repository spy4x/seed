# The iOS app

This page shows how to build the iOS app, make it the product's own and publish it on the App
Store.

The app (`apps/ios`) is a [Capacitor](https://capacitorjs.com) 8 wrapper around the SPA, the same
as [the Android app](android.md). It does not carry the SPA's files: it opens the hosted SPA by its
address (`server.url` in `apps/ios/capacitor.config.json`), as a browser would. Sign-in keeps its
first-party cookies, so the API needs no change for the app, and every deploy of the SPA reaches
the app at once, without a store update. When the address cannot load, the app shows
`apps/ios/www/index.html`, a page that offers to try again.

The native project in `apps/ios/ios` was made by `cap add ios` and is committed, as Capacitor
recommends; what its own `.gitignore` lists (the copied config and web files, the build output) is
not. It uses Swift Package Manager, so it needs no CocoaPods. Capacitor's packages are pinned in
`apps/ios/package.json`, with a lockfile of their own, so they stay out of the root workspace.

Two settings make the app work offline:

- **App-Bound Domains.** WKWebView, the browser engine every iOS app uses, runs service workers
  only on an [App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/). Elsewhere the
  registration fails with "Job rejected for non app-bound domain"
  ([WebKit bug 227531](https://bugs.webkit.org/show_bug.cgi?id=227531); also
  [206741](https://bugs.webkit.org/show_bug.cgi?id=206741), comments 4 and 5). Without the SPA's
  service worker the app has no offline at all. So `WKAppBoundDomains` in
  `apps/ios/ios/App/App/Info.plist` lists the host the app opens, and `localhost`, from which
  Capacitor serves the fallback page, as
  [Capacitor's config docs](https://capacitorjs.com/docs/config) ask; WebKit takes at most ten.
  `ios.limitsNavigationsToAppBoundDomains` in `capacitor.config.json` turns the restriction on.
- **The user-agent marker.** `ios.appendUserAgent` adds `SeedApp-iOS` to the webview's user agent.
  The SPA reads it (`apps/spa/src/native-app.ts`) to sell nothing inside the app, as the next
  section says, and to show no install card and no "Add this device" for push there. Keep the marker
  as it is: the SPA looks for that string.

`tests/native-apps.test.ts` checks these settings, and that the iOS and Android apps open the same
address under the same id and name.

## The app sells nothing

Apple's rules on selling a digital subscription outside its in-app purchase differ by region and
keep changing: an app on the US storefront may now link to a web checkout, and elsewhere it mostly
may not (App Review guidelines 3.1.1, 3.1.1(a) and 3.1.3,
<https://developer.apple.com/app-store/review/guidelines/>). So the iOS app sells nothing,
anywhere: people subscribe on the website and sign in to the app with their account.
The Android app sells nothing the same way, with its own marker
([The Android app](android.md#the-app-sells-nothing)), so this section holds for both. With the
marker in the user agent, the SPA's root turns `SellingContext` (`libs/ui/billing/selling.ts`) off,
and:

- the group page has no Billing tab, and its member count is no longer a link to it;
- `/groups/:id/billing` and `/groups/:id/pricing` open the group's General tab instead;
- the home page never sends a new owner to the Billing tab, and the overview shows no "Choose a
  plan" notice;
- a plan refusal says only what the plan allows: no "Open the Billing tab" button, no "Ask the
  owner to upgrade", and no "Choose a plan" under a plan that allows nothing, neither in a refusal
  nor in the empty notes list;
- sign-up says nothing about the price of an account;
- the create page says nothing about a trial, and the invitation form does not ask for a paid plan
  when it offers viewers only;
- in account deletion, a group held by its plan is named without a link to its Billing tab;
- the new invitation page shows no per-member price. A group billed per member needs that
  confirmation, so in such a group the page says up front, with no price and no link, that new
  members add to the bill and cannot be invited in the app. The server still refuses a create
  without the confirmation; the refusal moves focus to that notice and marks no field. The owner
  invites on the website.

Without the marker the SPA is unchanged, and the admin panel is not in the app.

## Build for the simulator

```sh
deno task ios:build
```

It installs Capacitor's packages, copies the config and the fallback page into the native project
(`cap sync ios`) and builds the app for the iOS simulator, unsigned, then prints its path:
`apps/ios/ios/build/Build/Products/Debug-iphonesimulator/App.app`. Drag it onto a running simulator
to install it, or run it from Xcode (`open apps/ios/ios/App/App.xcodeproj`, then Run).

The task needs macOS with Xcode; the first build downloads Capacitor's Swift package. CI does not
build the iOS app: Woodpecker has no macOS runner.

## Make it the product's app

| What                                   | Where                                                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| The address it opens                   | `server.url` in `apps/ios/capacitor.config.json`: `https://` and the product's `DOMAIN`                                           |
| The domain its service worker runs on  | `WKAppBoundDomains` in `apps/ios/ios/App/App/Info.plist`: the host of `server.url`, and `localhost`                               |
| The bundle id, which Apple knows it by | `appId` in `capacitor.config.json` and `PRODUCT_BUNDLE_IDENTIFIER` (twice) in `apps/ios/ios/App/App.xcodeproj/project.pbxproj`    |
| The name under the icon                | `appName` in `capacitor.config.json` and `CFBundleDisplayName` in `Info.plist`                                                    |
| The version                            | `MARKETING_VERSION` (shown, such as `1.2`) and `CURRENT_PROJECT_VERSION` (the build, higher on every upload) in `project.pbxproj` |
| The icon                               | `apps/ios/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`, 1024×1024 px                                        |
| The splash screen                      | `apps/ios/ios/App/App/Assets.xcassets/Splash.imageset/`                                                                           |

Choose the bundle id once, in reverse-domain form (`com.example.app`): App Store Connect never lets
an app change it after the first upload. Capacitor writes `appId` and `appName` into the native
project only at `cap add`, so change the native files too, as the table says. Without the product's
host in `WKAppBoundDomains`, the app still opens but works only online.

**The icon.** One 1024×1024 PNG, with no transparency and square corners: iOS rounds them. Xcode
makes every smaller size from it.

## Publish on the App Store

Signing and uploading happen by hand in Xcode, so no certificate reaches CI or the repository.

1. Join the [Apple Developer Program](https://developer.apple.com/programs/). It costs $99 a year.
2. Run `deno task ios:build` once, so the native project has the current config, then open
   `apps/ios/ios/App/App.xcodeproj` in Xcode. Under the App target's Signing & Capabilities, choose
   your team and keep "Automatically manage signing" on: Xcode makes the certificate and the
   profile.
3. Raise `CURRENT_PROJECT_VERSION` (and `MARKETING_VERSION` for a new release), choose "Any iOS
   Device" as the destination, then Product → Archive.
4. In the Organizer that opens, choose Distribute App → App Store Connect → Upload.
5. In [App Store Connect](https://appstoreconnect.apple.com), create the app with the same bundle
   id. Test the build in TestFlight first: install it and sign in with a password or an email code.
6. Fill in the listing, the screenshots, the age rating, the App Privacy answers and the privacy
   policy's address (the website's `/privacy`), then submit the build for review.

Apple requires that an app which lets people create an account also lets them delete it from inside
the app. The SPA does: Profile has a "Delete account" section
(`libs/ui/profile/account-delete.tsx`), which deletes the account after a grace period of 7 days
(`ACCOUNT_DELETION_GRACE_DAYS` in `libs/domain/identity/auth.ts`). Name it in the review notes.

## Known gaps

- **Sign-in with Google, GitHub or a passkey does not work in the app.** Capacitor opens any other
  host in Safari, so the provider's page and the cookie it leads to end up there, not in the app.
  Google also refuses its sign-in inside an embedded webview. Passkeys are not turned on in the
  app's webview. The app supports sign-in with a password and with an email code.
- **Offline is what the SPA's service worker already keeps.** The first start needs the network;
  after that the app opens what the hosted SPA cached ([Offline in the SPA](offline.md)).
- **No push notifications.** The app shows the SPA's live updates while it is open.
- **No subscribing in the app.** People subscribe on the website
  ([The app sells nothing](#the-app-sells-nothing)),
  and an owner of a group billed per member invites there too.
- **Apple may refuse a wrapper.** App Review guideline 4.2, "Minimum Functionality", rejects apps
  that are little more than a website. If it refuses this one, the next step is to ship the SPA's
  files inside the app, which needs sign-in without cookies first
  ([#202](https://github.com/spy4x/seed/issues/202) holds the plan).

## Next

- [Start a product](start-a-product.md): everything else a product renames.
- [The Android app](android.md): the same wrapper for Google Play.
- [How to turn your web app into Android and iOS
  apps](https://seedsaas.com/blog/turn-web-app-into-android-and-ios-apps): why the apps open the
  hosted SPA, and what the stores may say.

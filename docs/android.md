# The Android app

This page shows how to build the Android app, make it the product's own and publish it on Google
Play.

The app (`apps/android`) is a [Capacitor](https://capacitorjs.com) 8 wrapper around the SPA. It
does not carry the SPA's files: it opens the hosted SPA by its address (`server.url` in
`apps/android/capacitor.config.json`), as a browser would. Sign-in keeps its first-party cookies,
so the API needs no change for the app, and every deploy of the SPA reaches the app at once,
without a store update. When the address cannot load, the app shows `apps/android/www/index.html`,
a page that offers to try again.

The native project in `apps/android/android` was made by `cap add android` and is committed, as
Capacitor recommends. Capacitor's packages are pinned in `apps/android/package.json`, with a
lockfile of their own, so they stay out of the root workspace.

## Build a test APK

```sh
deno task android:build
```

It installs Capacitor's packages, copies the config into the native project (`cap sync android`)
and builds a debug APK, then prints its path:
`apps/android/android/app/build/outputs/apk/debug/app-debug.apk`. A debug APK installs on any
phone with developer options on (`adb install -r <path>`), and never goes to the store.

The task needs JDK 21 and the Android SDK with platform 36 and build-tools 36.0.0, found through
`ANDROID_HOME`. Android Studio installs both. Without them, run the task in the image CI uses,
which has both; this line mounts your Deno into it and runs as you, so the files it writes stay
yours:

```sh
docker run --rm --security-opt label=disable --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/repo -w /repo -v "$(command -v deno)":/usr/local/bin/deno:ro \
  ghcr.io/cirruslabs/android-sdk:36@sha256:f9b3ea9ed2b5fc9522adae82c7b4622ab7aa54207ef532c8e615a347dca08f31 \
  deno task android:build
```

Run it from the repository's root, on Linux (the mounted Deno is a Linux binary).
`--security-opt label=disable` lets the container run the mounted Deno on a host with SELinux, such
as Fedora; elsewhere it changes nothing. The first build downloads Gradle and the libraries, about
two minutes.

CI builds the same APK in its `android` step ([CI setup](woodpecker-ci-setup.md)) every night, on
every release tag, and on a pull request that changes `apps/android`, `deno.jsonc` or
`.woodpecker/ci.yml`.
CI signs nothing and keeps no APK.

## Make it the product's app

| What                                    | Where                                                                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| The address it opens                    | `server.url` in `apps/android/capacitor.config.json`: `https://` and the product's `DOMAIN`                                              |
| The host of its sign-in link            | `android:host` of the `/app-sign-in` intent filter in `apps/android/android/app/src/main/AndroidManifest.xml`: the host of `server.url`  |
| The app id, which Play knows the app by | `appId` in `capacitor.config.json` and `applicationId` in `apps/android/android/app/build.gradle`                                        |
| The name under the icon                 | `appName` in `capacitor.config.json`, `app_name` and `title_activity_main` in `apps/android/android/app/src/main/res/values/strings.xml` |
| The version                             | `versionCode` and `versionName` in `app/build.gradle`; every upload needs a higher `versionCode`                                         |
| The icon                                | `apps/android/android/app/src/main/res/mipmap-*/` (below)                                                                                |
| The splash screen                       | `apps/android/android/app/src/main/res/drawable*/splash.png`                                                                             |

Choose the app id once, in reverse-domain form (`com.example.app`): Play never lets an app change
it after the first upload. The `namespace` in `build.gradle` and the Java package of
`MainActivity` may keep Seed's `com.seedsaas.app`; they are internal names, and keeping them lets
later syncs from Seed apply cleanly. Capacitor writes `appId` and `appName` into the native project
only at `cap add`, so change the native files too, as the table says.

**The icon.** Open `apps/android/android` in Android Studio, right-click `app/src/main/res`, and
choose New → Image Asset. Pick "Launcher Icons (Adaptive and Legacy)", the product's logo as the
foreground layer and its brand colour as the background, and keep the name `ic_launcher`. Android
Studio rewrites every `mipmap-*` folder and `values/ic_launcher_background.xml`.

## Publish on Google Play

CI builds only the debug APK. A release is signed and uploaded by hand, so the signing key never
reaches CI or the repository.

1. Create a [Google Play developer account](https://play.google.com/console/signup). It costs a
   one-time fee of $25.
2. Make an upload key, once, and keep it outside the repository, with a backup. Without it you
   cannot publish an update until Google resets it:

   ```sh
   keytool -genkeypair -v -keystore ~/keys/<product>-upload.jks -alias upload \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

3. Raise `versionCode` in `app/build.gradle`, then build the release bundle and sign it.
   `jarsigner` asks for the key's password, so it stays out of your shell history:

   ```sh
   deno task android:build  # syncs the config into the native project
   cd apps/android/android && ./gradlew bundleRelease --no-daemon
   jarsigner -keystore ~/keys/<product>-upload.jks \
     app/build/outputs/bundle/release/app-release.aab upload
   ```

4. In Play Console, create the app, fill in the store listing, the content rating, the data
   safety form and the privacy policy's address (the website's `/privacy`), and turn on Play App
   Signing: Google keeps the key the phones check, and your key only proves an upload is yours.
5. Upload `app-release.aab` to the internal testing track first, install it from there, and sign
   in. Play Console lists what a new account must do before production, such as a closed test.

## The app sells nothing

Google Play requires its own billing for a digital subscription bought in an app
([Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)). So
the Android app sells nothing: `android.appendUserAgent` in `capacitor.config.json` adds
`SeedApp-Android` to the webview's user agent, and the SPA (`apps/spa/src/native-app.ts`) hides
selling exactly as [the iOS app's section](ios.md#the-app-sells-nothing) lists. With the marker the
SPA also shows no install card and no "Add this device" for push. Keep the marker as it is: the SPA
looks for that string. `tests/native-apps.test.ts` checks the setting.

## Passkeys

The app turns passkeys on in its webview where the phone's WebView supports them (`MainActivity`).
A passkey made on the website then signs in inside the app, once the site names the app:

1. Set two variables in the env file (`infra/envs/.env.example` describes both):
   - `ANDROID_APP_ID`: the app id, such as `com.example.app`.
   - `ANDROID_CERT_FINGERPRINTS`: the SHA-256 fingerprints of every key that signs the app,
     comma-separated, as printed (`AB:CD:…`). Each key gives a different one. The app signing key
     and the upload key are on Play Console's app signing page, under App integrity.
     The debug key, for a test APK:

     ```sh
     keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey \
       -storepass android
     ```
2. Deploy. The API refuses to start when only one of the two is set or a value is malformed, and
   says which.
3. Open `https://<DOMAIN>/.well-known/assetlinks.json`: it lists the app id and the fingerprints.
   Without the two variables it answers 404.

The API then accepts a passkey from the app's origin (`android:apk-key-hash:` and the key's
fingerprint) next to the website's. A phone whose WebView lacks passkey support shows the same
error as a browser without passkeys; password and email code still work.

The same two variables also verify the app link `https://<DOMAIN>/app-sign-in`, which sign-in with
Google or GitHub started in the app ends on: `assetlinks.json` lets the app open the site's links
too (`delegate_permission/common.handle_all_urls`). The link carries a one-time code that the app
redeems at `POST /api/auth/app-sign-in` with its PKCE verifier, within 60 seconds, for the cookies
the sign-in set.

## Sign-in with Google or GitHub

Google refuses its sign-in inside an embedded webview, and a cookie set in the phone's browser
never reaches the app ([#1420](https://github.com/spy4x/seed/issues/1420)). So the app signs in
with a provider in three steps (`apps/spa/src/app-sign-in.ts`):

1. **A Custom Tab.** "Continue with Google" or "Continue with GitHub" opens the API's start route in
   a Chrome Custom Tab (`@capacitor/browser`), with the S256 challenge of a verifier the app keeps
   in its storage.
2. **The app link.** After the provider, the API sends the tab to `https://<DOMAIN>/app-sign-in`
   with a one-time code. Android hands that link to the app (`@capacitor/app` and the
   `intent-filter` on `MainActivity` in `AndroidManifest.xml`), which closes the tab.
3. **The exchange.** The app's `/app-sign-in` page posts the code and the verifier to
   `POST /api/auth/app-sign-in`, which sets the session's cookies in the app and names the page to
   open next: a second factor, the question before a new account, or the page the sign-in started
   on. A refused or expired code shows the API's sentence under the sign-in form.

Android hands the link to the app only when it verified the site, which needs the two `ANDROID_*`
variables from [Passkeys](#passkeys) with the fingerprint of the key that signed the installed
app. Without them the link stays in the Custom Tab, which shows the site's `/app-sign-in` page: it
asks the person to go back to the app, or to sign in in the browser instead. The app id and the
intent filter's host change with the product (the table in
[Make it the product's app](#make-it-the-products-app)).

## Known gaps

- **Google or GitHub on the profile does not work in the app.** Linking a provider, and every
  profile step that asks a person without a password to "Sign in with Google again" (or GitHub)
  first, open the provider in the phone's browser, which has no session of the app's. Sign-in with
  either works; use the website for these.
- **Offline is what the SPA's service worker already keeps.** The first start needs the network;
  after that the app opens what the hosted SPA cached ([Offline in the SPA](offline.md)).
- **No push notifications.** The app shows the SPA's live updates while it is open.
- **Play may refuse a wrapper.** Google Play rejects apps that only show a website. If it refuses
  this one, the next step is to ship the SPA's files inside the app, which needs sign-in without
  cookies first ([#202](https://github.com/spy4x/seed/issues/202) holds the plan).

## Next

- [Start a product](start-a-product.md): everything else a product renames.
- [CI setup](woodpecker-ci-setup.md): the `android` step among the others.
- [How to turn your web app into Android and iOS
  apps](https://seedsaas.com/blog/turn-web-app-into-android-and-ios-apps): why the apps open the
  hosted SPA, and what the stores may say.

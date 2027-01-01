---
slug: convertir-web-app-en-app-android-e-ios
language: es
translationOf: turn-web-app-into-android-and-ios-apps
title: "Cómo convertir tu aplicación web en una app para Android e iOS sin reescribirla"
seoTitle: "Convertir página web en app Android e iOS sin reescribirla"
description: "Convertir tu página web en app Android e iOS: un envoltorio de Capacitor abre tu web, y login, API y despliegues no cambian. Y una trampa de iOS."
tldr:
  - "Una aplicación web no necesita reescribirse para llegar a las tiendas. Un envoltorio de Capacitor que abre la app alojada es un archivo de configuración pequeño y una página de respaldo."
  - "Abrir la app alojada en vez de empaquetar sus archivos mantiene el inicio de sesión con cookies y la API sin cambios, y cada despliegue llega a la app al instante."
  - "En iOS, pon tu dominio en WKAppBoundDomains. Sin eso el service worker nunca arranca y la app no funciona sin conexión en absoluto."
  - "Habrá huecos. El login social, las passkeys y las notificaciones push no funcionan en el envoltorio, la app de iOS no vende nada, y las dos tiendas pueden rechazar una app que es casi solo una web."
topic: A fondo
intro: "Seed ya tiene app para Android y para iOS, y ninguna es una reescritura: las dos abren la aplicación web por su dirección dentro de un pequeño envoltorio de Capacitor. Aquí está el envoltorio entero, el ajuste de iOS que decide si funciona sin conexión y lo que todavía no funciona."
coverAlt: "Dos marcos de madera vacíos, uno alto y otro estrecho, sobre un saliente delante de un parterre, y a través del alto se ve una sola planta violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
---

Para convertir una página web o aplicación web en una app Android, y de paso en una de iOS, sin
reescribirla, envuélvela con [Capacitor](https://capacitorjs.com) y dale al envoltorio la dirección de tu app
alojada. La app pasa a ser una carcasa nativa alrededor del motor de navegador del propio teléfono,
que abre tu web igual que lo haría un navegador. El inicio de sesión, la API y los despliegues se
quedan exactamente como estaban. Así funcionan las apps de Seed: la de Android es un APK de
depuración de unos 4 MB, hecho con un archivo de configuración y una página de respaldo. Google
Play y la App Store pueden rechazar una app que es solo una web, y más abajo cuento qué hacer
entonces.

## ¿Hay que reescribir una aplicación web para tener una app móvil?

No, si ya funciona bien en el móvil. Alguien pide «una app en las tiendas» y la respuesta clásica
es reescribirlo todo en React Native o Flutter: una segunda base de código que tendrás que mantener
al día con la primera para siempre. La app web de Seed ya funciona en el móvil, ya
[funciona sin conexión](/blog/offline-first-preact-signals-local-database-sync) (artículo en
inglés) y ya recibe cambios en tiempo real. Reescribirla para tener un icono en una tienda me
parecía comprarme un segundo coche por el llavero.

Sí, es un webview, y de eso se trata: las apps de Seed son envoltorios. Capacitor genera un proyecto nativo de Android o iOS cuya
única pantalla es un webview: el motor de navegador del sistema sin barra de direcciones. Tú le
dices qué cargar, y Seed le dice que cargue la app de verdad.

Si solo quieres un icono en la pantalla de inicio, una aplicación web instalable ya te lo da, sin
tiendas de por medio. El envoltorio es para el día en que alguien necesita la app en Google Play o
en la App Store.

## ¿Qué lleva el envoltorio por dentro?

Casi nada. Esta es la configuración de Capacitor completa de la app de Android,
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

`server.url` es la dirección que abre la app. `webDir` es la carpeta de archivos que la app lleva
consigo, y tiene uno solo: `www/index.html`, la página que nombra `errorPath`. Cuando la dirección
no carga, la app muestra esa página. Dice «Cannot reach the app», te pide revisar la conexión y
tiene un botón Try again. No es mi mejor obra de diseño, pero nunca miente.

El resto es el proyecto nativo que generó `cap add android`, guardado en el repositorio como
recomienda Capacitor, y los paquetes de Capacitor fijados en la versión 8.6.3 en un `package.json`
propio de la app. `deno task android:build` lo convierte todo en un APK de depuración. En la imagen
de CI salió de 4.120.489 bytes ([#1162](https://github.com/spy4x/seed/pull/1162)), y CI lo vuelve
a construir en cada push a `main`.

La app de iOS en `apps/ios` ([#1188](https://github.com/spy4x/seed/pull/1188)) es el mismo
envoltorio, con la misma dirección, el mismo id y el mismo nombre, y un test vigila que las dos
configuraciones no se separen. Tiene dos ajustes más, y van en su propia sección.

## ¿Por qué abrir la app alojada en vez de empaquetar sus archivos?

Lo habitual en Capacitor es lo contrario: copiar la app web compilada en `webDir` y servirla desde
dentro de la app. Para Seed, abrir la web por su dirección gana en tres puntos.

**El inicio de sesión sigue funcionando.** Seed identifica a la gente con una cookie first-party.
Abierta por su dirección, la app vive en el mismo sitio que la API, así que la cookie es una cookie
normal. Servidas desde dentro de la app, las páginas vendrían de una dirección local, la API sería
otro sitio y habría que sustituir antes el login con cookies. Esa sustitución tiene su propia
incidencia, [#1163](https://github.com/spy4x/seed/issues/1163), y no es pequeña.

**La API no cambia.** Nada de un intercambio de tokens solo para las apps, ni de una segunda forma
de entrar que solo usan los móviles y que solo se rompe en los móviles.

**Cada despliegue llega a la app al instante.** Un arreglo en la app web aparece en la app la
próxima vez que carga, sin actualización en la tienda y sin cola de revisión por una errata.

Algo que conviene saber antes de copiar esto. La
[documentación de Capacitor](https://capacitorjs.com/docs/config) dice claramente que
`server.url` está pensado para servidores de live reload y no para producción. Lo leí y aun así lo
elegí, también para las versiones que van a las tiendas, porque es el único ajuste que deja que la
app siga siendo la web. El resto del precio viene más abajo: el primer arranque necesita
red, y a las tiendas les gustan las apps que son algo más que una web.

## ¿Por qué un envoltorio de iOS puede no funcionar sin conexión en absoluto?

En Android el webview ejecuta el service worker de la app web, así que tras el primer arranque la
app abre lo que la web guardó en caché
([`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)). En iOS
el webview de cualquier app es WKWebView, y WKWebView solo ejecuta service workers en un
[App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/). En cualquier otro dominio, el
registro falla así:

```
TypeError: Job rejected for non app-bound domain
```

Esa línea viene del [bug 227531 de WebKit](https://bugs.webkit.org/show_bug.cgi?id=227531). Sin
service worker no hay app en caché, así que una app web «offline-first» dentro de un envoltorio de
iOS sin más muestra «Cannot reach the app» en cuanto entras en un ascensor. Apple no tiene una
página que lo diga claramente: la prueba está en el blog de WebKit y en su gestor de bugs. Escribí
el envoltorio de iOS en una máquina Linux que ni siquiera puede compilar apps de iOS, así que me
encontré esta trampa en informes de bugs y no en un simulador. Más barato, aunque menos heroico.

La solución son dos ajustes. El primero va en
[`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist):

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

El segundo es la parte `ios` de
[`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json):

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

La lista lleva el dominio que abre la app y `localhost`, porque Capacitor sirve desde ahí la página
de respaldo y [su documentación](https://capacitorjs.com/docs/config) pide incluirlo. WebKit acepta
diez dominios como máximo. `limitsNavigationsToAppBoundDomains` activa la restricción.
`appendUserAgent` no tiene nada que ver con el modo sin conexión: le dice a la app web que se está
ejecutando dentro de la app de iOS, para que oculte todo lo que vende.

Cambia de dominio, olvida el plist, y la app seguirá abriéndose, pero en silencio solo funcionará
con conexión. Nadie reporta nunca ese bug, porque parece mala wifi. Por eso
`tests/native-apps.test.ts` falla cuando el dominio que abre la app no está en la lista. Los detalles
están en [`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md).

## ¿Aceptan Google Play y la App Store una web app dentro de un envoltorio?

Puede que no. La norma [4.2](https://developer.apple.com/app-store/review/guidelines/) de Apple
dice que una app debería tener funciones, contenido e interfaz que la eleven por encima de una «web
reempaquetada» («a repackaged website»). La
[política de Google Play](https://support.google.com/googleplay/android-developer/answer/9898783)
no admite «apps con funcionalidad y contenido limitados», y una app que solo muestra una web puede
caer ahí.

Si una tienda dice que no, la salida es meter los archivos de la app web dentro de la app en vez de
abrir la dirección. Para eso hace falta antes un login sin cookies, otra vez
[#1163](https://github.com/spy4x/seed/issues/1163).

Seed es una plantilla de inicio y no está en ninguna tienda, así que será el primer producto hecho
con ella el que descubra hacia dónde se inclinan los revisores.

## ¿Qué no funciona todavía?

Son los «Known gaps» de `docs/android.md` y `docs/ios.md` a día de hoy.

- **Entrar con Google, GitHub o una passkey.** Capacitor abre cualquier otro dominio en el
  navegador del teléfono, así que la página del proveedor, y la cookie a la que lleva, acaban allí
  y no en la app. Además, Google rechaza su inicio de sesión dentro de un webview embebido, y las
  passkeys no están activadas en el webview de la app. Entrar con contraseña o con un código por
  correo funciona.
- **El primer arranque necesita red.** Sin conexión tienes lo que ya guarda el service worker de la
  app web ([cómo funciona Seed sin conexión](/es/features/offline)), y nada más.
- **Sin notificaciones push.** Los cambios en tiempo real llegan mientras la app está abierta.
- **No se puede suscribir desde la app de iOS.** Las reglas de Apple sobre vender una suscripción
  digital fuera de su compra integrada dependen de la región y no paran de cambiar: en la tienda
  de Estados Unidos una app ya puede enlazar a un pago en la web, y en casi todas las demás no
  (App Review, normas
  [3.1.1 y 3.1.3](https://developer.apple.com/app-store/review/guidelines/)). Por eso la app de
  iOS de Seed no vende nada en ningún sitio: la gente se suscribe en la web y entra en la app con su
  cuenta. La app de Android sigue siendo la web, páginas de pago incluidas.

Cada producto
[empezado desde Seed](/blog/start-a-product-from-seed-and-keep-its-updates) (artículo en inglés)
recibe las dos apps, y la documentación dice qué renombrar antes de publicar.

## ¿Cómo lo pruebo en mi móvil?

La sección
[Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk) de
`docs/android.md` tiene el único comando, y una línea de Docker para una máquina sin el SDK de
Android. Instala el APK con `adb install -r`, ábrelo una vez, activa el modo avión y ábrelo otra
vez. Si ves la app, el service worker hizo su trabajo. Si ves «Cannot reach the app», acabas de
conocer el primer hueco de la lista, y en iOS ahora mismo irías a revisar una línea de un plist.

Cuando el APK pase la prueba del modo avión, las versiones firmadas para las tiendas están en
[Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play)
y [Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store).

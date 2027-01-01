---
slug: alternativas-a-nextjs-saas-starter
language: es
translationOf: nextjs-saas-starter-alternatives
title: "Alternativas a Next.js SaaS Starter: qué usar cuando se te queda corto"
seoTitle: "Alternativas a Next.js SaaS Starter, gratis y de pago"
description: "Next.js SaaS Starter es gratis y pequeño a propósito: sin restablecer contraseña ni correos de invitación. Qué usar cuando los necesitas, gratis y de pago."
tldr:
  - Next.js SaaS Starter es gratis con licencia MIT, con equipos sencillos y Stripe Checkout.
  - No envía correos, así que las invitaciones y el cambio de contraseña olvidada los haces tú.
  - Seed es gratis y trae las dos cosas, pero no es Next.js. Makerkit y Supastarter sí lo son, y se pagan.
  - Quédate con el starter si quieres un código pequeño del que aprender.
topic: Preguntas
intro: "Next.js SaaS Starter es una base limpia y pequeña, y su propio README la llama un recurso para aprender. Esto es lo que le falta y lo que yo elegiría cuando esas partes tienen que funcionar."
relatedFeature: sign-in
coverAlt: "Un pequeño armazón de madera alrededor de un solo brote, delante de un invernadero de cristal terminado y lleno de plantas violetas."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

La alternativa gratuita a Next.js SaaS Starter con las partes que faltan ya hechas es Seed, y no usa
Next.js. Si quieres quedarte ahí y tener más trabajo hecho, te toca elegir entre Makerkit y
Supastarter, y los dos se pagan.

Seed lo hago yo, así que toma mi consejo sabiéndolo. El propio README del starter manda a kits de
pago a quien necesita más, y Makerkit está en esa lista.

## ¿Qué trae Next.js SaaS Starter?

[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) vive en la organización de Next.js en
GitHub. Su README enumera:

- una landing y una página de precios que abre Stripe Checkout;
- acceso con correo y contraseña;
- un panel con equipos de propietarios y miembros;
- gestión de la suscripción en el Customer Portal de Stripe;
- un registro de actividad.

Está hecho con Next.js, Postgres con Drizzle y shadcn/ui. Se lee entero en una tarde, y para eso
está.

## ¿Qué le falta?

Los correos, sobre todo. Invitas a un compañero, la invitación se guarda y no sale nada. El código
lo reconoce:
[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454).
Tampoco se puede restablecer la contraseña, así que quien la olvide tendrá que escribirte.

El acceso se queda en correo y contraseña. Google, las passkeys y el segundo factor los añades tú.

El cobro es una suscripción por equipo, y
[Checkout empieza con cantidad uno](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts).
Entra el décimo miembro y la factura sigue igual hasta que alguien cambie el número en el Customer
Portal.

Además lleva un año parado. El último commit, de diciembre de 2025, fue un arreglo de seguridad que
lo pasó a `15.6.0-canary.59`, una versión preliminar de Next.js. Actualízala antes de construir
encima.

Para un recurso de aprendizaje todo esto está bien. Antes de cobrarle a un equipo, te toca escribir
lo que falta.

## Las alternativas, lado a lado

| Función              | Next.js SaaS Starter   | Seed                          | Open SaaS                    | Makerkit                                       | Supastarter                                                  |
| -------------------- | ---------------------- | ----------------------------- | ---------------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| Precio               | Gratis                 | Gratis                        | Gratis                       | $349 o $649, pago único                        | $349, $799 o $1.499, pago único                              |
| Licencia             | MIT                    | MIT                           | MIT                          | De pago; el kit Lite es MIT                    | De pago                                                      |
| Stack                | Next.js, Drizzle       | Hono, Preact; Postgres        | Wasp (React, Node.js)        | Next.js, React Router o TanStack Start         | Next.js o TanStack Start                                     |
| Equipos y roles      | Propietario y miembro  | De lector a propietario       | No                           | Sí, con invitaciones                           | Sí, con invitaciones                                         |
| Correo de invitación | No se envía            | Sí                            | Sin equipos                  | Sí                                             | [Sí](https://supastarter.dev/best-shipfast-alternative-2026) |
| Cobros               | Stripe, uno por equipo | Stripe, por miembro           | Stripe, Polar, Lemon Squeezy | Stripe o Polar; fijo, por puesto o por consumo | Stripe, Polar, Creem, Dodo Payments; por puesto              |
| Hosting              | Vercel                 | Docker Compose en tu servidor | Fly.io o Railway             | Recomienda Vercel; Cloudflare, Docker, VPS     | Vercel, Docker, Coolify y otros                              |

Lemon Squeezy ya no admite registros nuevos y
[cierra el 31 de marzo de 2027](https://www.lemonsqueezy.com/).

Los datos salen de los repositorios de
[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) y
[Open SaaS](https://github.com/wasp-lang/open-saas), de los
[precios de Makerkit](https://makerkit.dev/pricing) y su
[documentación de correo](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration),
de [Supastarter](https://supastarter.dev/) y su
[documentación de pagos](https://supastarter.dev/docs/nextjs/payments/overview), y del
[README de Seed](https://github.com/spy4x/seed). Los leí el 28 de diciembre de 2026 y los precios
son los de lista. ¿Algo desactualizado? [Abre un issue](https://github.com/spy4x/seed/issues) y lo
corrijo.

La [tabla comparativa completa](/es/compare) tiene más plantillas, función por función.

## ¿Qué alternativa elijo?

Si te quedas en Next.js, paga Makerkit o Supastarter. Yo cogería Makerkit para un producto sobre
Supabase, y Supastarter si quieres elegir entre varios proveedores de pago. El kit gratis de
Makerkit, Lite, no tiene equipos ni cobros: cambiarías un hueco por otro más grande.

Si lo quieres gratis, coge Seed. Cada cuenta trae un grupo, las invitaciones salen por correo y
Stripe cobra por miembro, así que el décimo sí aparece en la factura. En el plan gratuito una
invitación solo añade lectores; los demás roles llegan con el plan de pago.

El [acceso](/es/features/sign-in) también está hecho, con passkeys, Google, GitHub y una app
autenticadora además de la contraseña. Hay una app de administración, y la principal sigue
funcionando sin conexión.

A cambio renuncias a Next.js. Seed es Hono y Preact, y mi entusiasmo no va a cambiar eso.

Si cada cliente usa la aplicación por su cuenta y quieres que un framework se encargue de la
configuración, mira Open SaaS. No tiene equipos. También lo comparé con
[sus alternativas](/es/blog/alternativas-a-open-saas).

## ¿Cuánto cuesta el hosting: Vercel o un servidor?

El README del starter despliega en Vercel y acepta cualquier URL de Postgres. Seed corre en un
servidor que alquilas. Aquí está ese servidor junto a Vercel Pro con Supabase Pro. Elige un tamaño y
tu equipo:

<HostingCost server="cx23" developers={1} />

Con un desarrollador, Seed en el servidor más pequeño cuesta 12,48 € al mes, frente a los 45 dólares
del par gestionado. Los precios del servidor son los de Hetzner del 3 de noviembre de 2026.

Con el par gestionado, los servidores son problema de otros y Supabase Pro copia la base de datos
cada día. En tu servidor, las dos cosas te tocan a ti. Lo que supone, con la fuente de cada precio,
está en [desplegar un SaaS en un servidor de Hetzner](/blog/deploy-saas-to-one-hetzner-server) (en
inglés).

## ¿Cuándo sigue siendo mejor Next.js SaaS Starter?

- Quieres aprender App Router y Server Actions con un código que se lee entero.
- Vas a escribir el acceso y los cobros a tu manera y quieres borrar poco antes.
- Tu equipo sabe Next.js y React, y despliegas en Vercel.

Seed tiene sus propios riesgos. Es joven y lo mantengo yo solo. La API, el worker y el sitio web
también corren en Node o Bun con
[una línea en el archivo env](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime), pero
las herramientas necesitan Deno.

## ¿Cómo pruebo Seed antes de decidir?

Abre la [demo en vivo](https://app.seedsaas.com): con un clic tienes una cuenta de invitado con
grupos de ejemplo donde ya hay gente. Mira los miembros y sus roles, y luego abre los cobros. Para
invitar a alguien hace falta una cuenta con correo; como invitado no se puede.

Si encaja, clona [el repositorio](https://github.com/spy4x/seed). Para ver más opciones están las
[alternativas a ShipFast](/es/blog/alternativas-a-shipfast).

¿Sigues dudando? Arranca el starter de Next.js, invita al equipo a tu segunda dirección de
correo y espera el mensaje.

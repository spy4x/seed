---
slug: comparativa-shipfast-supastarter-makerkit
language: es
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs Supastarter vs MakerKit: comparativa y una alternativa gratis"
seoTitle: "ShipFast vs Supastarter vs MakerKit: precios, licencias y stack"
description: "ShipFast, Supastarter y MakerKit comparados: precio, licencia, stack, cobros, equipos y hosting, con fuentes. Cuándo gana cada uno, y una opción gratis."
tldr:
  - ShipFast cuesta de 199 a 299 dólares en un solo pago y encaja con un producto en Next.js que pagan personas sueltas.
  - Supastarter (de 249 a 1499 dólares) y MakerKit (349 o 649) están hechos para equipos, con organizaciones, roles y cobro por puesto.
  - Los tres son de pago y de código cerrado. Seed es gratis y MIT, con equipos y cobro por miembro con Stripe, en tu propio servidor.
  - El 18 de diciembre de 2026, dos de los tres estaban rebajados, así que mira el precio el día que compres.
topic: Preguntas
intro: "Tres boilerplates SaaS de pago y una pregunta: ¿cuál vale lo que cuesta? Puse ShipFast, Supastarter y MakerKit en una sola tabla, con fuente y fecha para cada dato, y añadí el gratuito que hago yo."
coverAlt: "Tres cajas de herramientas cerradas de distintos tamaños en un estante de madera, cada una con una etiqueta de precio en blanco, junto a un sobre de semillas violeta abierto y un brote violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

En la comparativa ShipFast vs Supastarter vs MakerKit, la pregunta que decide es quién paga tu
producto. Si pagan personas sueltas, ShipFast: un boilerplate de Next.js de 199 a 299 dólares, en
un solo pago, sin equipos. Si pagan empresas, necesitas organizaciones, roles y cobro por puesto,
y eso lo traen Supastarter (de 249 a 1499 dólares) y MakerKit (349 o 649 a precio de lista). Los
tres son de pago y cerrados: lo que compras es acceso a un repositorio privado de GitHub. Si
buscas una alternativa gratis con equipos y cobros, está Seed, un starter con licencia MIT sobre
Hono, Preact y Postgres.

Seed lo hago yo, así que es normal que barra para casa. Para compensarlo, cada dato de los otros
tres enlaza a la página del propio vendedor, y cada uno tiene su apartado sobre cuándo te conviene
más que el mío. Revisé todas las páginas el 18 de diciembre de 2026. Si algo ha cambiado,
[abre un issue](https://github.com/spy4x/seed/issues) y lo corrijo.

## ShipFast, Supastarter, MakerKit y Seed en una tabla

| Característica   | [ShipFast](https://shipfa.st/)               | [Supastarter](https://supastarter.dev/pricing)              | [MakerKit](https://makerkit.dev/pricing)                            | [Seed](https://github.com/spy4x/seed)                                   |
| ---------------- | -------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Precio           | 199, 249 o 299 dólares, pago único           | 249 (oferta), 799 o 1499 dólares, pago único                | 349 o 649 dólares, pago único (mostrados a 226,85 o 421,85)         | Gratis                                                                  |
| Licencia         | De pago; sin revender ni redistribuir el kit | De pago; sin redistribuir; un repo público necesita permiso | De pago; sin publicar como código abierto; una licencia por cliente | MIT                                                                     |
| Framework        | Next.js                                      | Next.js o TanStack Start, se venden por separado            | Next.js 16, TanStack Start o React Router 8                         | API en Hono, apps en Preact; Deno, Node.js o Bun                        |
| Base de datos    | MongoDB o Supabase                           | PostgreSQL con Prisma o Drizzle                             | Supabase, o cualquier Postgres con Drizzle o Prisma                 | Postgres                                                                |
| Inicio de sesión | Google y enlaces mágicos                     | Contraseña, passkeys, enlaces mágicos, OAuth, 2FA           | Contraseña, enlaces mágicos, passkeys, OAuth, MFA                   | Contraseña, passkeys, Google, GitHub, códigos por email, segundo factor |
| Cobros           | Stripe o Lemon Squeezy                       | Stripe, Polar, Creem o Dodo Payments                        | Stripe, Lemon Squeezy o Paddle; fijo, por puesto o por consumo      | Stripe, por miembro                                                     |
| Equipos y roles  | No aparece                                   | Organizaciones, roles, cobro por puesto                     | Equipos, roles, invitaciones                                        | Grupos, roles, invitaciones                                             |
| Idiomas (i18n)   | No aparece                                   | Sí                                                          | Sí                                                                  | Nueve, árabe de derecha a izquierda                                     |
| Hosting          | Vercel como opción gratuita                  | Vercel y serverless, o Docker                               | Vercel, Cloudflare, Docker, un VPS o Railway, según el kit          | Un servidor Linux, Docker Compose                                       |
| Código fuente    | Repositorio privado                          | Repositorio privado                                         | Repositorio privado; el kit gratuito Lite es público                | Repositorio público                                                     |
| Estrellas GitHub | Repositorio privado                          | Repositorio privado                                         | Repositorio privado (Lite: 469)                                     | 33                                                                      |

Lemon Squeezy ya no admite registros nuevos y
[cierra el 31 de marzo de 2027](https://www.lemonsqueezy.com/).

Revisado el 18 de diciembre de 2026. «No aparece» quiere decir que el vendedor no lo menciona en
sus páginas, no que sea imposible añadirlo. Las filas de licencia resumen la
[licencia de ShipFast](https://shipfa.st/license), la
[licencia de Supastarter](https://supastarter.dev/legal/license) y las
[preguntas frecuentes de precios de MakerKit](https://makerkit.dev/pricing). Los cobros de
MakerKit salen de su
[documentación de facturación](https://makerkit.dev/docs/next-supabase-turbo/billing/overview); su
portada muestra además Polar. Las estrellas vienen de la API de GitHub:
[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) y
[Seed](https://github.com/spy4x/seed).

## ¿Cuánto cuesta cada uno de verdad?

Los tres cambian de precio a menudo, y dos estaban rebajados el día que miré:

- **ShipFast**: Starter a 199 dólares, All-in a 249, y 299 si añades el curso CodeFast de Marc
  Lou. Cada precio aparece junto a uno tachado (299, 349 y 648). Pagas una vez y lo usas en todos
  los proyectos que quieras.
- **Supastarter**: Solo, para un desarrollador, cuesta 249 dólares en vez de 349 hasta el 31 de
  diciembre de 2026. Startup son 799 para un equipo de hasta cinco, y Agency 1499 para hasta diez,
  con marca blanca y proyectos para clientes. Pago único, acceso de por vida.
- **MakerKit**: la tarifa oficial es 349 dólares por Pro (un desarrollador) y 649 por Teams (hasta
  cinco), pero el 18 de diciembre la página enseñaba 226,85 y 421,85, sin explicar el motivo ni
  hasta cuándo dura. El kit para Cloudflare va aparte y se lanza a 199 y 399. Sin suscripción y
  sin pagar por cada app.

Lo más barato para empezar es ShipFast Starter; lo más caro, Supastarter Agency. Entre uno y otro
hay 1300 dólares, que es justo lo que separa un proyecto de fin de semana de una agencia con diez
desarrolladores.

## ¿Qué puedes hacer con cada licencia?

Con ninguno de los tres puedes publicar tu proyecto como código abierto sin pedir permiso.
ShipFast prohíbe revender o redistribuir el boilerplate como producto independiente. Supastarter
te deja vender todos los productos finales que quieras, pero un repositorio público necesita el
visto bueno del autor. MakerKit es el más estricto: el código de sus kits de pago no se puede
publicar, si eres freelance cada cliente necesita su propia licencia, y el código fuente no tiene
devolución.

Seed es MIT. Lo vendes, lo forkeas, lo publicas o se lo das a un cliente, y no hay más que contar.

## ¿Cuál elegir?

Te doy mi opinión, sabiendo que uno de los cuatro es mío:

- Vendes a personas, trabajas con Next.js y quieres lanzar el lunes: **ShipFast**. Es el más
  barato y el más sencillo, y no presume de lo que no es.
- Haces productos para clientes, o cobras con Creem o Dodo Payments: **Supastarter**.
- Vendes a empresas y usas Supabase, o quieres poder elegir framework: **MakerKit**.
- Vendes a empresas y no quieres pagar licencia ni depender de código cerrado, y prefieres una
  factura de hosting fija: **Seed**.

Si te interesa un kit en concreto, tengo una comparativa de cada uno con sus alternativas:
[alternativas a ShipFast](/es/blog/alternativas-a-shipfast),
[alternativas a Supastarter](/es/blog/alternativas-a-supastarter) y
[alternativas a MakerKit](/es/blog/alternativas-a-makerkit). Y Seed frente a cada uno, función a
función: [ShipFast](/es/compare/shipfast), [Supastarter](/es/compare/supastarter),
[MakerKit](/es/compare/makerkit).

## ¿Cuándo te conviene más un kit de pago?

**ShipFast**, si quieres Next.js con todo su ecosistema, tener la landing, los cobros y el blog
listos en pocos días y mucha gente a la que preguntar: su página habla de 8456 makers y un Discord
de más de 5000. Además, es el único de los cuatro que funciona con MongoDB.

**Supastarter**, si cobras con Creem o Dodo Payments. Acepta los dos, además de Stripe y Polar;
Seed solo cobra con Stripe, y la
[documentación de MakerKit](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) nombra
Stripe, Lemon Squeezy y Paddle. También encaja con una agencia, porque la licencia Agency cubre
proyectos de clientes y marca blanca para hasta diez desarrolladores. Y se despliega en Vercel o
serverless, algo que Seed no hace.

**MakerKit**, si quieres Supabase con los permisos comprobados tanto en la app como en las
políticas de la base de datos, o necesitas cobro por consumo, que Seed no tiene. Es también el que
más frameworks ofrece (Next.js, TanStack Start, React Router), tiene un kit para Cloudflare con app
móvil en Expo, y trae reglas, skills y un servidor MCP para agentes de código.

## ¿Qué le falta a Seed?

Seed es gratis, pero nadie regala nada sin letra pequeña. Esta es la mía:

- Es joven y lo desarrolla sobre todo una persona, que soy yo. 33 estrellas en GitHub son pocas al
  lado de los miles de clientes de ShipFast.
- Solo cobra con Stripe. Nada de Polar o Paddle, ni planes por consumo.
- Necesitas un servidor propio. No vale Vercel ni funciones serverless.
- Es Hono y Preact, no Next.js. Si tu equipo vive en Next.js, cualquier otra columna de la tabla
  le resultará más familiar.

A cambio tienes grupos con roles, cobro por miembro, passkeys y segundo factor, nueve idiomas, un
panel de administración y una app que funciona sin conexión. Todo MIT, en un servidor con un
precio fijo al mes. Para saber si te sirve, lo más rápido es probarlo:
[la demo en app.seedsaas.com](https://app.seedsaas.com) es la misma app que tendrás el primer día,
con usuarios de mentira.

Eso sí, ninguno de los cuatro te va a traer clientes. Lo busqué dos veces en todas las páginas y
no viene en ningún plan.

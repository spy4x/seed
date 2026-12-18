---
slug: comparativa-shipfast-supastarter-makerkit
language: es
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs Supastarter vs MakerKit: comparativa y una alternativa gratis"
seoTitle: "ShipFast vs Supastarter vs MakerKit: precios, licencias y stack"
description: "ShipFast, Supastarter y MakerKit frente a frente: precio, licencia, stack, login, cobros, equipos y hosting, cada dato con su fuente. Cuándo gana cada uno, y una opción gratis."
tldr:
  - ShipFast cuesta de 199 a 299 dólares en un solo pago y encaja con un producto en Next.js que pagan personas sueltas.
  - Supastarter (de 249 a 1499 dólares) y MakerKit (349 o 649) están hechos para equipos, con organizaciones, roles y cobro por puesto.
  - Los tres son de pago y de código cerrado. Seed es gratis y MIT, con equipos y cobro por miembro con Stripe, en tu propio servidor.
  - El 19 de diciembre de 2026, dos de los tres tenían descuento, así que mira el precio el día que compres.
topic: Preguntas
intro: "Tres boilerplates SaaS de pago y una pregunta: ¿cuál vale lo que cuesta? Puse ShipFast, Supastarter y MakerKit en una sola tabla, con fuente y fecha para cada dato, y añadí el gratuito que hago yo."
coverAlt: "Tres cajas de herramientas cerradas de distintos tamaños en un estante de madera, cada una con una etiqueta de precio en blanco, junto a un sobre de semillas violeta abierto y un brote violeta."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Elegir entre ShipFast, Supastarter y MakerKit depende de quién te paga. ShipFast (de 199 a 299
dólares, pago único) es un boilerplate de Next.js para productos que pagan personas sueltas, y no
menciona equipos. Supastarter (de 249 a 1499 dólares, pago único) y MakerKit (349 o 649 dólares,
pago único, a precio de lista) están pensados para vender a equipos, con organizaciones, roles y
cobro por puesto. Los tres son de pago y cerrados: recibes acceso a un repositorio privado de
GitHub. La alternativa gratuita con equipos y cobros es Seed, un starter con licencia MIT sobre
Hono, Preact y Postgres.

Seed lo hago yo, así que no soy neutral. Por eso cada dato sobre los tres kits enlaza a la página
del propio vendedor, y cada uno tiene su apartado sobre cuándo es mejor opción. Leí todas las
páginas el 19 de diciembre de 2026. ¿Algo ha cambiado?
[Abre un issue](https://github.com/spy4x/seed/issues) y lo corrijo.

## ShipFast, Supastarter, MakerKit y Seed, lado a lado

|                  | [ShipFast](https://shipfa.st/)               | [Supastarter](https://supastarter.dev/pricing)              | [MakerKit](https://makerkit.dev/pricing)                            | [Seed](https://github.com/spy4x/seed)                                   |
| ---------------- | -------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Precio           | 199, 249 o 299 dólares, pago único           | 249 (oferta), 799 o 1499 dólares, pago único                | 349 o 649 dólares, pago único (mostrados a 226,85 o 421,85)         | Gratis                                                                  |
| Licencia         | De pago; sin revender ni redistribuir el kit | De pago; sin redistribuir; un repo público necesita permiso | De pago; sin publicar como código abierto; una licencia por cliente | MIT                                                                     |
| Framework        | Next.js                                      | Next.js o TanStack Start, se venden por separado            | Next.js 16, TanStack Start o React Router 8                         | API en Hono, apps en Preact; Deno, Node.js o Bun                        |
| Base de datos    | MongoDB o Supabase                           | PostgreSQL con Prisma o Drizzle                             | Supabase, o cualquier Postgres con Drizzle o Prisma                 | Postgres                                                                |
| Inicio de sesión | Google y enlaces mágicos                     | Contraseña, passkeys, enlaces mágicos, OAuth, 2FA           | Contraseña, enlaces mágicos, passkeys, OAuth, MFA                   | Contraseña, passkeys, Google, GitHub, códigos por email, segundo factor |
| Cobros           | Stripe o Lemon Squeezy                       | Stripe, Polar, Creem o Dodo Payments                        | Stripe (fijo, por puesto o por consumo); nombra Polar               | Stripe, por miembro                                                     |
| Equipos y roles  | No aparece                                   | Organizaciones, roles, cobro por puesto                     | Equipos, roles, invitaciones                                        | Grupos, roles, invitaciones                                             |
| Idiomas (i18n)   | No aparece                                   | Sí                                                          | Sí                                                                  | Nueve, árabe de derecha a izquierda                                     |
| Hosting          | Vercel como opción gratuita                  | Vercel y serverless, o Docker                               | Vercel, Cloudflare, Docker, un VPS o Railway, según el kit          | Un servidor Linux, Docker Compose                                       |
| Código fuente    | Repositorio privado                          | Repositorio privado                                         | Repositorio privado; el kit gratuito Lite es público                | Repositorio público                                                     |
| Estrellas GitHub | Repositorio privado                          | Repositorio privado                                         | Repositorio privado (Lite: 469)                                     | 33                                                                      |

Revisado el 19 de diciembre de 2026. "No aparece" significa que las páginas del vendedor no lo
mencionan, no que no se pueda añadir. La fila de licencias resume la
[licencia de ShipFast](https://shipfa.st/license), la
[licencia de Supastarter](https://supastarter.dev/legal/license) y las
[preguntas frecuentes de precios de MakerKit](https://makerkit.dev/pricing). Las estrellas salen
de la API de GitHub: [MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) y
[Seed](https://github.com/spy4x/seed).

## ¿Cuánto cuesta cada uno, exactamente?

Los precios de las tres páginas se mueven, y dos estaban de oferta el día que los revisé:

- **ShipFast**: Starter a 199 dólares, All-in a 249 y 299 con el curso CodeFast de Marc Lou,
  cada uno junto a un precio tachado (299, 349, 648). Pagas una vez y haces proyectos ilimitados.
- **Supastarter**: Solo cuesta 249 dólares en lugar de 349 hasta el 31 de diciembre de 2026,
  para un desarrollador. Startup cuesta 799 para hasta cinco, y Agency 1499 para hasta diez, con
  marca blanca y proyectos de clientes. Pago único y actualizaciones de por vida.
- **MakerKit**: Pro (un desarrollador) tiene un precio de lista de 349 dólares y Teams (hasta
  cinco) de 649, pero el 19 de diciembre la página mostraba 226,85 y 421,85, sin decir por qué
  ni hasta cuándo. Un kit aparte para Cloudflare sale a 199 y 399. Sin suscripción y sin pagar
  por cada app.

La entrada más barata es ShipFast Starter y la más cara Supastarter Agency. Entre ambas hay 1300
dólares: mucho café, o un logo con mucha confianza en sí mismo.

## ¿Qué te permite cada licencia?

Ninguno de los tres te deja publicar lo que construyas como código abierto sin preguntar. La
licencia de ShipFast prohíbe revender o redistribuir el boilerplate como producto independiente.
Supastarter te deja vender todos los productos finales que quieras, pero un repositorio público
necesita el permiso del autor. MakerKit es el más estricto: sus kits de pago usan una licencia
comercial que no permite publicar el código, un freelance necesita una licencia por cliente, y no
hay reembolsos por compras de código fuente.

Seed es MIT: véndelo, haz un fork, ábrelo, dáselo a un cliente. Ese es todo el apartado de
licencia, que es lo bonito del MIT.

## ¿Cuál elegir?

Mi veredicto, tan justo como puede ser el de alguien con caballo propio en la carrera:

- Vendes a personas, usas Next.js y quieres lanzar este fin de semana: **ShipFast**. Es el más
  barato y el más pequeño, y no finge ser más.
- Vendes a empresas y quieres el mayor número de pasarelas de pago: **Supastarter**.
- Vendes a empresas con Supabase, o quieres la mayor elección de frameworks: **MakerKit**.
- Vendes a empresas y no quieres pagar licencia, ni código cerrado, y quieres una factura de
  hosting fija: **Seed**.

Si quieres una lista más larga para un kit concreto, comparé cada uno con sus alternativas:
[alternativas a ShipFast](/es/blog/alternativas-a-shipfast),
[alternativas a Supastarter](/es/blog/alternativas-a-supastarter) y
[alternativas a MakerKit](/es/blog/alternativas-a-makerkit). Y Seed frente a cada uno, función
por función: [ShipFast](/es/compare/shipfast), [Supastarter](/es/compare/supastarter),
[MakerKit](/es/compare/makerkit).

## ¿Cuándo es mejor cada kit de pago?

**ShipFast** gana si quieres Next.js y su ecosistema, tener rápido una landing, cobros y un blog,
y una comunidad grande a la que preguntar: la página cuenta 8456 makers y un Discord de más de
5000. También gana si necesitas Lemon Squeezy o MongoDB.

**Supastarter** gana si tu pasarela no es Stripe: acepta también Polar, Creem y Dodo Payments,
mientras que Seed solo usa Stripe y la página de MakerKit nombra Stripe y Polar. Gana para una
agencia, porque la licencia Agency cubre proyectos de clientes y marca blanca para hasta diez
desarrolladores. Y se despliega en Vercel o serverless, cosa que Seed no hace.

**MakerKit** gana si quieres Supabase, con los permisos aplicados tanto en la app como en las
políticas de la base de datos, o cobro por consumo, que Seed no tiene. Además ofrece la mayor
elección de frameworks (Next.js, TanStack Start, React Router), un kit para Cloudflare con app
móvil en Expo, y reglas, skills y un servidor MCP para agentes de código.

## ¿En qué se queda corto Seed?

Seed es gratis, pero no viene sin concesiones:

- Es joven y lo construye sobre todo una persona: yo. 33 estrellas es poca gente al lado de los
  miles de compradores de ShipFast.
- Solo cobra con Stripe. Ni Lemon Squeezy, ni Polar, ni Paddle, y sin planes por consumo.
- Necesita un servidor que controles. Ni Vercel ni funciones serverless.
- Es Hono y Preact, no Next.js. Si tu equipo vive en Next.js, cualquier otra columna de la tabla
  le queda más cerca.

A cambio tienes grupos con roles, cobro por miembro, passkeys y segundo factor, nueve idiomas, un
panel de administración y una app que funciona sin conexión, todo MIT, en un servidor con un
precio fijo al mes. La forma más rápida de juzgarlo es usarlo:
[la demo en app.seedsaas.com](https://app.seedsaas.com) es la app que tienes el primer día, con
personas inventadas dentro.

Ninguno de los cuatro te va a conseguir clientes. Revisé todas las páginas dos veces y eso no
viene incluido.

---
slug: alternativas-a-supastarter
language: es
translationOf: supastarter-alternatives
title: "Alternativas a Supastarter: boilerplates SaaS gratis y de pago para equipos"
seoTitle: "Alternativas a Supastarter: boilerplates SaaS para equipos"
description: "Supastarter cuesta de 349 a 1499 dólares en un pago. Alternativas gratis y de pago con equipos y cobro por asiento, con fuentes, y cobros en Latinoamérica."
tldr:
  - Supastarter es un kit de pago para Next.js, Nuxt o TanStack Start, por 349, 799 o 1499 dólares en un solo pago.
  - Seed es una alternativa gratis con licencia MIT, con grupos, roles y cobro por miembro con Stripe.
  - El rival de pago más cercano es Makerkit; el gratuito más pequeño, el Next.js SaaS Starter.
  - Quédate con Supastarter si quieres Vue, otro proveedor de pagos además de Stripe o ejemplos de IA.
topic: Preguntas
intro: "Supastarter es uno de los kits SaaS de pago más completos, con organizaciones, cobro por asiento y cuatro proveedores de pago. También cuesta de 349 a 1499 dólares. Lo comparé con las alternativas gratis y de pago que también manejan equipos, con una fuente para cada dato."
relatedFeature: groups
coverAlt: "Un largo bote de remo violeta con muchos remos y asientos vacíos, amarrado a un muelle donde está atracado un yate gris con una etiqueta de precio en blanco."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

Si cobras a cada empresa según el tamaño de su equipo, probaría Seed como alternativa gratuita a
Supastarter. Incluye grupos, roles y cobro por miembro con Stripe. Makerkit es la opción de pago más
parecida.

Imagina que desarrollas la aplicación por tu cuenta y se la vendes a una agencia. Necesitas una
licencia para un desarrollador. Cuando la agencia incorpora a otra diseñadora, lo que cambia es la
suscripción de la agencia.

Yo desarrollo Seed. Los precios, incluidos los del resumen, y las estrellas de GitHub son los que vi
el 4 de noviembre de 2026. Si algo ha cambiado,
[avísame en GitHub](https://github.com/spy4x/seed/issues) y lo corrijo.

## ¿Qué licencia necesito?

[Supastarter](https://supastarter.dev/) ofrecía estos precios el 4 de noviembre de 2026. El pago era
único e incluía actualizaciones de por vida.

| Licencia | USD  | Desarrolladores | Proyectos ilimitados | Extras                                         |
| -------- | ---- | --------------- | -------------------- | ---------------------------------------------- |
| Solo     | 349  | 1               | Personales           | Uso comercial                                  |
| Startup  | 799  | Hasta 5         | Del equipo           | Consulta de 60 minutos y prioridad por correo  |
| Agency   | 1499 | Hasta 10        | De clientes          | Marca blanca y Discord privado con el fundador |

La [licencia](https://supastarter.dev/legal/license) te deja crear y vender todos los productos que
quieras, para ti o para clientes. No puedes redistribuir el código ni compartir la licencia, y un
repositorio público necesita el permiso del autor. No encontré una política de reembolsos en las
páginas que leí: pregunta antes de comprar.

## ¿Qué pasa al incorporar a la diseñadora?

La agencia puede invitarla a su organización en Supastarter, darle un rol y pagar por plaza.
Admite cuatro proveedores de pago: Stripe, Polar, Creem y Dodo Payments.

Better Auth gestiona el acceso con contraseña, clave de acceso, enlace por correo u OAuth y permite
añadir un segundo factor. El superadministrador puede entrar como otro usuario.

Incluye traducciones, blog y documentación en MDX y un ejemplo de chatbot con IA. Para las tareas en
segundo plano tienes trigger.dev o QStash, para los archivos S3 y para los errores Sentry.

Prisma o Drizzle usan PostgreSQL por defecto. Las
[guías de despliegue](https://supastarter.dev/docs/nextjs) cubren Vercel, Render, Fly.io, Netlify,
Docker, Coolify y Railway.

## ¿Qué plantillas cobran por miembro?

Estos eran los precios y las funciones el 4 de noviembre de 2026. «No figura» indica que la página
no mencionaba la función. Puedes añadirla tú.

| Boilerplate                                                    | Precio                                   | Licencia                    | Stack                                    | Equipos y roles       | Hosting                                    |
| -------------------------------------------------------------- | ---------------------------------------- | --------------------------- | ---------------------------------------- | --------------------- | ------------------------------------------ |
| [Supastarter](https://supastarter.dev/)                        | 349, 799 o 1499 USD                      | De pago, sin redistribución | Next.js, Nuxt o TanStack Start; Postgres | Sí, cobro por asiento | Vercel, Docker, Coolify y otros            |
| [Seed](https://github.com/spy4x/seed)                          | Gratis                                   | MIT                         | Hono, Preact; Postgres                   | Sí, por miembro       | Tu propio servidor, Docker Compose         |
| [Makerkit](https://makerkit.dev/pricing)                       | 299 o 599 USD (precio de lista 349, 649) | De pago; kit Lite con MIT   | Next.js, React Router o TanStack Start   | Sí, por asiento       | Recomienda Vercel; Cloudflare, Docker, VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | Gratis                                   | MIT                         | Next.js, Drizzle; Postgres               | Owner y Member        | Vercel                                     |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | Gratis                                   | MIT                         | Wasp (React, Node.js, Prisma); Postgres  | No figura             | Railway o Fly.io, o cualquier hosting      |

Makerkit mostraba una oferta y mantenía los precios tachados en las preguntas frecuentes. La
[tabla comparativa](/es/compare) recoge 20 funciones de seis plantillas.

## ¿Y los cobros si estás en Latinoamérica?

El 4 de noviembre de 2026 encontré España y México en la
[lista de Stripe](https://stripe.com/global). Argentina y Colombia no figuraban. Seed y el Next.js
SaaS Starter solo cobran con Stripe.

Si quieres que otro se ocupe de los impuestos sobre las ventas, puedes quedarte con Seed. Con
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
Stripe vende en tu nombre como comerciante registrado (merchant of record) y declara los impuestos,
una vez que apruebe tu cuenta. Si Stripe no acepta empresas de tu país, esto no te sirve.

[Polar](https://polar.sh/) también se presenta como merchant of record. Para Polar elegiría Supastarter,
porque Seed solo cobra con Stripe. Lo primero que comprobaría es si acepta empresas de mi país.

## ¿Qué incluye la opción gratuita?

El código de Seed es gratuito. Al registrarse, la agencia recibe su propio grupo.

Si activas la facturación y mantienes los planes predeterminados, en Free solo se puede invitar a
lectores. Para invitar a la diseñadora como editora, la agencia necesita Pro. Basta con la prueba
de 14 días.

En Pro, enviar la invitación no añade ninguna plaza. Cuando la diseñadora acepta, Stripe cuenta
una plaza más, incluso si se une como lectora. Si falla el cobro, hay un periodo de gracia.

Puedes entrar con contraseña, clave de acceso, código por correo, Google o GitHub y añadir una
aplicación de autenticación como segundo factor. Para devolver un pago busca al cliente en el panel
de administración, que tiene su propio dominio y registra cada acción.

La diseñadora puede abrir la aplicación sin conexión y dejar los cambios en cola. Las
actualizaciones llegan en tiempo real por WebSocket. Seed ofrece nueve idiomas, incluido el español
en la aplicación, el panel, la web y los correos, y el árabe de derecha a izquierda.

Incluí en Docker Compose las copias de seguridad y la monitorización con VictoriaMetrics y Grafana.

El Next.js SaaS Starter se lee en una tarde. Tienes correo y contraseña, Stripe Checkout y equipos
con los roles Owner y Member. El cobro por plaza lo añades tú.

Open SaaS trae panel de administración, subidas a S3, tareas en segundo plano y pagos con Stripe,
Polar o Lemon Squeezy. Lemon Squeezy ya no admite registros nuevos y
[cierra el 31 de marzo de 2027](https://www.lemonsqueezy.com/). El README de Open SaaS no mencionaba
equipos.

Cuando lo consulté, cada proyecto rondaba las 16.300 estrellas en GitHub.

## ¿Cuánto pago al mes por el alojamiento?

Las guías de Supastarter empiezan con Vercel e incluyen Supabase para gestionar Postgres. También
puedes instalar Supastarter con Docker en un servidor alquilado, como hago con Seed. ¿Cuánto
pagarías por delegar esa gestión?

Esta era mi estimación mensual para un desarrollador el 4 de noviembre de 2026. Mueve el control
para cambiar el tamaño del equipo de desarrollo.

<HostingCost server="cx23" developers={1} />

| Seed / Hetzner CX23 | Vercel Pro + Supabase Pro |
| ------------------- | ------------------------- |
| 12,48 €             | 45 USD                    |

Así puedes [instalar Seed en tu servidor](/es/docs/deploy).

## ¿Cuándo compraría Supastarter?

Si usara Vue, compraría la edición Nuxt. Seed usa Preact y Makerkit usa React. También elegiría
Supastarter para Vercel o serverless, porque Seed necesita un servidor que controles.

Supastarter también ofrece cobro por uso y el ejemplo de chatbot. En Seed tendrías que añadirlos tú.
Donde Supastarter permite que soporte entre como otro usuario, Seed abre una vista de solo lectura
de la app de esa persona.

Para hablar con el vendedor, miraría Startup o Agency. En Seed me encuentras en GitHub. Es un
proyecto joven y lo mantengo yo solo.

La [API y el proceso en segundo plano](https://github.com/spy4x/seed/blob/main/docs/apps.md)
funcionan en Deno, Node.js o Bun. Para las tareas y las pruebas necesitas Deno.

## ¿Qué puedo probar como invitado?

Si vendes a particulares, en [alternativas a ShipFast](/es/blog/alternativas-a-shipfast) comparo
siete opciones. Para la agencia dedicaría dos minutos a esta prueba antes de clonar
[el repositorio](https://github.com/spy4x/seed).

En la pantalla de acceso a [Seed](https://app.seedsaas.com), elige la demo como invitado. Abre la
lista de miembros del grupo del que eres propietario. ¿Quién puede editar y quién solo puede leer?

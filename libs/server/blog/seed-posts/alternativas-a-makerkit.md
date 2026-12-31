---
slug: alternativas-a-makerkit
language: es
translationOf: makerkit-alternatives
title: "Alternativas a Makerkit: boilerplates SaaS gratis, y cuándo pagar"
seoTitle: "Alternativas a Makerkit: boilerplates SaaS gratis y open source"
description: "Makerkit cuesta desde 349 dólares y a su kit gratis, Lite, le faltan cobros y equipos. Qué alternativas gratis tienen ambos y cuándo vale la pena pagar Makerkit."
tldr:
  - Makerkit cuesta 349 dólares para un desarrollador o 649 para un equipo, en un solo pago y sin reembolso.
  - A su kit gratis, Lite, le faltan los cobros, los equipos y el panel de administración.
  - Seed tiene los tres, es gratis con licencia MIT y corre en tu propio servidor.
  - Paga Makerkit si quieres Supabase, Next.js, React Router o una app en React Native.
topic: Preguntas
intro: "El Makerkit gratis se acaba justo donde empieza un producto para equipos: los cobros, las cuentas de equipo y el panel de administración vienen en el de pago. Aquí tienes lo que puedes usar gratis y cuándo pagaría yo."
relatedFeature: deploy
coverAlt: "Una gran caja de herramientas violeta abierta, con las bandejas llenas, junto a una pequeña caja gris cerrada con un candado."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

La alternativa gratis más cercana a Makerkit es Seed. Trae lo que le falta a Lite, el kit gratis del
propio Makerkit: equipos, cobros y un panel de administración. Seed lo hago yo, así que tómate mi
consejo con eso en mente.

Si buscas algo gratis en Next.js, mira el Next.js SaaS Starter. Si no te importa pagar, compara
Makerkit con Supastarter. Makerkit cuesta desde 349 dólares, en un solo pago.

## ¿Qué trae Makerkit y qué le falta a Lite?

El [Makerkit](https://makerkit.dev/) de pago es una base terminada para un producto que vendes a
equipos. Trae inicio de sesión, cuentas de equipo con roles e invitaciones y cobros con Stripe. Un
superadministrador puede bloquear a un usuario o entrar como si fuera él. También incluye blog,
documentación y traducciones.

Primero eliges la parte de la base de datos: Supabase, Drizzle o Prisma. El framework es Next.js o
TanStack Start, y con Supabase también React Router. Hay un
[kit para Cloudflare](https://makerkit.dev/cloudflare) más nuevo, que se vende aparte e incluye una
app en React Native.

La [página de precios](https://makerkit.dev/pricing) muestra dos licencias de pago único, con
actualizaciones de por vida. Pro es para un desarrollador y Teams para un máximo de cinco.

Lee la [licencia](https://makerkit.dev/license) antes de pagar. Yo habría tropezado con estos tres
puntos:

- para trabajar para clientes hace falta la licencia Teams, y cada cliente que reciba el código
  necesita además la suya;
- un producto hecho con un kit de pago no se puede publicar como open source;
- no hay reembolsos.

[Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) es gratis y MIT, así que
puedes leer el código antes de gastar nada. Tiene Next.js, Supabase, inicio de sesión, página de
perfil, traducciones y páginas de marketing.

Su README también dice qué trae solo el kit de pago: cobros, cuentas de equipo, correos, el blog y
el panel de superadministrador. Si vendes a equipos, esa lista son tus primeras semanas de trabajo.

## Comparativa: Makerkit frente a sus alternativas

| Starter                                                                   | Precio                              | Licencia                          | Stack                                  | Equipos y cobros                       | Hosting                                     |
| ------------------------------------------------------------------------- | ----------------------------------- | --------------------------------- | -------------------------------------- | -------------------------------------- | ------------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | 349 o 649 dólares, pago único       | De pago, sin open source          | Next.js, React Router o TanStack Start | Sí, tarifa fija, por asiento o por uso | Vercel recomendado; Cloudflare, Docker, VPS |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | Gratis                              | MIT                               | Next.js, Supabase                      | No                                     | Sin comprobar                               |
| [Seed](https://github.com/spy4x/seed)                                     | Gratis                              | MIT                               | Hono, Preact; Postgres                 | Sí, por miembro                        | Tu propio servidor, Docker Compose          |
| [Supastarter](https://supastarter.dev/pricing)                            | 349, 799 o 1499 dólares, pago único | [De pago, sin redistribución][sl] | Next.js o TanStack Start               | Sí, por asiento                        | Vercel, Docker, Coolify y otros             |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | Gratis                              | MIT                               | Next.js, Drizzle; Postgres             | Owner y Member; Stripe Checkout        | Vercel                                      |

Leí cada página enlazada aquí el 28 de diciembre de 2026, y los precios son los de lista. Lo del
hosting de Makerkit sale de su
[checklist de producción](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist).
¿Algo ha cambiado? [Abre un issue](https://github.com/spy4x/seed/issues) y lo corrijo.

La [comparativa completa](/es/compare) pone más starters uno al lado del otro, función por función.

## ¿Y los cobros si estás en Latinoamérica?

Mira primero la [lista de países de Stripe](https://stripe.com/global): están España y México, pero
no Argentina ni Colombia. Seed cobra solo con Stripe.

Makerkit funciona también con Polar, que vende en tu nombre como
[merchant of record](https://polar.sh/). Pregúntale a Polar si trabaja con tu país antes de elegir
kit. A favor de Seed: la app, el panel, el sitio y los correos ya están en español.

## ¿Qué alternativa gratis tiene lo que le falta a Makerkit Lite?

Seed. Cada persona recibe un grupo al registrarse e invita a otras por correo, con roles que van de
lector a propietario. Stripe cobra por miembro, así que la factura crece con el grupo. En el plan
gratis los invitados entran solo como lectores; los demás roles vienen con el plan de pago.

La app de administración tiene su propia dirección. Desde ahí encuentras a una persona, devuelves un
pago y ves en el registro de auditoría quién de tu equipo lo hizo.

Hay dos cosas de Seed que no encontré en la página principal de Makerkit. La app se abre sin
conexión y envía tus cambios después. La monitorización y las copias de seguridad están en el
archivo Compose. Las copias están apagadas hasta que les das
[un bucket y su clave](https://github.com/spy4x/seed/blob/main/docs/backups.md), así que hazlo antes
del primer cliente.

Con la licencia MIT también te ahorras la lectura de antes. Publica tu producto como open source o
haz diez productos para diez clientes: nadie tiene que comprar otra licencia.

Ahora, los puntos débiles. Seed es joven y lo mantengo yo solo. Las apps de
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) e
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) muestran la app web por dentro, y la de
escritorio [aún no existe](https://github.com/spy4x/seed/issues/203).

El Next.js SaaS Starter es la opción pequeña. Tiene equipos con Owner y Member, Stripe Checkout y el
Customer Portal. Se entra con correo y contraseña, y su README no menciona un panel de
administración. Cuando lo miré, el último commit tenía un año, así que cuenta con actualizar los
paquetes por tu cuenta.

## ¿Cuánto cuesta el hosting aparte?

La checklist de Makerkit recomienda Vercel, y su kit principal corre sobre Supabase. Los dos tienen
plan gratuito; aquí comparo los planes Pro, y Vercel cobra por cada desarrollador. Seed corre en un
solo servidor que alquilas. Elige servidor y tamaño de equipo:

<HostingCost server="cx23" developers={1} />

Con un desarrollador, Seed en el servidor más pequeño cuesta 12,48 € al mes, frente a los 45 dólares
de Vercel Pro con Supabase Pro. Los precios del servidor son los de Hetzner del 3 de noviembre
de 2026.

A cambio, el par más caro se actualiza y hace sus copias de seguridad solo. En tu servidor alguien
tiene que instalar las actualizaciones, y ese alguien eres tú.

La [guía de despliegue](/es/docs/deploy) explica cómo poner Seed en un servidor. Makerkit también
puede vivir en el tuyo, con más configuración según su checklist.

## ¿Cuándo vale la pena pagar Makerkit?

Yo lo pagaría en estos casos:

- Quieres Supabase. El kit principal de Makerkit está hecho alrededor de él; Seed tiene su propio
  Postgres y su propio inicio de sesión.
- Quieres Next.js o React Router. Seed es Preact en todas partes, también en su sitio público.
- Quieres cobrar por uso, o a través de Polar. Seed cobra por miembro y solo con Stripe.
- Quieres que soporte entre como un usuario y actúe en su nombre. Desde el panel de administración
  de Seed se puede abrir la app de una persona, pero solo para mirar: la vista es de solo lectura.
- Quieres una app en React Native. Las apps móviles de Seed muestran la app web.
- Quieres que tu agente de código aprenda el kit con un servidor MCP. Seed le da
  [instrucciones escritas y skills](/es/docs/ai-agents). También tiene servidores MCP, pero sirven
  para que un asistente use el producto en marcha.
- Quieres un kit con años encima. Makerkit dice que lleva desde 2022 con mantenimiento a tiempo
  completo.

## ¿Cómo pruebo Seed antes de decidir?

Abre la [demo en vivo](https://app.seedsaas.com): con un clic tienes una cuenta de invitado con
datos de ejemplo. Haz lo que hará tu cliente el primer día: crea un equipo, escribe una nota, abre
los cobros. Para invitar a alguien hace falta una cuenta con correo; como invitado no se puede. La
demo se borra cada noche, así que no puedes romper nada que yo vaya a echar de menos. El código está
en [el repositorio](https://github.com/spy4x/seed).

Después clona Makerkit Lite y dedícale una hora. Si no te convence ninguno, hay más candidatos en
[alternativas a Supastarter](/es/blog/alternativas-a-supastarter).

[sl]: https://supastarter.dev/legal/license

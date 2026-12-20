---
slug: plantilla-saas-con-hono
language: es
translationOf: hono-saas-starter
title: "Plantilla SaaS con Hono: qué usar cuando ya elegiste Hono"
seoTitle: "Plantilla SaaS con Hono: boilerplates y starters gratis"
description: "Hono es un framework web sin login, equipos ni pagos. Estos son los starters gratis con Hono que sí los traen, cada dato con su fuente, y cuándo conviene otro."
tldr:
  - Hono es un framework web. create-hono te da un servidor sin login, equipos ni pagos.
  - En Cloudflare Workers, React Starter Kit es el starter gratis con Hono más grande, MIT, con organizaciones y Stripe.
  - En tu propio servidor, Seed es gratis y MIT, con Hono, Preact y Postgres, sobre Deno, Node o Bun.
  - Si tu equipo trabaja con Next.js, Django o Laravel, te irá mejor una plantilla de su framework.
topic: Preguntas
intro: "Elegiste Hono para la API y ahora quieres lo aburrido ya resuelto: login, equipos, pagos, un panel de administración. Hono te lo deja a ti. Aquí está lo que sí lo trae y cuándo elegir cada uno."
coverAlt: "Una llama violeta sola en un cuenco de piedra sobre la tierra, junto a un invernadero de cristal lleno de plantas violetas con la misma llama en el centro."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono es un framework web: `npm create hono` te da un servidor con rutas y middleware, sin login, equipos ni pagos. Para una plantilla SaaS con Hono que ya traiga esas piezas, elige según dónde va a correr.

En Cloudflare Workers, la opción gratis más grande es React Starter Kit (MIT, organizaciones, Stripe). En un servidor tuyo encajan SaaSWeave y Seed, que desarrollo yo, los dos gratis y MIT. Seed es el único cuyo mismo código corre sobre Deno, Node o Bun.

## ¿Hono ya es una plantilla SaaS?

No, ni lo intenta. [Hono](https://github.com/honojs/hono) se presenta como un framework web pequeño, simple y rápido, construido sobre estándares web, y el mismo código corre en Cloudflare Workers, Deno, Bun, Node.js y más. Tiene licencia MIT y unas 33.370 estrellas en GitHub.

Lo que Hono te da para empezar:

- [`create-hono`](https://github.com/honojs/create-hono), el comando `npm create hono@latest`. Elige una de sus [plantillas de inicio](https://github.com/honojs/starter/tree/main/templates), trece, casi todas una por plataforma: Cloudflare Workers, Bun, Deno, Node.js, Vercel, AWS Lambda y otras. Cada una es un servidor mínimo para su plataforma.
- [HonoX](https://github.com/honojs/honox), un meta-framework sobre Hono y Vite con rutas por archivos e islas. Su README dice que está en fase alfa, con cambios que rompen dentro de la misma versión mayor.

Las dos son una buena base, y ninguna trae una cuenta, una sesión o un precio. Ese hueco es el que llena una plantilla SaaS: las semanas de login, equipos, roles, pagos y panel de administración antes de tu primera funcionalidad de verdad.

## ¿Qué plantillas SaaS gratis hay para Hono?

Busqué en GitHub «hono saas starter», «hono saas boilerplate», «hono saas template» y «hono boilerplate», en los nombres, las descripciones y los README de los repositorios, y leí los primeros 30 resultados de cada búsqueda. Casi todo lo que sale con «hono boilerplate» son plantillas de API sin login ni pagos.

La tabla recoge cada plantilla SaaS de esas búsquedas cuya API es Hono y que trae login más equipos o pagos, con licencia abierta, al menos cinco estrellas y un commit desde septiembre de 2026. Seed no salió en esas búsquedas. Está aquí porque es mío.

| Starter                          | Dónde corre                   | Equipos                    | Pagos                | Estrellas | Último commit |
| -------------------------------- | ----------------------------- | -------------------------- | -------------------- | --------- | ------------- |
| React Starter Kit                | Cloudflare Workers            | Organizaciones             | Stripe               | 23.738    | 2 oct 2026    |
| ZeroStarter                      | Bun, con Docker o Vercel      | Organizaciones y equipos   | No aparecen          | 65        | 5 dic 2026    |
| Svelteflare                      | Cloudflare Workers            | No aparecen                | Stripe               | 58        | 24 sep 2026   |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers            | No aparecen                | Stripe y créditos    | 39        | 25 nov 2026   |
| Seed                             | Tu servidor: Deno, Node o Bun | Grupos con roles           | Stripe, por miembro  | 32        | 7 dic 2026    |
| Rocketflare                      | Cloudflare Workers            | Tenants con roles          | Ninguno, a propósito | 18        | 6 dic 2026    |
| Alchemist Template               | Deno, en un contenedor        | Organizaciones con roles   | Stripe y créditos    | 8         | 4 dic 2026    |
| SaaSWeave                        | Tu servidor: Docker Compose   | Espacios de trabajo, roles | Stripe               | 7         | 8 nov 2026    |

Las ocho tienen licencia MIT. Fuentes: las páginas de GitHub y los README de [React Starter Kit](https://github.com/kriasoft/react-starter-kit), [ZeroStarter](https://github.com/nrjdalal/zerostarter), [Svelteflare](https://github.com/pinebasedev/svelteflare), [Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate), [Seed](https://github.com/spy4x/seed), [Rocketflare](https://github.com/rocketflare-dev/rocketflare), [Alchemist Template](https://github.com/chipp-ai/alchemist-template) y [SaaSWeave](https://github.com/mathias7799/SaaSWeave). «No aparecen» solo quiere decir que su lista de funciones no lo menciona.

Revisé cada dato el 7 de diciembre de 2026. ¿Algo quedó viejo? [Abre un issue](https://github.com/spy4x/seed/issues) y lo corrijo.

**React Starter Kit** es el grande. Es un monorepo de tres Cloudflare Workers con React 19 en el frontend y Hono con tRPC en la API. El login es Better Auth con códigos por correo, passkeys, Google y organizaciones. La base de datos es Neon Postgres con Drizzle, y los pagos son suscripciones de Stripe.

**ZeroStarter** pone una API en Hono detrás de un frontend en Next.js 16, sobre Bun. El login es Better Auth con GitHub y Google, organizaciones y equipos, y la base de datos es Postgres. Trae configuración para Docker y Vercel, y su lista de funciones no incluye pagos.

**Svelteflare** es la opción para quien escribe Svelte: una app en SvelteKit habla con un Worker de Hono mediante un cliente tipado, con Better Auth, suscripciones de Stripe y D1, todo en Cloudflare.

**Cloudflare Fullstack Boilerplate** apuesta todo a Cloudflare: un solo Worker sirve la API y una SPA en React, los datos viven en D1 y Trigger.dev corre las tareas en segundo plano. En pagos trae suscripciones de Stripe, un sistema de créditos y facturas.

**Rocketflare** está pensado para software de empresa con muchos tenants: roles por tenant, invitaciones, panel de administración y una CLI. No trae pagos, y su README dice que es una decisión. Un proyecto hermano, [Rocketpod](https://github.com/rocketflare-dev/rocketpod), lo corre en Node dentro de un contenedor, sin Cloudflare.

**Alchemist Template** es Deno, Hono, Svelte 5, Postgres y Redis, con organizaciones, suscripciones de Stripe y créditos. Es la plantilla de la que parte cada app de la plataforma Chipp, y trae instrucciones escritas para agentes que programan.

**SaaSWeave** también corre en un servidor tuyo: Hono con oRPC, un frontend en TanStack Start, espacios de trabajo con roles e invitaciones, login con doble factor y SSO, suscripciones de Stripe y workers de BullMQ sobre Postgres y Redis, todo con Docker Compose.

## ¿Dónde encaja Seed?

Seed es para quien quiere su app de Hono en un servidor alquilado sin atarse a un solo runtime. Su API es una app de Hono normal (`new Hono().basePath("/api")` en `apps/api/app.ts`), la app y la web pública son Preact, y los datos están en Postgres. Todo corre con Docker Compose en una sola máquina, copias de seguridad incluidas.

Sus puntos débiles: es joven, el único mantenedor soy yo, tiene pocas estrellas y no corre en Cloudflare Workers.

Es la única plantilla de la tabla que te deja elegir Deno, Node o Bun para el mismo código. La API, el worker y la web arrancan sin cambios en cada uno: lo elige una línea del archivo env, `APP_RUNTIME=node` o `bun` ([documentación](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). Las herramientas y los tests todavía necesitan Deno. El porqué está en [el post de la migración](/es/blog/seed-funciona-en-deno-node-y-bun).

Lo que ya trae:

- login con contraseña, passkey, Google, GitHub o un código por correo, cuentas de invitado y segundo factor;
- grupos con roles de lector a propietario, e invitaciones por correo;
- cobro con Stripe por miembro, y un panel de administración en su propio dominio con registro de auditoría;
- actualizaciones en tiempo real, una app que funciona sin conexión y nueve idiomas, árabe de derecha a izquierda incluido.

## ¿Cuándo conviene otra plantilla?

¿Despliegas en Cloudflare Workers? Elige React Starter Kit si quieres organizaciones y Neon, o Cloudflare Fullstack Boilerplate si lo quieres todo dentro de Cloudflare, D1 incluido.

Si tus clientes piden inicio de sesión único con SAML, elige SaaSWeave. Incluye SSO con SAML, y Seed no lo tiene.

Si escribes Svelte, Svelteflare en Cloudflare o Alchemist Template en Deno te dejan seguir en él.

Para una comunidad grande está React Starter Kit, con cientos de veces más estrellas que Seed, así que alguien ya se topó con tu bug antes que tú.

Si solo necesitas una API, con `create-hono` y la plantilla de tu plataforma basta. Una plantilla SaaS sería peso muerto.

Si tu equipo vive en Next.js, ahí Hono sería, como mucho, una ruta de API, y te irá mejor un starter de Next.js. Los comparo en [alternativas a Next.js SaaS Starter](/es/blog/alternativas-a-nextjs-saas-starter).

Quien trabaja con Django o Laravel hace bien en quedarse en su lenguaje. Laravel tiene [sus propios starter kits](https://laravel.com/docs/starter-kits), y para Django están SaaS Pegasus y las bases gratis que comparé en [alternativas a SaaS Pegasus](/es/blog/alternativas-a-saas-pegasus).

Para probar Seed sin instalar nada, abre la [demo en vivo](https://app.seedsaas.com): con un clic entras en una cuenta de invitado con datos de ejemplo. Lo que debería traer un boilerplate gratis lo cuento en [la guía de boilerplates SaaS gratis](/es/blog/boilerplate-saas-gratis), y [la página de comparación](/es/compare) pone a Seed junto a ShipFast, Makerkit y otros.

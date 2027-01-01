---
slug: mejores-boilerplates-saas-open-source
language: es
translationOf: best-open-source-saas-boilerplates
title: "Los mejores boilerplates SaaS open source en 2026"
seoTitle: "Mejores boilerplates y plantillas SaaS open source, 2026"
description: "Diez boilerplates SaaS open source revisados el 19 de diciembre de 2026: licencia, stack, último commit y cuál encaja con Next.js, Rails, Laravel o Django."
tldr:
  - No hay un único mejor boilerplate SaaS open source. El mejor es el que sigue vivo y usa el stack que ya conoces.
  - Rails, Bullet Train. Laravel, Wave. Django, Apptension. React Router, Epic Stack. Wasp, Open SaaS. SSO con SAML en Next.js, BoxyHQ.
  - El Next.js SaaS Starter y create-t3-app llevan un año sin un solo commit en su rama principal.
  - Seed, que hago yo, encaja con equipos que pagan por miembro, en un servidor tuyo. Tiene 33 estrellas y un solo mantenedor.
topic: Preguntas
intro: "Diez boilerplates SaaS open source y una pregunta: ¿cuál es el mejor? Tu stack pesa más que las estrellas, así que aquí va cada uno con su licencia, su último commit y para quién sirve."
coverAlt: "Diez plantas jóvenes de distintos tipos, cada una en su maceta sencilla, sobre un estante de madera curvo, con un brote violeta en una maceta violeta en el centro."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

El mejor boilerplate SaaS open source es el que todavía se mantiene y está escrito en el stack que
ya conoces. Al 19 de diciembre de 2026, eso es Bullet Train para Rails, Wave para Laravel,
Apptension SaaS Boilerplate para Django, Epic Stack para React Router, Open SaaS para Wasp y BoxyHQ
cuando los clientes de un equipo de JavaScript piden SSO con SAML. Para Next.js ningún kit gratis
pasa todas mis pruebas; el que más se acerca es ixartz SaaS Boilerplate. Seed es la opción para un
producto que los equipos pagan por miembro, en un servidor tuyo.

Hago Seed, así que no soy neutral. Cada dato sobre otro proyecto lleva el enlace a su fuente, y lo
revisé todo el 19 de diciembre de 2026. ¿Algo quedó viejo?
[Abre un issue](https://github.com/spy4x/seed/issues) y lo corrijo.

## ¿Con qué criterio elegí el mejor?

Cuatro preguntas, en este orden:

1. **¿Es abierto el kit entero?** Licencia MIT o Apache-2.0, y el inicio de sesión, los equipos y
   los cobros no están detrás de una edición de pago.
2. **¿Trae las piezas de un SaaS?** Inicio de sesión, equipos u organizaciones, cobros, un panel de
   administración.
3. **¿Está vivo?** Un commit en la rama principal en los últimos seis meses, mejor de una persona que
   solo de un bot que actualiza dependencias.
4. **¿Cuánta gente lo usa?** Las estrellas de GitHub, como señal aproximada de cuánta gente se topó
   con tu bug antes que tú.

Las estrellas van al final a propósito. Una estrella cuesta un clic; un commit, una tarde.

Los diez de abajo son los starters open source que la gente nombra cuando sale esta pregunta. Los de
pago, como ShipFast y Makerkit, están en [la página de comparación](/es/compare). Qué deja fuera
cada kit gratis, y qué ediciones gratis son en realidad una prueba de una de pago, lo conté en
[la guía del boilerplate SaaS gratis](/es/blog/boilerplate-saas-gratis), así que no lo repito aquí.

## Los diez, lado a lado

Revisado el 19 de diciembre de 2026, ordenado por estrellas.

| Starter                            | Stack                                   | Licencia   | Estrellas | Último commit         |
| ---------------------------------- | --------------------------------------- | ---------- | --------- | --------------------- |
| [create-t3-app][t3]                | [Next.js, tRPC, Prisma o Drizzle][t3-r] | MIT        | 29.264    | [13 dic 2025][t3-c]   |
| [Open SaaS][os]                    | [Wasp: React, Node.js, Prisma][os-r]    | MIT        | 16.616    | [17 dic 2026][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js, Postgres, Drizzle][next-r]    | MIT        | 16.302    | [11 dic 2025][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js, Clerk, Drizzle][ix-r]         | MIT        | 7.506     | [21 ago 2026][ix-c]   |
| [Wave][wave]                       | [Laravel, Filament][wave-r]             | MIT        | 6.543     | [14 dic 2026][wave-c] |
| [Epic Stack][epic]                 | [React Router, SQLite, Fly.io][epic-r]  | MIT        | 5.550     | [18 dic 2026][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js, Prisma, Postgres][boxy-r]     | Apache-2.0 | 4.973     | [8 may 2026][boxy-c]  |
| [Apptension SaaS Boilerplate][app] | [React, Django, GraphQL, AWS][app-r]    | MIT        | 3.036     | [18 dic 2026][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                   | MIT        | 1.894     | [25 nov 2026][bt-c]   |
| [Seed][seed]                       | [Hono, Preact, Postgres][seed-r]        | MIT        | 33        | [19 dic 2026][seed-c] |

La licencia y las estrellas salen de la página de cada repositorio en GitHub (el enlace del nombre),
el stack de su README o su documentación (el enlace del stack) y el último commit de la lista de
commits de su rama principal (el enlace de la fecha). Usé el último commit y no la fecha «last
pushed» de GitHub, porque esa la mueve un push a cualquier rama secundaria.

## ¿Cuáles siguen mantenidos?

Siete de los diez tuvieron un commit en su rama principal en los últimos seis meses. Dos llevan un
año en silencio:

- **Next.js SaaS Starter.** Su último commit, del 11 de diciembre de 2025, actualizó Next.js por una
  vulnerabilidad ([CVE-2025-55182][next-c]).
- **create-t3-app.** Su último commit, del 13 de diciembre de 2025, fue una actualización de
  seguridad de React y Next.js.

El décimo, BoxyHQ, tuvo su último commit el 8 de mayo de 2026, una actualización de Dependabot:
justo pasada mi línea de seis meses. El último commit de Wave también es de Dependabot, así que su
fecha fresca lo favorece un poco.

Un repositorio callado no es un repositorio muerto. Un starter pequeño que copias una vez puede estar
simplemente terminado. Pero Next.js cambia cada pocos meses, y un starter de Next.js que no se mueve
es uno que vas a actualizar tú el primer día.

Eso deja a Next.js, el stack más popular de la lista, sin un ganador claro. Sus dos kits callados
están arriba, BoxyHQ pasó la línea, e ixartz reserva los cobros para sus ediciones de pago.

## ¿Cuál es el mejor para tu stack?

**Ruby on Rails: Bullet Train.** Se presenta como un framework de Rails con licencia MIT, y trae
equipos con invitaciones, roles, webhooks salientes y una API REST ([web][bt-site]). Los cobros
viven en gemas aparte que abrieron hace poco y que por ahora se instalan desde Git
([documentación de cobros][bt-bill]). Si escribes Rails, nada de esta lista se le acerca.
[Seed vs Bullet Train](/es/compare/bullet-train).

**Laravel: Wave.** Una app de Laravel con planes de suscripción, roles y permisos, un panel de
administración, un blog y una API ([README][wave-r]); el panel está hecho con Filament
([composer.json][wave-comp]). Cobra con Stripe o Paddle, a elegir en su configuración
([config][wave-conf]).

**Django: Apptension SaaS Boilerplate.** Un frontend en React sobre una API de Django y GraphQL, con
multi-tenancy, Stripe, inicio de sesión único con SAML y OIDC y el admin de Django, desplegado en
AWS ([README][app-r]). Para un equipo de Python es el kit gratis más completo que conozco.

**React Router o Remix: Epic Stack.** El starter con opiniones fuertes de Kent C. Dodds: SQLite con
LiteFS, despliegue en Fly.io y permisos por roles ([funciones][epic-r]). Su documentación todavía
dice Remix, y su `package.json` está en React Router 7, que es en lo que
[Remix se convirtió][remix]. No trae cobros: su lista pone Stripe entre lo que probablemente llegue
más adelante.

**Wasp: Open SaaS.** React, Node.js y Prisma bajo el framework Wasp, con Stripe, Polar o Lemon
Squeezy, un panel de administración y despliegue a Railway o Fly.io con un comando
([README][os-r]). La opción si vendes a usuarios sueltos y te gusta Wasp.
Lemon Squeezy ya no admite registros nuevos y [cierra el 31 de marzo de 2027][lemon].
[Seed vs Open SaaS](/es/compare/open-saas), y también
[alternativas a Open SaaS](/es/blog/alternativas-a-open-saas).

**Clientes empresariales que piden SSO: BoxyHQ SaaS Starter Kit.** Next.js, Prisma y Postgres, con
SSO por SAML y sincronización de directorio, webhooks, registro de auditoría y Stripe
([README][boxy-r]). El único kit de la lista con Apache-2.0. Apptension también tiene SAML, pero en
Django. Para un equipo de JavaScript que tiene que pasar la revisión de seguridad de un cliente
grande, BoxyHQ vale sus meses de silencio.

**Next.js con equipos y traducciones: ixartz SaaS Boilerplate.** Inicio de sesión con Clerk,
organizaciones con roles, traducciones y Drizzle con PostgreSQL, SQLite o MySQL ([README][ix-r]).
Stripe solo viene en sus ediciones de pago. [Seed vs ixartz](/es/compare/ixartz-saas-boilerplate).

**Next.js, pequeño y legible: Next.js SaaS Starter.** Postgres, Drizzle, Stripe Checkout y dos
roles, Owner y Member ([README][next-r]). Se lee en una tarde, pero ten en cuenta el año de silencio
de arriba. [Seed vs Next.js SaaS Starter](/es/compare/nextjs-saas-starter), y también
[sus alternativas](/es/blog/alternativas-a-nextjs-saas-starter).

**Fans de tRPC: create-t3-app.** Una herramienta de línea de comandos que arranca una app de Next.js
tipada de punta a punta, con tRPC, Prisma o Drizzle y NextAuth.js a elegir ([README][t3-r]). Es una
base, no un kit SaaS: los equipos y los cobros los construyes tú.
[Seed vs create-t3-app](/es/compare/create-t3-app).

## ¿Dónde encaja Seed?

Seed es para un producto que pagan equipos, por miembro, en un servidor que alquilas tú. La API es
Hono, la app y la web son Preact, y los datos están en Postgres, todo en Docker Compose en una sola
máquina. El mismo código corre en Deno, Node o Bun, y lo eliges con una línea del archivo env
([README][seed-r]).

Ya incluye grupos con roles de lector a propietario, cobros con Stripe por miembro con un plan
gratis y 14 días de prueba, un panel de administración en su propio host y nueve idiomas, con el
árabe de derecha a izquierda. Si ya elegiste Hono,
[la página de plantillas SaaS con Hono](/es/blog/plantilla-saas-con-hono) compara Seed con los otros
kits de Hono.

Sus puntos débiles: 33 estrellas, un solo mantenedor (yo) y poca historia. Stripe es su único
proveedor de pagos, y necesita un servidor, así que un equipo que despliega en Vercel estará mejor
con uno de los kits de Next.js de arriba.

Puedes recorrerlo todo en la [demo en vivo](https://app.seedsaas.com) sin registrarte, o quedarte con
cualquiera de los otros nueve que hable tu lenguaje. Gente de Rails: ya sé que lo iban a hacer de
todos modos.

[t3]: https://github.com/t3-oss/create-t3-app
[t3-r]: https://github.com/t3-oss/create-t3-app#readme
[t3-c]: https://github.com/t3-oss/create-t3-app/commits/main
[os]: https://github.com/wasp-lang/open-saas
[os-r]: https://github.com/wasp-lang/open-saas#readme
[lemon]: https://www.lemonsqueezy.com/
[os-c]: https://github.com/wasp-lang/open-saas/commits/main
[next]: https://github.com/nextjs/saas-starter
[next-r]: https://github.com/nextjs/saas-starter#readme
[next-c]: https://github.com/nextjs/saas-starter/commits/main
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[ix-r]: https://github.com/ixartz/SaaS-Boilerplate#readme
[ix-c]: https://github.com/ixartz/SaaS-Boilerplate/commits/main
[wave]: https://github.com/thedevdojo/wave
[wave-r]: https://github.com/thedevdojo/wave#readme
[wave-c]: https://github.com/thedevdojo/wave/commits/main
[wave-conf]: https://github.com/thedevdojo/wave/blob/main/config/wave.php
[wave-comp]: https://github.com/thedevdojo/wave/blob/main/composer.json
[epic]: https://github.com/epicweb-dev/epic-stack
[epic-r]: https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md
[epic-c]: https://github.com/epicweb-dev/epic-stack/commits/main
[remix]: https://remix.run/blog/merging-remix-and-react-router
[boxy]: https://github.com/boxyhq/saas-starter-kit
[boxy-r]: https://github.com/boxyhq/saas-starter-kit#readme
[boxy-c]: https://github.com/boxyhq/saas-starter-kit/commits/main
[app]: https://github.com/apptension/saas-boilerplate
[app-r]: https://github.com/apptension/saas-boilerplate#readme
[app-c]: https://github.com/apptension/saas-boilerplate/commits/master
[bt]: https://github.com/bullet-train-co/bullet_train
[bt-r]: https://github.com/bullet-train-co/bullet_train#readme
[bt-c]: https://github.com/bullet-train-co/bullet_train/commits/main
[bt-site]: https://bullettrain.co/
[bt-bill]: https://bullettrain.co/docs/billing/stripe
[seed]: https://github.com/spy4x/seed
[seed-r]: https://github.com/spy4x/seed#readme
[seed-c]: https://github.com/spy4x/seed/commits/main

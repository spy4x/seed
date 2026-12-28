---
slug: reconstruyendo-financy-sobre-seed-parte-1
language: es
translationOf: rebuilding-financy-on-seed-part-1
title: "Reconstruyendo Pursekin sobre Seed, parte 1: un producto real"
seoTitle: "Reconstruyendo Pursekin sobre Seed: un producto real"
description: "¿Puede un producto real partir de un SaaS starter y seguir recibiendo sus actualizaciones? Lo pruebo con Pursekin, mi gestor de finanzas de código abierto."
tldr:
  - "Sí, un producto puede empezar como copia de Seed y seguir recibiendo sus actualizaciones. Pursekin, mi gestor de finanzas de código abierto, lo hace."
  - "La primera sincronización entró sin un conflicto, aunque Seed ya había cambiado 616 archivos y Pursekin tenía nombre y color propios."
  - "Lo que necesitaría cualquier producto se hace primero en Seed. Pursekin se queda con lo que trata de dinero."
  - "El 9 de noviembre no había dónde apuntar un gasto. Hoy funciona y la demo está abierta."
topic: Construir en público
intro: "Tiré el código de Pursekin, mi gestor de finanzas de código abierto, y empecé de nuevo con una copia de Seed. Un día después Seed ya había cambiado 616 archivos. Sincronicé y no hubo ningún conflicto. Aquí cuento cómo nació la copia, qué acabó en Seed y los dos fallos que encontré en mi propia guía."
coverAlt: "Una planta violeta joven pasa de una maceta de barro gris agrietada a una maceta violeta nueva, mientras una gran planta violeta a su lado comparte con ella su tubo de riego."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-09T09:00:00Z
newsletter: true
devto: false
---

Se puede construir un producto real sobre un SaaS starter y seguir recibiendo las actualizaciones
del starter. Yo lo hago con [Pursekin](https://github.com/spy4x/pursekin), mi gestor de finanzas
gratuito y de código abierto (AGPL-3.0) para una persona o una familia. Hasta el 1 de diciembre de
2026 se llamaba Financy.

Pursekin empezó de nuevo el 3 de noviembre de 2026 como copia de Seed. Al día siguiente Seed ya
había cambiado 616 archivos. La primera sincronización entró sin un solo conflicto.

Los dos repositorios son públicos, así que puedes comprobar mis cuentas con git.

## ¿Por qué reconstruir Pursekin en lugar de arreglarlo?

El primer Pursekin empezó en abril de 2025 y llegó a 157 commits. Llevaba cuentas en varias monedas,
convertía entre ellas y tenía pruebas de extremo a extremo.

También tenía mucho código del que ya no me fío. Buena parte se escribió con prisas y con los
modelos de IA de entonces, y se nota. Habría tenido que cambiar la estructura, el manejo del estado
y la sincronización.

Y faltaba mucho. Un gestor de finanzas para un hogar necesita acceso con doble factor, grupos con
roles, cambios en tiempo real, modo sin conexión y un panel de administración antes de que nadie
apunte el primer gasto. Casi todo eso lo acababa de construir
[en Seed durante octubre](/blog/whats-new-in-seed-october-2026) (en inglés). Escribirlo otra vez
dentro de Pursekin sería justo el error que Seed existe para evitar.

Así que el código viejo está congelado en la rama
[`legacy`](https://github.com/spy4x/pursekin/tree/legacy). Voy allí a mirar qué hacía Pursekin y no
me traigo nada, ni una función auxiliar. Una regla sobre dinero que encuentro allí se convierte
primero en una prueba y después en código nuevo.

## ¿Cómo empezó Pursekin a partir de Seed?

Con un solo pull request, [pursekin#83](https://github.com/spy4x/pursekin/pull/83). Lleva los
archivos de Seed, y 19 de ellos cambian para que la copia sea Pursekin. Así los puedes ver:

```sh
git fetch https://github.com/spy4x/seed main
git diff --stat "$(git show 3d267c6f:.seed/commit)" 3d267c6f
```

Casi todos son los que imaginas: la licencia AGPL-3.0 con el aviso MIT de Seed al lado, un README
que admite que la app no está lista, los documentos del producto, las reglas para los agentes. Uno
se olvida con facilidad. El pipeline de versiones recibió su propio nombre de imagen, para que una
versión de Pursekin nunca pise las imágenes de Seed.

La sincronización depende de dos archivos pequeños. `.seed/commit` guarda el commit de Seed al que
corresponde la copia. `.seed/skip` enumera las rutas que Pursekin nunca toma de Seed, como el
README.

Sincronizar es entonces un `git diff` desde ese commit hasta el `main` actual de Seed, aplicado con
una fusión de tres vías. Todos los pasos están en
[Start a product from Seed and keep getting its updates](/blog/start-a-product-from-seed-and-keep-its-updates)
(en inglés).

## ¿Funcionó de verdad la primera sincronización?

Sí, y para entonces Pursekin ya no era una copia intacta.
[pursekin#123](https://github.com/spy4x/pursekin/pull/123) le había dado nombre, un icono de cartera
y el azul en lugar del violeta de Seed, en 32 archivos. Una sincronización que solo funciona antes
de que toques nada no demuestra nada.

Luego [pursekin#127](https://github.com/spy4x/pursekin/pull/127) trajo lo que Seed había fusionado
desde la copia, y `git apply --3way` no puso ninguna pega. Pursekin recibió:

- el acceso con un código enviado por correo;
- la opción de ofrecer un precio anual junto al mensual;
- una zona horaria para todo el grupo;
- la API y el worker sobre Node y Bun, además de Deno;
- un ajuste para decidir dónde empieza el registro de cambios de un producto.

Un paso quedó para hacerlo a mano. Seed acababa de añadir `AGENTS.seed.md`, las reglas de su propio
repositorio. Pursekin lo borró y lo apuntó en `.seed/skip`, para que ninguna sincronización
posterior lo devuelva.

No todas han ido tan suaves desde entonces.
[La del 28 de diciembre](https://github.com/spy4x/pursekin/pull/1109) tuvo un conflicto en una
prueba de navegador, y ahí Pursekin conservó su versión.

## ¿Qué va a Seed en lugar de a Pursekin?

Todo lo que necesitaría otro SaaS. El código que serviría a cualquier proyecto va a las bibliotecas
compartidas `@spy4x/*`, y el que necesitaría cualquier producto hecho con Seed va a Seed. Pursekin
se queda con lo que trata de dinero: cuentas, movimientos, presupuestos, tipos de cambio.

No permito un apaño local "para moverlo luego". Con ese "luego" empieza a alejarse un fork.

Tres cosas de la lista de arriba salieron así. Pursekin necesitaba cobrar por año. Un hogar necesita
una sola zona horaria, para que el mes acabe a la vez para todos. Y un registro de cambios no
debería abrir con los commits de una app que acababa de tirar.

Al reconstruir Pursekin también descubrí dos fallos en mi propia guía. Te pedía apuntar el último
commit de Seed, que puede ser más nuevo que tu copia, y la primera sincronización se habría saltado
los commits intermedios sin decir nada. Y a mi lista de lo que hay que quitar de la web de Seed le
faltaban varios archivos.

Los dos están [arreglados](https://github.com/spy4x/seed/pull/811), y la [guía](/es/docs/products)
explica ahora cómo encontrar el commit al que tu copia corresponde de verdad.

## ¿Qué falta?

El 9 de noviembre, la mayor parte. Pursekin tenía cuentas y un total para el hogar, pero ningún
sitio donde apuntar un movimiento. Eso llegó el 13 de noviembre con
[pursekin#214](https://github.com/spy4x/pursekin/pull/214).

El nombre también tenía que cambiar. [pursekin#126](https://github.com/spy4x/pursekin/issues/126)
preguntaba si seguir con Financy. El 8 de noviembre dije que no, y desde el 1 de diciembre se llama
Pursekin.

A 28 de diciembre funciona, y puedes trastear con [la demo](https://demo.pursekin.com). La versión
de lanzamiento aún está por llegar, y
[las issues abiertas](https://github.com/spy4x/pursekin/issues) muestran qué la frena.

## Síguelo de cerca

[Sigue el repositorio](https://github.com/spy4x/pursekin) para ver llegar cada pull request. La
parte 2 te llegará por correo si te suscribes al blog.

¿Empiezas tu propio producto? Pursekin sigue [esta misma guía](/es/docs/products). Si un paso te
falla, [abre una issue](https://github.com/spy4x/seed/issues). Con dos de sus fallos ya tropecé yo,
y el próximo lo comparto encantado.

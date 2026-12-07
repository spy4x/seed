---
slug: eliminar-cuenta-y-exportar-datos-rgpd
language: es
translationOf: account-deletion-and-data-export-gdpr
title: "Eliminar la cuenta y exportar los datos en un SaaS, bien hecho"
seoTitle: "Eliminar cuenta y exportar datos según el RGPD en un SaaS"
description: "Cómo dejar que alguien elimine su cuenta de un SaaS y descargue sus datos según el RGPD, sin borrar el trabajo de su equipo ni seguir cobrando una tarjeta."
tldr:
  - Pide la contraseña, cierra todas las sesiones y borra para siempre solo tras 7 días. Si la persona inicia sesión en ese plazo, la cuenta vuelve.
  - Rechaza la eliminación mientras la persona sea dueña de un grupo que otros usan o de un plan que sigue cobrando, y nombra cada grupo.
  - Lo que escribió en grupos compartidos se queda, firmado como "Usuario eliminado". Todo lo demás sobre la persona se va en una transacción.
  - La exportación es un ZIP de JSON y CSV que se genera en segundo plano, solo con los datos de la persona, una petición al día.
topic: Guías
intro: "Todo SaaS tiene que dejar que la gente se vaya y se lleve sus datos. La versión fácil borra una fila y vuelca una tabla. Aquí va la versión que no destruye el trabajo compartido de un equipo ni sigue cobrando una tarjeta, con el código probado de Seed como ejemplo."
relatedFeature: sign-in
coverAlt: "Un bancal elevado de plantas violetas con un hueco de tierra recién removida donde se sacó una planta, y al lado una caja violeta sellada con una hoja sobre la tapa."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-09T09:00:00Z
newsletter: true
devto: false
---

Para eliminar cuentas y exportar datos bien en un SaaS, vuelve a pedir la contraseña, cierra la
sesión de la persona en todos sus dispositivos y borra para siempre solo tras una espera corta que
un inicio de sesión puede deshacer. Rechaza la eliminación mientras se llevaría por delante datos
compartidos de otras personas o dejaría una suscripción cobrando una tarjeta a la que ya nadie llega.
Para la exportación, genera en segundo plano un archivo con todo lo que trata de la persona, nunca
datos de otros ni secretos, y entrégalo con un enlace de vida corta. Así cubres los derechos de
acceso, supresión y portabilidad del RGPD sin los dos desastres clásicos: un equipo que pierde su
espacio compartido y un fantasma que te sigue pagando.

Seed, mi plantilla gratuita para SaaS, trae las dos cosas. Este artículo explica cómo funcionan y
por qué, con enlaces al código y a los tests, y termina con lo que Seed aún no hace.

## ¿Qué pide de verdad el RGPD?

Tres derechos y un plazo. No soy abogado, así que aquí tienes
[el texto del reglamento](https://eur-lex.europa.eu/eli/reg/2016/679/oj):

- **Acceso (artículo 15).** Una persona puede obtener una copia de los datos personales que tienes
  sobre ella.
- **Supresión (artículo 17).** Una persona puede pedir que suprimas sus datos "sin dilación
  indebida", con excepciones como obligaciones legales y reclamaciones.
- **Portabilidad (artículo 20).** Una persona puede recibir los datos que te dio "en un formato
  estructurado, de uso común y lectura mecánica" para llevárselos a otro sitio.
- **El plazo (artículo 12).** Respondes en un mes y gratis. Si las solicitudes son "manifiestamente
  infundadas o excesivas, especialmente debido a su carácter repetitivo", puedes negarte o cobrar.

Un botón que la persona pulsa sola resuelve todo esto en segundos y te ahorra hacerlo a mano por
correo. Por algo está en la [lista de lanzamiento](/es/saas-launch-checklist).

## ¿Cómo debería funcionar la eliminación de la cuenta?

En Seed empieza en el perfil, en la página "Eliminar cuenta", y sigue así
([libs/server/auth/account-deletion.ts](https://github.com/spy4x/seed/blob/main/libs/server/auth/account-deletion.ts)):

1. **Vuelve a pedir una prueba.** El diálogo pide la contraseña y, con la verificación en dos pasos
   activa, el código de la app de autenticación. Quien entra solo con Google o GitHub vuelve a
   entrar con ellos. Una sesión robada no basta para eliminar a nadie
   ([apps/api/routes/auth-account-deletion.ts](https://github.com/spy4x/seed/blob/main/apps/api/routes/auth-account-deletion.ts)).
2. **Comprueba qué lo impide**, antes incluso de leer la contraseña, para que nadie la escriba en
   vano (siguiente sección).
3. **Borrado suave y cierre de todas las sesiones.** La cuenta se oculta al instante, todas las
   sesiones terminan y se revocan las invitaciones pendientes a los grupos de la persona.
4. **Espera 7 días** (`ACCOUNT_DELETION_GRACE_DAYS`). Un correo indica el día en que se borra la
   cuenta y solo va a una dirección verificada, así que quien ocupe una sin verificar no se entera
   de nada.
5. **Iniciar sesión durante la espera recupera la cuenta**, y otro correo lo confirma. Las sesiones
   de otros dispositivos siguen cerradas.
6. **Borra para siempre** cuando acaba la espera, con una tarea en cola y una pasada nocturna de
   respaldo.

¿Por qué esperar? Porque "borré mi cuenta sin querer" y "alguien en mi portátil la borró" son
tickets de soporte reales, y una semana no te cuesta nada. El RGPD pide suprimir sin dilación
indebida; una semana dentro del mes de respuesta no es indebida. Los invitados son la excepción: no
tienen contraseña con la que volver, así que su cuenta se borra en el acto.

## ¿Qué debería impedir una eliminación?

Dos cosas, y Seed nombra cada grupo afectado para que la persona sepa qué arreglar:

| La persona es dueña de un grupo que…             | Qué dice Seed                         | Por qué lo frena                                    |
| ------------------------------------------------ | ------------------------------------- | --------------------------------------------------- |
| otras personas siguen usando                     | "Transfiérelo o quítalas."            | Borrarlo borraría también sus notas.                |
| tiene un plan de pago que se renueva             | "Primero cancela el plan."            | El proveedor de pagos seguiría cobrando la tarjeta. |
| tiene un plan cancelado que dura hasta una fecha | "Espera a que termine.", con la fecha | El grupo y su periodo pagado desaparecerían antes.  |

La comprobación se hace tres veces: antes de la petición, de nuevo con las filas bloqueadas dentro
de ella y una última vez justo antes del borrado definitivo. La última atrapa una suscripción que
llegó durante la espera: esa cuenta se queda con borrado suave y la pasada nocturna lo vuelve a
intentar. La propiedad y los roles funcionan como explica el
[artículo sobre grupos y roles](/es/blog/saas-multiinquilino-grupos-roles-postgres), y el
[artículo sobre facturación por usuario](/es/blog/facturacion-por-usuario-stripe-webhooks) muestra
por qué el número de plazas de los demás grupos se corrige solo cuando un miembro se va así.

## ¿Qué se borra y qué se queda?

El borrado definitivo es una sola transacción. Sus últimas cuatro líneas:

```ts
await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
await handOverBinnedGroups(tx, userId)
await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
await tx`DELETE FROM auth_users WHERE id = ${userId}`
```

Todo lo demás sale de las claves foráneas:

| Qué                                                                                    | Tras el borrado definitivo                          |
| -------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Claves de acceso, sesiones, perfil, ajustes, dispositivos push, sus filas de auditoría | Se borran con la cuenta.                            |
| Grupos que solo usaba la persona, con sus notas, miembros, facturación, invitaciones   | Se borran.                                          |
| Notas, actividad y cambios de miembros en grupos de otros                              | Se quedan, firmados como "Usuario eliminado".       |
| Un grupo suyo en la papelera que tiene otro administrador                              | Pasa al administrador con más antigüedad.           |
| Su foto de perfil y sus archivos en grupos borrados                                    | Se ponen en cola y se borran del almacén esa noche. |

La fila de "Usuario eliminado" es la que la gente hace mal. Una nota que escribiste en el espacio
de tu equipo también es trabajo del equipo. Borrarla abriría agujeros en su historial, así que Seed
conserva el texto y olvida al autor (`ON DELETE SET NULL`).

El traspaso de grupos de la papelera es la parte sutil: quien manda un grupo compartido a la
papelera justo antes de borrar su cuenta no debe quitárselo a los administradores que aún podrían
restaurarlo.

## ¿Cómo se construye la exportación de datos?

En Seed se pide desde el perfil, en "Tus datos", o buscando "Descargar mis datos". Luego
([docs/data-export.md](/es/docs/data-export)):

1. La API registra la petición y encola una tarea.
2. El worker lee los datos de la persona en una sola instantánea coherente y guarda un ZIP en el
   almacén de archivos: `data.json`, un CSV por sección (UTF-8 con marca de orden de bytes, para
   que las hojas de cálculo lean bien las tildes y la ñ) y un `README.txt` que explica los
   archivos.
3. La persona recibe un aviso en la bandeja de entrada y un correo en una dirección verificada.
4. El enlace de descarga funciona cinco minutos. El archivo se borra a los 7 días.

Lo difícil es decidir qué entra. La regla: solo lo que trata de la persona o lo que hizo ella,
nunca datos de otra persona y nunca un secreto. Así que el perfil, las preferencias, las sesiones,
los grupos con nombre y rol, sus notas y etiquetas, los archivos que adjuntó (nombre, tipo y
tamaño, no el contenido), las notificaciones, los tokens de API sin el token, etcétera. Nunca los
demás miembros de un grupo, un hash de contraseña, una clave push ni una clave de baja. Un test de
integración siembra filas de otras personas y secretos conocidos y comprueba que ninguno llega al
archivo.

Una petición al día por persona; la segunda recibe 429 con `Retry-After`. Es el "carácter
repetitivo" del artículo 12 convertido en regla, y evita que alguien convierta tu worker en una
fábrica de ZIP. Con el almacén de archivos apagado (`FILES=false`), la exportación responde 409
`FILES_OFF` y la app oculta el botón.

El dueño de un grupo también recibe el grupo entero en hojas de cálculo, un CSV por tipo de
registro, desde el menú de acciones del grupo
([Make it exportable](/es/docs/aggregate-lifecycle#make-it-exportable)). Son datos del equipo, y la
exportación personal los deja fuera a propósito.

## ¿Cómo sabes que funciona?

Tests, de los aburridos que atrapan los errores caros:

- [account-deletion.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/account-deletion.integration.test.ts)
  comprueba que tras el borrado definitivo no queda ninguna fila en ninguna tabla que apunte a la
  persona, que iniciar sesión durante la espera recupera la cuenta, que un grupo compartido o una
  suscripción activa lo frenan y que un restablecimiento de contraseña y el borrado a la vez
  terminan los dos sin interbloqueo.
- [data-export.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/data-export.integration.test.ts)
  comprueba que el archivo tiene las filas de la persona y ningún secreto ni dato de otros, una
  petición al día, y que nadie descarga el archivo de otra persona.
- Dos tests de navegador lo recorren a clics:
  [account-delete.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/account-delete.e2e.ts) y
  [data-export.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/data-export.e2e.ts).

## ¿Y las copias de seguridad de una persona eliminada?

Sigue en ellas un tiempo. La copia diaria de Seed guarda una instantánea al mes durante medio año
([docs/backups.md](/es/docs/backups)), así que las filas de una persona eliminada siguen vivas en
instantáneas cifradas hasta seis meses. Seed no edita instantáneas antiguas, y restaurar una
devuelve todas las cuentas borradas desde entonces; la [guía de restauración](/es/docs/restore) no
tiene ningún paso que las vuelva a borrar.

Lo que yo haría: di en tu política de privacidad cuánto tiempo guardan datos las copias y, tras una
restauración, revisa quién pidió que lo borraran desde esa instantánea. El
[artículo sobre copias de seguridad](/es/blog/copias-de-seguridad-y-restauracion-saas-autoalojado)
cubre el resto.

## ¿Qué no hace Seed todavía?

- **A la exportación le faltan detalles menores.** El mapeo de columnas, las opciones, las
  elecciones y las filas omitidas de cada importación
  ([#1046](https://github.com/spy4x/seed/issues/1046)), y el plan regalado de un grupo
  ([#1437](https://github.com/spy4x/seed/issues/1437)).
- **No se exporta un grupo con un token de API.** Un script aún no puede descargar un grupo para su
  propia copia ([#1426](https://github.com/spy4x/seed/issues/1426)).
- **Un operador no puede eliminar la cuenta de nadie.** El panel de administración solo borra
  invitados. Quien perdió el acceso recibe un enlace para restablecer la contraseña y la elimina
  él mismo.
- **La exportación personal no lleva el contenido de los archivos.** Lista los archivos adjuntos;
  los archivos en sí se siguen descargando desde sus registros en la app.
- **No se purgan las copias de seguridad**, como queda dicho.

Ninguno de estos puntos hace perder datos a nadie. Son la diferencia entre "bien hecho" y "hecho",
y cada uno tiene su issue, así que puedes ver cómo se cierra o mandar tú el pull request. La
[guía de exportación de datos](/es/docs/data-export) también muestra cómo entra una tabla nueva en
la exportación, el paso que casi todos los equipos olvidan tres funciones después.

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeaturePage.what": "Qué obtienes",
  "FeaturePage.how": "Cómo funciona",
  "FeaturePage.limits": "Límites",
  "FeaturePage.questions": "Preguntas",
  "FeaturePage.updated": "Última actualización: <time>{date}</time>",
  "FeaturePage.sectionLink": "Enlace a esta sección",
  "FeaturePage.guide": "Leer la guía",
  "FeaturePage.code": "Leer el código: <path>{path}</path>",
  "FeaturePage.otherFeatures": "Otras funciones",
  "FeaturePage.readMore": "Más sobre {name}",
  "FeaturePage.all": "Todas las funciones",
  "FeaturePage.runtimeQuestion": "¿Seed funciona con Node o Bun?",
  "FeaturePage.runtimeAnswer":
    "Sí. La API, el worker en segundo plano y el sitio web funcionan con Deno, Node o Bun, según un solo ajuste (APP_RUNTIME). Las tareas propias de Seed se ejecutan con Deno, que npm o Bun instalan por ti. Consulta la sección de runtimes en la página de funciones.",
  "FeaturePageMissing.title": "Esta página de función no existe",
  "FeaturePageMissing.description":
    "Puede que se haya movido. Todas las funciones que incluye Seed están en la página de funciones.",
  "FeaturePageMissing.action": "Ver todas las funciones",
  "FeaturePageSignIn.name": "Inicio de sesión",
  "FeaturePageSignIn.title": "Autenticación para tu SaaS, sin servicio externo",
  "FeaturePageSignIn.description":
    "Llaves de acceso, códigos por correo, Google, GitHub y verificación en dos pasos, comprobados por tu propia API, sin servicio de autenticación ni pago por usuario. Gratis y con licencia MIT.",
  "FeaturePageSignIn.h1":
    "Llaves de acceso e inicio de sesión para tu SaaS, sin servicio de autenticación",
  "FeaturePageSignIn.answer":
    "Seed inicia la sesión de la gente con llaves de acceso, códigos de inicio de sesión por correo, Google y GitHub, y lo comprueba su propia API en tu servidor, sin ningún servicio de autenticación de terceros. Las contraseñas, las llaves de acceso y los códigos de inicio de sesión funcionan en cuanto despliegas, sin pago por usuario; Google y GitHub necesitan dos claves cada uno en el archivo env.",
  "FeaturePageSignIn.summary":
    "Llaves de acceso, códigos por correo, Google, GitHub y verificación en dos pasos, sin servicio de autenticación.",
  "FeaturePageSignIn.how1":
    "La API comprueba cada inicio de sesión por sí misma y responde con una cookie de sesión firmada. Una llave de acceso usa el WebAuthn del propio navegador: el servidor guarda solo su clave pública, y cada desafío de inicio de sesión sirve una sola vez. Un código de inicio de sesión por correo sirve para entrar o para registrarse, funciona una sola vez durante 10 minutos, solo en el navegador que lo pidió, y se guarda solo como hash.",
  "FeaturePageSignIn.how2":
    "Una app de autenticación añade la verificación en dos pasos con códigos de recuperación de un solo uso. El perfil muestra cada forma de entrar en la cuenta y cada dispositivo con la sesión iniciada, y cambiar una forma de entrar pide una prueba y envía un correo. Un visitante también puede empezar con una cuenta de invitado y añadir un método de inicio de sesión más tarde.",
  "FeaturePageSignIn.authServiceQuestion": "¿Necesito un servicio de autenticación?",
  "FeaturePageSignIn.authServiceAnswer":
    "No. La propia API de Seed comprueba las contraseñas, las llaves de acceso, los códigos de inicio de sesión y las respuestas de Google y GitHub en tu servidor, así que no se cobra nada por usuario.",
  "FeaturePageSignIn.passkeysQuestion": "¿Seed admite llaves de acceso (passkeys)?",
  "FeaturePageSignIn.passkeysAnswer":
    "Sí. La gente añade una llave de acceso en su perfil e inicia sesión con ella; el servidor guarda solo su clave pública, y cada desafío de inicio de sesión sirve una sola vez.",
  "FeaturePageSignIn.twoFactorQuestion": "¿Seed tiene verificación en dos pasos (2FA)?",
  "FeaturePageSignIn.twoFactorAnswer":
    "Sí. Una app de autenticación añade un código de un solo uso al iniciar sesión, también después de entrar con Google o GitHub. Si pierdes tu dispositivo, usa uno de los diez códigos de recuperación que guardaste durante la configuración. Cada código solo se puede usar una vez.",
  "FeaturePageSignIn.providersOffQuestion":
    "¿Puedo prescindir del inicio de sesión con Google o GitHub?",
  "FeaturePageSignIn.providersOffAnswer":
    "Sí. Cada uno está desactivado hasta que defines sus dos variables en el archivo env, así que si no las defines, queda desactivado.",
  "FeaturePageGroups.name": "Grupos y roles",
  "FeaturePageGroups.title": "Grupos y roles para tu SaaS, sin programarlo desde cero",
  "FeaturePageGroups.description":
    "Grupos con roles de lector a propietario, invitaciones, cesión de propiedad y registro de actividad, con un solo control de inquilino. Gratis y MIT.",
  "FeaturePageGroups.h1": "Grupos y roles para tu SaaS, sin construir la arquitectura multi-tenant",
  "FeaturePageGroups.answer":
    "Seed da a cada cuenta un grupo personal al registrarse, y la gente crea grupos compartidos, invita a otras personas y les da roles de lector a propietario. El grupo es el único límite entre inquilinos, así que una función que añadas pasa la misma comprobación en cuanto copia el agregado de notas.",
  "FeaturePageGroups.summary":
    "Grupos con roles de lector a propietario, invitaciones y registro de actividad.",
  "FeaturePageGroups.how1":
    "Cada fila de datos compartidos pertenece a un grupo, y la API comprueba el rol de la persona en ese grupo antes de leer o escribir. Un lector lee; un editor además cambia los datos del grupo; un administrador y el propietario además gestionan los miembros y leen el registro de actividad.",
  "FeaturePageGroups.how2":
    "El propietario cede la propiedad en un solo paso, y un grupo eliminado se puede restaurar durante 30 días. Solo una cuenta con el correo electrónico confirmado puede invitar.",
  "FeaturePageGroups.personalGroupQuestion": "¿Cada cuenta recibe un grupo?",
  "FeaturePageGroups.personalGroupAnswer":
    "Sí. Cada cuenta recibe un grupo personal al registrarse; un grupo personal y uno compartido pasan la misma comprobación.",
  "FeaturePageGroups.viewerQuestion": "¿Un lector puede cambiar los datos de un grupo?",
  "FeaturePageGroups.viewerAnswer":
    "No. Un lector lee los datos del grupo; un editor, un administrador o el propietario pueden cambiarlos.",
  "FeaturePageGroups.restoreQuestion": "¿Se puede recuperar un grupo eliminado?",
  "FeaturePageGroups.restoreAnswer":
    "Sí. Su propietario puede restaurarlo durante 30 días; después, el proceso en segundo plano lo elimina definitivamente.",
  "FeaturePageGroups.secondModelQuestion":
    "¿Necesito un segundo sistema de permisos para mis propias funciones?",
  "FeaturePageGroups.secondModelAnswer":
    "No. Un agregado nuevo copia el agregado de notas y su comprobación de grupo, así que solo hay un modelo de permisos que mantener.",
  "FeaturePageBilling.name": "Facturación",
  "FeaturePageBilling.title": "Facturación con Stripe para tu SaaS, sin programar webhooks",
  "FeaturePageBilling.description":
    "Cobro por miembro con Stripe: plan gratuito, prueba de 14 días, periodo de gracia y límites en el servidor, sincronizados por webhooks. Gratis y MIT.",
  "FeaturePageBilling.h1": "Facturación por miembro con Stripe para tu SaaS, sin programarla tú",
  "FeaturePageBilling.answer":
    "Seed cobra a cada grupo por miembro con Stripe Checkout y el portal de cliente, con un plan gratuito, una prueba de 14 días y un periodo de gracia tras un pago fallido. Añades tres claves de Stripe al archivo env y eliges Stripe como proveedor de facturación.",
  "FeaturePageBilling.summary":
    "Facturación por miembro con Stripe, con plan gratuito, prueba y periodo de gracia.",
  "FeaturePageBilling.how1":
    "Stripe gestiona el dinero y la suscripción. La aplicación guarda solo lo que informan los webhooks de Stripe y nunca decide un plan por su cuenta; la cantidad sigue al número de miembros, y los límites del plan se comprueban en el servidor.",
  "FeaturePageBilling.how2":
    "Cada miembro ve el plan en la pestaña Facturación del grupo, y solo el propietario tiene los botones de pago y del portal. Un pago fallido mantiene el plan 7 días por defecto; después, el grupo vuelve a Gratis.",
  "FeaturePageBilling.withoutStripeQuestion": "¿La facturación funciona sin Stripe?",
  "FeaturePageBilling.withoutStripeAnswer":
    "No. Hoy Stripe es el único proveedor; sin él, la facturación queda desactivada y todos los grupos están en Gratis, sin límites.",
  "FeaturePageBilling.trialQuestion": "¿Hay una prueba gratuita?",
  "FeaturePageBilling.trialAnswer": "Sí. El plan de pago empieza con una prueba de 14 días.",
  "FeaturePageBilling.failedPaymentQuestion": "¿Un grupo conserva su plan si falla la tarjeta?",
  "FeaturePageBilling.failedPaymentAnswer":
    "Sí. Conserva el plan durante un periodo de gracia, 7 días por defecto, y el propietario ve un aviso con la fecha; después, el grupo vuelve a Gratis.",
  "FeaturePageBilling.cutQuestion": "¿Seed se queda una comisión de los pagos?",
  "FeaturePageBilling.cutAnswer":
    "No. Seed tiene licencia MIT; solo pagas las comisiones de Stripe.",
  "FeaturePageRealtime.name": "Sincronización en tiempo real",
  "FeaturePageRealtime.title": "Sincronización en tiempo real para tu SaaS, sin terceros",
  "FeaturePageRealtime.description":
    "Un cambio guardado en una pestaña aparece en las demás pestañas abiertas del grupo en menos de un segundo, por WebSocket desde tu API. Gratis y MIT.",
  "FeaturePageRealtime.h1":
    "Actualizaciones en tiempo real para tu SaaS, sin un servicio externo de tiempo real",
  "FeaturePageRealtime.answer":
    "Seed envía cada cambio guardado a todas las pestañas abiertas del grupo por un WebSocket de su propia API, así que una nota guardada en una ventana aparece en las demás en menos de un segundo, sin recargar. Funciona en tu servidor, sin ningún servicio de tiempo real que pagar; una función que añadas lo obtiene copiando el ejemplo de notas.",
  "FeaturePageRealtime.summary":
    "Un cambio guardado en una pestaña aparece en las demás pestañas abiertas, sin recargar.",
  "FeaturePageRealtime.how1":
    "Cada escritura se confirma con el siguiente número de secuencia del grupo, y la API la envía al socket abierto de cada miembro. Una pestaña aplica un cambio solo cuando su número sigue al último que tiene; si falta alguno, pide al servidor todo lo posterior a su cursor, así que un mensaje perdido cuesta una petición más y nunca una lista equivocada.",
  "FeaturePageRealtime.how2":
    "Un portátil que sale de la suspensión se reconecta y descarga lo que se perdió. Con el socket desactivado, la aplicación lee y escribe por HTTP y busca cambios cada 30 segundos.",
  "FeaturePageRealtime.realtimeQuestion": "¿Seed se actualiza en tiempo real?",
  "FeaturePageRealtime.realtimeAnswer":
    "Sí. Un cambio guardado aparece en todas las pestañas abiertas del grupo en menos de un segundo, sin recargar.",
  "FeaturePageRealtime.realtimeServiceQuestion":
    "¿Necesito Pusher, Ably u otro servicio de tiempo real?",
  "FeaturePageRealtime.realtimeServiceAnswer":
    "No. El WebSocket lo sirve la propia API de Seed en tu servidor.",
  "FeaturePageRealtime.realtimeSleepQuestion":
    "¿Una pestaña se pone al día cuando el portátil sale de la suspensión?",
  "FeaturePageRealtime.realtimeSleepAnswer":
    "Sí. Se reconecta y descarga todos los cambios posteriores al último que tenía.",
  "FeaturePageRealtime.realtimeOffQuestion": "¿Puedo desactivar el tiempo real?",
  "FeaturePageRealtime.realtimeOffAnswer":
    "Sí. Define SPA_REALTIME=false: la aplicación buscará cambios cada 30 segundos y funcionará igual.",
  "FeaturePageOffline.name": "App sin conexión",
  "FeaturePageOffline.title": "App sin conexión para tu SaaS, sin crear la sincronización",
  "FeaturePageOffline.description":
    "Una app instalable que abre sin red, guarda cada lista en el dispositivo y pone en cola los cambios hasta que vuelve la conexión. Gratis y MIT.",
  "FeaturePageOffline.h1":
    "Una app offline-first para tu SaaS, sin construir un motor de sincronización",
  "FeaturePageOffline.answer":
    "La aplicación de Seed se instala como una nativa, abre sin red, muestra cada lista tal como la vio por última vez y permite añadir, editar y eliminar notas y etiquetas sin conexión. Cada función tuya elige uno de tres niveles (solo en línea, legible sin conexión o editable sin conexión) y sigue la receta escrita para ese nivel.",
  "FeaturePageOffline.summary":
    "Una app instalable que abre sin red y se sincroniza cuando vuelve la conexión.",
  "FeaturePageOffline.how1":
    "El dispositivo guarda una copia de cada lista en IndexedDB, y las escrituras esperan en una cola con claves de idempotencia, así que un cambio enviado dos veces se aplica una sola vez. Un cambio que el servidor no puede aceptar aparece como un conflicto con «Quedarme con el mío» o «Usar la del servidor»; nada se sobrescribe por sí solo.",
  "FeaturePageOffline.how2":
    "Un service worker guarda la página, los scripts y los estilos de la aplicación, así que abre sin red. El inicio de sesión, los elementos eliminados y la configuración de la verificación en dos pasos necesitan red.",
  "FeaturePageOffline.offlineQuestion": "¿Seed funciona sin conexión?",
  "FeaturePageOffline.offlineAnswer":
    "Sí. La aplicación abre sin red y muestra cada lista tal como la vio por última vez.",
  "FeaturePageOffline.offlineEditsQuestion": "¿Se puede editar sin conexión?",
  "FeaturePageOffline.offlineEditsAnswer":
    "Sí. Las notas y las etiquetas funcionan sin conexión; los demás cambios necesitan red, y la pantalla lo indica.",
  "FeaturePageOffline.conflictQuestion": "¿Seed detecta cuando dos personas cambian la misma nota?",
  "FeaturePageOffline.conflictAnswer":
    "Sí. El cambio posterior aparece como un conflicto, y su autor elige «Quedarme con el mío» o «Usar la del servidor».",
  "FeaturePageOffline.removeOfflineQuestion": "¿Puedo quitar el modo sin conexión?",
  "FeaturePageOffline.removeOfflineAnswer":
    "Sí. Desactívalo con un solo ajuste, o borra una carpeta y sigue la lista de pasos escrita; una prueba falla si te saltas un paso.",
  "FeaturePageShortcuts.name": "Atajos de teclado",
  "FeaturePageShortcuts.title": "Atajos de teclado para tu SaaS, sin ninguna librería",
  "FeaturePageShortcuts.description":
    "Búsqueda con Ctrl+K que perdona erratas, el cirílico y la distribución de teclado equivocada, y una tecla para cada sección de la app. Gratis y MIT.",
  "FeaturePageShortcuts.h1": "Paleta de comandos y atajos de teclado para tu SaaS, ya incluidos",
  "FeaturePageShortcuts.answer":
    "La aplicación y el área de administración de Seed abren una búsqueda con Ctrl+K (⌘K en Mac) que encuentra páginas y acciones incluso con una errata, en cirílico o con la distribución de teclado equivocada. Pulsa ? para ver todos los atajos; una función que añadas pone sus propias teclas en la misma lista y aparecen en ese diálogo.",
  "FeaturePageShortcuts.summary":
    "Búsqueda con Ctrl+K que perdona erratas y la distribución equivocada, y una tecla para cada sección.",
  "FeaturePageShortcuts.how1":
    "Una sola lista por aplicación asigna las teclas y llena el diálogo de ?, así que el diálogo nunca muestra una tecla que no hace nada. G seguida de una letra abre una sección, N añade una nota desde cualquier página, y los atajos de una sola tecla no se activan mientras escribes en un campo.",
  "FeaturePageShortcuts.how2":
    "La búsqueda encuentra cada palabra en cualquier orden, por prefijo y con una errata en una palabra larga, y entiende una consulta escrita con la otra distribución de teclado o el otro alfabeto, así que «зкщашду» encuentra «Open profile».",
  "FeaturePageShortcuts.shortcutsQuestion": "¿Seed tiene atajos de teclado?",
  "FeaturePageShortcuts.shortcutsAnswer":
    "Sí. Pulsa ? en la aplicación o en el área de administración para verlos todos.",
  "FeaturePageShortcuts.paletteQuestion": "¿Hay una paleta de comandos?",
  "FeaturePageShortcuts.paletteAnswer":
    "Sí. Ctrl+K (⌘K en Mac) o / abre la búsqueda de páginas y acciones.",
  "FeaturePageShortcuts.shortcutsTypingQuestion": "¿Los atajos se activan mientras escribo?",
  "FeaturePageShortcuts.shortcutsTypingAnswer":
    "No. Los atajos de una sola tecla no se activan en un campo, y cada dispositivo puede desactivarlos; Ctrl+K y Esc siguen funcionando.",
  "FeaturePageDeploy.name": "Despliegue",
  "FeaturePageDeploy.title": "Despliega tu SaaS sin la factura de una plataforma cloud",
  "FeaturePageDeploy.description":
    "Docker Compose en un servidor Linux que alquilas: Traefik, Postgres, Valkey, archivos en S3, monitorización y backups, con un solo comando. Gratis y MIT.",
  "FeaturePageDeploy.h1":
    "Autoaloja tu SaaS en un solo servidor, sin la factura de una plataforma cloud",
  "FeaturePageDeploy.answer":
    "Seed funciona en un servidor Linux que alquilas, con Docker Compose tanto en desarrollo como en producción, y un solo comando lo despliega. Preparas el servidor una vez siguiendo los pasos escritos, y a partir de ahí cada despliegue es solo ese comando.",
  "FeaturePageDeploy.summary":
    "Un servidor Linux, Docker Compose y un solo comando para desplegar.",
  "FeaturePageDeploy.how1":
    "El despliegue copia el proyecto al servidor por SSH y lo arranca con Compose; en cada despliegue, un servicio que se ejecuta una sola vez aplica las migraciones de la base de datos. Traefik va delante y pide a Let's Encrypt el certificado de cada host.",
  "FeaturePageDeploy.how2":
    "Postgres, Valkey, un almacén de archivos S3, métricas, logs y paneles con alertas funcionan junto a las aplicaciones, y varios productos pueden compartir un servidor detrás del mismo proxy.",
  "FeaturePageDeploy.kubernetesQuestion": "¿Necesito Kubernetes?",
  "FeaturePageDeploy.kubernetesAnswer":
    "No. Docker Compose en un solo servidor ejecuta el producto entero, en desarrollo y en producción.",
  "FeaturePageDeploy.severalQuestion": "¿Pueden varios productos compartir un servidor?",
  "FeaturePageDeploy.severalAnswer":
    "Sí. Comparten un proxy, y cada uno mantiene su propio directorio, base de datos y datos; comparte un servidor solo entre productos en los que confíes por igual.",
  "FeaturePageDeploy.backupQuestion": "¿Hay copias de seguridad?",
  "FeaturePageDeploy.backupAnswer":
    "Sí. Una copia de seguridad diaria y cifrada de la base de datos con restic, opcional, y un procedimiento de restauración por escrito.",
} satisfies Catalog

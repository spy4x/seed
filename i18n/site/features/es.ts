import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "Cuentas e inicio de sesión",
  "FeatureSignIn.title": "Inicio de sesión, resuelto",
  "FeatureSignIn.lead":
    "La gente se registra con correo y contraseña y confirma el correo con un código. Puede restablecer una contraseña olvidada, continuar con Google o GitHub, entrar con una llave de acceso o recibir por correo un código que inicia sesión y, si hace falta, crea la cuenta. También puede probar primero la aplicación con una cuenta de invitado y añadir más tarde un método de inicio de sesión. Una app de autenticación añade la verificación en dos pasos (2FA) con códigos de recuperación de un solo uso. Cada persona ve todos los dispositivos con su sesión iniciada y puede cerrar la sesión en los demás. Cambiar un método de inicio de sesión pide una comprobación y envía un correo.",
  "FeatureSignIn.fact1":
    "Contraseñas con hash PBKDF2-SHA-256 mediante Web Crypto, 600.000 iteraciones por defecto",
  "FeatureSignIn.fact2":
    "Cookies de sesión firmadas y un registro de auditoría de cada evento de inicio de sesión",
  "FeatureSignIn.fact3": "Tokens personales de API, guardados solo como hashes con clave",
  "FeatureSignIn.mcp":
    "Un endpoint MCP, <code>/api/v1/mcp</code>: cada persona aprueba Claude o Gemini para un grupo y puede revocarlo cuando quiera. <guide>Cómo configurarlo</guide>",
  "FeatureSignIn.fact4":
    "Llaves de acceso: solo se guarda la clave pública y cada desafío de inicio de sesión sirve una vez",
  "FeatureSignIn.fact5":
    "Códigos de inicio de sesión por correo: un código de 8 caracteres sirve para iniciar sesión o registrarse, funciona una sola vez durante 10 minutos, solo en el navegador que lo pidió, y solo se guarda como hash",
  "FeatureSignIn.fact6":
    "Cuentas de invitado (inicio de sesión anónimo): el visitante empieza con un clic y sin método de inicio de sesión, y después añade correo y contraseña, Google, GitHub o una llave de acceso a la misma cuenta",
  "FeatureSignIn.fact7":
    "Las contraseñas incorrectas se cuentan por nombre de inicio de sesión desde cualquier dirección de red, y luego hay un bloqueo breve",
  "FeatureSignIn.code": "Ver el código de inicio de sesión",
  "FeatureTeams.nav": "Grupos y roles",
  "FeatureTeams.title": "Grupos con roles desde el primer minuto",
  "FeatureTeams.lead":
    "Cada cuenta recibe un grupo personal al registrarse. La gente crea grupos compartidos, invita a otros, les da un rol de lector a propietario y cede la propiedad en un solo paso. Un grupo eliminado se puede restaurar durante 30 días, y cada grupo guarda un registro de actividad.",
  "FeatureTeams.fact1":
    "El grupo es el único límite entre inquilinos: los datos personales y los compartidos pasan la misma comprobación",
  "FeatureTeams.fact2": "La aplicación, su código y este sitio lo llaman igual: grupo",
  "FeatureTeams.fact3":
    "Sin un segundo modelo de permisos que mantener sincronizado con el primero",
  "FeatureTeams.fact4":
    "Invitaciones, cambios de rol y traspaso de la propiedad, cada uno con sus propias pruebas",
  "FeatureTeams.code": "Ver el dominio de grupos",
  "FeatureOverview.nav": "Resumen del grupo",
  "FeatureOverview.title": "Un resumen para cada grupo",
  "FeatureOverview.lead":
    "Cifras clave y un gráfico para cualquier rango de fechas. Cada persona puede ocultar y reordenar los widgets, y su diseño la acompaña en sus otros dispositivos.",
  "FeatureOverview.fact1":
    "Cada cifra se compara con el periodo anterior, sin juicios en rojo o verde",
  "FeatureOverview.fact2": "Solo recuentos: ni el texto de las notas ni rankings de personas",
  "FeatureOverview.fact3": "Cada widget carga, falla y se reintenta por su cuenta",
  "FeatureOverview.fact4":
    "Un agregado nuevo añade sus propios widgets, y el área de administración también los muestra",
  "FeatureOverview.code": "Ver los widgets del resumen",
  "FeatureBilling.nav": "Facturación por miembro",
  "FeatureBilling.title": "Facturación por miembro con Stripe",
  "FeatureBilling.lead":
    "La gente ve una tabla de precios, un plan gratuito con límites y una prueba de 14 días del plan de pago. El propietario ve cuánto cuesta un miembro más antes de invitarlo, y un aviso claro con fecha cuando falla una tarjeta.",
  "FeatureBilling.fact1":
    "Stripe Checkout y el portal del cliente; el webhook es la única fuente del plan",
  "FeatureBilling.fact2": "Cantidades que siguen al número de miembros",
  "FeatureBilling.fact3": "Un periodo de gracia tras un pago fallido, 7 días por defecto",
  "FeatureBilling.fact4": "Límites del plan comprobados en el servidor, no solo en la aplicación",
  "FeatureBilling.fact5":
    "Compras únicas, como un paquete de créditos, con el mismo Stripe Checkout",
  "FeatureBilling.fact6":
    "Stripe Managed Payments, opcional: Stripe vende como merchant of record y declara los impuestos, una vez que apruebe la cuenta",
  "FeatureBilling.referral":
    "Una recompensa por referidos: comparte tu enlace y ambos grupos reciben un mes gratis cuando tu amigo pague",
  "FeatureBilling.notYet1": "Proveedores de pago distintos de Stripe",
  "FeatureBilling.code": "Leer la guía de facturación",
  "FeaturePrivacy.nav": "Privacidad",
  "FeaturePrivacy.title": "Cuentas que se pueden dejar",
  "FeaturePrivacy.lead":
    "Cada persona descarga una copia de sus datos y elimina su cuenta desde el perfil, con 7 días para cambiar de opinión. Las notificaciones leídas se eliminan a los 90 días.",
  "FeaturePrivacy.fact1":
    "Descargar mis datos: un ZIP con archivos JSON y CSV, preparado en segundo plano y disponible 7 días",
  "FeaturePrivacy.fact2": "La eliminación espera 7 días; volver a iniciar sesión la cancela",
  "FeaturePrivacy.fact3":
    "Limpieza nocturna de notificaciones leídas, invitaciones caducadas y eventos de auditoría antiguos",
  "FeaturePrivacy.code": "Ver el código de eliminación de cuentas",
  "FeatureExport.nav": "Exportar e importar",
  "FeatureExport.title": "Tus datos se van contigo",
  "FeatureExport.lead":
    "Exporta cualquier grupo a un archivo JSON abierto e impórtalo después como grupo nuevo, o descárgalo como hojas de cálculo. El grupo original nunca se sobrescribe.",
  "FeatureExport.fact1":
    "El propietario exporta; cualquiera que pueda crear un grupo puede importar",
  "FeatureExport.fact2":
    "Se revisa el archivo entero antes de escribir nada, y luego se importa en un solo paso",
  "FeatureExport.fact3":
    "Cada nota y etiqueta recibe un id nuevo, así una importación nunca choca con lo que ya hay",
  "FeatureExport.fact4": "Cada agregado registra su propia parte del archivo",
  "FeatureExport.fact5":
    "Las notas también llegan desde un CSV: asocia sus columnas, ve cada fila rechazada, guárdalas en un lote y deshazlo en un paso",
  "FeatureExport.code": "Ver el código de exportación",
  "FeatureLanguages.nav": "Idiomas",
  "FeatureLanguages.title": "En nueve idiomas desde el principio",
  "FeatureLanguages.lead":
    "La aplicación, el área de administración y este sitio web hablan {languages}. Cada persona elige su idioma en la aplicación y se guarda con su cuenta. Cada página de este sitio tiene su propia dirección en cada idioma.",
  "FeatureLanguages.fact1":
    "Un catálogo de TypeScript por idioma, revisado por una prueba que señala cada mensaje que falta o está desactualizado",
  "FeatureLanguages.fact2":
    "Plurales, números y fechas con el Intl de la propia plataforma, sin biblioteca de i18n",
  "FeatureLanguages.fact3":
    "Enlaces hreflang en cada página del sitio y un sitemap que incluye cada idioma",
  "FeatureLanguages.fact4": "Las páginas en árabe se leen de derecha a izquierda",
  "FeatureLanguages.fact5": "Los correos llegan en el idioma de quien los lee",
  "FeatureLanguages.code": "Leer la guía de traducción",
  "FeatureRealtime.nav": "Tiempo real",
  "FeatureRealtime.title": "Los cambios aparecen sin recargar",
  "FeatureRealtime.lead":
    "El cambio de un miembro aparece en cada pestaña abierta del grupo, y un equipo que sale de la suspensión se pone al día con lo que se perdió.",
  "FeatureRealtime.fact1": "Un WebSocket estándar, con un número de secuencia en cada cambio",
  "FeatureRealtime.fact2":
    "Una pestaña que sale de la suspensión se reconecta y descarga lo que se perdió",
  "FeatureRealtime.fact3":
    "El tiempo real se puede desactivar: la aplicación consulta entonces cada cierto tiempo y funciona igual",
  "FeatureRealtime.code": "Ver el diseño del tiempo real",
  "FeatureFast.nav": "Rápida de serie",
  "FeatureFast.title": "Las pantallas abren desde el dispositivo y luego se ponen al día",
  "FeatureFast.lead":
    "Cada lista que la app ya mostró, salvo las notas y los grupos eliminados, se guarda en el dispositivo. Una pantalla pinta esa copia al instante y la cambia por la respuesta del servidor cuando llega, así que moverte por la app abierta no espera un viaje de ida y vuelta al servidor. Al abrirse, la app comprueba primero la sesión con el servidor, la primera visita descarga los datos, y algunas pantallas siempre consultan al servidor.",
  "FeatureFast.fact1":
    "Primero se pinta la copia del dispositivo y luego la reemplaza la respuesta del servidor (cachedRead sobre IndexedDB)",
  "FeatureFast.fact2":
    "La búsqueda y los filtros de la lista de notas recorren la lista del dispositivo, sin una petición por cada tecla",
  "FeatureFast.fact3":
    "Siguen esperando al servidor: la comprobación de la sesión al abrir la app, las notas y los grupos eliminados y cada guardado, como cambiar de plan o enviar una invitación",
  "FeatureFast.fact4":
    "Sin red, un cambio en una nota o etiqueta espera en una cola hasta que vuelve la conexión",
  "FeatureFast.code": "Leer cómo funciona la copia en el dispositivo",
  "FeatureOffline.nav": "App sin conexión",
  "FeatureOffline.title": "Una aplicación que abre sin red",
  "FeatureOffline.lead":
    "La aplicación se instala como una nativa, abre sin red y envía los cambios en cola cuando vuelve la conexión. Un cambio desfasado aparece como un conflicto que resolver, nunca como una sobrescritura silenciosa.",
  "FeatureOffline.fact1":
    "Una copia de cada lista en IndexedDB y una cola de escritura con claves de idempotencia",
  "FeatureOffline.fact2": "«Quedarme con el mío» o «Usar la del servidor» en cada conflicto",
  "FeatureOffline.fact3":
    "Desactívalo con un ajuste o quítalo: borra una carpeta y sigue una lista de pasos escrita",
  "FeatureOffline.code": "Leer la guía sin conexión",
  "FeatureShortcuts.nav": "Atajos de teclado",
  "FeatureShortcuts.title": "Atajos de teclado en la aplicación y el área de administración",
  "FeatureShortcuts.lead":
    "Pulsa ? para ver todos los atajos. N añade una nota desde cualquier página sin salir de ella, y G seguida de una letra abre una sección. Los atajos no estorban mientras escribes en un campo.",
  "FeatureShortcuts.fact1": "Ctrl K (⌘K en Mac) o / abre la búsqueda",
  "FeatureShortcuts.fact2":
    "Una sola lista por aplicación asigna las teclas y llena el diálogo de ?, así nunca muestra una tecla que no hace nada",
  "FeatureShortcuts.fact3":
    "Los atajos de una sola tecla se pueden desactivar en un dispositivo; Ctrl K y Esc siguen funcionando",
  "FeatureShortcuts.fact4": "En el área de administración, G seguida de una letra abre cada módulo",
  "FeatureShortcuts.code": "Ver el código de los atajos",
  "FeaturePush.nav": "Notificaciones",
  "FeaturePush.title":
    "Notificaciones en la aplicación, el teléfono, el escritorio y Telegram, más un resumen semanal",
  "FeaturePush.lead":
    "La gente recibe un aviso cuando la invitan, le cambian el rol o le ceden un grupo: en la aplicación, por web push en el teléfono o el escritorio, y en Telegram si lo vincula.",
  "FeaturePush.fact1":
    "Web push con tus propias claves, creadas con una tarea: deno task vapid-key:create",
  "FeaturePush.fact2": "Un contador de no leídas en la aplicación y «Marcar todo como leído»",
  "FeaturePush.fact3": "La suscripción push de cada dispositivo, listada en el perfil",
  "FeaturePush.fact4":
    "Un bot de Telegram, desactivado hasta que configures su token: se vincula con un código de un solo uso, y los comandos propios de tu producto se añaden en un archivo",
  "FeaturePush.fact5":
    "Un resumen semanal por correo de lo que cambió en tus grupos, desactivado hasta que alguien lo activa: elige el día, la hora y la zona horaria en su perfil",
  "FeaturePush.code": "Ver el servicio de web push",
  "FeatureWorker.nav": "Trabajo en segundo plano",
  "FeatureWorker.title": "Trabajo que sobrevive a una caída",
  "FeatureWorker.lead":
    "Los correos y las notificaciones salen aunque el servidor se reinicie a mitad, porque el trabajo se guarda antes de hacerse. Tus propias tareas se ejecutan ahora, más tarde o según un calendario.",
  "FeatureWorker.fact1":
    "Cada comando escribe su evento en la misma transacción de base de datos que el cambio",
  "FeatureWorker.fact2":
    "Un worker vacía esa bandeja de salida y envía correos, push y actualizaciones en vivo",
  "FeatureWorker.fact3":
    "Una tarea es una sola definición: un nombre, un manejador y, si se repite, su calendario",
  "FeatureWorker.fact4":
    "Un intento fallido se reintenta con esperas cada vez más largas; los operadores ven cada ejecución en el área de administración",
  "FeatureWorker.code": "Leer docs/jobs.md",
  "FeatureCatalog.nav": "Catálogo",
  "FeatureCatalog.title": "Un catálogo para una tienda, una carta o alquileres",
  "FeatureCatalog.lead":
    "Tus operadores añaden artículos con fotos, colores y tallas en el área de administración, y la web los muestra en páginas que los buscadores entienden, con lo agotado marcado.",
  "FeatureCatalog.fact1":
    "Desactivado hasta que pongas CATALOG=true; la moneda y los idiomas son dos ajustes más",
  "FeatureCatalog.fact2":
    "Precios en la unidad más pequeña, textos en cada idioma que mantengas, agotado por color y talla",
  "FeatureCatalog.fact3":
    "El worker convierte las fotos a AVIF y WebP, y cada cambio en el área de administración queda en el registro de auditoría",
  "FeatureCatalog.fact4":
    "Un enlace de seguimiento por cada sitio donde compartes un artículo, contado en Umami: <guide>lee la guía del catálogo</guide>",
  "FeatureCatalog.code": "Leer el código del catálogo",
  "FeatureYourFeature.nav": "Tus propias funciones",
  "FeatureYourFeature.title": "Añade una función copiando otra",
  "FeatureYourFeature.lead":
    "Notas es una función completa en todas las capas: base de datos, API, pantalla, modo sin conexión y pruebas. Una función nueva la copia archivo por archivo, siguiendo una lista que nombra cada archivo en orden.",
  "FeatureYourFeature.fact1":
    "Una misma forma para cada función, así el código sigue siendo fácil de encontrar",
  "FeatureYourFeature.fact2": "Cada capa tiene sus propias pruebas para copiar con ella",
  "FeatureYourFeature.fact3": "Cada id es un UUID ordenado por tiempo (versión 7)",
  "FeatureYourFeature.code": "Leer docs/aggregates.md",
  "FeatureAdmin.nav": "Área de administración",
  "FeatureAdmin.title": "Un área de administración para tus operadores",
  "FeatureAdmin.lead":
    "Tus operadores encuentran a una persona por nombre o dirección y ven sus métodos de inicio de sesión, sesiones, grupos e historial. Desde el mismo lugar gestionan grupos, reembolsan un pago, cuidan de los suscriptores del boletín, ven cada tarea en segundo plano, vuelven a ejecutar una que falló y revisan el estado del sistema.",
  "FeatureAdmin.watch": "Míralo en {seconds} segundos",
  "FeatureAdmin.fact1": "Una aplicación aparte en su propio host, con su propia cookie de sesión",
  "FeatureAdmin.fact2": {
    "one": "{count} módulo, del panel principal a los tokens de API",
    "many": "{count} módulos, del panel principal a los tokens de API",
    "other": "{count} módulos, del panel principal a los tokens de API",
  },
  "FeatureAdmin.fact3":
    "Las acciones arriesgadas piden confirmación y cada acción queda en el registro de auditoría",
  "FeatureAdmin.fact4":
    "Comentarios desde la app: la gente pulsa F y tú respondes por correo desde la app de administración",
  "FeatureAdmin.fact5":
    "Soporte puede abrir la app tal como la ve una persona, en modo de solo lectura, sin que cambie nada en su cuenta",
  "FeatureAdmin.code": "Ver la app de administración",
  "FeatureDeploy.nav": "Despliegue y monitorización",
  "FeatureDeploy.title": "Un servidor, un comando",
  "FeatureDeploy.lead":
    "Seed funciona en cualquier servidor Linux que alquiles, con Docker Compose tanto en desarrollo como en producción. Varios productos pueden compartir un servidor.",
  "FeatureDeploy.fact1": "Traefik delante, con certificados automáticos",
  "FeatureDeploy.fact2": "Postgres y Valkey junto a las aplicaciones",
  "FeatureDeploy.fact3":
    "Garage, un almacén de archivos S3, para las imágenes y los PDF de las notas y para las fotos de perfil. Las subidas pasan por enlaces firmados y se comprueban por su contenido. Las fotos, HEIC incluido, se convierten en versiones AVIF y WebP ligeras, sin ubicación ni otros metadatos",
  "FeatureDeploy.fact4": "VictoriaMetrics, VictoriaLogs y Grafana, con alertas",
  "FeatureDeploy.fact5":
    "Una copia de seguridad diaria y cifrada de la base de datos con restic, opcional, y un procedimiento de restauración por escrito",
  "FeatureDeploy.fact6":
    "Imágenes de cada versión publicadas desde CI cuando subes una etiqueta de versión",
  "FeatureDeploy.code": "Ver los archivos de Compose",
  "FeatureWebsite.nav": "Sitio web público",
  "FeatureWebsite.title": "Un sitio web público para adaptar",
  "FeatureWebsite.lead":
    "Este sitio: rápido, renderizado en el servidor y usable con JavaScript desactivado, con precios, páginas legales, un blog y un boletín.",
  "FeatureWebsite.fact1":
    "Preact en el servidor, compilado con Vite; cada acción es un enlace o un formulario real",
  "FeatureWebsite.fact2":
    "Una tabla de planes leída del catálogo de planes de la aplicación, lista para tu página de precios",
  "FeatureWebsite.fact3":
    "Un boletín con doble confirmación, baja con un clic y correos en el idioma de quien los lee",
  "FeatureWebsite.fact4":
    "Un blog que se escribe en el panel de administración, con entradas en cada idioma y sus traducciones, temas, figuras interactivas que el lector puede probar, comentarios que un operador aprueba antes de que aparezcan bajo las entradas, un feed RSS, datos estructurados de artículo, enlaces antiguos que redirigen cuando cambia la URL de una entrada, portadas en las listas, imágenes subidas desde el editor, una copia opcional en Dev.to que señala la entrada como original, publicaciones automáticas en Telegram, Mastodon, Bluesky, Hashnode y LinkedIn, y un aviso a IndexNow, desactivado hasta que configures su clave, para que Bing y otros buscadores sepan al instante de una entrada nueva o cambiada",
  "FeatureWebsite.fact5":
    "Enlaces de contacto configurados en el panel de administración, mostrados en el pie de página y en los datos estructurados",
  "FeatureWebsite.fact6":
    "Un catálogo opcional para una tienda, que se edita en el panel de administración: artículos con fotos, colores, tallas, una guía de tallas y tallas agotadas, en cada idioma en el que vendas, con un enlace de seguimiento corto por artículo y por sitio donde lo compartas",
  "FeatureWebsite.fact7": "sitemap.xml, robots.txt, enlaces canónicos e imágenes Open Graph",
  "FeatureWebsite.fact8":
    "Analítica opcional sin cookies en tu propio Umami, con un evento en cada llamada a la acción, y una página de estadísticas en el panel de administración: visitas y clics de pedido por fuente y por artículo, y los pasos en la app desde el registro hasta el plan de pago",
  "FeatureWebsite.code": "Ver el código del sitio web",
  "FeatureQuality.nav": "Pruebas",
  "FeatureQuality.title": "Pruebas donde importan",
  "FeatureQuality.lead": {
    "one":
      "{count} suite de pruebas de navegador para la aplicación, además de pruebas unitarias y de pantallas, todas ejecutadas en CI. Cada cambio pasa por una pull request y una revisión antes de fusionarse.",
    "many":
      "{count} suites de pruebas de navegador para la aplicación, además de pruebas unitarias y de pantallas, todas ejecutadas en CI. Cada cambio pasa por una pull request y una revisión antes de fusionarse.",
    "other":
      "{count} suites de pruebas de navegador para la aplicación, además de pruebas unitarias y de pantallas, todas ejecutadas en CI. Cada cambio pasa por una pull request y una revisión antes de fusionarse.",
  },
  "FeatureQuality.leadUncounted":
    "Suites de pruebas de navegador para la aplicación, además de pruebas unitarias y de pantallas, todas ejecutadas en CI. Cada cambio pasa por una pull request y una revisión antes de fusionarse.",
  "FeatureQuality.fact1":
    "Pruebas de navegador con Playwright, contra la API y la base de datos reales",
  "FeatureQuality.fact2": "Pruebas unitarias y de pantallas junto al código que prueban",
  "FeatureQuality.fact3": "Pruebas de integración contra Postgres",
  "FeatureQuality.code": "Ver las pruebas de navegador",
  "FeaturesFaq.serverlessQuestion": "¿Seed puede funcionar en Vercel o en funciones serverless?",
  "FeaturesFaq.serverlessAnswer":
    "No. Seed funciona como contenedores de larga duración con Docker Compose en un servidor Linux que alquilas, porque la API mantiene abiertas las conexiones WebSocket y un worker vacía una cola.",
  "FeaturesFaq.runtimeQuestion": "¿Seed puede funcionar con Node.js o Bun?",
  "FeaturesFaq.runtimeAnswer":
    "Sí. La API, el worker en segundo plano y el sitio web funcionan con Deno, Node o Bun: un solo ajuste en el archivo de entorno, APP_RUNTIME, elige el runtime. Las tareas y pruebas propias de Seed se ejecutan con Deno, que npm o Bun instalan por ti, así que no tienes que instalarlo aparte.",
  "FeaturesFaq.databaseQuestion": "¿Seed puede usar otra base de datos que no sea Postgres?",
  "FeaturesFaq.databaseAnswer":
    "No. Seed está construido sobre Postgres: sus migraciones, consultas y pruebas de integración cuentan con él.",
  "FeaturesFaq.nativeQuestion": "¿Seed puede publicarse como app móvil o de escritorio?",
  "FeaturesFaq.nativeAnswer":
    "Sí, en el móvil. Seed incluye apps de Android e iOS que abren tu aplicación web alojada: las compilas desde el repositorio y las publicas en Google Play y en la App Store con tu propio nombre. Además, la aplicación web se instala desde el navegador en teléfonos y equipos de escritorio y abre sin red. Una app de escritorio está prevista.",
  "FeatureWebsite.fact9":
    "Cada página en nueve idiomas, cada una en su propia dirección con enlaces hreflang; las páginas legales siguen en inglés",
  "FeatureTeams.alt":
    "El registro de actividad de un grupo: quién añadió qué nota o etiqueta y cuándo, con un enlace para abrir cada nota.",
  "FeatureBilling.alt":
    "La pestaña Facturación de un grupo de ejemplo, con los precios de ejemplo de la demo: plan Pro con su fecha de renovación, 36,00 € al mes, para 4 miembros a 9,00 € cada uno, propietario incluido, con botones para cambiar la tarjeta, ver las facturas y cancelar el plan.",
  "FeaturePush.alt":
    "La página de notificaciones: tres avisos sin leer sobre un nuevo propietario del grupo, un cambio de rol y una invitación; cada fila abre aquello de lo que trata.",
  "FeatureBilling.catalog":
    "Los planes viven en un único archivo de catálogo; <pricing>la tabla de planes de abajo</pricing> sale de él",
  "Features.title":
    "Funciones de Seed: autenticación, grupos, facturación, sin conexión, administración",
  "Features.description":
    "Lo que incluye Seed: 2FA e inicio de sesión social, grupos con roles, facturación por miembro con Stripe, tiempo real, una aplicación sin conexión, un área de administración, monitorización y copias de seguridad.",
  "FeaturesHero.title": "Todo lo que incluye Seed, y lo que todavía no",
  "FeaturesHero.lead":
    "Seed es un starter SaaS gratuito con licencia MIT, con inicio de sesión por correo, Google y GitHub, llaves de acceso, códigos de inicio de sesión por correo, cuentas de invitado, 2FA, grupos con roles, facturación por miembro con Stripe, actualizaciones en tiempo real, una aplicación sin conexión, un área de administración, monitorización y copias de seguridad diarias cifradas opcionales. Cada sección de abajo enlaza a su código.",
  "FeaturesHero.note":
    "Seed ya se puede usar y se construye en público. Lo que falta aparece marcado como «Aún no está hecho» junto a la función afectada, con un enlace a su issue si hay uno abierto.",
  "Features.compare": "Cómo se compara Seed",
  "FeaturesFaq.title": "¿Seed puede hacer eso?",
  "FeatureSection.issue": "issue #{number}",
  "FeatureSection.forDevelopers": "Para desarrolladores",
} satisfies Catalog

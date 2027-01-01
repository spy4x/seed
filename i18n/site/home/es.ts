import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "Prueba la demo en vivo",
  "CtaBand.title": "Míralo funcionar en un minuto",
  "CtaBand.signInTitle": "¿Ya tienes una cuenta?",
  "CtaBand.invitation": "Necesitas una invitación para crear una cuenta.",
  "CtaBand.lead": "Échale un vistazo y comprueba si es lo que buscas.",
  "CtaBand.seedLead":
    "La demo es la aplicación que tienes desde el primer día. Ábrela sin registrarte: tu cuenta de invitado empieza con datos de ejemplo.",
  "CtaBand.signUp": "Crear una cuenta",
  "Architecture.webApp": "Aplicación web",
  "Architecture.website": "Sitio web",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "Worker",
  "Architecture.mail": "Correo, push",
  "Architecture.webAppNote": "Preact, en el navegador",
  "Architecture.websiteNote": "Preact, en el servidor",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "cada cambio",
  "Architecture.workerNote": "el trabajo lento",
  "Architecture.mailNote": "y la limpieza",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "eventos, misma transacción",
  "Architecture.caption": "Todo en un servidor, detrás de Traefik, con Valkey y Grafana",
  "Architecture.captionTop": "Todo en un servidor, detrás de Traefik,",
  "Architecture.captionBottom": "con Valkey y Grafana",
  "Architecture.label":
    "Cómo encaja Seed: la aplicación web y el sitio web llaman a la API, la API guarda cada cambio y sus eventos en Postgres, y el worker envía correos y notificaciones push a partir de esos eventos. Todo funciona en un solo servidor.",
  "Home.title": "Seed: el starter SaaS gratuito basado en estándares web",
  "Home.description":
    "Seed es un starter SaaS gratuito con licencia MIT: registro, grupos, pagos, un panel de administración y una app que funciona sin conexión. Pursekin e Issuemill están hechos con él.",
  "HomeStatus.signIn":
    "Registro, inicio de sesión, verificación del correo electrónico, restablecimiento de contraseña, inicio de sesión con Google y GitHub, llaves de acceso, códigos de inicio de sesión por correo y 2FA con una app de autenticación y códigos de recuperación",
  "HomeStatus.guests":
    "Cuentas de invitado: prueba la aplicación con un clic y conserva la cuenta añadiendo un método de inicio de sesión",
  "HomeStatus.groups": "Grupos con miembros, roles, invitaciones y traspaso de la propiedad",
  "HomeStatus.export":
    "Exportar un grupo a un archivo, importarlo como grupo nuevo e importar notas desde un CSV",
  "HomeStatus.attachments":
    "Imágenes y PDF adjuntos a las notas, hasta el límite de almacenamiento de cada plan",
  "HomeStatus.billing": "Facturación por miembro con periodos de prueba, a través de Stripe",
  "HomeStatus.account":
    "Foto de perfil, lista de dispositivos con sesión iniciada, descarga de tus propios datos y eliminación de la cuenta, que puedes deshacer durante 7 días",
  "HomeStatus.tokens":
    "Tokens personales de API y conexión de asistentes de IA como Claude o Gemini",
  "HomeStatus.realtime": "Tiempo real, la aplicación sin conexión y notificaciones web push",
  "HomeStatus.digest":
    "Un resumen semanal por correo de lo que cambió en tus grupos, desactivado hasta que alguien lo activa",
  "HomeStatus.telegram":
    "Un bot de Telegram: notificaciones en un chat y tus propios comandos en un solo archivo",
  "HomeStatus.admin": "El panel de administración",
  "HomeStatus.website": "El worker de la bandeja de salida, el boletín y este sitio web",
  "HomeStatus.languages":
    "La app, el panel de administración y este sitio web en nueve idiomas: {languages}",
  "HomeStatus.notBuiltAndroid": "Una app de Android en Play Store",
  "HomeStatus.notBuiltDesktop": "Una app de escritorio para Windows, macOS y Linux",
  "Testimonials.eyebrow": "Con sus propias palabras",
  "Testimonials.title": "Opiniones de quienes han probado Seed",
  "Testimonials.lead":
    "Una selección de los comentarios enviados desde la aplicación de Seed, publicados íntegros con permiso de sus autores.",
  "Testimonials.pictureAlt": "Foto de perfil de la persona citada",
  "HomeFaq.tryQuestion": "¿Puedo probarlo sin una cuenta?",
  "HomeFaq.tryAnswer":
    "Sí. «Prueba la demo en vivo» abre la aplicación con una cuenta de invitado y datos de ejemplo, sin correo ni contraseña. Puedes añadir un método de inicio de sesión, pero la demo se borra igualmente cada día. Seed en sí no necesita ninguna cuenta: clónalo desde GitHub.",
  "HomeFaq.fastQuestion": "¿Por qué una app hecha con Seed se siente tan rápida?",
  "HomeFaq.fastAnswer":
    "Porque, una vez abierta, no espera al servidor para mostrarte lo que ya viste. La app guarda una copia de cada lista en el dispositivo, pinta la pantalla con ella al instante y la sustituye por la respuesta del servidor cuando llega. La búsqueda y los filtros de la lista de notas funcionan en el dispositivo. Al abrirse, la app comprueba primero tu sesión con el servidor, la primera visita descarga los datos, y guardar un cambio espera al servidor.",
  "HomeFaq.freeQuestion": "¿Seed es gratis de verdad?",
  "HomeFaq.freeAnswer":
    "Sí. Tiene licencia MIT: úsalo en tantos productos como quieras, comerciales o no, publica tu fork, sin necesidad de cuenta. Solo pagas el servidor que alquilas y los servicios que actives, como Stripe o un proveedor de correo.",
  "HomeFaq.stackQuestion": "¿Por qué Hono y Preact en lugar de Next.js?",
  "HomeFaq.stackAnswer":
    "Se basan en estándares web (<code>fetch</code>, <code>Request</code>, Web Crypto, módulos ES), arrancan rápido y tienen pocas dependencias, así que hay menos que actualizar y menos que se rompa. Si trabajas en el ecosistema de Next.js, te irá mejor un starter de Next.js; <compare>la comparativa</compare> recomienda algunos buenos.",
  "HomeFaq.clientQuestion": "¿Puedo usarlo en proyectos para clientes?",
  "HomeFaq.clientAnswer":
    "Sí. La licencia MIT lo permite, y así es como lo uso yo. Tu cliente no necesita una licencia propia.",
  "HomeFaq.productionQuestion": "¿Está listo para producción?",
  "HomeFaq.productionAnswer":
    "Sí. Dos de mis propios productos, Pursekin e Issuemill, funcionan con él, y cada cambio se prueba antes y después de incorporarse. Algunas partes aún no están hechas: <status>mira la lista</status>.",
  "HomeFaq.buildQuestion": "No sé programar. ¿Me lo puedes construir tú?",
  "HomeFaq.buildAnswer":
    "Sí. Construyo productos con Seed desde {price}, con todo a tu nombre. <link>Mira lo que recibes</link>.",
  "HomeHero.title": "Todo lo que tu app necesita antes de su primera función",
  "HomeHero.lead":
    "Seed es el starter SaaS gratuito en el que se apoyan productos reales. El registro, los pagos, los grupos y el panel de administración ya funcionan, así que solo construyes lo que hace único a tu producto.",
  "HomeHero.founders":
    "¿No sabes programar? Construyo productos con Seed para fundadores. <link>Mira lo que recibes y cuánto cuesta</link>.",
  "HomeHero.stack": "Licencia MIT · Deno, Node o Bun · un servidor con Docker Compose",
  "HomeHero.github": "Ver en GitHub",
  "HomeHero.demoTitle": "Seed en un minuto, de git clone al panel de administración",
  "HomeHero.demoCaption":
    "Demo de 1 minuto con subtítulos y música: clonar, arrancar, escribir una nota, abrir el panel de administración.",
  "HomeHero.aiPrompt":
    "Crea mi nuevo producto «Acme» a partir de https://github.com/spy4x/seed y ejecútalo en local",
  "HomeFeatures.eyebrow": "Qué incluye",
  "HomeFeatures.title": "Lo que ya funciona",
  "HomeFeatures.lead":
    "Cada parte de abajo funciona hoy y tiene pruebas en CI. El inicio de sesión con Google y GitHub y la facturación con Stripe necesitan tus propias claves, por eso están desactivados en la demo.",
  "HomeFeatures.signInTitle": "Registro e inicio de sesión",
  "HomeFeatures.signInLink": "Cómo funciona el inicio de sesión",
  "HomeFeatures.signInAlt":
    "La página de seguridad de un perfil: la contraseña, un botón Añadir una llave de acceso, la verificación en dos pasos activada y el principio de la lista de dispositivos con sesión iniciada.",
  "HomeFeatures.signInText":
    "Las personas inician sesión con su correo, Google, GitHub o una llave de acceso. Pueden configurar una app de autenticación, guardar códigos de recuperación y cerrar la sesión de cualquier dispositivo a distancia.",
  "HomeFeatures.billingTitle": "Pagos",
  "HomeFeatures.billingLink": "Cómo funciona la facturación",
  "HomeFeatures.billingText":
    "Cada grupo paga por miembro a través de Stripe, con un plan gratuito, periodos de prueba y tiempo extra cuando falla una tarjeta. El propietario ve el nuevo precio antes de invitar a nadie.",
  "HomeFeatures.realtimeTitle": "En vivo, incluso sin conexión",
  "HomeFeatures.realtimeLink": "Cómo funcionan el tiempo real y el modo sin conexión",
  "HomeFeatures.realtimeText":
    "Un cambio aparece al instante en cada pantalla abierta. La app se instala en el teléfono o la computadora, abre sin internet y envía tus cambios cuando vuelve la conexión.",
  "HomeFeatures.groupsTitle": "Grupos con roles",
  "HomeFeatures.groupsLink": "Cómo funcionan los grupos",
  "HomeFeatures.groupsText":
    "Cada cuenta empieza con un grupo. Invita a personas, da a cada una un rol, de lector a propietario, y restaura un grupo eliminado en un plazo de 30 días.",
  "HomeFeatures.adminTitle": "Panel de administración",
  "HomeFeatures.adminLink": "Recorre el panel de administración",
  "HomeFeatures.adminText":
    "Encuentra a cualquier persona, mira lo que ha pasado en su cuenta, reembolsa un pago o bloquéala. Las acciones arriesgadas piden confirmación y cada acción queda registrada.",
  "HomeFeatures.websiteTitle": "Sitio web público",
  "HomeFeatures.websiteLink": "Qué incluye el sitio web",
  "HomeFeatures.websiteText":
    "Este sitio es el ejemplo: página de inicio, precios, páginas legales, un blog con comentarios que apruebas antes de que aparezcan y un boletín, en nueve idiomas.",
  "HomeFeatures.all": "Todas las funciones, con capturas y estado",
  "HomeServer.text":
    "Docker Compose arranca la API, el worker, la aplicación web, Postgres, Valkey y Traefik con certificados automáticos. Las métricas y los logs van a VictoriaMetrics y VictoriaLogs con Grafana encima, y un contenedor de copias de seguridad guarda cada día una copia cifrada de la base de datos. Nada se cobra por petición, así que un pico de tráfico no te cuesta nada extra.",
  "HomeServer.skip":
    "No elijas Seed si quieres funciones serverless o Vercel: está hecho para un servidor que tú controlas.",
  "HomeQuickStart.agent": "O pídeselo a tu agente de IA: <prompt></prompt>.",
  "HomeQuickStart.terminal": "Terminal",
  "HomeQuickStart.guide": "Lee la guía paso a paso",
  "HomeStatus.eyebrow": "Estado sincero",
  "HomeStatus.title": "Dónde está hoy",
  "HomeStatus.lead":
    "Construyo Seed yo solo y tengo dos productos propios funcionando con él. Esto es lo que funciona, todo probado en CI, y lo que aún no está hecho.",
  "HomeStatus.works": "Funciona hoy",
  "HomeStatus.notBuilt": "Aún no está hecho",
  "HomeStatus.follow": "Sigue el progreso en GitHub",
  "HomeWho.eyebrow": "Quién construye Seed",
  "HomeWho.title": "Hecho por un ingeniero, para proyectos reales de clientes",
  "HomeWho.text":
    "Soy Anton Shubin, ingeniero full-stack sénior y líder técnico, freelance desde 2013 con mi empresa NeatSoft, en Singapur. Seed es la base que reconstruía una y otra vez para mis clientes, ahora reunida en un solo lugar. Mis propios productos funcionan con él, así que cuando algo se rompe, lo arreglo.",
  "HomeWho.build": "Encárgame tu producto",
  "HomeWho.about": "Sobre mí",
  "HomeWho.upwork": "Perfil de Upwork",
  "HomeWho.issues": "Issues en GitHub",
  "HomeFaq.eyebrow": "Preguntas",
  "HomeFaq.title": "Antes de empezar",
  "Hire.weeks": {
    "one": "{count} semana",
    "many": "{count} semanas",
    "other": "{count} semanas",
  },
  "Hire.seedFree": "Seed sigue siendo gratis y con licencia MIT, me contrates o no.",
  "BuiltOnSeed.eyebrow": "Hecho con Seed",
  "BuiltOnSeed.title": "Dos de mis propios productos están hechos con él",
  "BuiltOnSeed.pursekin":
    "Una app de finanzas para una persona o una familia, con cualquier combinación de monedas. La demo se abre sin cuenta y cualquiera puede registrarse.",
  "BuiltOnSeed.pursekinDemo": "Abrir la demo de Pursekin",
  "BuiltOnSeed.issuemill":
    "Pone a trabajar a mis agentes de IA de programación en issues de GitHub, con una revisión antes de que entre cada cambio. Lo uso todos los días, y aún no acepta usuarios nuevos.",
  "BuiltOnSeed.issuemillLink": "Sobre Issuemill",
  "BuiltOnSeed.status": "Qué funciona hoy y qué aún no está hecho",
  "BuiltOnSeed.all": "Todos los productos hechos con Seed",
  "BuiltWith.title": "Hecho con Seed: productos que funcionan con él",
  "BuiltWith.description":
    "Pursekin e Issuemill, dos productos míos, están hechos con Seed, el starter SaaS gratuito. Mira qué le dio Seed a cada uno y qué añadió cada uno.",
  "BuiltWith.crumb": "Hecho con Seed",
  "BuiltWith.heading": "Productos hechos con Seed",
  "BuiltWith.lead":
    "Los dos productos de esta página son míos. Los construyo con Seed, así que cada carencia que encuentro la arreglo primero en Seed. Esto es lo que cada uno tomó de él y lo que añadió.",
  "BuiltWith.gave": "Lo que le dio Seed",
  "BuiltWith.added": "Lo que añadió",
  "BuiltWith.visit": "Visitar <name>{site}</name>",
  "BuiltWith.demo": "Abrir la demo",
  "BuiltWith.code": "Código en GitHub",
  "BuiltWith.end": "¿Quieres crear el tuyo? <link>Empieza un producto con Seed</link>",
  "BuiltWith.pursekin":
    "Una app de finanzas para una persona o una familia, con cualquier combinación de monedas.",
  "BuiltWith.pursekinStatus":
    "La demo se abre sin cuenta. Cualquiera puede registrarse en su versión de pago en la nube.",
  "BuiltWith.pursekinGave":
    "Inicio de sesión, hogares como grupos con roles, sincronización en vivo en todos los dispositivos, la app sin conexión, nueve idiomas, el panel de administración y el despliegue en un solo servidor.",
  "BuiltWith.pursekinAdded":
    "Cuentas en cualquier moneda con un total único, presupuestos, transferencias, pagos recurrentes, exportación a hoja de cálculo y un bot de Telegram.",
  "BuiltWith.pursekinAlt":
    "Resumen de Pursekin de un hogar de ejemplo en los últimos 30 días: 3800,00 € de ingresos, 1534,20 € de gastos y 2265,80 € ahorrados.",
  "BuiltWith.issuemill":
    "Pone a trabajar a mis agentes de IA de programación en issues de GitHub, con una revisión antes de que entre cada cambio.",
  "BuiltWith.issuemillStatus":
    "Lo uso todos los días. Aún no acepta usuarios nuevos, y su código es privado.",
  "BuiltWith.issuemillGave":
    "Inicio de sesión, el panel de administración, su sitio web en nueve idiomas y el despliegue en un solo servidor.",
  "BuiltWith.issuemillAdded":
    "Tomar issues, ejecutar los agentes, la revisión antes de cada merge y un panel con cada ejecución.",
  "TwoPaths.title": "Dos formas de empezar",
  "TwoPaths.selfTitle": "Constrúyelo tú",
  "TwoPaths.selfText": "Gratis con la licencia MIT, con todas las funciones.",
  "TwoPaths.tests": {
    "one": "{count} archivo de pruebas, ejecutado en CI",
    "many": "{count} archivos de pruebas, todos ejecutados en CI",
    "other": "{count} archivos de pruebas, todos ejecutados en CI",
  },
  "TwoPaths.hireTitle": "Encárgamelo",
  "TwoPaths.hirePrice":
    "Tu producto con Seed, desde {price}. Una primera versión en {weeks} como mínimo.",
  "TwoPaths.hireOwned": "Código, cuentas y servidores a tu nombre desde el primer día",
  "TwoPaths.hireRefund": "Reembolso en los primeros cinco días si no funciona",
  "TwoPaths.hireFixes": "Errores corregidos gratis durante 30 días",
  "TwoPaths.hireAction": "Mira lo que recibes",
  "FeatureTierSettled.eyebrow": "Resuelto para ti",
  "FeatureTierSettled.title": "Un starter SaaS con grupos y facturación ya conectados",
  "FeatureTierSettled.lead":
    "Cuentas, grupos y dinero: lo que todo producto necesita antes de su primera función, y lo más fácil de hacer mal.",
  "FeatureTierSettled.status":
    "Con pruebas en CI. El inicio de sesión con Google y GitHub y Stripe necesitan tus propias claves, por eso están desactivados en la demo.",
  "FeatureTierReady.eyebrow": "Listo cuando lo necesites",
  "FeatureTierReady.title": "Tiempo real, modo sin conexión y trabajo en segundo plano",
  "FeatureTierReady.lead":
    "Lo que la mayoría de los starters deja fuera porque es difícil: actualizaciones en vivo, una aplicación que funciona sin red y trabajo que no se puede perder.",
  "FeatureTierReady.status":
    "Sin conexión puedes editar notas y etiquetas; las demás listas se abren sin conexión con lo último que mostraron.",
  "FeatureTierRuntime.eyebrow": "Runtime",
  "FeatureTierRuntime.nav": "Runtimes",
  "FeatureTierRuntime.title": "Funciona con Deno, Node y Bun",
  "FeatureTierRuntime.lead":
    "La API, el worker y el sitio web funcionan sin cambios con Deno, Node y Bun, y la CI los arranca en los tres con cada cambio. Una sola línea del archivo de entorno, APP_RUNTIME, elige el runtime. El código se basa en estándares web (fetch, Request, Web Crypto, WebSocket, módulos ES); las tareas y pruebas propias de Seed se ejecutan con Deno, que npm o Bun instalan por ti. En octubre de 2026, el equipo de Deno <announced>anunció</announced> un año más de soporte con versiones mensuales de corrección de errores y de seguridad, y después dejará de desarrollarlo; Deno sigue siendo de código abierto.",
  "FeatureTierRuntime.pick": "Cómo elegir el runtime",
  "FeatureTierOperations.eyebrow": "Operaciones",
  "FeatureTierOperations.title": "Ponlo en marcha, vigílalo y atiende a quienes lo usan",
  "FeatureTierOperations.lead":
    "Un servidor que alquilas, las herramientas para ver qué hace y un área donde tus operadores ayudan a quienes usan tu producto.",
  "FeatureTierOperations.status":
    "Cada módulo de abajo ya está disponible. Lo que aún no está hecho aparece debajo de cada uno.",
  "FeatureVisuals.deployCaption":
    "Resumido: se omite la salida de rsync y Compose entre los pasos.",
  "FeatureVisuals.services": "Servicios en el servidor",
  "FeatureVisuals.serviceFiles": "Almacén de archivos Garage",
  "FeatureVisuals.serviceBackups": "Copias de seguridad con restic",
  "Loops.realtimeName": "Sincronización en tiempo real",
  "Loops.realtimeTitle":
    "Una nota guardada en la ventana izquierda aparece en la derecha en menos de un segundo, sin recargar.",
  "Loops.realtimeCaption": "Dos ventanas, una cuenta. Guarda en una y la otra se actualiza sola.",
  "Loops.offlineName": "Edición sin conexión",
  "Loops.offlineTitle":
    "La app se queda sin conexión, se edita una nota y, al reconectar, el selector de conflictos pregunta qué versión conservar.",
  "Loops.offlineCaption":
    "Los cambios sin conexión esperan en una bandeja de salida. Si alguien cambió la misma nota, eliges qué versión conservar.",
  "Loops.shortcutsName": "Atajos de teclado",
  "Loops.shortcutsTitle":
    "Ctrl+K abre la paleta de comandos. Una búsqueda con una errata, otra en cirílico y otra con la distribución de teclado equivocada encuentran la misma acción, que después se ejecuta.",
  "Loops.shortcutsCaption":
    "Pulsa Ctrl+K (⌘K en un Mac). La búsqueda perdona erratas, el cirílico y la distribución de teclado equivocada.",
  "Loops.speedName": "Pantallas al instante",
  "Loops.speedTitle":
    "Los mismos clics en dos ventanas. A la izquierda, una app típica muestra un indicador de carga antes de abrir cada nota; a la derecha, Seed abre cada nota al momento.",
  "Loops.speedCaption":
    "Los mismos clics en las dos ventanas. La app típica espera al servidor cada vez; Seed abre las notas desde la copia en el dispositivo.",
  "Loops.speedUsualLabel": "Una app típica",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "AdminTour.title": "Panel de administración para tu SaaS: usuarios, facturación, auditoría",
  "AdminTour.description":
    "El panel de administración de Seed: encuentra a una persona, cierra sus sesiones, reembolsa un pago, vuelve a ejecutar una tarea fallida. Las acciones arriesgadas piden confirmación y todas quedan registradas. Gratis, MIT.",
  "AdminTour.heroTitle": "Un panel de administración para quienes gestionan tu producto",
  "AdminTour.heroLead":
    "Seed incluye un área para operadores en su propio host. Tus operadores encuentran a una persona, ven sus métodos de inicio de sesión, sus sesiones y sus grupos, y la ayudan: cierran una sesión, envían un correo para restablecer la contraseña o reembolsan un pago. Las acciones arriesgadas piden confirmación y cada acción queda en el registro de auditoría.",
  "AdminTour.code": "Ver el código de la app de administración",
  "AdminTour.dashboard": "Panel",
  "AdminTour.dashboardText": "Personas, registros, quién está activo, grupos y notas en 30 días.",
  "AdminTour.stats": "Estadísticas",
  "AdminTour.statsText": "Visitas al sitio y clics de pedido desde tu Umami. Solo totales.",
  "AdminTour.users": "Usuarios",
  "AdminTour.usersText":
    "Busca a una persona, bloquéala, cierra una sesión o envíale un correo para restablecer la contraseña.",
  "AdminTour.groups": "Grupos",
  "AdminTour.groupsText": "Miembros, invitaciones y archivos. Borra un archivo o cambia el dueño.",
  "AdminTour.billing": "Facturación",
  "AdminTour.billingText": "Quién paga y cuánto ganas. Reembolsa, regala tiempo o cancela.",
  "AdminTour.newsletter": "Boletín",
  "AdminTour.newsletterText": "Quién está suscrito y qué se envió. Exporta la lista en CSV.",
  "AdminTour.blog": "Blog",
  "AdminTour.blogText":
    "Entradas del sitio en cada idioma, del borrador a la publicación, compartidas en tus canales automáticamente. Los comentarios de los lectores esperan tu aprobación.",
  "AdminTour.contactLinks": "Enlaces de contacto",
  "AdminTour.contactLinksText": "Dónde te contactan, en el pie del sitio, sin desplegar.",
  "AdminTour.feedback": "Comentarios",
  "AdminTour.feedbackText":
    "Lo que la gente envía desde la app, con su página y su nota. Puedes responder por correo.",
  "AdminTour.catalog": "Catálogo",
  "AdminTour.catalogText":
    "Una tienda opcional: artículos, precios, tallas, fotos y enlaces para compartir.",
  "AdminTour.audit": "Registro de auditoría",
  "AdminTour.auditText": "Cada inicio de sesión, cambio y acción de operador. Exportable a CSV.",
  "AdminTour.jobs": "Tareas",
  "AdminTour.jobsText": "Cada tarea en segundo plano. Vuelve a ejecutar una fallida o cancélala.",
  "AdminTour.imports": "Importaciones",
  "AdminTour.importsText":
    "Las importaciones de archivos de todos los grupos: cifras, duración y el motivo de un fallo. Nunca el contenido del archivo.",
  "AdminTour.system": "Sistema",
  "AdminTour.systemText": "El estado de la base de datos, la caché, la cola de tareas y la copia.",
  "AdminTour.tokens": "Tokens de API",
  "AdminTour.tokensText":
    "Cada token de API y cada app aprobada, de quién es y cuándo se usó por última vez.",
  "AdminTour.operator": "Operador",
  "AdminTour.operatorText":
    "Soporte diario: buscar personas, cerrar sesiones, enviar correos para restablecer la contraseña, gestionar grupos.",
  "AdminTour.supervisor": "Supervisor",
  "AdminTour.supervisorText":
    "Además, reembolsa pagos, cancela una suscripción al momento y cede un grupo a otro miembro.",
  "AdminTour.administrator": "Administrador",
  "AdminTour.administratorText": "Además, asigna roles, hasta uno por debajo del suyo.",
  "AdminTour.guarantee2fa":
    "Al iniciar sesión en el área de administración se pide un código 2FA a cada operador que tenga la 2FA activada.",
  "AdminTour.guaranteeHidden":
    "Quien esté por debajo de operador ve «Página no encontrada», como si el área de administración no existiera.",
  "AdminTour.guaranteeLogged":
    "Las acciones arriesgadas piden confirmación y cada acción queda en el registro de auditoría.",
  "AdminTour.guaranteeView":
    "Un operador puede abrir la app tal como la ve una persona, en modo de solo lectura, durante 30 minutos. El inicio y el final quedan registrados.",
  "AdminTour.guaranteePrivate":
    "El área de administración muestra recuentos y datos de la cuenta, nunca el texto de las notas de una persona. Un operador ve ese texto en la vista de solo lectura.",
  "AdminTour.crumb": "Panel de administración",
  "AdminTour.meta": "{seconds} segundos · {sound} · Datos de ejemplo",
  "AdminTour.transcriptJump": "Leer lo que muestra el video",
  "AdminTour.modulesEyebrow": "Módulos",
  "AdminTour.modulesTitle": {
    "one": "{count} módulo, uno por tarea",
    "many": "{count} módulos, uno por tarea",
    "other": "{count} módulos, uno por tarea",
  },
  "AdminTour.modulesLead":
    "Cada módulo es una entrada en la barra de iconos del área de administración. Añade los tuyos copiando uno: los pasos están en <doc>docs/admin-modules.md</doc>.",
  "AdminTour.rolesEyebrow": "Roles",
  "AdminTour.rolesTitle": "Nadie actúa sobre un rol igual o superior",
  "AdminTour.rolesLead":
    "Los operadores trabajan por niveles. Un rol superior puede hacer todo lo que hace uno inferior, y nadie puede actuar sobre una persona con un rol igual o superior al suyo.",
  "AdminTour.transcriptTitle": "Qué muestra el video",
  "AdminTour.transcriptEnglish":
    "El video y sus subtítulos están en inglés, así que la lista de abajo también.",
  "AdminTour.sampleData": "Las personas y los grupos del video son datos de ejemplo inventados.",
  "AdminTour.download": "Descargar el video (MP4, {size})",
  "AdminTour.ctaTitle": "Lee el código y hazlo tuyo",
  "AdminTour.ctaLead":
    "La app de administración vive en el mismo repositorio que el producto, funciona en su propio host y es gratis con licencia MIT.",
  "AdminTour.tryTitle": "Prueba el panel de administración por tu cuenta",
  "AdminTour.tryLead":
    "Inicia sesión en el panel de administración de la demo en vivo con esta cuenta. Verás a las personas inventadas y a todos los que se registraron en la demo, con sus correos y direcciones IP. Todo se borra cada día. Los cambios en el sitio web y los correos a suscriptores reales están desactivados.",
  "AdminTour.tryEmail": "Correo electrónico",
  "AdminTour.tryPassword": "Contraseña",
  "AdminTour.tryOpen": "Abrir el panel de administración",
  "AdminVideo.soundLine": "Música, sin voz",
  "AdminVideo.soundLabel": "con música y sin voz",
  "AdminVideo.soundTranscript": "Suena música de fondo. No hay voz.",
  "AdminVideo.label": "El panel de administración de Seed, un video de {seconds} segundos {sound}",
  "AdminVideo.stillAlt":
    "Mira el video del panel de administración: la página de usuarios, con personas inventadas, su rol, su estado y cuándo se las vio por última vez.",
} satisfies Catalog

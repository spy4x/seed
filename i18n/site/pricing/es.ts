import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Founding.month": "{price} al mes",
  "Founding.year": "{price} al año",
  "Founding.memberMonth": "{price} por miembro al mes",
  "Founding.memberYear": "{price} por miembro al año",
  "Founding.either": "{month} o {year}",
  "Founding.orYear": "o {price}",
  "Founding.regular": "precio normal",
  "Founding.offer": "Precio fundador: quedan {count} de {places} plazas.",
  "Founding.kept":
    "Conserva este precio mientras sigas suscrito con el mismo periodo de facturación",
  "Founding.faqQuestion": "¿Qué es el precio fundador?",
  "Founding.faqAnswer":
    "Los primeros {places} grupos de pago pagan {price}, en lugar de {regular}. Conservan ese precio mientras sigan suscritos. Se pierde para siempre si la suscripción termina o si cambian entre pago mensual y anual. El número de plazas libres es el real. Un pago abierto reserva una plaza durante {minutes} minutos, así que el número puede volver a subir.",
  "Pricing.title": "Precios de Seed: un starter SaaS gratuito con licencia MIT",
  "Pricing.description":
    "Seed es gratis con licencia MIT, sin versión de pago. Ejecutarlo cuesta un servidor Linux al precio de tu proveedor, más los servicios que actives.",
  "Pricing.crumb": "Precios",
  "Pricing.savingMember":
    "{plan} cuesta {monthly} al mes o {yearly} al año por miembro. Cada miembro ahorra {saving} frente al pago mensual.",
  "Pricing.saving":
    "{plan} cuesta {monthly} al mes o {yearly} al año: {saving} menos que pagando cada mes.",
  "PricingFaq.paidQuestion": "¿Hay una versión de pago de Seed?",
  "PricingFaq.paidAnswer":
    "No. No hay versión pro, ni clave de licencia, ni funciones reservadas. Si quieres ayuda, contrátame: mi tiempo es lo único que vendo.",
  "PricingFaq.serverQuestion": "¿Cuánto cuesta un servidor?",
  "PricingFaq.serverAnswer":
    "Lo que cobre tu proveedor por una máquina Linux con Docker. Seed no tiene tarifas propias por usuario ni por petición.",
  "PricingFaq.oweQuestion": "¿Debo pagar algo si mi producto gana dinero?",
  "PricingFaq.oweAnswer":
    "No. La licencia MIT solo pide que mantengas su aviso de copyright y de licencia junto al código.",
  "PricingFaq.mvpQuestion": "¿De dónde sale {price}?",
  "PricingFaq.mvpAnswer":
    "Es el precio de partida de un MVP típico: registro, pagos, una API, un panel de administración y el despliegue. Tu presupuesto depende de las funciones que necesites y se fija antes de empezar el trabajo.",
  "PricingFaq.mvpLink": "Cómo se construye un MVP",
  "PricingFaq.referralQuestion": "¿Gano algo por invitar a un amigo?",
  "PricingFaq.referralAnswer":
    "Sí, con un plan de pago en la aplicación: comparte tu enlace de referido y ambos grupos reciben un mes gratis cuando el grupo de tu amigo pague. Seed en sí sigue siendo gratis.",
  "PricingHero.eyebrow": "Precios",
  "PricingHero.title": "Seed es gratis. Esto es lo que cuesta mantenerlo en marcha.",
  "PricingHero.lead":
    "Seed es un starter SaaS gratuito con licencia MIT, sin versión de pago y sin cuenta. Solo pagas el servidor que alquilas y los servicios opcionales, como Stripe.",
  "PricingFaq.title": "Sobre el precio",
  "PricingWays.eyebrow": "Qué pagas",
  "PricingWays.title": "Tres formas de usar Seed y lo que cuesta cada una",
  "PricingWays.lead":
    "Seed no tiene versión de pago ni clave de licencia. Me gano la vida creando productos para clientes con él, así que el código sigue siendo gratis.",
  "PricingWays.useTitle": "Usa Seed por tu cuenta",
  "PricingWays.useUnit": "Licencia MIT, sin cuenta",
  "PricingWays.useText":
    "Todo el código con licencia MIT, todas las funciones, todas las actualizaciones. Tantos productos como quieras, comerciales o no, incluidos proyectos para clientes.",
  "PricingWays.runTitle": "Llévalo a producción",
  "PricingWays.runPrice": "Un servidor",
  "PricingWays.runUnit": "al precio de tu proveedor",
  "PricingWays.runAction": "Leer la guía de despliegue",
  "PricingWays.runText":
    "Seed funciona en un servidor Linux que alquilas, y varios productos pueden compartirlo. Stripe, un proveedor de correo y el inicio de sesión con Google o GitHub son opcionales, y cada uno te cobra directamente.",
  "PricingWays.hireTitle": "Encárgame tu producto, hecho con Seed",
  "PricingWays.hirePrice": "Desde {price}",
  "PricingWays.hireUnit": "producto en marcha en un mínimo de {weeks}",
  "PricingWays.hireAction": "Mira cómo funciona",
  "PricingWays.hireText":
    "Tu producto desde la idea hasta el despliegue, en servidores a tu nombre. Un presupuesto para tu alcance antes de empezar a trabajar.",
  "PricingWays.other":
    "El resto de la ayuda también tiene precios públicos: una sesión de estrategia de 60 minutos cuesta {session}, y el trabajo continuo, {hourly} la hora o desde {retainer} al mes. Un precio «desde» se convierte en un presupuesto cerrado tras una llamada gratuita, antes de empezar, y un cambio de alcance tiene antes su propio presupuesto.",
  "DemoPlans.eyebrow": "Facturación funcionando",
  "DemoPlans.title": "Los planes de la demo: un ejemplo de la facturación que recibes",
  "DemoPlans.noticeTitle": "Estos no son los precios de Seed",
  "DemoPlans.notice":
    "Son los planes de la app de demo, leídos de su catálogo de planes, para que pruebes el pago, los periodos de prueba y la facturación por miembro. La demo te abre una cuenta de invitado; antes de pagar te pide añadir un método de inicio de sesión. Tu producto define sus propios planes en un archivo, <code>libs/domain/billing</code>.",
  "DemoPlans.choose": "Probar en la demo",
  "DemoPlans.chooseName": "Probar en la demo: {name}",
  "DemoPlans.recommended": "Recomendado",
  "DemoPlans.member": "miembro",
  "DemoPlans.trial": {
    "one": "{count} día de prueba gratis",
    "many": "{count} días de prueba gratis",
    "other": "{count} días de prueba gratis",
  },
  "DemoPlans.start":
    "En la demo empiezas con el plan Gratis y lo cambias en la página de facturación de tu grupo.",
  "DemoPlans.tax": "Los precios incluyen el IVA y los impuestos sobre las ventas que correspondan.",
  "DemoPlan.freeDescription": "Para probar.",
  "DemoPlan.freeNotes": "Hasta 10 notas por grupo",
  "DemoPlan.freeMembers": "Hasta 3 miembros por grupo",
  "DemoPlan.freeFiles": "100 archivos, 200 MB por grupo",
  "DemoPlan.freeGroups": "Hasta 3 grupos Gratis por persona",
  "DemoPlan.proDescription": "Para un grupo que depende de él.",
  "DemoPlan.proBilled": "Se factura por miembro, propietario incluido",
  "DemoPlan.proNotes": "Notas ilimitadas",
  "DemoPlan.proFiles": "Archivos ilimitados, 10 GB en total",
  "DemoPlan.proMembers": "Hasta 50 miembros",
  "DemoPlan.proRoles": "Convierte a miembros en editores o administradores",
  "Catalog.title": "Catálogo",
  "Catalog.intro": "Todo lo que vendemos, con precios, tallas y colores.",
  "Catalog.categories": "Categorías",
  "Catalog.all": "Todo",
  "Catalog.empty": "Aún no hay nada a la venta",
  "Catalog.emptyLead": "Los nuevos artículos aparecerán aquí en cuanto estén listos.",
  "Catalog.categoryIntro": "{category}: precios, tallas y colores.",
  "CatalogItem.intro": "{item}: precio, tallas y colores.",
  "CatalogItem.photos": "Fotos",
  "CatalogItem.material": "Material",
  "CatalogItem.fit": "Corte",
  "CatalogItem.care": "Cuidados",
  "CatalogItem.inStock": "{choice}: disponible",
  "CatalogItem.soldOut": "{choice}: agotado",
} satisfies Catalog

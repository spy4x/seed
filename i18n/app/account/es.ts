import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "NotificationsScreen.loadFailed": "No se pudieron cargar las notificaciones",
  "NotificationsScreen.loadMoreFailed": "No se pudieron cargar más notificaciones",
  "NotificationsScreen.readFailed": "No se pudo marcar como leída",
  "NotificationsScreen.readAllFailed": "No se pudieron marcar como leídas",
  "NotificationsScreen.invitedViewer":
    "Te invitaron a unirte a «<group>{group}</group>» con el rol de lector.",
  "NotificationsScreen.invitedEditor":
    "Te invitaron a unirte a «<group>{group}</group>» con el rol de editor.",
  "NotificationsScreen.invitedAdmin":
    "Te invitaron a unirte a «<group>{group}</group>» con el rol de administrador.",
  "NotificationsScreen.invitedOwner":
    "Te invitaron a unirte a «<group>{group}</group>» con el rol de propietario.",
  "NotificationsScreen.invitedMember":
    "Te invitaron a unirte a «<group>{group}</group>» como miembro.",
  "NotificationsScreen.roleViewer": "Ahora tienes el rol de lector en «<group>{group}</group>».",
  "NotificationsScreen.roleEditor": "Ahora tienes el rol de editor en «<group>{group}</group>».",
  "NotificationsScreen.roleAdmin":
    "Ahora tienes el rol de administrador en «<group>{group}</group>».",
  "NotificationsScreen.roleOwner":
    "Ahora tienes el rol de propietario en «<group>{group}</group>».",
  "NotificationsScreen.roleMember": "Ahora eres miembro en «<group>{group}</group>».",
  "NotificationsScreen.invited": "Te invitaron a unirte a «<group>{group}</group>».",
  "NotificationsScreen.invitedUnnamed": "Te invitaron a unirte a un grupo.",
  "NotificationsScreen.roleChanged": "Cambió tu rol en «<group>{group}</group>».",
  "NotificationsScreen.roleChangedUnnamed": "Cambió tu rol en un grupo.",
  "NotificationsScreen.removed": "Te quitaron de «<group>{group}</group>».",
  "NotificationsScreen.removedUnnamed": "Te quitaron de un grupo.",
  "NotificationsScreen.owned": "«<group>{group}</group>» ahora es tuyo.",
  "NotificationsScreen.ownedUnnamed": "Ahora tienes la propiedad de un grupo.",
  "NotificationsScreen.reminderFirstNote":
    "No pierdas la nota que acabas de escribir. Por ahora solo está en este navegador. Añade un método de inicio de sesión para abrirla en cualquier dispositivo.",
  "NotificationsScreen.reminderThirdVisit":
    "¿Quieres usar esta cuenta en tus otros dispositivos? Ahora mismo solo este navegador puede abrirla. Añade un método de inicio de sesión para usarla donde quieras.",
  "NotificationsScreen.reminderInvite":
    "Añade un método de inicio de sesión para invitar a personas: quienes reciban la invitación verán quién los invitó. Después, invítalos desde los ajustes del grupo.",
  "NotificationsScreen.reminderKeep":
    "Añade un método de inicio de sesión para conservar tu cuenta.",
  "NotificationsScreen.exportReady": "Tus datos están listos. Descárgalos desde tu perfil.",
  "NotificationsScreen.exportReadyUntil":
    "Tus datos están listos. Descárgalos desde tu perfil antes del {date}.",
  "NotificationsScreen.unknown": "Tienes una notificación nueva.",
  "NotificationsScreen.title": "Notificaciones",
  "NotificationsScreen.unread": {
    "one": "{count} sin leer",
    "many": "{count} sin leer",
    "other": "{count} sin leer",
  },
  "NotificationsScreen.readAll": "Marcar todo como leído",
  "NotificationsScreen.loading": "Cargando…",
  "NotificationsScreen.empty": "Estás al día.",
  "NotificationsScreen.emptyText": "Aquí verás las invitaciones y los cambios en tus grupos.",
  "NotificationsScreen.loadMore": "Cargar más",
  "NotificationsScreen.unreadMark": "Sin leer:",
  "Preferences.example": "Así se ven las fechas y horas: <value>{date}</value>.",
  "Preferences.conflict":
    "Otro dispositivo acaba de cambiar estos ajustes. Ahora ves los valores que guardó.",
  "Preferences.language": "Idioma",
  "Preferences.changeLanguage": "Cambiar idioma",
  "Preferences.formats": "Formatos",
  "Preferences.formatsHint":
    "Cómo se ven las fechas, las horas y los números. No cambia el idioma.",
  "Preferences.formatsPlaceholder": "Busca por idioma o país",
  "Preferences.formatsEmpty": "Ningún formato coincide con «{query}».",
  "Preferences.automatic": "Automático: {value}",
  "Preferences.automaticSearch": "automático dispositivo",
  "Preferences.timeZone": "Zona horaria",
  "Preferences.timeZoneHint":
    "La zona horaria que elijas se aplica en todos tus dispositivos. «Automático» usa la de cada dispositivo.",
  "Preferences.timeZonePlaceholder": "Busca por ciudad",
  "Preferences.timeZoneEmpty":
    "Ninguna zona horaria coincide con «{query}». Prueba con una ciudad o un desfase como GMT+2.",
  "Preferences.clock": "Reloj",
  "Preferences.clockFromFormat": "Según el formato ({clock})",
  "Preferences.clock12": "12 horas",
  "Preferences.clock24": "24 horas",
  "Preferences.firstDay": "Primer día de la semana",
  "Preferences.firstDayFromFormat": "Según el formato ({day})",
  "Preferences.deviceZone": "Este dispositivo usa la hora de {city} ({offset}).",
  "Preferences.useZone": "Usar la hora de {city}",
  "Preferences.keepZone": "Mantener la hora de {city}",
  "Preferences.theme": "Tema",
  "Preferences.themeSystem": "Sistema",
  "Preferences.themeLight": "Claro",
  "Preferences.themeDark": "Oscuro",
  "Preferences.themeSystemLight": "Sistema (claro en este dispositivo)",
  "Preferences.themeSystemDark": "Sistema (oscuro en este dispositivo)",
  "Preferences.failedNetwork":
    "No se pudo guardar el cambio. Revisa tu conexión y vuelve a intentarlo.",
  "Preferences.failedOffline":
    "Estás sin conexión, así que no se guardó nada. Vuelve a intentarlo cuando vuelvas a tener conexión.",
  "Preferences.failedInvalid": "Elige cada valor de su lista.",
  "Preferences.updatedElsewhere": "Se actualizaron las preferencias desde otro dispositivo.",
  "Preferences.saved": "Guardado",
  "ProfileAccount.name": "Nombre",
  "ProfileAccount.notSet": "Sin definir",
  "ProfileAccount.editName": "Editar<hidden> nombre</hidden>",
  "ProfileAccount.email": "Correo electrónico",
  "ProfileAccount.addEmail": "Añadir<hidden> correo electrónico</hidden>",
  "ProfileAccount.changeEmail": "Cambiar<hidden> correo electrónico</hidden>",
  "ProfileAccount.editTitle": "Editar nombre",
  "ProfileAccount.firstName": "Nombre",
  "ProfileAccount.lastName": "Apellidos",
  "ProfileAccount.save": "Guardar",
  "ProfileAccount.noneUsername": "Ninguno. Inicias sesión con tu nombre de usuario.",
  "ProfileAccount.none": "Ninguno.",
  "ProfileAccount.noneProvider": "Ninguno. {provider} no compartió un correo verificado.",
  "ProfileAccount.loadingEmail": "Cargando tu correo electrónico",
  "ProfileAccount.pendingEmail":
    "La nueva dirección <email>{email}</email> está esperando su código.",
  "ProfileExport.asking": "Solicitando…",
  "ProfileExport.never":
    "Un ZIP con los datos de tu cuenta en archivos JSON y CSV, incluidos tu perfil, tus grupos y tus notas. Tarda unos minutos y te avisaremos por correo cuando esté listo.",
  "ProfileExport.neverPlain":
    "Un ZIP con los datos de tu cuenta en archivos JSON y CSV, incluidos tu perfil y tus grupos. Tarda unos minutos y te avisaremos por correo cuando esté listo.",
  "ProfileExport.download": "Descargar mis datos",
  "ProfileExport.preparing":
    "Estamos preparando tu archivo. Te avisaremos por correo y con una notificación cuando esté listo.",
  "ProfileExport.ready":
    "<hidden>Tu archivo está listo. </hidden>Listo: {size}, disponible hasta el <day></day>.",
  "ProfileExport.changed":
    "¿Cambiaste algo desde entonces? <button>Prepara un archivo nuevo.</button>",
  "ProfileExport.downloadZip": "Descargar ZIP",
  "ProfileExport.expired": "Tu último archivo caducó el <day></day>.",
  "ProfileExport.prepareNew": "Preparar un archivo nuevo",
  "ProfileExport.failed": "No pudimos preparar tu archivo. Vuelve a intentarlo.",
  "ProfileExport.label": "Tus datos",
  "ProfileExport.network":
    "No se pudo solicitar tu archivo. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileExport.tooSoonToday":
    "Puedes solicitar un archivo al día. Vuelve a intentarlo hoy después de las {time}.",
  "ProfileExport.tooSoonTomorrow":
    "Puedes solicitar un archivo al día. Vuelve a intentarlo mañana después de las {time}.",
  "DigestUnsubscribe.title": "Dejar de recibir el resumen semanal",
  "DigestUnsubscribe.question": "¿Dejar de recibir el resumen semanal por correo?",
  "DigestUnsubscribe.submit": "Dejar de recibir el resumen",
  "DigestUnsubscribe.unsubscribing": "Un momento…",
  "DigestUnsubscribe.unavailable":
    "No pudimos desactivar el resumen ahora mismo. Inténtalo de nuevo más tarde.",
  "DigestUnsubscribe.doneTitle": "El resumen está desactivado",
  "DigestUnsubscribe.doneText": "Ya no recibirás el resumen semanal por correo.",
  "DigestUnsubscribe.settings": "Ajustes de notificaciones",
  "DigestUnsubscribe.invalidTitle": "Este enlace no funciona",
  "DigestUnsubscribe.invalidText":
    "El enlace está incompleto o ya no funciona. Abre el enlace del último resumen que recibiste por correo.",
  "ProfileNotifications.emptyTitle": "Todavía no hay dispositivos",
  "ProfileNotifications.emptyText": "Añade este navegador para recibir notificaciones en él.",
  "ProfileNotifications.unknownDevice": "Dispositivo desconocido",
  "ProfileNotifications.thisDevice": "Este dispositivo",
  "ProfileNotifications.added": "Añadido el {date}",
  "ProfileNotifications.remove": "Quitar<hidden> {device}, añadido el {date}</hidden>",
  "ProfileNotifications.working": "Un momento…",
  "ProfileNotifications.add": "Añadir este dispositivo",
  "ProfileNotifications.unsupported":
    "Este navegador o esta app no puede recibir notificaciones push.",
  "ProfileWeeklyDigest.title": "Resumen semanal",
  "ProfileWeeklyDigest.on": "Resumen semanal por correo",
  "ProfileWeeklyDigest.onHint": "Lo que otros cambiaron en tus grupos, una vez por semana.",
  "ProfileWeeklyDigest.weekday": "Día",
  "ProfileWeeklyDigest.hour": "Hora",
  "ProfileWeeklyDigest.save": "Guardar",
  "ProfileWeeklyDigest.next": "Próximo resumen: {date}",
  "ProfileWeeklyDigest.loadFailed":
    "Ahora no se puede leer tu ajuste del resumen. Inténtalo de nuevo más tarde.",
  "ProfileWeeklyDigest.saveFailed":
    "Ahora no se puede guardar tu ajuste del resumen. Inténtalo de nuevo más tarde.",
  "ProfilePicture.network": "No se pudo subir tu foto. Revisa tu conexión y vuelve a intentarlo.",
  "ProfilePicture.offline": "Estás sin conexión. Sube tu foto cuando vuelvas a tener conexión.",
  "ProfilePicture.removeFailed":
    "No se pudo quitar tu foto. Revisa tu conexión y vuelve a intentarlo.",
  "ProfilePicture.type": "{name} no es una imagen JPEG, PNG, WebP ni HEIC. Elige una de esas.",
  "ProfilePicture.size": "{name} ocupa {size}. Elige una imagen de {max} como máximo.",
  "ProfilePicture.content":
    "{name} no es una imagen de verdad, así que no la usamos. Elige otro archivo.",
  "ProfilePicture.pending": "Espera a que terminen las subidas en curso y vuelve a intentarlo.",
  "ProfilePicture.budget": "Llegaste al límite de subidas por hora. Inténtalo más tarde.",
  "ProfilePicture.saved": "Foto de perfil guardada.",
  "ProfilePicture.removed": "Foto de perfil quitada.",
  "ProfilePicture.preparing": "Preparando tu foto…",
  "ProfilePicture.refused": "No pudimos usar esa foto. Elige otra.",
  "ProfilePicture.label": "Foto de perfil",
  "ProfilePicture.rule": "JPEG, PNG, WebP o HEIC, de hasta {max}.",
  "ProfilePicture.changeHidden": "Cambiar<hidden> la foto de perfil</hidden>",
  "ProfilePicture.uploadHidden": "Subir<hidden> una foto de perfil</hidden>",
  "ProfilePicture.uploading": "Subiendo…",
  "ProfilePicture.removeHidden": "Quitar<hidden> la foto de perfil</hidden>",
  "ProfilePicture.removeTitle": "¿Quitar tu foto de perfil?",
  "ProfilePicture.removeText":
    "En su lugar se mostrarán tus iniciales, aquí y en todos tus grupos.",
  "ProfilePicture.removeButton": "Quitar foto",
  "ProfileScreen.profileFailed":
    "No se pudo guardar tu nombre. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileScreen.passwordFailed":
    "No se pudo cambiar tu contraseña. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileScreen.passwordSetFailed":
    "No se pudo establecer tu contraseña. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileScreen.totpFinishFailed":
    "No se pudo activar la verificación en dos pasos. Revisa el código de tu app y vuelve a intentarlo.",
  "ProfileScreen.totpDisableFailed":
    "No se pudo desactivar la verificación en dos pasos. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileScreen.pushFailed":
    "No se pudo añadir este dispositivo. Permite las notificaciones de este sitio en tu navegador y vuelve a intentarlo.",
  "ProfileScreen.pushRemoveFailed":
    "No se pudo quitar este dispositivo. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileScreen.pushUnavailable":
    "Ahora no se puede añadir este dispositivo. Vuelve a intentarlo más tarde.",
  "ProfileScreen.account": "Cuenta",
  "ProfileScreen.accountText": "Tu foto, tu nombre, tu correo y una copia de tus datos.",
  "ProfileScreen.security": "Acceso y seguridad",
  "ProfileScreen.securityText": "Cómo inicias sesión y dónde está abierta tu cuenta.",
  "ProfileScreen.region": "Idioma y región",
  "ProfileScreen.regionText": "Tu idioma y cómo se ven las fechas, las horas y los números.",
  "ProfileScreen.appearance": "Apariencia",
  "ProfileScreen.appearanceText": "Cómo se ve la app en este dispositivo.",
  "ProfileScreen.notifications": "Notificaciones",
  "ProfileScreen.notificationsText": "Dónde te avisamos cuando algo cambia en tus grupos.",
  "ProfileScreen.apiTokens": "Tokens de API y apps",
  "ProfileScreen.apiTokensText":
    "Deja que un script, un asistente de IA u otro servicio use uno de tus grupos sin tu contraseña.",
  "ProfileScreen.dangerZone": "Eliminar cuenta",
  "ProfileScreen.dangerZoneText": "Elimina tu cuenta y todo lo que solo tú puedes ver.",
  "ProfileScreen.codeTitle": "Escribe tu código de un solo uso",
  "ProfileScreen.codeText": "Escribe el código de tu app de autenticación para abrir tu perfil.",
  "ProfileScreen.signInTitle": "Inicia sesión para ver tu perfil",
  "ProfileScreen.signInText": "Inicia sesión para ver tu nombre, tu contraseña y tus dispositivos.",
  "ProfileScreen.createAccount": "Crear una cuenta",
  "ProfileScreen.twoFactorOn": "2FA activada",
  "ProfileScreen.twoFactorOff": "2FA desactivada",
  "ProfileScreen.title": "Perfil",
  "ProfileScreen.noName": "Sin nombre",
  "ProfileScreen.push": "Notificaciones push",
  "ProfileScreen.pushText":
    "Recibe avisos en tus navegadores y teléfonos, incluso con la app cerrada.",
  "ProfileScreen.passkeys": {
    "one": "una llave de acceso",
    "many": "llaves de acceso",
    "other": "llaves de acceso",
  },
  "ProfileSecurity.setPasswordHidden": "Establecer<hidden> contraseña</hidden>",
  "ProfileSecurity.changePasswordHidden": "Cambiar<hidden> contraseña</hidden>",
  "ProfileSecurity.noPassword": "Ninguna. Inicias sesión con {names}.",
  "ProfileSecurity.passwordAsked": "Se te pide cuando inicias sesión en un dispositivo nuevo.",
  "ProfileSecurity.twoFactor": "Verificación en dos pasos",
  "ProfileSecurity.saveCodes": "Guarda tus códigos de recuperación",
  "ProfileSecurity.codesHint":
    "Si pierdes el acceso a tu app de autenticación, usa uno de estos códigos para iniciar sesión. Cada código solo se puede usar una vez. Guárdalos en un lugar seguro. No volverás a verlos.",
  "ProfileSecurity.downloadCodes": "Descargar códigos",
  "ProfileSecurity.savedCodes": "Ya guardé mis códigos",
  "ProfileSecurity.twoFactorText":
    "Al iniciar sesión también se pide un código de una app de autenticación, así que una contraseña filtrada no basta.",
  "ProfileSecurity.app": "App de autenticación",
  "ProfileSecurity.on": "Activada",
  "ProfileSecurity.onText":
    "Al iniciar sesión se te pide un código, salvo que uses una llave de acceso.",
  "ProfileSecurity.off": "Desactivada",
  "ProfileSecurity.turnOffHidden": "Desactivar<hidden> la verificación en dos pasos</hidden>",
  "ProfileSecurity.turnOnHidden": "Activar<hidden> la verificación en dos pasos</hidden>",
  "ProfileSecurity.setTitle": "Establecer una contraseña",
  "ProfileSecurity.changeTitle": "Cambiar contraseña",
  "ProfileSecurity.setText":
    "Añade una contraseña para iniciar sesión también con tu correo electrónico.",
  "ProfileSecurity.setNeedsEmail":
    "Para iniciar sesión con contraseña necesitas un correo electrónico, y esta cuenta todavía no tiene ninguno. Añádelo primero y luego vuelve aquí para establecer tu contraseña.",
  "ProfileSecurity.setNeedsCode":
    "Para iniciar sesión con contraseña necesitas tu correo electrónico. Primero verifica <email>{email}</email> con el código que te enviamos a esa dirección y luego vuelve aquí para establecer tu contraseña.",
  "ProfileSecurity.addEmail": "Añadir correo electrónico",
  "ProfileSecurity.codeFromAuthenticator": "Código de tu app de autenticación",
  "ProfileSecurity.updating": "Actualizando…",
  "ProfileSecurity.setButton": "Establecer contraseña",
  "ProfileSecurity.turnOnTitle": "Activar la verificación en dos pasos",
  "ProfileSecurity.turnOnText":
    "Una vez activada, al iniciar sesión también se te pedirá un código de tu app de autenticación, y se cerrará la sesión en tus otros dispositivos.",
  "ProfileSecurity.turnOnPassword":
    "Una vez activada, al iniciar sesión también se te pedirá un código de tu app de autenticación, y se cerrará la sesión en tus otros dispositivos. Escribe tu contraseña para confirmar que eres tú.",
  "ProfileSecurity.preparing": "Preparando…",
  "ProfileSecurity.scan":
    "Escanea el código con tu app de autenticación y escribe los seis dígitos que muestra.",
  "ProfileSecurity.qr": "Código QR para tu app de autenticación",
  "ProfileSecurity.key": "¿No puedes escanearlo? Introduce esta clave: <key>{key}</key>",
  "ProfileSecurity.codeFromApp": "Código de tu app",
  "ProfileSecurity.turningOn": "Activando…",
  "ProfileSecurity.turnOn": "Activar",
  "ProfileSecurity.turnOffTitle": "¿Desactivar la verificación en dos pasos?",
  "ProfileSecurity.usePasskey": "Usar mi inicio de sesión reciente con llave de acceso",
  "ProfileSecurity.turnOffWarning": "Al iniciar sesión ya no se pedirá un código.",
  "ProfileSecurity.passkeyRetry":
    "Si la última vez iniciaste sesión de otra forma o hace más de cinco minutos, vuelve a iniciar sesión con tu llave de acceso. Luego regresa e inténtalo de nuevo en los siguientes cinco minutos.",
  "ProfileSecurity.turnOffCode":
    "Al iniciar sesión ya no se pedirá un código. Escribe un código de tu app de autenticación para confirmar que eres tú. Puedes volver a activar la verificación en dos pasos cuando quieras.",
  "ProfileSecurity.turnOffPassword":
    "Al iniciar sesión solo se pedirá tu contraseña. Escríbela para confirmar que eres tú. Puedes volver a activar la verificación en dos pasos cuando quieras.",
  "ProfileSecurity.turningOff": "Desactivando…",
  "ProfileSecurity.turnOff": "Desactivar",
  "ProfileTelegram.title": "Telegram",
  "ProfileTelegram.statusFailed":
    "No se pudo cargar tu vinculación con Telegram. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileTelegram.codeFailed":
    "No se pudo crear un código de vinculación. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileTelegram.unlinkFailed":
    "No se pudo desvincular Telegram. Revisa tu conexión y vuelve a intentarlo.",
  "ProfileTelegram.theBot": "el bot",
  "ProfileTelegram.description":
    "Recibe tus notificaciones en un chat con {bot} y usa sus comandos allí.",
  "ProfileTelegram.chat": "Chat",
  "ProfileTelegram.linked": "Vinculado el <day></day>",
  "ProfileTelegram.notLinked": "Sin vincular",
  "ProfileTelegram.unlinkHidden": "Desvincular<hidden> Telegram</hidden>",
  "ProfileTelegram.link": "Vincular Telegram",
  "ProfileTelegram.unlinkTitle": "¿Desvincular Telegram?",
  "ProfileTelegram.unlinkText":
    "Las notificaciones dejarán de llegar a Telegram y {bot} ya no podrá actuar en tu nombre allí. Para volver a vincularlo, necesitarás un código nuevo.",
  "ProfileTelegram.open":
    "Abre el chat con <strong>{bot}</strong>, pulsa «Iniciar» y luego {button}. Esta ventana se cerrará cuando tu cuenta esté vinculada.",
  "ProfileTelegram.openButton": "Abrir Telegram",
  "ProfileTelegram.elsewhere": "¿Tienes Telegram en otro dispositivo? Envía este mensaje a {bot}:",
  "ProfileTelegram.message": "Mensaje para enviar",
  "ProfileTelegram.copy": "Copiar mensaje",
  "ProfileTelegram.copied": "Mensaje copiado",
  "ProfileTelegram.waiting": {
    "one": "Esperando a Telegram… El código sirve una sola vez, durante {count} minuto.",
    "many": "Esperando a Telegram… El código sirve una sola vez, durante {count} minutos.",
    "other": "Esperando a Telegram… El código sirve una sola vez, durante {count} minutos.",
  },
  "ProfileView.codeMissing": "Escribe el código de tu app de autenticación",
  "ProfileView.nameInvalid":
    "Usa de 1 a {max} caracteres en una sola línea, sin caracteres ocultos.",
  "ProfileView.telegramLinked": "Telegram vinculado",
  "ProfileView.telegramLinkedBody": "Ahora tus notificaciones llegan a Telegram.",
  "ProfileView.switched": "Iniciaste sesión en tu cuenta",
  "ProfileView.switchedMoved": {
    "one": "Se movió {count} grupo desde tu cuenta de invitado.",
    "many": "Se movieron {count} grupos desde tu cuenta de invitado.",
    "other": "Se movieron {count} grupos desde tu cuenta de invitado.",
  },
  "ProfileView.switchedDeleted": "Se eliminó tu cuenta de invitado.",
  "ProfileView.methodLinked": "Método de inicio de sesión vinculado",
  "ProfileView.methodAlreadyLinked": "El método de inicio de sesión ya estaba vinculado",
  "ProfileView.methodNotLinked": "No se vinculó el método de inicio de sesión",
  "ProfileView.unlinked": "{method} desvinculado",
  "ProfileView.methodUnlinked": "Método de inicio de sesión desvinculado",
  "ProfileView.unlinkedBody": "Se cerró la sesión en los dispositivos que lo usaron para entrar.",
  "ProfileView.signedOut": "Sesión cerrada",
  "ProfileView.deviceSignedOut": "Se cerró la sesión en ese dispositivo.",
  "ProfileView.othersSignedOut": "Se cerró la sesión en todos los demás dispositivos.",
  "ProfileView.profileSaved": "Perfil guardado",
  "ProfileView.profileSavedBody": "Tu perfil se actualizó.",
  "ProfileView.passwordChanged": "Contraseña cambiada",
  "ProfileView.tokensRevoked": {
    "one": "Se revocó tu token de API o tu app.",
    "many": "Se revocaron tus {count} tokens de API y apps.",
    "other": "Se revocaron tus {count} tokens de API y apps.",
  },
  "ProfileView.usePassword": "Usa la nueva contraseña la próxima vez que inicies sesión.",
  "ProfileView.passwordSet": "Contraseña establecida",
  "ProfileView.passwordSetBody":
    "Ahora también puedes iniciar sesión con tu correo electrónico y esta contraseña.",
  "ProfileView.accountDeleted": "Cuenta eliminada",
  "ProfileView.accountDeletedBody":
    "Se eliminará para siempre el {day}. Inicia sesión antes de esa fecha si quieres conservarla.",
  "ProfileView.guestDeleted": "Cuenta de invitado eliminada",
  "ProfileView.guestDeletedBody": "Todo su contenido se borró.",
  "ProfileView.emailVerified": "Correo verificado",
  "ProfileView.emailVerifiedBody": "Tu correo electrónico está verificado.",
  "ProfileView.tokenRevoked": "Token revocado",
  "ProfileView.tokenRevokedBody": "«{name}» ya no funciona.",
  "ProfileView.appRevoked": "Acceso revocado",
  "ProfileView.appRevokedBody": "{app} ya no puede usar tu grupo.",
  "ProfileView.credentialsDeleted": "Credenciales eliminadas",
  "ProfileView.credentialsDeletedBody": "«{name}» ya no puede conectarse.",
  "TelegramNotification.open": "Abrir",
  "TelegramBot.linkButton": "Vincular",
  "TelegramBot.confirmNameAddress":
    "¿Vincular este Telegram a la cuenta de {name} en {app} ({address})? Pulsa «{button}» solo si es tu propia cuenta. Si no lo pediste, ignora este mensaje.",
  "TelegramBot.confirmName":
    "¿Vincular este Telegram a la cuenta de {name} en {app}? Pulsa «{button}» solo si es tu propia cuenta. Si no lo pediste, ignora este mensaje.",
  "TelegramBot.confirmAddress":
    "¿Vincular este Telegram a una cuenta en {app} ({address})? Pulsa «{button}» solo si es tu propia cuenta. Si no lo pediste, ignora este mensaje.",
  "TelegramBot.confirmAnonymous":
    "¿Vincular este Telegram a una cuenta en {app} sin nombre ni correo? Pulsa «{button}» solo si es tu propia cuenta. Si no lo pediste, ignora este mensaje.",
  "TelegramBot.linked":
    "Listo: este chat está vinculado a tu cuenta. Ahora tus notificaciones llegarán aquí. Envía /help para ver lo que puedo hacer.",
  "TelegramBot.already": "Esta cuenta de Telegram ya está vinculada a tu cuenta.",
  "TelegramBot.taken":
    "Esta cuenta de Telegram está vinculada a otra cuenta. Envía primero /unlink y luego otra vez el código.",
  "TelegramBot.invalid": {
    "one":
      "Ese código no funciona. Puede que esté mal escrito, que ya se haya usado o que tenga más de {count} minuto. Genera uno nuevo en la app.",
    "many":
      "Ese código no funciona. Puede que esté mal escrito, que ya se haya usado o que tenga más de {count} minutos. Genera uno nuevo en la app.",
    "other":
      "Ese código no funciona. Puede que esté mal escrito, que ya se haya usado o que tenga más de {count} minutos. Genera uno nuevo en la app.",
  },
  "TelegramBot.stale": {
    "one":
      "Este botón ya no funciona: ya se usó, otro más reciente lo reemplazó, tiene más de {count} minuto, se restableció o cambió la contraseña de la cuenta, o la cuenta se eliminó o se bloqueó. Para vincular este chat, genera un código nuevo en la app.",
    "many":
      "Este botón ya no funciona: ya se usó, otro más reciente lo reemplazó, tiene más de {count} minutos, se restableció o cambió la contraseña de la cuenta, o la cuenta se eliminó o se bloqueó. Para vincular este chat, genera un código nuevo en la app.",
    "other":
      "Este botón ya no funciona: ya se usó, otro más reciente lo reemplazó, tiene más de {count} minutos, se restableció o cambió la contraseña de la cuenta, o la cuenta se eliminó o se bloqueó. Para vincular este chat, genera un código nuevo en la app.",
  },
  "TelegramBot.privateOnly": "Envíamelo en un chat privado.",
  "TelegramBot.codeSpent":
    "Ese código se envió donde otros pueden leerlo, así que ya no funciona. Genera uno nuevo en la app y envíamelo en un chat privado.",
  "TelegramBot.unlinked": "Desvinculado. Este chat ya no recibirá notificaciones de tu cuenta.",
  "TelegramBot.notLinked": "Esta cuenta de Telegram no está vinculada a ninguna cuenta.",
  "TelegramBot.howToLink":
    "Para vincular tu cuenta, abre {url}, elige «{action}» y envíame el código que aparece.",
  "TelegramBot.hello": "¡Hola! Tu cuenta está vinculada. Envía /help para ver lo que puedo hacer.",
  "TelegramBot.helloName":
    "¡Hola, {name}! Tu cuenta está vinculada. Envía /help para ver lo que puedo hacer.",
  "AccountDelete.members": "Otras personas todavía lo usan. Transfiérelo o quítalas.",
  "AccountDelete.subscription": "Todavía tiene un plan de pago. Primero cancela el plan.",
  "AccountDelete.planEnding":
    "Su plan está cancelado, pero sigue activo hasta el {day}. Espera a que termine.",
  "AccountDelete.planEndingPeriod":
    "Su plan está cancelado, pero sigue activo hasta el final del periodo. Espera a que termine.",
  "AccountDelete.title": "Eliminar mi cuenta",
  "AccountDelete.summary": {
    "one":
      "Tu cuenta y los grupos que solo usas tú se eliminan para siempre {count} día después de que lo pidas. Inicia sesión antes si quieres conservarlos.",
    "many":
      "Tu cuenta y los grupos que solo usas tú se eliminan para siempre {count} días después de que lo pidas. Inicia sesión antes si quieres conservarlos.",
    "other":
      "Tu cuenta y los grupos que solo usas tú se eliminan para siempre {count} días después de que lo pidas. Inicia sesión antes si quieres conservarlos.",
  },
  "AccountDelete.copyFirst": "¿Quieres una copia antes? <link>Descarga tus datos</link>.",
  "AccountDelete.deleteHidden": "Eliminar<hidden> mi cuenta</hidden>",
  "AccountDelete.checking": "Revisando tu cuenta…",
  "AccountDelete.explain": {
    "one":
      "Se cerrará tu sesión en todos los dispositivos al instante. Tu cuenta y los grupos que solo usas tú se eliminarán para siempre en {count} día. Inicia sesión antes para restaurar tu cuenta. Las notas que escribiste en grupos de otras personas se quedan allí, firmadas como «Usuario eliminado».",
    "many":
      "Se cerrará tu sesión en todos los dispositivos al instante. Tu cuenta y los grupos que solo usas tú se eliminarán para siempre en {count} días. Inicia sesión antes para restaurar tu cuenta. Las notas que escribiste en grupos de otras personas se quedan allí, firmadas como «Usuario eliminado».",
    "other":
      "Se cerrará tu sesión en todos los dispositivos al instante. Tu cuenta y los grupos que solo usas tú se eliminarán para siempre en {count} días. Inicia sesión antes para restaurar tu cuenta. Las notas que escribiste en grupos de otras personas se quedan allí, firmadas como «Usuario eliminado».",
  },
  "AccountDelete.deleting": "Eliminando…",
  "AccountDelete.blocked": "Antes de eliminar tu cuenta, resuelve cada punto de la lista.",
  "AccountDelete.personalPlan": "Tu plan personal",
  "AccountDelete.personalSubscription": "Primero cancela tu plan personal.",
  "AccountDelete.personalEnding":
    "Tu plan está cancelado, pero sigue activo hasta el {day}. Espera a que termine.",
  "AccountDelete.personalEndingPeriod":
    "Tu plan está cancelado. Espera a que termine el periodo pagado.",
} satisfies Catalog

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "No se pudo iniciar sesión. Vuelve a intentarlo.",
  "OAuthNotice.linked": "Vinculado. Ya puedes iniciar sesión con él.",
  "OAuthNotice.linkExists": "Ya estaba vinculado. Puedes iniciar sesión con él como siempre.",
  "OAuthNotice.linkTaken": "No se vinculó: esa cuenta ya está vinculada a otra cuenta de aquí.",
  "OAuthNotice.busy": "Demasiados intentos. Espera un minuto y vuelve a intentarlo.",
  "OAuthNotice.kept":
    "Método de inicio de sesión añadido. Ya puedes usarlo para iniciar sesión en cualquier dispositivo.",
  "OAuthNotice.guestTaken": "Ese método de inicio de sesión pertenece a otra cuenta.",
  "PasswordResetScreen.forgotFailed": "No se pudo enviar el código",
  "PasswordResetScreen.resetFailed": "No se pudo cambiar la contraseña",
  "PasswordResetScreen.sentTitle": "Escribe el código para restablecer tu contraseña",
  "PasswordResetScreen.sent":
    "Si hay una cuenta con <email>{email}</email>, te enviamos un código.",
  "PasswordResetScreen.forgotDescription": {
    "one":
      "Escribe el correo con el que te registraste. Te enviaremos un código para elegir una contraseña nueva. Caduca en {count} minuto.",
    "many":
      "Escribe el correo con el que te registraste. Te enviaremos un código para elegir una contraseña nueva. Caduca en {count} minutos.",
    "other":
      "Escribe el correo con el que te registraste. Te enviaremos un código para elegir una contraseña nueva. Caduca en {count} minutos.",
  },
  "PasswordResetScreen.remembered": "¿Ya la recordaste? <link>Volver a iniciar sesión</link>",
  "PasswordResetScreen.send": "Enviar un código",
  "PasswordResetScreen.doneTitle": "Contraseña cambiada",
  "PasswordResetScreen.done":
    "Se cerró tu sesión en todas partes. Inicia sesión con tu nueva contraseña.",
  "PasswordResetScreen.signIn": "Iniciar sesión",
  "PasswordResetScreen.chooseTitle": "Elige una contraseña nueva",
  "PasswordResetScreen.choose":
    "Para <email>{email}</email>. Al guardarla, se cerrará tu sesión en todos los dispositivos.",
  "PasswordResetScreen.expired": "¿Tardaste demasiado? <link>Pide un código nuevo</link>",
  "PasswordResetScreen.tookTooLong": "Pasó demasiado tiempo. Pide un código nuevo.",
  "PasswordResetScreen.newPassword": "Nueva contraseña",
  "PasswordResetScreen.newPasswordHint": "De {min} a {max} caracteres.",
  "PasswordResetScreen.saving": "Guardando…",
  "PasswordResetScreen.save": "Guardar contraseña",
  "ProviderProof.passkey": "una llave de acceso",
  "ProviderProof.link": "un código por correo",
  "ProviderProof.fresh":
    "Iniciaste sesión con {methods} hace un momento, así que no necesitas contraseña.",
  "ProviderProof.needed": {
    "one":
      "Esta cuenta no tiene contraseña para confirmarlo. Vuelve a iniciar sesión con {methods} y regresa aquí en {count} minuto como máximo.",
    "many":
      "Esta cuenta no tiene contraseña para confirmarlo. Vuelve a iniciar sesión con {methods} y regresa aquí en {count} minutos como máximo.",
    "other":
      "Esta cuenta no tiene contraseña para confirmarlo. Vuelve a iniciar sesión con {methods} y regresa aquí en {count} minutos como máximo.",
  },
  "ProviderProof.passkeyAgain": "Volver a iniciar sesión con una llave de acceso",
  "ProviderProof.providerAgain": "Volver a iniciar sesión con {provider}",
  "SignInCodeScreen.sendFailed": "No se pudo enviar el código. Inténtalo de nuevo en un momento.",
  "SignInCodeScreen.title": "Inicia sesión con un código por correo",
  "SignInCodeScreen.description":
    "Te enviaremos un código por correo para que lo escribas aquí. ¿Aún no tienes cuenta con ese correo? El código la crea.",
  "SignInCodeScreen.ratherPassword":
    "¿Prefieres una contraseña? <link>Volver a iniciar sesión</link>",
  "SignInCodeScreen.submit": "Enviarme un código",
  "SignInCodeScreen.confirmTitle": "Confirma que eres tú",
  "SignInCodeScreen.confirmDescription":
    "Te enviaremos un código a <email>{email}</email>. Escríbelo en el siguiente paso para confirmar que eres tú.",
  "CodeStep.sent": "Enviamos un código a <email>{email}</email>.",
  "CodeStep.invalid":
    "Un código tiene 8 caracteres: letras, números, - o _. Revísalo e inténtalo de nuevo.",
  "SignInCodeScreen.guest":
    "Estás usando la app como invitado. Al iniciar sesión, lo que creaste aquí se guarda con este correo. Si ese correo ya tiene una cuenta, te preguntaremos primero.",
  "CodeStep.deadTitle": "Este código ya no funciona",
  "CodeStep.dead": {
    "one":
      "Cada código sirve una sola vez, durante {count} minuto, y admite pocos intentos fallidos. Pide uno nuevo y usa el correo más reciente.",
    "many":
      "Cada código sirve una sola vez, durante {count} minutos, y admite pocos intentos fallidos. Pide uno nuevo y usa el correo más reciente.",
    "other":
      "Cada código sirve una sola vez, durante {count} minutos, y admite pocos intentos fallidos. Pide uno nuevo y usa el correo más reciente.",
  },
  "CodeStep.differentEmail": "Usar otro correo",
  "SignInMethods.failed": "No se pudieron cambiar tus métodos de inicio de sesión",
  "SignInMethods.loadFailed":
    "No se pudieron cargar tus métodos de inicio de sesión. Revisa tu conexión y vuelve a intentarlo.",
  "SignInMethods.renameFailed": "No se pudo guardar el nombre. Vuelve a intentarlo.",
  "SignInMethods.password": "Contraseña",
  "SignInMethods.passkey": "Llave de acceso",
  "SignInMethods.title": "Formas de iniciar sesión",
  "SignInMethods.reloading": "Cargando los métodos de inicio de sesión…",
  "SignInMethods.loading": "Cargando tus métodos de inicio de sesión…",
  "SignInMethods.removeNamed": "Quitar<name> {name}</name>",
  "SignInMethods.unlinkNamed": "Desvincular<name> {name}</name>",
  "SignInMethods.addPasskey": "Añadir una llave de acceso",
  "SignInMethods.link": "Vincular {provider}",
  "SignInMethods.linkTitle": "Vincular",
  "SignInMethods.offline": "Necesitas conexión para añadir una llave de acceso.",
  "SignInMethods.cancelled": "No se añadió ninguna llave de acceso.",
  "SignInMethods.added":
    "Llave de acceso añadida como «<name>{name}</name>». Cámbiale el nombre si quieres.",
  "SignInMethods.passkeyAsks":
    "Una llave de acceso es otra forma de iniciar sesión, así que primero te pedimos tu contraseña.",
  "SignInMethods.linkAsks":
    "Una cuenta vinculada es otra forma de iniciar sesión, así que primero te pedimos tu contraseña.",
  "SignInMethods.opening": "Abriendo…",
  "SignInMethods.continueTo": "Continuar a {provider}",
  "SignInMethods.removeTitle": "¿Quitar «{name}»?",
  "SignInMethods.unlinkTitle": "¿Desvincular {name}?",
  "SignInMethods.remove":
    "Ya no podrás iniciar sesión con esta llave de acceso, y se cerrará la sesión en todos los dispositivos que la usaron. Bórrala también de tu gestor de contraseñas.",
  "SignInMethods.removeCurrent":
    "Ya no podrás iniciar sesión con esta llave de acceso, y se cerrará la sesión en todos los dispositivos que la usaron, incluido este. Bórrala también de tu gestor de contraseñas.",
  "SignInMethods.unlinkCurrent":
    "Iniciaste sesión en este dispositivo con {name}, así que también se cerrará la sesión aquí, junto con todos los demás dispositivos que lo usaron.",
  "SignInMethods.unlink":
    "Se cerrará la sesión en todos los dispositivos que entraron con {name}. Este dispositivo seguirá con la sesión iniciada.",
  "SignInMethods.removing": "Quitando…",
  "SignInMethods.unlinking": "Desvinculando…",
  "SignInMethods.removePasskey": "Quitar llave de acceso",
  "SignInMethods.unlinkButton": "Desvincular",
  "SignInMethods.rename": "Cambiar el nombre de {name}",
  "SignInMethods.passkeyName": "Nombre de la llave de acceso",
  "SignInMethods.addedUsed": "Añadida el <added></added> · Último uso <used></used>",
  "SignInMethods.addedUnused": "Añadida el <added></added> · Sin usar todavía",
  "SignInMethods.addedLinked": "Añadida el <added></added>",
  "SignInMethods.usedHere": "Usada en este dispositivo",
  "SignInMethods.linkedAccount": "Cuenta vinculada",
  "SignInMethods.onlyPasskey":
    "Es tu único método de inicio de sesión, así que no puedes quitarlo.",
  "SignInMethods.onlyLinked":
    "Es tu único método de inicio de sesión, así que no puedes desvincularlo.",
  "SignInMethods.passkeyNotSaved": "No se pudo guardar la llave de acceso. Vuelve a intentarlo.",
  "SignInMethods.passkeyOnDevice": "Este dispositivo ya tiene una llave de acceso para tu cuenta.",
  "SignInReview.notice":
    "Restableciste tu contraseña. Aún hay otras formas de acceder a tu cuenta.",
  "SignInReview.review": "Revisar",
  "SignInReview.title": "Otras formas de acceder a tu cuenta",
  "SignInReview.intro":
    "Restableciste tu contraseña el <date></date>. Conserva lo que añadiste tú. ¿Tienes dudas? Quítalo. Puedes volver a añadirlo.",
  "SignInReview.someInSecurity": "Gestionar métodos de inicio de sesión en Seguridad",
  "SignInReview.removing":
    "Al quitar estos métodos de inicio de sesión, se cierra la sesión en todos los dispositivos que los usaron. Tu contraseña sigue funcionando.",
  "SignInReview.removingCurrent":
    "Al quitar estos métodos de inicio de sesión, se cierra la sesión en todos los dispositivos que los usaron, incluido este. Vuelve a iniciar sesión con tu contraseña.",
  "SignInReview.passkeysToo":
    "Borra también de tu gestor de contraseñas las llaves de acceso que quites.",
  "SignInReview.telegramToo":
    "También se desvincula tu chat de Telegram, que puede actuar en tu nombre. Para desvincular solo el chat, ve a Notificaciones en tu perfil.",
  "SignInReview.telegramOnly":
    "Se desvincula tu chat de Telegram, que recibe tus notificaciones y puede actuar en tu nombre. Tu contraseña sigue funcionando. Para volver a usar el chat, vincúlalo en Notificaciones en tu perfil.",
  "SignInReview.password": "Tu nueva contraseña",
  "SignInReview.passwordHint": "Ambas opciones requieren tu contraseña.",
  "SignInReview.removeAll": "Quitar todo",
  "SignInReview.removeBusy": "Quitando…",
  "SignInReview.keepAll": "Conservar todo",
  "SignInReview.keepBusy": "Guardando…",
  "SignInReview.failed": "No se pudo guardar tu decisión. Vuelve a intentarlo.",
  "SignInReview.removed": "Accesos eliminados",
  "SignInReview.removedBody":
    "Se cerró la sesión en los dispositivos que entraron así. Tu contraseña sigue funcionando.",
  "SignInReview.removedHere":
    "También se cerró la sesión en este dispositivo. Inicia sesión con tu contraseña.",
  "SignInReview.kept": "No se quitó nada",
  "SignInReview.telegramRemoved":
    "Se desvinculó tu chat de Telegram. Tu contraseña sigue funcionando.",
  "SignInReview.keptBody":
    "Puedes quitar cualquiera de estos accesos cuando quieras desde tu perfil.",
  "SignUpCodeScreen.checkFailed": "No se pudo comprobar el código",
  "SignUpCodeScreen.offline": "No se puede conectar con el servidor. Vuelve a intentarlo.",
  "SignUpCodeScreen.title": "Revisa tu bandeja de entrada",
  "SignUpCodeScreen.loading": "Cargando…",
  "SignUpCodeScreen.code": "Código",
  "SignUpCodeScreen.checking": "Comprobando…",
  "SignUpCodeScreen.resend": "Enviar un código nuevo",
  "SignUpCodeScreen.resendFailed": "No se pudo enviar un código nuevo",
  "SignUpCodeScreen.existsTitle": "Ya tienes una cuenta",
  "SignUpCodeScreen.exists":
    "<email>{email}</email> ya tiene una cuenta aquí. No se creó nada nuevo.",
  "SignUpCodeScreen.existsWith":
    "<email>{email}</email> ya tiene una cuenta aquí que inicia sesión con {providers}. No se creó nada nuevo.",
  "SignUpCodeScreen.signInInstead": "Iniciar sesión",
  "SignUpCodeScreen.expiredTitle": "Este registro caducó",
  "SignUpCodeScreen.expired": {
    "one":
      "Pasó más de {count} minuto o el código se escribió mal demasiadas veces. No se creó nada.",
    "many":
      "Pasaron más de {count} minutos o el código se escribió mal demasiadas veces. No se creó nada.",
    "other":
      "Pasaron más de {count} minutos o el código se escribió mal demasiadas veces. No se creó nada.",
  },
  "SignUpCodeScreen.startAgain": "Empezar de nuevo",
  "SignUpCodeScreen.label": "Usa solo el correo marcado con <label>{label}</label>.",
  "SignedInDevices.failed": "No se pudo cerrar la sesión en ese dispositivo",
  "SignedInDevices.savedTitle": "Copia guardada de tus dispositivos",
  "SignedInDevices.savedBody":
    "No se puede conectar con el servidor. Se muestra la lista guardada en este dispositivo: {time}. Faltan los dispositivos que iniciaron o cerraron sesión después.",
  "SignedInDevices.title": "Dispositivos con sesión iniciada",
  "SignedInDevices.description":
    "Dónde está abierta tu cuenta. Cierra la sesión en cualquier dispositivo que no reconozcas.",
  "SignedInDevices.loading": "Cargando tus dispositivos…",
  "SignedInDevices.signOutDevice": "Cerrar sesión<device> en {device}</device>",
  "SignedInDevices.signingOut": "Cerrando sesión…",
  "SignedInDevices.signOutOthers": "Cerrar sesión en los demás dispositivos",
  "SignedInDevices.othersTitle": "¿Cerrar sesión en los demás dispositivos?",
  "SignedInDevices.othersMessage": {
    "one":
      "{count} dispositivo más necesitará tu contraseña para volver a iniciar sesión. Este dispositivo seguirá con la sesión iniciada.",
    "many":
      "{count} dispositivos más necesitarán tu contraseña para volver a iniciar sesión. Este dispositivo seguirá con la sesión iniciada.",
    "other":
      "{count} dispositivos más necesitarán tu contraseña para volver a iniciar sesión. Este dispositivo seguirá con la sesión iniciada.",
  },
  "SignedInDevices.signOut": "Cerrar sesión",
  "SignedInDevices.oneTitle": "¿Cerrar sesión en {device}?",
  "SignedInDevices.oneMessage":
    "Ese dispositivo necesitará tu contraseña para volver a iniciar sesión.",
  "SignedInDevices.thisDevice": "Este dispositivo",
  "SignedInDevices.lastActive": "Última actividad <when></when>",
  "SignedInDevices.ip": "<label>Dirección IP</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "Conectar {app} · {product}",
  "ApprovalPage.title": "¿Conectar {app} a {product}?",
  "ApprovalPage.selfNamed":
    "La app se llama a sí misma «<name>{selfName}</name>». No hemos comprobado ese nombre.",
  "ApprovalPage.ownCredentials": "Creaste estas credenciales el {date}.",
  "ApprovalPage.signedInAs": "Sesión iniciada como",
  "ApprovalPage.sendsBackTo": "Te devuelve a",
  "ApprovalPage.thisComputer": "Este equipo ({redirectHost})",
  "ApprovalPage.accessEnds": "El acceso termina",
  "ApprovalPage.accessEndsValue": "{date}, o cuando lo revoques",
  "ApprovalPage.replaces":
    "Aprobaste {app} el {date}. Cuando vuelva a conectarse, esta aprobación sustituirá a la anterior.",
  "ApprovalPage.oneAccount":
    "Un grupo funciona con una sola cuenta de {app}. Si conectas otra al mismo grupo, la primera dejará de funcionar.",
  "ApprovalPage.oneGroup": "Solo funcionará en tu grupo «<name>{group}</name>».",
  "ApprovalPage.group": "Grupo",
  "ApprovalPage.groupHint": "Solo funcionará en este grupo.",
  "ApprovalPage.access": "Acceso",
  "ApprovalPage.accessHint": "<label>{label}.</label> {text}",
  "ApprovalPage.readOnlyHint": "Puede leer las notas del grupo. No puede cambiar nada.",
  "ApprovalPage.readWriteHint": "También puede añadir y editar notas. No puede eliminarlas.",
  "ApprovalPage.readOnlyDataHint": "Puede leer los datos del grupo. No puede cambiar nada.",
  "ApprovalPage.readWriteDataHint": "También puede añadir y editar los datos del grupo.",
  "ApprovalPage.cannot": "Nunca recibe tu contraseña, tu perfil ni tus otros grupos.",
  "ApprovalPage.data":
    "Lo que lee {app} se envía a la empresa responsable de la app y se trata según las condiciones de esa empresa. Si revocas el acceso, deja de leer, pero no se elimina lo que ya se envió.",
  "ApprovalPage.loopbackTitle": "Vas a conectar un programa de tu equipo",
  "ApprovalPage.loopback":
    "Aprueba el acceso solo si estás usando {app} en este equipo ahora mismo. Otro programa podría estar usando su nombre.",
  "ApprovalPage.startedByYou":
    "Aprueba el acceso solo si acabas de iniciar esto en {app}. Si alguien te envió este enlace, cancela.",
  "ApprovalPage.password": "Tu contraseña",
  "ApprovalPage.passwordHint":
    "La app nunca la ve. Te la pedimos para que nadie más pueda aprobar una app por ti.",
  "ApprovalPage.code": "Código de tu app de autenticación",
  "ApprovalPage.approve": "Aprobar acceso",
  "ApprovalPage.cancel": "Cancelar",
  "ApprovalPage.groupMissing": "Elige el grupo en el que funcionará.",
  "ApprovalPage.passwordMissing": "Escribe tu contraseña para aprobar el acceso.",
  "ApprovalPage.codeMissing":
    "Vuelve a escribir tu contraseña y el código de tu app de autenticación.",
  "ApprovalPage.codeInvalid":
    "Ese código no funcionó. Vuelve a escribir tu contraseña y un código nuevo.",
  "ApprovalPage.lockedMinutes": {
    "one": "Demasiados intentos fallidos. Vuelve a intentarlo dentro de {count} minuto.",
    "many": "Demasiados intentos fallidos. Vuelve a intentarlo dentro de {count} minutos.",
    "other": "Demasiados intentos fallidos. Vuelve a intentarlo dentro de {count} minutos.",
  },
  "ApprovalPage.lockedHours": {
    "one": "Demasiados intentos fallidos. Vuelve a intentarlo dentro de {count} hora.",
    "many": "Demasiados intentos fallidos. Vuelve a intentarlo dentro de {count} horas.",
    "other": "Demasiados intentos fallidos. Vuelve a intentarlo dentro de {count} horas.",
  },
  "ApprovalPage.failed": "Algo falló de nuestro lado. No se aprobó nada. Vuelve a intentarlo.",
  "ApprovalPage.expiredTitle": "Esta solicitud ha caducado",
  "ApprovalPage.expiredText": "Aquí no se aprobó nada. Vuelve a la app y conéctala de nuevo.",
  "ApprovalPage.unknownTitle": "No reconocemos esta app",
  "ApprovalPage.unknownText":
    "Revisa el Client ID que escribiste en la app. Si eliminaste sus credenciales, crea unas nuevas.",
  "ApprovalPage.unreachableTitle": "No pudimos comprobar esta app",
  "ApprovalPage.unreachableText":
    "{app} no envió los datos que necesitamos. Espera unos minutos y vuelve a conectar desde la app.",
  "ApprovalPage.untrustedTitle": "Esta app no se puede conectar así",
  "ApprovalPage.untrustedText":
    "{app} no está en la lista de apps de confianza de este servidor. Si te permite introducir un Client ID y un Client secret, crea credenciales para ella en tu perfil.",
  "ApprovalPage.redirectTitle": "La dirección de redirección no coincide",
  "ApprovalPage.redirectText":
    "Nos detuvimos aquí para proteger tus datos. Vuelve a conectar desde la app. Si sigue pasando, avisa a quienes la desarrollan.",
  "ApprovalPage.redirectOwnText":
    "Nos detuvimos aquí para proteger tus datos. Elimina estas credenciales y crea otras con la dirección exacta que muestra la app.",
  "ApprovalPage.notYoursTitle": "Estas credenciales son de otra cuenta",
  "ApprovalPage.notYoursText":
    "Solo la cuenta que las creó puede aprobarlas. Si es tuya, inicia sesión con ella y vuelve a conectar. Si no, crea tus propias credenciales.",
  "ApprovalPage.noGroupTitle": "Primero necesitas un grupo",
  "ApprovalPage.noGroupText":
    "Una app funciona en un grupo y no estás en ninguno. Crea un grupo y vuelve a conectar desde la app.",
  "ApprovalPage.noPasswordTitle": "Primero crea una contraseña",
  "ApprovalPage.noPasswordText":
    "Para aprobar una app hace falta tu contraseña, y esta cuenta no tiene. Créala en tu perfil y vuelve a conectar desde la app.",
  "ApprovalPage.limitTitle": "Has llegado al límite de tokens y apps",
  "ApprovalPage.limitText":
    "Puedes tener {max} a la vez. Revoca uno que ya no uses y vuelve a conectar desde la app.",
  "ApprovalPage.brokenTitle": "Este enlace está incompleto",
  "ApprovalPage.brokenText": "Vuelve a la app y conéctala de nuevo. No uses un enlace copiado.",
  "ApprovalPage.createGroup": "Crear un grupo",
  "ApprovalPage.openTokens": "Abrir tokens de API y apps",
  "ApprovalPage.openCredentials": "Abrir credenciales de apps",
  "ApprovalPage.openProduct": "Abrir {product}",
  "AuthScreen.demoNote":
    "Esta demo pública se borra cada día y otros visitantes pueden ver tu correo electrónico.",
  "AuthScreen.demoMore": "Más sobre la demo",
  "AuthScreen.demoDetails":
    "Las cuentas nuevas traen datos de ejemplo para explorar. El panel de administración de la demo también es público, así que otros visitantes pueden ver tu correo electrónico y tu dirección IP hasta el próximo borrado.",
  "AuthScreen.demoGuestDetails":
    "Todas las cuentas nuevas, de invitado o no, traen datos de ejemplo para explorar. El panel de administración de la demo también es público, así que otros visitantes pueden ver tu correo electrónico y tu dirección IP hasta el próximo borrado.",
  "AuthScreen.tryFirst": "Prueba la app primero o regístrate con tu correo electrónico.",
  "AuthScreen.invitedTitle": "Te invitaron a un grupo",
  "AuthScreen.invitedSignIn": "Inicia sesión para ver la invitación y unirte.",
  "AuthScreen.invitedSignUp":
    "Crea una cuenta para ver la invitación y unirte. ¿Ya tienes una? Inicia sesión.",
  "AuthScreen.inviteOnlyTitle": "Necesitas una invitación",
  "AuthScreen.inviteOnly":
    "En este servidor solo puedes registrarte con una invitación. Pide a un miembro que te envíe un enlace de invitación.",
  "AuthScreen.signIn": "Iniciar sesión",
  "AuthScreen.loginOrUsername": "Correo electrónico o nombre de usuario",
  "AuthScreen.email": "Correo electrónico",
  "AuthScreen.signInTitle": "Hola de nuevo",
  "AuthScreen.signInDescription": "Inicia sesión con tu correo o tu nombre de usuario.",
  "AuthScreen.signInFailed": "No pudimos iniciar tu sesión. Vuelve a intentarlo.",
  "AuthScreen.signUpTitle": "Crea tu cuenta",
  "AuthScreen.signUpDescription":
    "Solo un correo y una contraseña. Te enviaremos un código para verificar tu correo.",
  "AuthScreen.signUpFailed": "No pudimos crear tu cuenta. Vuelve a intentarlo.",
  "AuthScreen.codeTitle": "Escribe tu código",
  "AuthScreen.codeDescription":
    "Abre tu app de autenticación y escribe el código de seis dígitos que muestra.",
  "AuthScreen.codeFailed": "Ese código no funcionó. Vuelve a intentarlo.",
  "AuthScreen.forgotten": "Listo. Este navegador ya no recordará cómo iniciaste sesión.",
  "AuthScreen.lastPassword":
    "La última vez iniciaste sesión con tu contraseña<email> ({email})</email>.",
  "AuthScreen.lastPasskey":
    "La última vez iniciaste sesión con una llave de acceso<email> ({email})</email>.",
  "AuthScreen.lastLink":
    "La última vez iniciaste sesión con un código por correo<email> ({email})</email>.",
  "AuthScreen.emailSignInCode": "Enviarme un código para iniciar sesión",
  "AuthScreen.emailSignUpCode": "Enviarme un código para registrarme",
  "AuthScreen.lastProvider":
    "La última vez iniciaste sesión con {provider}<email> ({email})</email>.",
  "AuthScreen.forget": "¿No eres tú? Usa otra cuenta",
  "AuthScreen.openProfile": "Abrir tu perfil",
  "AuthScreen.noCodeTitle": "No necesitas código",
  "AuthScreen.noCodeText": "Este inicio de sesión no necesita código.",
  "AuthScreen.signedInTitle": "Ya iniciaste sesión",
  "AuthScreen.signedInText": "No hay nada que hacer aquí.",
  "AuthScreen.newHere": "¿Primera vez aquí? <link>Crea una cuenta</link>",
  "AuthScreen.haveAccount": "¿Ya tienes una cuenta? <link>Inicia sesión</link>",
  "AuthScreen.lostDevice": "¿Perdiste tu dispositivo? Usa un código de recuperación",
  "AuthScreen.recoveryTitle": "Usar un código de recuperación",
  "AuthScreen.recoveryHint":
    "Escribe uno de los códigos que guardaste al configurar la verificación en dos pasos. Cada código solo se puede usar una vez.",
  "AuthScreen.recoveryCode": "Código de recuperación",
  "AuthScreen.recoveryMissing": "Escribe un código de recuperación.",
  "AuthScreen.recoveryRejected":
    "Este código es incorrecto o ya se usó. Revísalo o prueba con otro código de recuperación.",
  "AuthScreen.useAuthenticator": "Usar un código de tu app de autenticación",
  "AuthScreen.sending": "Enviando…",
  "AuthScreen.orCreate": "o crea una cuenta",
  "AuthScreen.price": "Empiezas en el plan gratuito.",
  "AuthScreen.seePricing": "Ver precios",
  "AuthScreen.dataProtection": "Cómo protegemos tus datos",
  "AuthScreen.createAccount": "Crear cuenta",
  "AuthScreen.connectSignIn": "Inicia sesión para seguir conectando la app.",
  "AuthScreen.connectSignUp": "Crea una cuenta para seguir conectando la app.",
  "AuthScreen.connectAgain": "Vuelve a iniciar sesión para seguir conectando la app.",
  "AuthScreen.continue": "Continuar",
  "AuthScreen.codeHint": "Seis dígitos de tu app de autenticación.",
  "AuthScreen.forgotPassword": "¿Olvidaste tu contraseña?",
  "AuthScreen.otherWays": "Otras formas de entrar",
  "AuthScreen.waitingDevice": "Esperando a tu dispositivo…",
  "AuthScreen.passkey": "Iniciar sesión con una llave de acceso",
  "AuthScreen.continueWith": "Continuar con {provider}",
  "Honeypot.label": "Deja este campo en blanco",
  "ConfirmSignUpScreen.failed": "No se pudo crear tu cuenta",
  "AppSignInScreen.title": "Termina en la app",
  "AppSignInScreen.openApp": "Empezaste a iniciar sesión en la app. Vuelve a la app para terminar.",
  "AppSignInScreen.signInHere": "Iniciar sesión aquí",
  "AppSignInScreen.pending": "Iniciando tu sesión…",
  "ConfirmSignUpScreen.title": "¿Crear una cuenta nueva?",
  "ConfirmSignUpScreen.goneTitle": "No hay nada que confirmar",
  "ConfirmSignUpScreen.gone":
    "Esta solicitud caducó a los diez minutos o ya la respondiste. No se creó ninguna cuenta.",
  "ConfirmSignUpScreen.backToSignIn": "Volver a iniciar sesión",
  "ConfirmSignUpScreen.unknown":
    "Esta cuenta de {provider} no está vinculada a ninguna cuenta de aquí.",
  "ConfirmSignUpScreen.unknownColon":
    "Esta cuenta de {provider} no está vinculada a ninguna cuenta de aquí:",
  "ConfirmSignUpScreen.goBack":
    "¿Ya tienes una cuenta? Vuelve atrás, inicia sesión como siempre y luego vincula {provider} desde tu perfil. Todavía no se creó nada.",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>Ya hay una cuenta aquí con este correo, pero nunca se verificó.</strong> Si creas una cuenta nueva, esa quedará bloqueada: su contraseña dejará de funcionar y se cerrará la sesión en sus dispositivos. Para conservarla, vuelve atrás, inicia sesión con su contraseña y verifica el correo con el código que te enviaremos.",
  "ConfirmSignUpScreen.back": "Ya tengo una cuenta. Volver a iniciar sesión",
  "ConfirmSignUpScreen.creating": "Creando tu cuenta…",
  "ConfirmSignUpScreen.create": "Crear una cuenta nueva",
  "EmailScreen.verifyFailed": "No se pudo comprobar el código",
  "EmailScreen.sendFailed": "No se pudo enviar un código nuevo",
  "EmailScreen.changeFailed": "No se pudo cambiar tu correo",
  "EmailScreen.loadFailed": "No se pudo cargar tu correo",
  "EmailScreen.enterCode": "Introducir el código",
  "EmailScreen.banner": "Verifica <email>{email}</email> con el código que te enviaremos allí.",
  "EmailScreen.tryAgain": "Reintentar",
  "EmailScreen.changeTitle": "Cambiar correo",
  "EmailScreen.addTitle": "Añadir un correo",
  "EmailScreen.close": "Cerrar",
  "EmailScreen.cancel": "Cancelar",
  "EmailScreen.codeSent": {
    "one":
      "Escribe el código del correo que enviamos a <email>{email}</email>. Sirve una sola vez, durante {count} minuto.",
    "many":
      "Escribe el código del correo que enviamos a <email>{email}</email>. Sirve una sola vez, durante {count} minutos.",
    "other":
      "Escribe el código del correo que enviamos a <email>{email}</email>. Sirve una sola vez, durante {count} minutos.",
  },
  "EmailScreen.codeResent": "Te enviamos un código nuevo a <email>{email}</email>.",
  "EmailScreen.codeSentKeep": {
    "one":
      "Escribe el código del correo que enviamos a <email>{email}</email>. Sirve una sola vez, durante {count} minuto. Hasta entonces, seguirás iniciando sesión con <current>{current}</current>.",
    "many":
      "Escribe el código del correo que enviamos a <email>{email}</email>. Sirve una sola vez, durante {count} minutos. Hasta entonces, seguirás iniciando sesión con <current>{current}</current>.",
    "other":
      "Escribe el código del correo que enviamos a <email>{email}</email>. Sirve una sola vez, durante {count} minutos. Hasta entonces, seguirás iniciando sesión con <current>{current}</current>.",
  },
  "EmailScreen.verify": "Verificar correo",
  "EmailScreen.noMail": "¿No te llegó? <button>Enviar un código nuevo</button>",
  "EmailScreen.changeProvider":
    "Enviaremos un código a tu nuevo correo. El cambio se hará cuando lo escribas. Seguirás iniciando sesión con {providers}.",
  "EmailScreen.changeKeep":
    "Enviaremos un código a tu nuevo correo. Hasta que lo escribas, seguirás iniciando sesión con <current>{current}</current>.",
  "EmailScreen.changeNew":
    "Enviaremos un código a tu nuevo correo. Cuando lo escribas, iniciarás sesión con ese correo.",
  "EmailScreen.newAddress": "Nuevo correo electrónico",
  "EmailScreen.currentPassword": "Contraseña actual",
  "EmailScreen.sendCode": "Enviar código",
  "EmailScreen.verified": "Verificado",
  "EmailScreen.notVerified": "Sin verificar",
} satisfies Catalog

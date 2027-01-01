import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Mail.sentBy": "— Enviado por",
  "Mail.signIn": "Iniciar sesión",
  "Mail.openProfile": "Abrir tu perfil",
  "Mail.openGroup": "Abrir el grupo",
  "Mail.dontShare": "No compartas este código. {host} nunca te lo pedirá.",
  "PasswordResetMail.subject": "Tu código para restablecer tu contraseña",
  "PasswordResetMail.asked":
    "Alguien pidió restablecer la contraseña de tu cuenta en {host}. Escribe este código en la pestaña donde lo pediste:",
  "PasswordResetMail.valid": {
    "one":
      "Solo sirve una vez y caduca en {count} minuto. Al usarlo, se cerrará tu sesión en todos tus dispositivos.",
    "many":
      "Solo sirve una vez y caduca en {count} minutos. Al usarlo, se cerrará tu sesión en todos tus dispositivos.",
    "other":
      "Solo sirve una vez y caduca en {count} minutos. Al usarlo, se cerrará tu sesión en todos tus dispositivos.",
  },
  "PasswordResetMail.ignore":
    "Si no lo pediste tú, ignora este correo. Tu contraseña seguirá siendo la misma.",
  "PasswordResetNoticeMail.subject": "Restablece tu contraseña",
  "PasswordResetNoticeMail.asked":
    "El equipo de {host} te envía este correo para que puedas elegir una contraseña nueva para tu cuenta.",
  "PasswordResetNoticeMail.how":
    "Abre la página de abajo y escribe esta dirección de correo. Allí te enviaremos un código y podrás elegir la contraseña nueva.",
  "PasswordResetNoticeMail.button": "Restablecer la contraseña",
  "PasswordResetNoticeMail.ignore":
    "Si no quieres una contraseña nueva, ignora este correo. Tu contraseña seguirá siendo la misma.",
  "SignInCodeMail.subject": "Tu código para iniciar sesión en {host}",
  "SignInCodeMail.asked":
    "Alguien pidió iniciar sesión en {host} con este correo el {when}. Escribe este código en la pestaña donde lo pediste:",
  "SignInCodeMail.valid": {
    "one":
      "Solo sirve una vez y caduca en {count} minuto. Si aún no hay una cuenta con este correo, se creará una.",
    "many":
      "Solo sirve una vez y caduca en {count} minutos. Si aún no hay una cuenta con este correo, se creará una.",
    "other":
      "Solo sirve una vez y caduca en {count} minutos. Si aún no hay una cuenta con este correo, se creará una.",
  },
  "SignInCodeMail.ignore":
    "Si no lo pediste tú, ignora este correo. Nadie puede iniciar sesión sin el código.",
  "EmailCodeMail.subject": "Tu código para confirmar tu correo electrónico",
  "EmailCodeMail.asked": "Escribe este código en {host} para confirmar tu correo electrónico.",
  "EmailCodeMail.valid": {
    "one": "Solo sirve una vez y caduca en {count} minuto.",
    "many": "Solo sirve una vez y caduca en {count} minutos.",
    "other": "Solo sirve una vez y caduca en {count} minutos.",
  },
  "EmailCodeMail.ignore": "Si no lo pediste tú, ignora este correo. No cambiará nada.",
  "EmailCodeMail.label":
    "Este código es del registro marcado con {label}. Úsalo solo si la página de registro muestra la misma marca.",
  "InvitationMail.subject": "Te invitaron a unirte a «{group}»",
  "InvitationMail.invited":
    "<strong>{who}</strong> te invitó a unirte a «{group}» en {host} con el rol de {role}.",
  "InvitationMail.invitedNoName":
    "Te invitaron a unirte a «{group}» en {host} con el rol de {role}.",
  "InvitationMail.open": {
    "one": "Abre la invitación en menos de {count} día para aceptarla o rechazarla.",
    "many": "Abre la invitación en menos de {count} días para aceptarla o rechazarla.",
    "other": "Abre la invitación en menos de {count} días para aceptarla o rechazarla.",
  },
  "InvitationMail.button": "Ver la invitación",
  "InvitationMail.account":
    "La invitación es para este correo electrónico, así que acéptala desde la cuenta que lo usa.",
  "InvitationMail.ignore": "Si no quieres unirte, simplemente ignora este correo.",
  "AccountDeletionMail.subject": "Tu cuenta se eliminará el {date}",
  "AccountDeletionMail.asked":
    "Como pediste, tu cuenta en {host} se eliminará para siempre el <strong>{date}</strong>.",
  "AccountDeletionMail.keep":
    "¿Cambiaste de opinión? Inicia sesión antes de esa fecha y conservarás tu cuenta.",
  "AccountDeletionMail.notYou":
    "Si no lo pediste tú, inicia sesión ahora para conservar tu cuenta y luego cambia tu contraseña.",
  "AccountRestoredMail.subject": "Tu cuenta ya no se eliminará",
  "AccountRestoredMail.restored":
    "Alguien inició sesión en tu cuenta de {host}, así que al final no se eliminará.",
  "AccountRestoredMail.notYou":
    "Si no fuiste tú, inicia sesión, cambia tu contraseña y vuelve a eliminar tu cuenta.",
  "DataExportReadyMail.subject": "Tus datos están listos",
  "DataExportReadyMail.ready": "Descárgalos desde tu perfil antes del <strong>{date}</strong>.",
  "DataExportReadyMail.notYou":
    "Si no lo pediste tú, cambia tu contraseña y cierra sesión en tus otros dispositivos.",
  "SignInMethodMail.passkeyAddedSubject": "Se añadió una llave de acceso a tu cuenta",
  "SignInMethodMail.passkeyAdded":
    "Se añadió una llave de acceso a tu cuenta de {host} el {when}. Desde ahora puedes usarla para iniciar sesión.",
  "SignInMethodMail.passkeyAddedNotYou":
    "Si no fuiste tú, quita la llave de acceso desde tu perfil y cambia tu contraseña.",
  "SignInMethodMail.passkeyRemovedSubject": "Se quitó una llave de acceso de tu cuenta",
  "SignInMethodMail.passkeyRemoved":
    "Se quitó una llave de acceso de tu cuenta de {host} el {when}. Ya no sirve para iniciar sesión.",
  "SignInMethodMail.passkeyRemovedNotYou":
    "Si no fuiste tú, inicia sesión, cambia tu contraseña y vuelve a añadir tu llave de acceso.",
  "SignInMethodMail.linkedSubject": "Se vinculó {provider} a tu cuenta",
  "SignInMethodMail.linked":
    "Se vinculó {provider} a tu cuenta de {host} el {when}. Desde ahora puedes iniciar sesión con él.",
  "SignInMethodMail.linkedNotYou":
    "Si no fuiste tú, desvincula {provider} desde tu perfil y cambia tu contraseña.",
  "SignInMethodMail.unlinkedSubject": "Se desvinculó {provider} de tu cuenta",
  "SignInMethodMail.unlinked":
    "Se desvinculó {provider} de tu cuenta de {host} el {when}. Ya no puedes iniciar sesión con él.",
  "SignInMethodMail.unlinkedNotYou":
    "Si no fuiste tú, inicia sesión, cambia tu contraseña y vuelve a vincular {provider}.",
  "EmailChangedMail.subject": "Se cambió tu correo electrónico de inicio de sesión",
  "EmailChangedMail.changed":
    "Se cambió el correo electrónico de inicio de sesión de tu cuenta de {host} el {when}.",
  "EmailChangedMail.notYou":
    "Si no fuiste tú, inicia sesión con otro método para volver a cambiarlo y cambia tu contraseña, o contacta con el equipo de {host}.",
  "ApiTokenMail.subject": "Se creó un token de API nuevo",
  "ApiTokenMail.created": "Se creó un token de API llamado «{name}» para tu cuenta de {host}.",
  "ApiTokenMail.readUntil": "Puede ver el grupo «{group}» y caduca el {date}.",
  "ApiTokenMail.readForever": "Puede ver el grupo «{group}» y no caduca nunca.",
  "ApiTokenMail.writeUntil": "Puede ver y modificar el grupo «{group}» y caduca el {date}.",
  "ApiTokenMail.writeForever": "Puede ver y modificar el grupo «{group}» y no caduca nunca.",
  "ApiTokenMail.notYou":
    "Si no fuiste tú, revoca el token desde tu perfil y cambia tu contraseña. Al cambiarla, se revocan todos los tokens de API y el acceso de todas las apps.",
  "AppApprovedMail.subject": "Se aprobó una app para usar tu cuenta",
  "AppApprovedMail.approved": "Se aprobó {app} para tu cuenta de {host} el {when}.",
  "AppApprovedMail.read": "Puede ver el grupo «{group}» hasta el {date}.",
  "AppApprovedMail.write": "Puede ver y modificar el grupo «{group}» hasta el {date}.",
  "AppApprovedMail.data": "Lo que lee se envía a la empresa responsable de la app.",
  "AppApprovedMail.notYou":
    "Si no fuiste tú, revoca su acceso desde tu perfil y cambia tu contraseña. Al cambiarla, se revocan todos los tokens de API y el acceso de todas las apps.",
  "AppCredentialsMail.subject": "Nuevas credenciales de app en tu cuenta de {host}",
  "AppCredentialsMail.created":
    "El {date} se crearon unas credenciales llamadas «{name}». Una app puede usarlas para pedir acceso a tu cuenta. Nada puede ver tus datos hasta que lo apruebes.",
  "AppCredentialsMail.sendsBackTo": "La app te devolverá a {host}.",
  "AppCredentialsMail.notYou":
    "Si no fuiste tú, cambia tu contraseña y elimina las credenciales desde tu perfil.",
  "PersonalBillingMail.trialWhat": "Tu prueba del plan {plan} termina el <strong>{date}</strong>.",
  "PersonalBillingMail.trialWithCard":
    "Después empieza la suscripción y se hará el cargo en tu tarjeta. Si no la quieres, cancélala antes en tu perfil.",
  "PersonalBillingMail.trialWithoutCard":
    "Para mantener el plan, añade una tarjeta en tu perfil antes de esa fecha. Al terminar la prueba, empezará la suscripción y se hará el cargo en tu tarjeta. Sin tarjeta, pasarás al plan gratuito.",
  "PersonalBillingMail.paymentWhat": "No se pudo cobrar tu plan {plan}.",
  "PersonalBillingMail.paymentKept":
    "Mantienes el plan hasta el <strong>{date}</strong> mientras volvemos a intentar el cobro. Para conservarlo después, actualiza la tarjeta en tu perfil.",
  "PersonalBillingMail.paymentFree":
    "Pasaste al plan gratuito. Para recuperar el plan, actualiza la tarjeta en tu perfil.",
  "PersonalBillingMail.planWhat":
    "Tu plan {plan} se canceló y termina el <strong>{date}</strong>. Después, pasarás al plan gratuito.",
  "PersonalBillingMail.planNext":
    "¿Cambiaste de opinión? Renuévalo en tu perfil antes de esa fecha.",

  "BillingNoticeMail.paidPlan": "de pago",
  "BillingNoticeMail.trialSubject": "La prueba del plan {plan} termina el {date}",
  "BillingNoticeMail.trialWhat":
    "La prueba del plan {plan} de «{group}» termina el <strong>{date}</strong>.",
  "BillingNoticeMail.trialWithCard":
    "Después empieza la suscripción y se hará el cargo en tu tarjeta. Si no la quieres, cancélala antes en la página del grupo.",
  "BillingNoticeMail.trialWithoutCard":
    "Para mantener el plan, añade una tarjeta en la página del grupo antes de esa fecha. Entonces empezará la suscripción y se hará el cargo en tu tarjeta. Sin tarjeta, el grupo pasará al plan gratuito.",
  "BillingNoticeMail.paymentSubject": "No se pudo cobrar el plan {plan}",
  "BillingNoticeMail.paymentWhat": "No se pudo cobrar el plan {plan} de «{group}».",
  "BillingNoticeMail.paymentKept":
    "Mantienes el plan hasta el <strong>{date}</strong> mientras volvemos a intentar el cobro. Para conservarlo después, actualiza la tarjeta en la página del grupo.",
  "BillingNoticeMail.paymentFree":
    "El grupo pasó al plan gratuito. Para recuperar el plan, actualiza la tarjeta en la página del grupo.",
  "BillingNoticeMail.planSubject": "Tu plan {plan} termina el {date}",
  "BillingNoticeMail.planWhat":
    "El plan {plan} de «{group}» se canceló y termina el <strong>{date}</strong>. Después, el grupo pasará al plan gratuito.",
  "BillingNoticeMail.planNext":
    "¿Cambiaste de opinión? Renuévalo en la página del grupo antes de esa fecha.",
  "GiftEndingMail.subject": "Tu plan {plan} de regalo termina el {date}",
  "GiftEndingMail.what":
    "El plan {plan} de «{group}» es un regalo, sin coste, y termina el <strong>{date}</strong>.",
  "GiftEndingMail.next":
    "Después, el grupo vuelve a su propio plan: el gratuito, salvo que te suscribas en la página del grupo.",
  "FeedbackReplyMail.subject": "Respuesta a tu comentario sobre {host}",
  "FeedbackReplyMail.intro": "Esta es nuestra respuesta al comentario que enviaste desde {host}:",
  "FeedbackReplyMail.yours": "Escribiste:",
  "SubscriberConfirmMail.subject": "Confirma tu suscripción a {host}",
  "SubscriberConfirmMail.asked":
    "Alguien suscribió este correo electrónico a las novedades de {host}.",
  "SubscriberConfirmMail.within": "Confírmalo en los próximos tres días para empezar a recibirlas.",
  "SubscriberConfirmMail.button": "Confirmar",
  "SubscriberConfirmMail.ignore": "Si no lo pediste tú, ignora este correo. No te enviaremos nada.",
  "SubscriberWelcomeMail.subject": "Tu suscripción a {host} está activa",
  "SubscriberWelcomeMail.subscribed": "A partir de ahora recibirás las novedades de {host}.",
  "SubscriberWelcomeMail.reason": "Recibes este correo porque te suscribiste en {host}.",
  "SubscriberWelcomeMail.unsubscribe": "Darme de baja",
  "SubscriberIssue.reason": "Recibes este correo porque te suscribiste en {host}.",
  "SubscriberIssue.readPost": "Leer la entrada",
  "SubscriberIssue.inShort": "En resumen",
  "WeeklyDigestMail.subject": "Tu semana en tus grupos",
  "WeeklyDigestMail.intro":
    "Esto es lo que otras personas han hecho en tus grupos de {host} desde tu último resumen.",
  "WeeklyDigestMail.group": "<strong>{group}</strong>: {changes}.",
  "WeeklyDigestMail.created": {
    "one": "{count} nota nueva",
    "many": "{count} de notas nuevas",
    "other": "{count} notas nuevas",
  },
  "WeeklyDigestMail.edited": {
    "one": "{count} nota editada",
    "many": "{count} de notas editadas",
    "other": "{count} notas editadas",
  },
  "WeeklyDigestMail.joined": {
    "one": "{count} persona se ha unido",
    "many": "{count} de personas se han unido",
    "other": "{count} personas se han unido",
  },
  "WeeklyDigestMail.more": {
    "one": "Y hubo cambios en {count} grupo más.",
    "many": "Y hubo cambios en {count} de grupos más.",
    "other": "Y hubo cambios en {count} grupos más.",
  },
  "WeeklyDigestMail.allGroups": "Ver todos tus grupos",
  "WeeklyDigestMail.why":
    "Recibes este correo porque activaste el resumen semanal. Puedes desactivarlo con un clic:",
  "WeeklyDigestMail.unsubscribe": "Desactivar el resumen semanal",
} satisfies Catalog

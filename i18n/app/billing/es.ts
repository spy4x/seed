import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "Gratis",
  "GroupBillingPanel.noPlan": "<plan>Sin plan</plan>",
  "GroupBillingPanel.paymentFailed": {
    "one":
      "Falló un pago. Para conservar {plan}, actualiza tu tarjeta con «Cambiar tarjeta» en {count} día como máximo, antes del {date}.",
    "many":
      "Falló un pago. Para conservar {plan}, actualiza tu tarjeta con «Cambiar tarjeta» en {count} días como máximo, antes del {date}.",
    "other":
      "Falló un pago. Para conservar {plan}, actualiza tu tarjeta con «Cambiar tarjeta» en {count} días como máximo, antes del {date}.",
  },
  "GroupBillingPanel.paymentFailedFree":
    "Falló un pago, así que el grupo pasó al plan gratuito. Actualiza tu tarjeta con «Cambiar tarjeta» para recuperar {plan}.",
  "GroupBillingPanel.paymentFailedNoPlan":
    "Falló un pago, así que el grupo se quedó sin plan. Actualiza tu tarjeta con «Cambiar tarjeta» para recuperar {plan}.",
  "GroupBillingPanel.offline": "No se puede conectar con el servidor. Vuelve a intentarlo.",
  "GroupBillingPanel.unreadable": "No se pudo cargar el plan",
  "GroupBillingPanel.unsafePage":
    "El proveedor de pagos devolvió una dirección que esta app no abrirá.",
  "GroupBillingPanel.checkoutUnreachable":
    "No se pudo abrir el pago de Stripe. Revisa tu conexión y vuelve a intentarlo.",
  "GroupBillingPanel.portalUnreachable":
    "No se pudo abrir la página de facturación de Stripe. Revisa tu conexión y vuelve a intentarlo.",
  "GroupBillingPanel.title": "Facturación",
  "GroupBillingPanel.description":
    "Lo que paga <group>{group}</group>. Stripe se encarga de la facturación.",
  "GroupBillingPanel.loading": "Cargando el plan",
  "GroupBillingPanel.statusTrial": "Prueba",
  "GroupBillingPanel.statusRenews": "Se renueva el {date}",
  "GroupBillingPanel.statusEnds": "Termina el {date}",
  "GroupBillingPanel.statusPaymentFailed": "Pago fallido",
  "GroupBillingPanel.off": "Todos los grupos están en el plan gratuito.",
  "GroupBillingPanel.ownerOnly":
    "Solo <name>{name}</name>, propietario del grupo, puede cambiar su plan o ver las facturas.",
  "GroupBillingPanel.ownerOnlyUnknown":
    "Solo el propietario del grupo puede cambiar su plan o ver las facturas.",
  "GroupBillingPanel.price": "{plan} cuesta {price} por miembro al mes.",
  "GroupBillingPanel.priceForGroup": {
    "one": "Con {count} miembro, <group>{group}</group> pagaría {total} al mes.",
    "many": "Con {count} miembros, <group>{group}</group> pagaría {total} al mes.",
    "other": "Con {count} miembros, <group>{group}</group> pagaría {total} al mes.",
  },
  "GroupBillingPanel.opening": "Abriendo Stripe…",
  "GroupBillingPanel.opensStripe": "(abre Stripe)",
  "GroupBillingPanel.startTrial": {
    "one": "Empezar la prueba gratuita de {count} día",
    "many": "Empezar la prueba gratuita de {count} días",
    "other": "Empezar la prueba gratuita de {count} días",
  },
  "GroupBillingPanel.upgrade": "Pasar a {plan}",
  "GroupBillingPanel.trialUsed": "Ya usaste tu prueba gratuita en otro grupo.",
  "GroupBillingPanel.trialUsedOn": "Ya usaste tu prueba gratuita en el grupo <name>{name}</name>.",
  "GroupBillingPanel.finePrint":
    "Se cobra cada mes por miembro. Cancela cuando quieras y conserva {plan} hasta que termine el periodo.",
  "GroupBillingPanel.trialEnds": {
    "one": "La prueba termina en {count} día, el {date}.",
    "many": "La prueba termina en {count} días, el {date}.",
    "other": "La prueba termina en {count} días, el {date}.",
  },
  "GroupBillingPanel.trialThen":
    "Después, <group>{group}</group> pagará {total} al mes, salvo que canceles.",
  "GroupBillingPanel.seats": {
    "one": "{total} al mes, por {count} miembro a {price} cada uno, propietario incluido.",
    "many": "{total} al mes, por {count} miembros a {price} cada uno, propietario incluido.",
    "other": "{total} al mes, por {count} miembros a {price} cada uno, propietario incluido.",
  },
  "GroupBillingPanel.ending": "{plan} termina el {date}. Luego el grupo pasa al plan gratuito.",
  "GroupBillingPanel.endingNoDate":
    "{plan} termina al final de este periodo. Luego el grupo pasa al plan gratuito.",
  "GroupBillingPanel.endingNoPlan": "{plan} termina el {date}. Luego el grupo se queda sin plan.",
  "GroupBillingPanel.endingNoDateNoPlan":
    "{plan} termina al final de este periodo. Luego el grupo se queda sin plan.",
  "GroupBillingPanel.renew": "Renovar {plan}",
  "GroupBillingPanel.gift": "Este plan es un regalo hasta el {date}.",
  "GroupBillingPanel.giftNoEnd": "Este plan es un regalo, sin fecha de fin.",
  "GroupBillingPanel.planHeading": "Plan <plan>{plan}</plan>",
  "GroupBillingPanel.confirming":
    "Stripe está confirmando tu plan. Esta página se actualizará sola.",
  "GroupBillingPanel.paymentMethod": "Método de pago",
  "GroupBillingPanel.paymentMethodText": "La tarjeta a la que Stripe cobra este plan.",
  "GroupBillingPanel.changeCard": "Cambiar tarjeta",
  "GroupBillingPanel.invoices": "Facturas",
  "GroupBillingPanel.invoicesText": "Facturas y recibos del plan, para verlos o descargarlos.",
  "GroupBillingPanel.viewInvoices": "Ver facturas",
  "GroupBillingPanel.cancelTitle": "Cancelar {plan}",
  "GroupBillingPanel.cancelFree": "No se te cobrará nada si cancelas antes del {date}.",
  "GroupBillingPanel.cancelKeep": "Conservas {plan} hasta que termine el periodo.",
  "GroupBillingPanel.cancelPlan": "Cancelar plan",
  "GroupBillingPanel.periodTitle": "Periodo de facturación",
  "GroupBillingPanel.monthly": "Mensual",
  "GroupBillingPanel.yearly": "Anual",
  "GroupBillingPanel.priceYear": "{plan} cuesta {price} por miembro al año.",
  "GroupBillingPanel.priceForGroupYear": {
    "one": "Con {count} miembro, <group>{group}</group> pagaría {total} al año.",
    "many": "Con {count} miembros, <group>{group}</group> pagaría {total} al año.",
    "other": "Con {count} miembros, <group>{group}</group> pagaría {total} al año.",
  },
  "GroupBillingPanel.saving": "{amount} menos que pagando cada mes.",
  "GroupBillingPanel.savingMember": "{amount} menos por miembro que pagando cada mes.",
  "GroupBillingPanel.finePrintYear":
    "Se cobra cada año por miembro. Cancela cuando quieras y conserva {plan} hasta que termine el periodo.",
  "GroupBillingPanel.trialThenYear":
    "Después, <group>{group}</group> pagará {total} al año, salvo que canceles.",
  "GroupBillingPanel.seatsYear": {
    "one": "{total} al año, por {count} miembro a {price} cada uno, propietario incluido.",
    "many": "{total} al año, por {count} miembros a {price} cada uno, propietario incluido.",
    "other": "{total} al año, por {count} miembros a {price} cada uno, propietario incluido.",
  },
  "GroupBillingPanel.periodMonthly":
    "Pagas cada mes. El pago anual cuesta {price} al año, {saving} menos.",
  "GroupBillingPanel.periodYearly": "Pagas cada año. El pago mensual cuesta {price} al mes.",
  "GroupBillingPanel.periodHint": "Stripe te muestra lo que pagas hoy antes de que confirmes.",
  "GroupBillingPanel.switchYearly": "Cambiar a anual",
  "GroupBillingPanel.switchMonthly": "Cambiar a mensual",
  "GroupBillingPanel.startHeading": "Empieza con <plan>{plan}</plan>",
  "GroupBillingPanel.unitMonth": "al mes",
  "GroupBillingPanel.unitYear": "al año",
  "GroupBillingPanel.unitMemberMonth": "por miembro al mes",
  "GroupBillingPanel.unitMemberYear": "por miembro al año",
  "FoundingPrice.offer": "Precio fundador: quedan {count} de {places} plazas.",
  "FoundingPrice.offerKept":
    "Se mantiene mientras sigas suscrito con este periodo de facturación. Si cancelas y tu plan termina, o si cambias el periodo de facturación, pierdes este precio para siempre.",
  "FoundingPrice.regular": "precio normal",
  "FoundingPrice.month": "{price} al mes",
  "FoundingPrice.year": "{price} al año",
  "FoundingPrice.memberMonth": "{price} por miembro al mes",
  "FoundingPrice.memberYear": "{price} por miembro al año",
  "FoundingPrice.keptMonth": "Precio fundador: lo conservas mientras sigas con el pago mensual.",
  "FoundingPrice.keptYear": "Precio fundador: lo conservas mientras sigas con el pago anual.",
  "FoundingPrice.soldOutTitle": "No quedan plazas de fundador",
  "FoundingPrice.soldOutText":
    "Alguien ocupó la última plaza antes de que se abriera tu pago. {plan} ahora cuesta {amount}. No se te ha cobrado nada.",
  "FoundingPrice.holdFailed": "No hemos podido reservar una plaza. Inténtalo de nuevo.",
  "FoundingPrice.continueAt": "Continuar por {amount}",
  "FoundingPrice.periodMonthly": "Pagas cada mes. El pago anual cuesta {price} al año.",
  "FoundingPrice.switchWarning": "Si cambias, pierdes el precio fundador para siempre.",
  "FoundingPrice.cancelWarning": "Si vuelves a suscribirte más adelante, pagarás el precio normal.",
  "FoundingPrice.renew": "Renueva antes del {date} para mantener {amount}.",
  "GroupBillingPanel.wholeGroup": {
    "one": "Para todo el grupo, hasta {count} miembro.",
    "many": "Para todo el grupo, hasta {count} miembros.",
    "other": "Para todo el grupo, hasta {count} miembros.",
  },
  "GroupBillingPanel.wholeGroupNoCap": "Para todo el grupo.",
  "GroupBillingPanel.continueToPayment": "Continuar al pago",
  "GroupBillingPanel.priceFlat": "{plan} cuesta {price} al mes para todo el grupo.",
  "GroupBillingPanel.priceFlatYear": "{plan} cuesta {price} al año para todo el grupo.",
  "GroupBillingPanel.finePrintFlat":
    "Se cobra cada mes. Cancela cuando quieras y conserva {plan} hasta que termine el periodo.",
  "GroupBillingPanel.finePrintFlatYear":
    "Se cobra cada año. Cancela cuando quieras y conserva {plan} hasta que termine el periodo.",
  "GroupBillingPanel.refund": {
    "one": "¿Cambiaste de opinión? Pide el reembolso completo en un plazo de {count} día.",
    "many": "¿Cambiaste de opinión? Pide el reembolso completo en un plazo de {count} días.",
    "other": "¿Cambiaste de opinión? Pide el reembolso completo en un plazo de {count} días.",
  },
  "GroupBillingPanel.yearlyOffer": "O {price} al año, {amount} menos.",
  "GroupBillingPanel.yearlyOfferMember":
    "O {price} por miembro al año, {amount} menos por miembro.",
  "GroupBillingPanel.continueToPaymentYear": "Continuar al pago anual",
  "GroupBillingPanel.upgradeYear": "Pasar a {plan} anual",
  "GroupBillingPanel.renewsYear": "{amount} hoy y luego {amount} cada año hasta que canceles.",
  "GroupBillingPanel.renewsYearTrial": {
    "one": "Gratis durante {count} día y luego {amount} cada año hasta que canceles.",
    "many": "Gratis durante {count} días y luego {amount} cada año hasta que canceles.",
    "other": "Gratis durante {count} días y luego {amount} cada año hasta que canceles.",
  },
  "GroupBillingPanel.renewsMonth": "{amount} hoy y luego {amount} cada mes hasta que canceles.",
  "GroupBillingPanel.renewsMonthTrial": {
    "one": "Gratis durante {count} día y luego {amount} cada mes hasta que canceles.",
    "many": "Gratis durante {count} días y luego {amount} cada mes hasta que canceles.",
    "other": "Gratis durante {count} días y luego {amount} cada mes hasta que canceles.",
  },
  "GroupBillingPanel.joinInstead":
    "¿Quieres unirte al grupo de otra persona? Pídele a su propietario un enlace de invitación en lugar de pagar.",
  "ReferralLink.title": "Invita a un amigo",
  "ReferralLink.description":
    "Comparte tu enlace. Cuando un amigo se registre con él y pague, ambos recibirán un mes gratis.",
  "ReferralLink.label": "Tu enlace de referido",
  "ReferralLink.copy": "Copiar enlace",
  "ReferralLink.copied": "Enlace copiado",
  "GroupPurchases.title": "Compras únicas",
  "GroupPurchases.description": "Cada una es un solo pago, sin más cobros después.",
  "GroupPurchases.bought": "Lo que ha comprado <group>{group}</group>.",
  "GroupPurchases.boughtMember":
    "Lo que ha comprado <group>{group}</group>. Solo el propietario del grupo puede comprar.",
  "GroupPurchases.buy": "Comprar",
  "GroupPurchases.buyLabel": "Comprar {product} (abre Stripe)",
  "GroupPurchases.total": "Stripe muestra el total antes de que pagues.",
  "GroupPurchases.history": "Historial de compras",
  "GroupPurchases.confirming":
    "Si pagaste, tu compra aparecerá aquí cuando Stripe confirme el pago. Esto puede tardar unos días. Revisa tu historial de compras antes de volver a pagar.",
  "GroupPurchases.checkHistory": "Revisa las últimas compras de «{group}».",
  "PurchaseList.credits": "Paquete de créditos",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "Reembolsado el {date}",
  "PlanOffer.heading": "{name}, con un solo pago",
  "PlanOffer.covers": {
    "one":
      "Todo lo de la suscripción, para todo el grupo, hasta {count} miembro. Paga una vez, sin renovaciones.",
    "many":
      "Todo lo de la suscripción, para todo el grupo, hasta {count} miembros. Paga una vez, sin renovaciones.",
    "other":
      "Todo lo de la suscripción, para todo el grupo, hasta {count} miembros. Paga una vez, sin renovaciones.",
  },
  "PlanOffer.coversNoCap":
    "Todo lo de la suscripción, para todo el grupo. Paga una vez, sin renovaciones.",
  "PlanOffer.until": "{now} hasta el {date} (UTC); después, {price}.",
  "PlanOffer.onSaleUntil": "{now} hasta el {date} (UTC).",
  "PlanOffer.subscribed":
    "Si compras esto, tu suscripción termina al final del periodo actual y no se te vuelve a cobrar.",
  "PlanOffer.subscribedUntil":
    "Si compras esto, tu suscripción termina el {date} y no se te vuelve a cobrar.",
  "PlanOffer.alreadyCancelled":
    "Tu suscripción ya está cancelada y termina el {date}. No se te vuelve a cobrar por ella.",
  "PlanOffer.pastDue":
    "Si compras esto, tu suscripción termina el {date} y no se renueva. Hasta entonces, Stripe todavía puede intentar cobrar el pago que falló.",
  "PlanOffer.confirming":
    "Si has pagado, esta página se actualizará sola cuando Stripe confirme el pago. Puede tardar unos días, así que no vuelvas a pagar.",
  "PlanOffer.done": "Pago confirmado",
  "PlanOffer.doneText": "“{group}” ya tiene el plan {plan}.",
  "PlanOffer.buy": "Comprar {product}",
  "OwnedPlan.text": "Pagado una sola vez, sin renovaciones.",
  "OwnedPlan.ending": "Tu suscripción termina el {date} y no se te vuelve a cobrar.",
  "OwnedPlan.pastDue":
    "Tu suscripción termina el {date} y no se renueva. Hasta entonces, Stripe todavía puede intentar cobrar el pago que falló.",
  "OwnedPlan.cancelTitle": "Cancelar tu suscripción",
  "OwnedPlan.cancelButton": "Cancelar suscripción",
  "OwnedPlan.cancelKeepsPlan": "Este grupo ya tiene {plan}, así que no se pierde nada al cancelar.",
  "PurchaseList.quantity": "Cantidad: {count}",
  "PurchaseList.limit": {
    "one": "Solo se muestra la compra más reciente.",
    "many": "Se muestran los {count} de compras más recientes.",
    "other": "Se muestran las {count} compras más recientes.",
  },
  "GroupBillingView.trialStarted": {
    "one": "Empezó tu prueba de {plan} de {count} día",
    "many": "Empezó tu prueba de {plan} de {count} días",
    "other": "Empezó tu prueba de {plan} de {count} días",
  },
  "GroupBillingView.trialUntil": "«{group}» tiene {plan} hasta el {date}.",
  "GroupBillingView.paid": "Ya tienes {plan}",
  "GroupBillingView.paidText": "Stripe confirmó el pago de «{group}».",
  "PlanRefusalNotice.notesTitle": "{group} llegó a su límite de notas",
  "PlanRefusalNotice.notesTitleUnnamed": "Este grupo llegó a su límite de notas",
  "PlanRefusalNotice.membersTitle": "{group} llegó a su límite de miembros",
  "PlanRefusalNotice.membersTitleUnnamed": "Este grupo llegó a su límite de miembros",
  "PlanRefusalNotice.filesTitle": "{group} llegó a su límite de archivos",
  "PlanRefusalNotice.filesTitleUnnamed": "Este grupo llegó a su límite de archivos",
  "PlanRefusalNotice.storageTitle": "{group} agotó su espacio de almacenamiento",
  "PlanRefusalNotice.storageTitleUnnamed": "Este grupo agotó su espacio de almacenamiento",
  "PlanRefusalNotice.notesText": {
    "one":
      "Su plan admite como máximo {count} nota. Las notas que ya existen se pueden seguir leyendo y editando.",
    "many":
      "Su plan admite como máximo {count} notas. Las notas que ya existen se pueden seguir leyendo y editando.",
    "other":
      "Su plan admite como máximo {count} notas. Las notas que ya existen se pueden seguir leyendo y editando.",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "Este archivo tiene más notas de las que caben en el plan de {group}",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "Este archivo tiene más notas de las que caben en el plan de este grupo",
  "PlanRefusalNotice.tooManyNotesText": {
    "one": "El plan admite como máximo {count} nota. No se importó nada.",
    "many": "El plan admite como máximo {count} notas. No se importó nada.",
    "other": "El plan admite como máximo {count} notas. No se importó nada.",
  },
  "PlanRefusalNotice.membersText": {
    "one": "Su plan admite como máximo {count} miembro.",
    "many": "Su plan admite como máximo {count} miembros.",
    "other": "Su plan admite como máximo {count} miembros.",
  },
  "PlanRefusalNotice.filesText": {
    "one":
      "Su plan admite como máximo {count} archivo entre todas las notas. Quita un archivo de cualquier nota para hacer sitio.",
    "many":
      "Su plan admite como máximo {count} archivos entre todas las notas. Quita un archivo de cualquier nota para hacer sitio.",
    "other":
      "Su plan admite como máximo {count} archivos entre todas las notas. Quita un archivo de cualquier nota para hacer sitio.",
  },
  "PlanRefusalNotice.storageText": "Su plan no tiene espacio para más archivos.",
  "PlanRefusalNotice.rolesTitle": "Para subir el rol de un miembro hace falta un plan de pago",
  "PlanRefusalNotice.rolesText":
    "Con el plan de este grupo puedes bajar el rol de un miembro o quitarlo, pero no ascenderlo.",
  "PlanRefusalNotice.openBilling": "Abrir la pestaña Facturación",
  "PlanRefusalNotice.askOwner": "Pídele al propietario del grupo que mejore el plan.",
  "PlanRefusalNotice.noNotesTitle": "El plan de {group} no incluye notas",
  "PlanRefusalNotice.noNotesTitleUnnamed": "El plan de este grupo no incluye notas",
  "PlanRefusalNotice.noNotesText": "Elige un plan para empezar a añadir notas.",
  "PlanRefusalNotice.noMembersTitle": "El plan de {group} no incluye otros miembros",
  "PlanRefusalNotice.noMembersTitleUnnamed": "El plan de este grupo no incluye otros miembros",
  "PlanRefusalNotice.noMembersText": "Elige un plan para empezar a añadir miembros.",
  "PlanRefusalNotice.noFilesTitle": "El plan de {group} no incluye archivos",
  "PlanRefusalNotice.noFilesTitleUnnamed": "El plan de este grupo no incluye archivos",
  "PlanRefusalNotice.noFilesText": "Elige un plan para empezar a añadir archivos.",
  "SeatPriceConfirm.hint":
    "Cada miembro nuevo suma {price} al mes, así que con un miembro más el grupo pasa de {now} a {next}. La diferencia por lo que queda de este periodo se cobra en la próxima factura.",
  "SeatPriceConfirm.hintYear":
    "Cada miembro nuevo suma {price} al año, así que con un miembro más el grupo pasa de {now} a {next}. La diferencia por lo que queda de este periodo se cobra en la próxima factura.",
  "SeatPriceConfirm.accept": "Acepto el precio más alto por cada persona que se una",
  "SeatPriceConfirm.notInApp":
    "Cada nuevo miembro aumenta la factura de este grupo, así que no puedes invitar a nadie desde esta app.",
} satisfies Catalog

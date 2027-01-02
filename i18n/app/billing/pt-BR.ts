import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "Gratuito",
  "GroupBillingPanel.noPlan": "<plan>Sem plano</plan>",
  "GroupBillingPanel.paymentFailed": {
    "one":
      "Um pagamento não foi aprovado. Para continuar no {plan}, atualize o cartão em Trocar cartão até {date} (daqui a {count} dia).",
    "many":
      "Um pagamento não foi aprovado. Para continuar no {plan}, atualize o cartão em Trocar cartão até {date} (daqui a {count} de dias).",
    "other":
      "Um pagamento não foi aprovado. Para continuar no {plan}, atualize o cartão em Trocar cartão até {date} (daqui a {count} dias).",
  },
  "GroupBillingPanel.paymentFailedFree":
    "Um pagamento não foi aprovado, e o grupo voltou para o plano gratuito. Atualize seu cartão em Trocar cartão para voltar ao {plan}.",
  "GroupBillingPanel.paymentFailedNoPlan":
    "Um pagamento não foi aprovado, e o grupo ficou sem plano. Atualize seu cartão em Trocar cartão para voltar ao {plan}.",
  "GroupBillingPanel.offline": "Não foi possível falar com o servidor. Tente de novo.",
  "GroupBillingPanel.unreadable": "Não foi possível carregar o plano",
  "GroupBillingPanel.unsafePage":
    "O serviço de pagamento devolveu um endereço que este app não vai abrir.",
  "GroupBillingPanel.checkoutUnreachable":
    "Não foi possível abrir o pagamento no Stripe. Confira sua conexão e tente de novo.",
  "GroupBillingPanel.portalUnreachable":
    "Não foi possível abrir a página de cobrança do Stripe. Confira sua conexão e tente de novo.",
  "GroupBillingPanel.title": "Cobrança",
  "GroupBillingPanel.description":
    "Quanto <group>{group}</group> paga. A cobrança é feita pelo Stripe.",
  "GroupBillingPanel.loading": "Carregando o plano",
  "GroupBillingPanel.statusTrial": "Teste",
  "GroupBillingPanel.statusRenews": "Renova em {date}",
  "GroupBillingPanel.statusEnds": "Termina em {date}",
  "GroupBillingPanel.statusPaymentFailed": "Pagamento recusado",
  "GroupBillingPanel.off": "Todos os grupos estão no plano gratuito.",
  "GroupBillingPanel.ownerOnly":
    "Só <name>{name}</name>, dono do grupo, pode mudar o plano ou ver as faturas.",
  "GroupBillingPanel.ownerOnlyUnknown": "Só o dono do grupo pode mudar o plano ou ver as faturas.",
  "GroupBillingPanel.price": "O {plan} custa {price} por membro ao mês.",
  "GroupBillingPanel.priceForGroup": {
    "one": "Com {count} membro, <group>{group}</group> pagaria {total} por mês.",
    "many": "Com {count} de membros, <group>{group}</group> pagaria {total} por mês.",
    "other": "Com {count} membros, <group>{group}</group> pagaria {total} por mês.",
  },
  "GroupBillingPanel.opening": "Abrindo o Stripe…",
  "GroupBillingPanel.opensStripe": "(abre o Stripe)",
  "GroupBillingPanel.startTrial": {
    "one": "Testar grátis por {count} dia",
    "many": "Testar grátis por {count} de dias",
    "other": "Testar grátis por {count} dias",
  },
  "GroupBillingPanel.upgrade": "Mudar para o {plan}",
  "GroupBillingPanel.trialUsed": "Você já usou seu teste grátis em outro grupo.",
  "GroupBillingPanel.trialUsedOn": "Você já usou seu teste grátis no grupo <name>{name}</name>.",
  "GroupBillingPanel.finePrint":
    "Cobrança mensal por membro. Cancele quando quiser e continue no {plan} até o fim do período.",
  "GroupBillingPanel.trialEnds": {
    "one": "O teste termina em {count} dia, em {date}.",
    "many": "O teste termina em {count} de dias, em {date}.",
    "other": "O teste termina em {count} dias, em {date}.",
  },
  "GroupBillingPanel.trialThen":
    "Depois disso, <group>{group}</group> paga {total} por mês, a menos que você cancele.",
  "GroupBillingPanel.seats": {
    "one": "{total} por mês, por {count} membro a {price} cada, incluindo o dono.",
    "many": "{total} por mês, por {count} de membros a {price} cada, incluindo o dono.",
    "other": "{total} por mês, por {count} membros a {price} cada, incluindo o dono.",
  },
  "GroupBillingPanel.ending":
    "O {plan} termina em {date}. Depois, o grupo volta para o plano gratuito.",
  "GroupBillingPanel.endingNoDate":
    "O {plan} termina junto com este período. Depois, o grupo volta para o plano gratuito.",
  "GroupBillingPanel.endingNoPlan": "O {plan} termina em {date}. Depois, o grupo fica sem plano.",
  "GroupBillingPanel.endingNoDateNoPlan":
    "O {plan} termina junto com este período. Depois, o grupo fica sem plano.",
  "GroupBillingPanel.renew": "Renovar o {plan}",
  "GroupBillingPanel.gift": "Este plano é um presente até {date}.",
  "GroupBillingPanel.giftNoEnd": "Este plano é um presente, sem data de término.",
  "GroupBillingPanel.planHeading": "Plano <plan>{plan}</plan>",
  "GroupBillingPanel.confirming":
    "O Stripe está confirmando seu plano. Esta página se atualiza sozinha.",
  "GroupBillingPanel.paymentMethod": "Forma de pagamento",
  "GroupBillingPanel.paymentMethodText": "O cartão que o Stripe cobra por este plano.",
  "GroupBillingPanel.changeCard": "Trocar cartão",
  "GroupBillingPanel.invoices": "Faturas",
  "GroupBillingPanel.invoicesText": "Faturas e recibos do plano, para ver ou baixar.",
  "GroupBillingPanel.viewInvoices": "Ver faturas",
  "GroupBillingPanel.cancelTitle": "Cancelar o {plan}",
  "GroupBillingPanel.cancelFree": "Se você cancelar antes de {date}, não será cobrado.",
  "GroupBillingPanel.cancelKeep": "Você continua no {plan} até o fim do período.",
  "GroupBillingPanel.cancelPlan": "Cancelar plano",
  "GroupBillingPanel.periodTitle": "Período de cobrança",
  "GroupBillingPanel.monthly": "Mensal",
  "GroupBillingPanel.yearly": "Anual",
  "GroupBillingPanel.priceYear": "O {plan} custa {price} por membro ao ano.",
  "GroupBillingPanel.priceForGroupYear": {
    "one": "Com {count} membro, <group>{group}</group> pagaria {total} por ano.",
    "many": "Com {count} de membros, <group>{group}</group> pagaria {total} por ano.",
    "other": "Com {count} membros, <group>{group}</group> pagaria {total} por ano.",
  },
  "GroupBillingPanel.saving": "{amount} a menos do que pagando por mês.",
  "GroupBillingPanel.savingMember": "{amount} a menos por membro do que pagando por mês.",
  "GroupBillingPanel.finePrintYear":
    "Cobrança anual por membro. Cancele quando quiser e continue no {plan} até o fim do período.",
  "GroupBillingPanel.trialThenYear":
    "Depois disso, <group>{group}</group> paga {total} por ano, a menos que você cancele.",
  "GroupBillingPanel.seatsYear": {
    "one": "{total} por ano, por {count} membro a {price} cada, incluindo o dono.",
    "many": "{total} por ano, por {count} de membros a {price} cada, incluindo o dono.",
    "other": "{total} por ano, por {count} membros a {price} cada, incluindo o dono.",
  },
  "GroupBillingPanel.periodMonthly":
    "Você paga por mês. O plano anual custa {price} por ano, {saving} a menos.",
  "GroupBillingPanel.periodYearly": "Você paga por ano. O plano mensal custa {price} por mês.",
  "GroupBillingPanel.periodHint": "O Stripe mostra quanto você paga hoje antes de você confirmar.",
  "GroupBillingPanel.switchYearly": "Mudar para anual",
  "GroupBillingPanel.switchMonthly": "Mudar para mensal",
  "GroupBillingPanel.startHeading": "Comece com o <plan>{plan}</plan>",
  "GroupBillingPanel.unitMonth": "por mês",
  "GroupBillingPanel.unitYear": "por ano",
  "GroupBillingPanel.unitMemberMonth": "por membro por mês",
  "GroupBillingPanel.unitMemberYear": "por membro por ano",
  "FoundingPrice.offer": "Preço de fundador: restam {count} de {places} vagas.",
  "FoundingPrice.offerKept":
    "Mantido enquanto sua assinatura continuar neste período de cobrança. Se você cancelar e o plano terminar, ou se mudar o período de cobrança, perderá este preço para sempre.",
  "FoundingPrice.regular": "preço normal",
  "FoundingPrice.month": "{price} por mês",
  "FoundingPrice.year": "{price} por ano",
  "FoundingPrice.memberMonth": "{price} por membro por mês",
  "FoundingPrice.memberYear": "{price} por membro por ano",
  "FoundingPrice.keptMonth":
    "Preço de fundador, mantido enquanto você continuar no pagamento mensal.",
  "FoundingPrice.keptYear":
    "Preço de fundador, mantido enquanto você continuar no pagamento anual.",
  "FoundingPrice.soldOutTitle": "Não há mais vagas de fundador",
  "FoundingPrice.soldOutText":
    "A última vaga foi preenchida antes de o seu pagamento abrir. O {plan} agora custa {amount}. Nada foi cobrado.",
  "FoundingPrice.holdFailed": "Não foi possível reservar uma vaga. Tente de novo.",
  "FoundingPrice.continueAt": "Continuar por {amount}",
  "FoundingPrice.periodMonthly": "Você paga por mês. O plano anual custa {price} por ano.",
  "FoundingPrice.switchWarning": "A troca encerra seu preço de fundador para sempre.",
  "FoundingPrice.cancelWarning": "Se você assinar de novo depois, pagará o preço normal.",
  "FoundingPrice.renew": "Renove antes de {date} para manter {amount}.",
  "GroupBillingPanel.wholeGroup": {
    "one": "Para o grupo todo, até {count} membro.",
    "many": "Para o grupo todo, até {count} de membros.",
    "other": "Para o grupo todo, até {count} membros.",
  },
  "GroupBillingPanel.wholeGroupNoCap": "Para o grupo todo.",
  "GroupBillingPanel.continueToPayment": "Ir para o pagamento",
  "GroupBillingPanel.priceFlat": "O {plan} custa {price} por mês para o grupo todo.",
  "GroupBillingPanel.priceFlatYear": "O {plan} custa {price} por ano para o grupo todo.",
  "GroupBillingPanel.finePrintFlat":
    "Cobrança mensal. Cancele quando quiser e continue no {plan} até o fim do período.",
  "GroupBillingPanel.finePrintFlatYear":
    "Cobrança anual. Cancele quando quiser e continue no {plan} até o fim do período.",
  "GroupBillingPanel.refund": {
    "one": "Mudou de ideia? Peça o reembolso total em até {count} dia.",
    "many": "Mudou de ideia? Peça o reembolso total em até {count} de dias.",
    "other": "Mudou de ideia? Peça o reembolso total em até {count} dias.",
  },
  "GroupBillingPanel.yearlyOffer": "Ou {price} por ano, {amount} a menos.",
  "GroupBillingPanel.yearlyOfferMember":
    "Ou {price} por membro por ano, {amount} a menos por membro.",
  "GroupBillingPanel.continueToPaymentYear": "Ir para o pagamento anual",
  "GroupBillingPanel.upgradeYear": "Mudar para o {plan} anual",
  "GroupBillingPanel.renewsYear": "{amount} hoje e depois {amount} por ano até você cancelar.",
  "GroupBillingPanel.renewsYearTrial": {
    "one": "Grátis por {count} dia e depois {amount} por ano até você cancelar.",
    "many": "Grátis por {count} de dias e depois {amount} por ano até você cancelar.",
    "other": "Grátis por {count} dias e depois {amount} por ano até você cancelar.",
  },
  "GroupBillingPanel.renewsMonth": "{amount} hoje e depois {amount} por mês até você cancelar.",
  "GroupBillingPanel.renewsMonthTrial": {
    "one": "Grátis por {count} dia e depois {amount} por mês até você cancelar.",
    "many": "Grátis por {count} de dias e depois {amount} por mês até você cancelar.",
    "other": "Grátis por {count} dias e depois {amount} por mês até você cancelar.",
  },
  "GroupBillingPanel.joinInstead":
    "Quer entrar no grupo de outra pessoa? Peça ao dono dele um link de convite em vez de pagar.",
  "ReferralLink.title": "Convide um amigo",
  "ReferralLink.description":
    "Compartilhe seu link. Quando um amigo se cadastrar por ele e pagar, vocês dois ganham um mês grátis.",
  "ReferralLink.label": "Seu link de indicação",
  "ReferralLink.copy": "Copiar link",
  "ReferralLink.copied": "Link copiado",
  "GroupPurchases.title": "Compras avulsas",
  "GroupPurchases.description": "Cada uma é um pagamento único, sem nenhuma cobrança depois.",
  "GroupPurchases.bought": "O que <group>{group}</group> já comprou.",
  "GroupPurchases.boughtMember":
    "O que <group>{group}</group> já comprou. Só o dono do grupo pode comprar.",
  "GroupPurchases.buy": "Comprar",
  "GroupPurchases.buyLabel": "Comprar {product} (abre o Stripe)",
  "GroupPurchases.total": "O Stripe mostra o total antes de você pagar.",
  "GroupPurchases.history": "Histórico de compras",
  "GroupPurchases.confirming":
    "Se você pagou, sua compra aparecerá aqui assim que o Stripe confirmar o pagamento. Isso pode levar alguns dias. Confira seu histórico de compras antes de pagar de novo.",
  "GroupPurchases.checkHistory": "Confira as compras mais recentes de “{group}”.",
  "PurchaseList.credits": "Pacote de créditos",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "Reembolsado em {date}",
  "PlanOffer.heading": "{name}, pago uma vez",
  "PlanOffer.covers": {
    "one":
      "Tudo o que há na assinatura, para o grupo todo, até {count} membro. Pague uma vez, sem renovação.",
    "many":
      "Tudo o que há na assinatura, para o grupo todo, até {count} de membros. Pague uma vez, sem renovação.",
    "other":
      "Tudo o que há na assinatura, para o grupo todo, até {count} membros. Pague uma vez, sem renovação.",
  },
  "PlanOffer.coversNoCap":
    "Tudo o que há na assinatura, para o grupo todo. Pague uma vez, sem renovação.",
  "PlanOffer.until": "{now} até {date} (UTC); depois, {price}.",
  "PlanOffer.onSaleUntil": "{now} até {date} (UTC).",
  "PlanOffer.subscribed":
    "Se você comprar, sua assinatura termina no fim do período atual e não é cobrada de novo.",
  "PlanOffer.subscribedUntil":
    "Se você comprar, sua assinatura termina em {date} e não é cobrada de novo.",
  "PlanOffer.alreadyCancelled":
    "Sua assinatura já foi cancelada e termina em {date}. Ela não é cobrada de novo.",
  "PlanOffer.pastDue":
    "Se você comprar, sua assinatura termina em {date} e não se renova. Até lá, a Stripe ainda pode tentar cobrar o pagamento que falhou.",
  "PlanOffer.confirming":
    "Se você pagou, esta página se atualiza sozinha quando a Stripe confirmar o pagamento. Isso pode levar alguns dias, então não pague de novo.",
  "PlanOffer.done": "Pagamento confirmado",
  "PlanOffer.doneText": "“{group}” agora tem o plano {plan}.",
  "PlanOffer.buy": "Comprar {product}",
  "OwnedPlan.text": "Pago uma única vez, sem renovação.",
  "OwnedPlan.ending": "Sua assinatura termina em {date} e não é cobrada de novo.",
  "OwnedPlan.pastDue":
    "Sua assinatura termina em {date} e não se renova. Até lá, a Stripe ainda pode tentar cobrar o pagamento que falhou.",
  "OwnedPlan.cancelTitle": "Cancelar sua assinatura",
  "OwnedPlan.cancelButton": "Cancelar assinatura",
  "OwnedPlan.cancelKeepsPlan": "Este grupo já tem o {plan}, então nada se perde ao cancelar.",
  "PurchaseList.quantity": "Quantidade: {count}",
  "PurchaseList.limit": {
    "one": "Só {count} compra aparece aqui, a mais recente.",
    "many": "Só os {count} de compras mais recentes aparecem aqui.",
    "other": "Só as {count} compras mais recentes aparecem aqui.",
  },
  "GroupBillingView.trialStarted": {
    "one": "Seu teste do {plan} de {count} dia começou",
    "many": "Seu teste do {plan} de {count} de dias começou",
    "other": "Seu teste do {plan} de {count} dias começou",
  },
  "GroupBillingView.trialUntil": "“{group}” está no {plan} até {date}.",
  "GroupBillingView.paid": "Você está no {plan}",
  "GroupBillingView.paidText": "O Stripe confirmou o pagamento de “{group}”.",
  "PlanRefusalNotice.notesTitle": "{group} atingiu o limite de notas",
  "PlanRefusalNotice.notesTitleUnnamed": "Este grupo atingiu o limite de notas",
  "PlanRefusalNotice.membersTitle": "{group} atingiu o limite de membros",
  "PlanRefusalNotice.membersTitleUnnamed": "Este grupo atingiu o limite de membros",
  "PlanRefusalNotice.filesTitle": "{group} atingiu o limite de arquivos",
  "PlanRefusalNotice.filesTitleUnnamed": "Este grupo atingiu o limite de arquivos",
  "PlanRefusalNotice.storageTitle": "{group} usou todo o espaço disponível",
  "PlanRefusalNotice.storageTitleUnnamed": "Este grupo usou todo o espaço disponível",
  "PlanRefusalNotice.notesText": {
    "one":
      "O plano dele permite até {count} nota. As notas existentes continuam disponíveis para ler e editar.",
    "many":
      "O plano dele permite até {count} de notas. As notas existentes continuam disponíveis para ler e editar.",
    "other":
      "O plano dele permite até {count} notas. As notas existentes continuam disponíveis para ler e editar.",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "Este arquivo tem mais notas do que cabem no plano de {group}",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "Este arquivo tem mais notas do que cabem no plano deste grupo",
  "PlanRefusalNotice.tooManyNotesText": {
    "one": "O plano permite até {count} nota. Nada foi importado.",
    "many": "O plano permite até {count} de notas. Nada foi importado.",
    "other": "O plano permite até {count} notas. Nada foi importado.",
  },
  "PlanRefusalNotice.membersText": {
    "one": "O plano dele permite até {count} membro.",
    "many": "O plano dele permite até {count} de membros.",
    "other": "O plano dele permite até {count} membros.",
  },
  "PlanRefusalNotice.filesText": {
    "one":
      "O plano dele permite até {count} arquivo somando todas as notas. Remova um arquivo de qualquer nota para liberar espaço.",
    "many":
      "O plano dele permite até {count} de arquivos somando todas as notas. Remova um arquivo de qualquer nota para liberar espaço.",
    "other":
      "O plano dele permite até {count} arquivos somando todas as notas. Remova um arquivo de qualquer nota para liberar espaço.",
  },
  "PlanRefusalNotice.storageText": "O plano dele não tem espaço para mais arquivos.",
  "PlanRefusalNotice.rolesTitle": "Promover membros exige um plano pago",
  "PlanRefusalNotice.rolesText":
    "No plano deste grupo, você pode rebaixar a função de um membro ou removê-lo, mas não promovê-lo.",
  "PlanRefusalNotice.openBilling": "Abrir a aba Cobrança",
  "PlanRefusalNotice.askOwner": "Peça ao dono do grupo para mudar de plano.",
  "PlanRefusalNotice.noNotesTitle": "O plano de {group} não inclui notas",
  "PlanRefusalNotice.noNotesTitleUnnamed": "O plano deste grupo não inclui notas",
  "PlanRefusalNotice.noNotesText": "Escolha um plano para começar a adicionar notas.",
  "PlanRefusalNotice.noMembersTitle": "O plano de {group} não inclui outros membros",
  "PlanRefusalNotice.noMembersTitleUnnamed": "O plano deste grupo não inclui outros membros",
  "PlanRefusalNotice.noMembersText": "Escolha um plano para começar a adicionar membros.",
  "PlanRefusalNotice.noFilesTitle": "O plano de {group} não inclui arquivos",
  "PlanRefusalNotice.noFilesTitleUnnamed": "O plano deste grupo não inclui arquivos",
  "PlanRefusalNotice.noFilesText": "Escolha um plano para começar a adicionar arquivos.",
  "SeatPriceConfirm.hint":
    "Cada novo membro acrescenta {price} por mês, então mais um membro faz o grupo passar de {now} para {next}. A diferença do resto deste período vem na próxima fatura.",
  "SeatPriceConfirm.hintYear":
    "Cada novo membro acrescenta {price} por ano, então mais um membro faz o grupo passar de {now} para {next}. A diferença do resto deste período vem na próxima fatura.",
  "SeatPriceConfirm.accept": "Aceito o preço maior a cada pessoa que entrar",
  "SeatPriceConfirm.notInApp":
    "Cada novo membro aumenta a cobrança deste grupo, então não dá para convidar ninguém por este app.",
} satisfies Catalog

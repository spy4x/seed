import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "Free",
  "GroupBillingPanel.noPlan": "<plan>No plan</plan>",
  "GroupBillingPanel.paymentFailed": {
    "one":
      "A payment failed. To keep {plan}, update your card with Change card within {count} day, by {date}.",
    "other":
      "A payment failed. To keep {plan}, update your card with Change card within {count} days, by {date}.",
  },
  "GroupBillingPanel.paymentFailedFree":
    "A payment failed, so the group moved to the free plan. Update your card with Change card to get {plan} back.",
  "GroupBillingPanel.paymentFailedNoPlan":
    "A payment failed, so the group no longer has a plan. Update your card with Change card to get {plan} back.",
  "GroupBillingPanel.offline": "Can't reach the server. Try again.",
  "GroupBillingPanel.unreadable": "Could not load the plan",
  "GroupBillingPanel.unsafePage": "The payment provider sent back an address this app won't open.",
  "GroupBillingPanel.checkoutUnreachable":
    "Could not open Stripe's checkout. Check your connection and try again.",
  "GroupBillingPanel.portalUnreachable":
    "Could not open Stripe's billing page. Check your connection and try again.",
  "GroupBillingPanel.title": "Billing",
  "GroupBillingPanel.description": "What <group>{group}</group> pays. Stripe handles the billing.",
  "GroupBillingPanel.loading": "Loading the plan",
  "GroupBillingPanel.statusTrial": "Trial",
  "GroupBillingPanel.statusRenews": "Renews on {date}",
  "GroupBillingPanel.statusEnds": "Ends on {date}",
  "GroupBillingPanel.statusPaymentFailed": "Payment failed",
  "GroupBillingPanel.off": "Every group is on the free plan.",
  "GroupBillingPanel.ownerOnly":
    "Only <name>{name}</name>, the group's owner, can change its plan or see invoices.",
  "GroupBillingPanel.ownerOnlyUnknown":
    "Only the group's owner can change its plan or see invoices.",
  "GroupBillingPanel.price": "{plan} costs {price} per member a month.",
  "GroupBillingPanel.priceForGroup": {
    "one": "With {count} member, <group>{group}</group> would pay {total} a month.",
    "other": "With {count} members, <group>{group}</group> would pay {total} a month.",
  },
  "GroupBillingPanel.opening": "Opening Stripe…",
  "GroupBillingPanel.opensStripe": "(opens Stripe)",
  "GroupBillingPanel.startTrial": {
    "one": "Start {count}-day free trial",
    "other": "Start {count}-day free trial",
  },
  "GroupBillingPanel.upgrade": "Upgrade to {plan}",
  "GroupBillingPanel.trialUsed": "You've already used your free trial on another group.",
  "GroupBillingPanel.trialUsedOn":
    "You've already used your free trial on the group <name>{name}</name>.",
  "GroupBillingPanel.finePrint":
    "Billed monthly per member. Cancel anytime and keep {plan} until the period ends.",
  "GroupBillingPanel.trialEnds": {
    "one": "The trial ends in {count} day, on {date}.",
    "other": "The trial ends in {count} days, on {date}.",
  },
  "GroupBillingPanel.trialThen":
    "After that, <group>{group}</group> pays {total} a month unless you cancel.",
  "GroupBillingPanel.seats": {
    "one": "{total} a month, for {count} member at {price} each, the owner included.",
    "other": "{total} a month, for {count} members at {price} each, the owner included.",
  },
  "GroupBillingPanel.ending": "{plan} ends on {date}. Then the group moves to the free plan.",
  "GroupBillingPanel.endingNoDate":
    "{plan} ends when this period does. Then the group moves to the free plan.",
  "GroupBillingPanel.endingNoPlan": "{plan} ends on {date}. Then the group has no plan.",
  "GroupBillingPanel.endingNoDateNoPlan":
    "{plan} ends when this period does. Then the group has no plan.",
  "GroupBillingPanel.renew": "Renew {plan}",
  "GroupBillingPanel.gift": "This plan is a gift until {date}.",
  "GroupBillingPanel.giftNoEnd": "This plan is a gift, with no end date.",
  "GroupBillingPanel.planHeading": "<plan>{plan}</plan> plan",
  "GroupBillingPanel.confirming":
    "Stripe is confirming your plan. This page will update on its own.",
  "GroupBillingPanel.paymentMethod": "Payment method",
  "GroupBillingPanel.paymentMethodText": "The card Stripe charges for this plan.",
  "GroupBillingPanel.changeCard": "Change card",
  "GroupBillingPanel.invoices": "Invoices",
  "GroupBillingPanel.invoicesText": "Invoices and receipts for the plan, to read or download.",
  "GroupBillingPanel.viewInvoices": "View invoices",
  "GroupBillingPanel.cancelTitle": "Cancel {plan}",
  "GroupBillingPanel.cancelFree": "You won't be charged if you cancel before {date}.",
  "GroupBillingPanel.cancelKeep": "You keep {plan} until the period ends.",
  "GroupBillingPanel.cancelPlan": "Cancel plan",
  "GroupBillingPanel.periodTitle": "Billing period",
  "GroupBillingPanel.monthly": "Monthly",
  "GroupBillingPanel.yearly": "Yearly",
  "GroupBillingPanel.priceYear": "{plan} costs {price} per member a year.",
  "GroupBillingPanel.priceForGroupYear": {
    "one": "With {count} member, <group>{group}</group> would pay {total} a year.",
    "other": "With {count} members, <group>{group}</group> would pay {total} a year.",
  },
  "GroupBillingPanel.saving": "{amount} less than paying monthly.",
  "GroupBillingPanel.savingMember": "{amount} less per member than paying monthly.",
  "GroupBillingPanel.finePrintYear":
    "Billed yearly per member. Cancel anytime and keep {plan} until the period ends.",
  "GroupBillingPanel.trialThenYear":
    "After that, <group>{group}</group> pays {total} a year unless you cancel.",
  "GroupBillingPanel.seatsYear": {
    "one": "{total} a year, for {count} member at {price} each, the owner included.",
    "other": "{total} a year, for {count} members at {price} each, the owner included.",
  },
  "GroupBillingPanel.periodMonthly": "You pay monthly. Yearly costs {price} a year, {saving} less.",
  "GroupBillingPanel.periodYearly": "You pay yearly. Monthly costs {price} a month.",
  "GroupBillingPanel.periodHint": "Stripe shows what you pay today before you confirm.",
  "GroupBillingPanel.switchYearly": "Switch to yearly",
  "GroupBillingPanel.switchMonthly": "Switch to monthly",
  "GroupBillingPanel.startHeading": "Start with <plan>{plan}</plan>",
  "GroupBillingPanel.unitMonth": "a month",
  "GroupBillingPanel.unitYear": "a year",
  "GroupBillingPanel.unitMemberMonth": "per member a month",
  "GroupBillingPanel.unitMemberYear": "per member a year",
  "FoundingPrice.offer": "Founding price: {count} of {places} places left.",
  "FoundingPrice.offerKept":
    "Kept while you stay subscribed on this billing period. If you cancel and your plan ends, or you change the billing period, you lose this price for good.",
  "FoundingPrice.regular": "regular price",
  "FoundingPrice.month": "{price} a month",
  "FoundingPrice.year": "{price} a year",
  "FoundingPrice.memberMonth": "{price} per member a month",
  "FoundingPrice.memberYear": "{price} per member a year",
  "FoundingPrice.keptMonth": "Founding price, kept while you stay on monthly billing.",
  "FoundingPrice.keptYear": "Founding price, kept while you stay on yearly billing.",
  "FoundingPrice.soldOutTitle": "No founding places left",
  "FoundingPrice.soldOutText":
    "The last place was taken before your checkout opened. {plan} now costs {amount}. You have not been charged.",
  "FoundingPrice.holdFailed": "We couldn't hold a place. Try again.",
  "FoundingPrice.continueAt": "Continue at {amount}",
  "FoundingPrice.periodMonthly": "You pay monthly. Yearly costs {price} a year.",
  "FoundingPrice.switchWarning": "Switching ends your founding price for good.",
  "FoundingPrice.cancelWarning": "If you subscribe again later, you pay the regular price.",
  "FoundingPrice.renew": "Renew before {date} to keep {amount}.",
  "GroupBillingPanel.wholeGroup": {
    "one": "For the whole group, up to {count} member.",
    "other": "For the whole group, up to {count} members.",
  },
  "GroupBillingPanel.wholeGroupNoCap": "For the whole group.",
  "GroupBillingPanel.continueToPayment": "Continue to payment",
  "GroupBillingPanel.priceFlat": "{plan} costs {price} a month for the whole group.",
  "GroupBillingPanel.priceFlatYear": "{plan} costs {price} a year for the whole group.",
  "GroupBillingPanel.finePrintFlat":
    "Billed monthly. Cancel anytime and keep {plan} until the period ends.",
  "GroupBillingPanel.finePrintFlatYear":
    "Billed yearly. Cancel anytime and keep {plan} until the period ends.",
  "GroupBillingPanel.refund": {
    "one": "Changed your mind? Ask within {count} day for a full refund.",
    "other": "Changed your mind? Ask within {count} days for a full refund.",
  },
  "GroupBillingPanel.yearlyOffer": "Or {price} a year, {amount} less.",
  "GroupBillingPanel.yearlyOfferMember": "Or {price} per member a year, {amount} less per member.",
  "GroupBillingPanel.continueToPaymentYear": "Continue to yearly payment",
  "GroupBillingPanel.upgradeYear": "Upgrade to {plan} yearly",
  "GroupBillingPanel.renewsYear": "{amount} today, then {amount} every year until you cancel.",
  "GroupBillingPanel.renewsYearTrial": {
    "one": "Free for {count} day, then {amount} every year until you cancel.",
    "other": "Free for {count} days, then {amount} every year until you cancel.",
  },
  "GroupBillingPanel.renewsMonth": "{amount} today, then {amount} every month until you cancel.",
  "GroupBillingPanel.renewsMonthTrial": {
    "one": "Free for {count} day, then {amount} every month until you cancel.",
    "other": "Free for {count} days, then {amount} every month until you cancel.",
  },
  "GroupBillingPanel.joinInstead":
    "Joining someone else's group? Ask its owner for an invitation link instead of paying.",
  "GroupBillingPanel.handoverRenewing":
    "The previous owner's plan is still active. Refresh in a moment to choose a plan.",
  "ReferralLink.title": "Invite a friend",
  "ReferralLink.descriptionCredit":
    "Share your link. When a friend signs up through it and pays, each group gets one member's monthly price in credit, capped at its own first payment.",
  "ReferralLink.label": "Your referral link",
  "ReferralLink.copy": "Copy link",
  "ReferralLink.copied": "Link copied",
  "GroupPurchases.title": "One-time purchases",
  "GroupPurchases.description": "Each is a single payment, with nothing charged again.",
  "GroupPurchases.bought": "What <group>{group}</group> has bought.",
  "GroupPurchases.boughtMember":
    "What <group>{group}</group> has bought. Only the group's owner can buy.",
  "GroupPurchases.buy": "Buy",
  "GroupPurchases.buyLabel": "Buy {product} (opens Stripe)",
  "GroupPurchases.total": "Stripe shows the total before you pay.",
  "GroupPurchases.history": "Purchase history",
  "GroupPurchases.confirming":
    "If you paid, your purchase will appear here once Stripe confirms it. This can take a few days. Check your purchase history before paying again.",
  "GroupPurchases.checkHistory": "Check the latest purchases for “{group}”.",
  "PurchaseList.credits": "Credit pack",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "Refunded {date}",
  "PlanOffer.heading": "{name}, paid once",
  "PlanOffer.covers": {
    "one":
      "Everything in the subscription, for the whole group, up to {count} member. Pay once, with no renewal.",
    "other":
      "Everything in the subscription, for the whole group, up to {count} members. Pay once, with no renewal.",
  },
  "PlanOffer.coversNoCap":
    "Everything in the subscription, for the whole group. Pay once, with no renewal.",
  "PlanOffer.until": "{now} until {date} (UTC), then {price}.",
  "PlanOffer.onSaleUntil": "{now} until {date} (UTC).",
  "PlanOffer.subscribed":
    "If you buy this, your subscription ends at the end of the current period and is not charged again.",
  "PlanOffer.subscribedUntil":
    "If you buy this, your subscription ends on {date} and is not charged again.",
  "PlanOffer.alreadyCancelled":
    "Your subscription is already cancelled and ends on {date}. It is not charged again.",
  "PlanOffer.pastDue":
    "If you buy this, your subscription ends on {date} and does not renew. Until then, Stripe may still try to collect the payment that failed.",
  "PlanOffer.confirming":
    "If you paid, this page updates on its own once Stripe confirms it. This can take a few days, so don't pay again.",
  "PlanOffer.done": "Payment confirmed",
  "PlanOffer.doneText": "“{group}” now has the {plan} plan.",
  "PlanOffer.buy": "Buy {product}",
  "OwnedPlan.text": "Paid once, with no renewal.",
  "OwnedPlan.ending": "Your subscription ends on {date} and is not charged again.",
  "OwnedPlan.pastDue":
    "Your subscription ends on {date} and does not renew. Until then, Stripe may still try to collect the payment that failed.",
  "OwnedPlan.cancelTitle": "Cancel your subscription",
  "OwnedPlan.cancelButton": "Cancel subscription",
  "OwnedPlan.cancelKeepsPlan": "This group already has {plan}, so cancelling loses nothing.",
  "PurchaseList.quantity": "Quantity: {count}",
  "PurchaseList.limit": {
    "one": "The newest {count} purchase is shown.",
    "other": "The newest {count} purchases are shown.",
  },
  "GroupBillingView.trialStarted": {
    "one": "Your {count}-day {plan} trial has started",
    "other": "Your {count}-day {plan} trial has started",
  },
  "GroupBillingView.trialUntil": "“{group}” is on {plan} until {date}.",
  "GroupBillingView.paid": "You’re on {plan}",
  "GroupBillingView.paidText": "Stripe confirmed the payment for “{group}”.",
  "PlanRefusalNotice.notesTitle": "{group} has reached its note limit",
  "PlanRefusalNotice.notesTitleUnnamed": "This group has reached its note limit",
  "PlanRefusalNotice.membersTitle": "{group} has reached its member limit",
  "PlanRefusalNotice.membersTitleUnnamed": "This group has reached its member limit",
  "PlanRefusalNotice.filesTitle": "{group} has reached its file limit",
  "PlanRefusalNotice.filesTitleUnnamed": "This group has reached its file limit",
  "PlanRefusalNotice.storageTitle": "{group} has used all its storage",
  "PlanRefusalNotice.storageTitleUnnamed": "This group has used all its storage",
  "PlanRefusalNotice.notesText": {
    "one": "Its plan allows up to {count} note. Existing notes stay readable and editable.",
    "other": "Its plan allows up to {count} notes. Existing notes stay readable and editable.",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "This file has more notes than {group}'s plan has room for",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "This file has more notes than this group's plan has room for",
  "PlanRefusalNotice.tooManyNotesText": {
    "one": "The plan allows up to {count} note. Nothing was imported.",
    "other": "The plan allows up to {count} notes. Nothing was imported.",
  },
  "PlanRefusalNotice.membersText": {
    "one": "Its plan allows up to {count} member.",
    "other": "Its plan allows up to {count} members.",
  },
  "PlanRefusalNotice.filesText": {
    "one":
      "Its plan allows up to {count} file across all notes. Remove a file from any note to make room.",
    "other":
      "Its plan allows up to {count} files across all notes. Remove a file from any note to make room.",
  },
  "PlanRefusalNotice.storageText": "Its plan has no room for more files.",
  "PlanRefusalNotice.rolesTitle": "Promoting members needs a paid plan",
  "PlanRefusalNotice.rolesText":
    "On this group's plan, you can lower a member's role or remove them, but not promote them.",
  "PlanRefusalNotice.openBilling": "Open the Billing tab",
  "PlanRefusalNotice.askOwner": "Ask the group's owner to upgrade the plan.",
  "PlanRefusalNotice.noNotesTitle": "{group}'s plan does not include notes",
  "PlanRefusalNotice.noNotesTitleUnnamed": "This group's plan does not include notes",
  "PlanRefusalNotice.noNotesText": "Choose a plan to start adding notes.",
  "PlanRefusalNotice.noMembersTitle": "{group}'s plan does not include other members",
  "PlanRefusalNotice.noMembersTitleUnnamed": "This group's plan does not include other members",
  "PlanRefusalNotice.noMembersText": "Choose a plan to start adding members.",
  "PlanRefusalNotice.noFilesTitle": "{group}'s plan does not include files",
  "PlanRefusalNotice.noFilesTitleUnnamed": "This group's plan does not include files",
  "PlanRefusalNotice.noFilesText": "Choose a plan to start adding files.",
  "SeatPriceConfirm.hint":
    "Each new member adds {price} a month, so one more member takes the group from {now} to {next}. The difference for the rest of this period is billed on the next invoice.",
  "SeatPriceConfirm.hintYear":
    "Each new member adds {price} a year, so one more member takes the group from {now} to {next}. The difference for the rest of this period is billed on the next invoice.",
  "SeatPriceConfirm.accept": "I accept the higher price for each person who joins",
  "SeatPriceConfirm.notInApp":
    "New members of this group add to its bill, so they can't be invited in this app.",
} satisfies Catalog

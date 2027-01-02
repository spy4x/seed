import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "無料",
  "GroupBillingPanel.noPlan": "<plan>プランなし</plan>",
  "GroupBillingPanel.paymentFailed": {
    "other":
      "支払いに失敗しました。{plan}を続けるには、{count}日以内（{date}まで）に「カードを変更」からカード情報を更新してください。",
  },
  "GroupBillingPanel.paymentFailedFree":
    "支払いに失敗したため、グループは無料プランに切り替わりました。{plan}に戻すには、「カードを変更」からカード情報を更新してください。",
  "GroupBillingPanel.paymentFailedNoPlan":
    "支払いに失敗したため、グループに有効なプランがなくなりました。{plan}に戻すには、「カードを変更」からカード情報を更新してください。",
  "GroupBillingPanel.offline": "サーバーに接続できません。もう一度お試しください。",
  "GroupBillingPanel.unreadable": "プランを読み込めませんでした",
  "GroupBillingPanel.unsafePage":
    "決済サービスから、このアプリでは開けないアドレスが返されました。",
  "GroupBillingPanel.checkoutUnreachable":
    "Stripeの決済ページを開けませんでした。接続を確認して、もう一度お試しください。",
  "GroupBillingPanel.portalUnreachable":
    "Stripeの請求ページを開けませんでした。接続を確認して、もう一度お試しください。",
  "GroupBillingPanel.title": "請求",
  "GroupBillingPanel.description": "<group>{group}</group>のお支払い。請求はStripeが処理します。",
  "GroupBillingPanel.loading": "プランを読み込んでいます",
  "GroupBillingPanel.statusTrial": "トライアル中",
  "GroupBillingPanel.statusRenews": "{date}に更新",
  "GroupBillingPanel.statusEnds": "{date}に終了",
  "GroupBillingPanel.statusPaymentFailed": "支払い失敗",
  "GroupBillingPanel.off": "すべてのグループが無料プランです。",
  "GroupBillingPanel.ownerOnly":
    "プランの変更や請求書の確認ができるのは、グループのオーナーである<name>{name}</name>だけです。",
  "GroupBillingPanel.ownerOnlyUnknown":
    "プランの変更や請求書の確認ができるのは、グループのオーナーだけです。",
  "GroupBillingPanel.price": "{plan}の料金は、メンバー1人あたり月額{price}です。",
  "GroupBillingPanel.priceForGroup": {
    "other": "メンバー{count}人の場合、<group>{group}</group>のお支払いは月額{total}です。",
  },
  "GroupBillingPanel.opening": "Stripeを開いています…",
  "GroupBillingPanel.opensStripe": "（Stripeが開きます）",
  "GroupBillingPanel.startTrial": {
    "other": "{count}日間の無料トライアルを開始",
  },
  "GroupBillingPanel.upgrade": "{plan}にアップグレード",
  "GroupBillingPanel.trialUsed": "無料トライアルは別のグループですでに使用済みです。",
  "GroupBillingPanel.trialUsedOn":
    "無料トライアルはグループ「<name>{name}</name>」ですでに使用済みです。",
  "GroupBillingPanel.finePrint":
    "メンバー1人ごとに毎月請求されます。いつでも解約でき、期間の終わりまで{plan}を使えます。",
  "GroupBillingPanel.trialEnds": {
    "other": "トライアルはあと{count}日、{date}に終了します。",
  },
  "GroupBillingPanel.trialThen":
    "その後は、解約しない限り<group>{group}</group>に月額{total}が請求されます。",
  "GroupBillingPanel.seats": {
    "other": "月額{total}（オーナーを含むメンバー{count}人 × {price}）",
  },
  "GroupBillingPanel.ending":
    "{plan}は{date}に終了し、その後グループは無料プランに切り替わります。",
  "GroupBillingPanel.endingNoDate":
    "{plan}は今の期間の終わりに終了し、その後グループは無料プランに切り替わります。",
  "GroupBillingPanel.endingNoPlan":
    "{plan}は{date}に終了し、その後グループに有効なプランはなくなります。",
  "GroupBillingPanel.endingNoDateNoPlan":
    "{plan}は今の期間の終わりに終了し、その後グループに有効なプランはなくなります。",
  "GroupBillingPanel.renew": "{plan}を更新",
  "GroupBillingPanel.gift": "このプランは{date}までギフトとして提供されています。",
  "GroupBillingPanel.giftNoEnd": "このプランはギフトとして提供されています。終了日はありません。",
  "GroupBillingPanel.planHeading": "<plan>{plan}</plan>プラン",
  "GroupBillingPanel.confirming":
    "Stripeがプランを確認しています。このページは自動で更新されます。",
  "GroupBillingPanel.paymentMethod": "支払い方法",
  "GroupBillingPanel.paymentMethodText": "このプランの料金をStripeが請求するカードです。",
  "GroupBillingPanel.changeCard": "カードを変更",
  "GroupBillingPanel.invoices": "請求書",
  "GroupBillingPanel.invoicesText": "プランの請求書と領収書を閲覧・ダウンロードできます。",
  "GroupBillingPanel.viewInvoices": "請求書を見る",
  "GroupBillingPanel.cancelTitle": "{plan}を解約",
  "GroupBillingPanel.cancelFree": "{date}より前に解約すれば、料金はかかりません。",
  "GroupBillingPanel.cancelKeep": "期間の終わりまで{plan}を使えます。",
  "GroupBillingPanel.cancelPlan": "プランを解約",
  "GroupBillingPanel.periodTitle": "請求期間",
  "GroupBillingPanel.monthly": "月払い",
  "GroupBillingPanel.yearly": "年払い",
  "GroupBillingPanel.priceYear": "{plan}の料金は、メンバー1人あたり年額{price}です。",
  "GroupBillingPanel.priceForGroupYear": {
    "other": "メンバー{count}人の場合、<group>{group}</group>のお支払いは年額{total}です。",
  },
  "GroupBillingPanel.saving": "月払いより{amount}お得です。",
  "GroupBillingPanel.savingMember": "月払いよりメンバー1人あたり{amount}お得です。",
  "GroupBillingPanel.finePrintYear":
    "メンバー1人ごとに毎年請求されます。いつでも解約でき、期間の終わりまで{plan}を使えます。",
  "GroupBillingPanel.trialThenYear":
    "その後は、解約しない限り<group>{group}</group>に年額{total}が請求されます。",
  "GroupBillingPanel.seatsYear": {
    "other": "年額{total}（オーナーを含むメンバー{count}人 × {price}）",
  },
  "GroupBillingPanel.periodMonthly":
    "現在は月払いです。年払いなら年額{price}で、{saving}お得です。",
  "GroupBillingPanel.periodYearly": "現在は年払いです。月払いなら月額{price}です。",
  "GroupBillingPanel.periodHint": "確定する前に、今日のお支払い額がStripeに表示されます。",
  "GroupBillingPanel.switchYearly": "年払いに切り替える",
  "GroupBillingPanel.switchMonthly": "月払いに切り替える",
  "GroupBillingPanel.startHeading": "<plan>{plan}</plan>プランで始める",
  "GroupBillingPanel.unitMonth": "/月",
  "GroupBillingPanel.unitYear": "/年",
  "GroupBillingPanel.unitMemberMonth": "メンバー1人あたり/月",
  "GroupBillingPanel.unitMemberYear": "メンバー1人あたり/年",
  "FoundingPrice.offer": "創業メンバー価格：残り{count}枠（全{places}枠）。",
  "FoundingPrice.offerKept":
    "この支払い周期で契約を続ける限り適用されます。解約してプランが終了した場合や、支払い周期を変更した場合、この価格は二度と使えなくなります。",
  "FoundingPrice.regular": "通常価格",
  "FoundingPrice.month": "月額{price}",
  "FoundingPrice.year": "年額{price}",
  "FoundingPrice.memberMonth": "メンバー1人あたり月額{price}",
  "FoundingPrice.memberYear": "メンバー1人あたり年額{price}",
  "FoundingPrice.keptMonth": "創業メンバー価格です。月払いを続ける限り適用されます。",
  "FoundingPrice.keptYear": "創業メンバー価格です。年払いを続ける限り適用されます。",
  "FoundingPrice.soldOutTitle": "創業メンバー枠は埋まりました",
  "FoundingPrice.soldOutText":
    "お支払い画面が開く前に最後の枠が埋まりました。{plan}は現在{amount}です。料金は請求されていません。",
  "FoundingPrice.holdFailed": "枠を確保できませんでした。もう一度お試しください。",
  "FoundingPrice.continueAt": "{amount}で続ける",
  "FoundingPrice.periodMonthly": "現在は月払いです。年払いは年額{price}です。",
  "FoundingPrice.switchWarning": "切り替えると、創業メンバー価格は二度と使えなくなります。",
  "FoundingPrice.cancelWarning": "後で再び登録する場合は、通常価格になります。",
  "FoundingPrice.renew": "{date}より前に更新すると、{amount}のまま利用できます。",
  "GroupBillingPanel.wholeGroup": {
    "other": "グループ全体の料金です（メンバー{count}人まで）。",
  },
  "GroupBillingPanel.wholeGroupNoCap": "グループ全体の料金です。",
  "GroupBillingPanel.continueToPayment": "支払いに進む",
  "GroupBillingPanel.priceFlat": "{plan}の料金は、グループ全体で月額{price}です。",
  "GroupBillingPanel.priceFlatYear": "{plan}の料金は、グループ全体で年額{price}です。",
  "GroupBillingPanel.finePrintFlat":
    "毎月請求されます。いつでも解約でき、期間の終わりまで{plan}を使えます。",
  "GroupBillingPanel.finePrintFlatYear":
    "毎年請求されます。いつでも解約でき、期間の終わりまで{plan}を使えます。",
  "GroupBillingPanel.refund": {
    "other": "気が変わったら、{count}日以内にお申し出いただければ全額返金します。",
  },
  "GroupBillingPanel.yearlyOffer": "年払いなら年額{price}で、{amount}お得です。",
  "GroupBillingPanel.yearlyOfferMember":
    "年払いならメンバー1人あたり年額{price}で、1人あたり{amount}お得です。",
  "GroupBillingPanel.continueToPaymentYear": "年払いで支払いに進む",
  "GroupBillingPanel.upgradeYear": "{plan}に年払いでアップグレード",
  "GroupBillingPanel.renewsYear": "本日{amount}、その後は解約するまで毎年{amount}が請求されます。",
  "GroupBillingPanel.renewsYearTrial": {
    "other": "{count}日間無料、その後は解約するまで毎年{amount}が請求されます。",
  },
  "GroupBillingPanel.renewsMonth": "本日{amount}、その後は解約するまで毎月{amount}が請求されます。",
  "GroupBillingPanel.renewsMonthTrial": {
    "other": "{count}日間無料、その後は解約するまで毎月{amount}が請求されます。",
  },
  "GroupBillingPanel.joinInstead":
    "ほかの人のグループに参加する場合は、支払いはせずに、そのグループのオーナーから招待リンクをもらってください。",
  "ReferralLink.title": "友だちを招待",
  "ReferralLink.description":
    "リンクをシェアしましょう。友だちがこのリンクから登録して支払うと、お二人とも1か月無料になります。",
  "ReferralLink.label": "あなたの紹介リンク",
  "ReferralLink.copy": "リンクをコピー",
  "ReferralLink.copied": "リンクをコピーしました",
  "GroupPurchases.title": "1回限りの購入",
  "GroupPurchases.description": "お支払いは1回限りで、その後の請求はありません。",
  "GroupPurchases.bought": "<group>{group}</group>が購入した商品です。",
  "GroupPurchases.boughtMember":
    "<group>{group}</group>が購入した商品です。購入できるのは、グループのオーナーだけです。",
  "GroupPurchases.buy": "購入",
  "GroupPurchases.buyLabel": "{product}を購入（Stripeが開きます）",
  "GroupPurchases.total": "お支払いの前に、Stripeで合計金額を確認できます。",
  "GroupPurchases.history": "購入履歴",
  "GroupPurchases.confirming":
    "お支払い済みの場合、Stripe が支払いを確認すると、購入内容がここに表示されます。確認には数日かかることがあります。再度支払う前に購入履歴をご確認ください。",
  "GroupPurchases.checkHistory": "「{group}」の最近の購入内容をご確認ください。",
  "PurchaseList.credits": "クレジットパック",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "{date}に返金済み",
  "PlanOffer.heading": "{name}（お支払いは1回のみ）",
  "PlanOffer.covers": {
    "other":
      "サブスクリプションのすべての内容を、グループ全体で使えます（メンバー{count}人まで）。お支払いは一度だけで、更新はありません。",
  },
  "PlanOffer.coversNoCap":
    "サブスクリプションのすべての内容を、グループ全体で使えます。お支払いは一度だけで、更新はありません。",
  "PlanOffer.until": "{date}（UTC）まで{now}。以降は{price}です。",
  "PlanOffer.onSaleUntil": "{date}（UTC）まで{now}。",
  "PlanOffer.subscribed":
    "購入すると、サブスクリプションは現在の期間の終わりに終了し、以降の請求はありません。",
  "PlanOffer.subscribedUntil":
    "購入すると、サブスクリプションは{date}に終了し、以降の請求はありません。",
  "PlanOffer.alreadyCancelled":
    "サブスクリプションはすでに解約済みで、{date}に終了します。以降の請求はありません。",
  "PlanOffer.pastDue":
    "購入すると、サブスクリプションは{date}に終了し、更新されません。それまでは、失敗したお支払いをStripeが引き続き請求する場合があります。",
  "PlanOffer.confirming":
    "お支払いが済んでいれば、Stripeで確認が取れしだい、このページは自動で更新されます。数日かかることがあるため、もう一度支払わないでください。",
  "PlanOffer.done": "お支払いを確認しました",
  "PlanOffer.doneText": "「{group}」は{plan}プランになりました。",
  "PlanOffer.buy": "{product}を購入",
  "OwnedPlan.text": "1回のお支払いで購入済みです。更新はありません。",
  "OwnedPlan.ending": "サブスクリプションは{date}に終了し、以降の請求はありません。",
  "OwnedPlan.pastDue":
    "サブスクリプションは{date}に終了し、更新されません。それまでは、失敗したお支払いをStripeが引き続き請求する場合があります。",
  "OwnedPlan.cancelTitle": "サブスクリプションを解約",
  "OwnedPlan.cancelButton": "サブスクリプションを解約",
  "OwnedPlan.cancelKeepsPlan":
    "このグループにはすでに{plan}があるため、解約しても失うものはありません。",
  "PurchaseList.quantity": "数量：{count}",
  "PurchaseList.limit": {
    "other": "最新の{count}件の購入を表示しています。",
  },
  "GroupBillingView.trialStarted": {
    "other": "{plan}の{count}日間トライアルが始まりました",
  },
  "GroupBillingView.trialUntil": "「{group}」は{date}まで{plan}を利用できます。",
  "GroupBillingView.paid": "{plan}をご利用中です",
  "GroupBillingView.paidText": "Stripeが「{group}」のお支払いを確認しました。",
  "PlanRefusalNotice.notesTitle": "{group}はメモの上限に達しました",
  "PlanRefusalNotice.notesTitleUnnamed": "このグループはメモの上限に達しました",
  "PlanRefusalNotice.membersTitle": "{group}はメンバーの上限に達しました",
  "PlanRefusalNotice.membersTitleUnnamed": "このグループはメンバーの上限に達しました",
  "PlanRefusalNotice.filesTitle": "{group}はファイルの上限に達しました",
  "PlanRefusalNotice.filesTitleUnnamed": "このグループはファイルの上限に達しました",
  "PlanRefusalNotice.storageTitle": "{group}はストレージを使い切りました",
  "PlanRefusalNotice.storageTitleUnnamed": "このグループはストレージを使い切りました",
  "PlanRefusalNotice.notesText": {
    "other":
      "このプランで保存できるメモは{count}件までです。既存のメモはこれまでどおり閲覧・編集できます。",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "このファイルのメモは、{group}のプランの空きを超えています",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "このファイルのメモは、このグループのプランの空きを超えています",
  "PlanRefusalNotice.tooManyNotesText": {
    "other": "このプランで保存できるメモは{count}件までです。何もインポートされていません。",
  },
  "PlanRefusalNotice.membersText": {
    "other": "このプランのメンバーは{count}人までです。",
  },
  "PlanRefusalNotice.filesText": {
    "other":
      "このプランで添付できるファイルは、すべてのメモを合わせて{count}件までです。空きを作るには、いずれかのメモからファイルを外してください。",
  },
  "PlanRefusalNotice.storageText": "このプランには、これ以上ファイルを保存する空きがありません。",
  "PlanRefusalNotice.rolesTitle": "メンバーのロールを上げるには有料プランが必要です",
  "PlanRefusalNotice.rolesText":
    "このグループのプランでは、メンバーのロールを下げたり外したりはできますが、上げることはできません。",
  "PlanRefusalNotice.openBilling": "「請求」タブを開く",
  "PlanRefusalNotice.askOwner": "グループのオーナーにプランのアップグレードを依頼してください。",
  "PlanRefusalNotice.noNotesTitle": "{group}のプランではメモを追加できません",
  "PlanRefusalNotice.noNotesTitleUnnamed": "このグループのプランではメモを追加できません",
  "PlanRefusalNotice.noNotesText": "メモを追加するには、プランを選んでください。",
  "PlanRefusalNotice.noMembersTitle": "{group}のプランでは他のメンバーを追加できません",
  "PlanRefusalNotice.noMembersTitleUnnamed": "このグループのプランでは他のメンバーを追加できません",
  "PlanRefusalNotice.noMembersText": "メンバーを追加するには、プランを選んでください。",
  "PlanRefusalNotice.noFilesTitle": "{group}のプランではファイルを添付できません",
  "PlanRefusalNotice.noFilesTitleUnnamed": "このグループのプランではファイルを添付できません",
  "PlanRefusalNotice.noFilesText": "ファイルを添付するには、プランを選んでください。",
  "SeatPriceConfirm.hint":
    "メンバーが1人増えるごとに月額{price}が加算されるため、あと1人加わるとグループの料金は{now}から{next}になります。今の期間の残りの差額は、次回の請求書で請求されます。",
  "SeatPriceConfirm.hintYear":
    "メンバーが1人増えるごとに年額{price}が加算されるため、あと1人加わるとグループの料金は{now}から{next}になります。今の期間の残りの差額は、次回の請求書で請求されます。",
  "SeatPriceConfirm.accept": "参加者が増えるごとに料金が上がることに同意します",
  "SeatPriceConfirm.notInApp":
    "このグループはメンバーが増えるごとに請求額が上がるため、このアプリからは招待できません。",
} satisfies Catalog

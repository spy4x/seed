import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Founding.month": "月額{price}",
  "Founding.year": "年額{price}",
  "Founding.memberMonth": "メンバー1人あたり月額{price}",
  "Founding.memberYear": "メンバー1人あたり年額{price}",
  "Founding.either": "{month}または{year}",
  "Founding.orYear": "または{price}",
  "Founding.regular": "通常価格",
  "Founding.offer": "創業メンバー価格：残り{count}枠（全{places}枠）。",
  "Founding.kept": "同じ支払い周期で契約を続ける限り、この価格のままです",
  "Founding.faqQuestion": "創業メンバー価格とは何ですか？",
  "Founding.faqAnswer":
    "先着{places}の有料グループは、{regular}のところ、{price}で利用できます。契約を続ける限りこの価格のままです。契約が終了するか、月払いと年払いを切り替えると、二度と適用されません。残り枠は実際の数です。開いている支払い画面は{minutes}分間枠を確保するため、残り枠が再び増えることがあります。",
  "Pricing.title": "Seedの料金：無料でMITライセンスのSaaSスターター",
  "Pricing.description":
    "SeedはMITライセンスで無料、有料プランはありません。運用にかかるのは、ホスティング会社の料金でLinuxサーバー1台分と、自分で有効にしたサービスの費用だけです。",
  "Pricing.crumb": "料金",
  "Pricing.savingMember":
    "{plan} はメンバー1人あたり月額 {monthly}、または年額 {yearly} です。月払いより1人あたり {saving} お得です。",
  "Pricing.saving":
    "{plan} は月額 {monthly}、または年額 {yearly} です。月払いより {saving} お得です。",
  "PricingFaq.paidQuestion": "Seedに有料版はありますか？",
  "PricingFaq.paidAnswer":
    "ありません。Pro版も、ライセンスキーも、出し惜しみしている機能もありません。サポートが必要なら私に依頼してください。私が売っているのは自分の時間だけです。",
  "PricingFaq.serverQuestion": "サーバー代はいくらですか？",
  "PricingFaq.serverAnswer":
    "Dockerが動くLinuxマシン1台分の、ホスティング会社の料金そのままです。Seed自体にユーザー単位やリクエスト単位の料金はありません。",
  "PricingFaq.oweQuestion": "プロダクトで収益が出たら、何か支払う必要がありますか？",
  "PricingFaq.oweAnswer":
    "いいえ。MITライセンスが求めるのは、コードに著作権表示とライセンス表示を残しておくことだけです。",
  "PricingFaq.mvpQuestion": "{price}という金額の根拠は？",
  "PricingFaq.mvpAnswer":
    "一般的なMVP（新規登録、決済、API、管理画面、デプロイ）の開始価格です。見積もりは必要な機能によって変わり、作業を始める前に確定します。",
  "PricingFaq.mvpLink": "MVP開発の進め方",
  "PricingFaq.referralQuestion": "友だちを招待すると何か特典はありますか？",
  "PricingFaq.referralAnswer":
    "はい、アプリの有料プランが対象です。紹介リンクをシェアすると、友だちのグループが支払った時点で、双方のグループが1か月無料になります。Seed自体は無料のままです。",
  "PricingHero.eyebrow": "料金",
  "PricingHero.title": "Seedは無料です。運用にかかる費用はこちら。",
  "PricingHero.lead":
    "Seedは無料でMITライセンスのSaaSスターターです。有料プランもアカウントもありません。かかるのは、借りるサーバー1台分と、Stripeなど任意で使うサービスの費用だけです。",
  "PricingFaq.title": "料金について",
  "PricingWays.eyebrow": "かかる費用",
  "PricingWays.title": "Seedの3つの使い方と、それぞれの費用",
  "PricingWays.lead":
    "Seedには有料プランもライセンスキーもありません。私はSeedを使ったクライアントのプロダクト開発で生計を立てているので、コードは無料のままです。",
  "PricingWays.useTitle": "自分でSeedを使う",
  "PricingWays.useUnit": "MITライセンス、アカウント不要",
  "PricingWays.useText":
    "MITライセンスの全ソースコード、すべての機能、すべてのアップデート。商用・非商用を問わず、受託開発も含め、いくつのプロダクトにも使えます。",
  "PricingWays.runTitle": "本番環境で運用する",
  "PricingWays.runPrice": "サーバー1台",
  "PricingWays.runUnit": "ホスティング会社の料金",
  "PricingWays.runAction": "デプロイガイドを読む",
  "PricingWays.runText":
    "Seedは借りたLinuxサーバー1台で動き、複数のプロダクトで共有できます。Stripe、メール配信サービス、GoogleやGitHubでのログインは任意で、それぞれの料金は各サービスから直接請求されます。",
  "PricingWays.hireTitle": "Seedでプロダクトを作ってもらう",
  "PricingWays.hirePrice": "{price}から",
  "PricingWays.hireUnit": "{weeks}で本番公開",
  "PricingWays.hireAction": "進め方を見る",
  "PricingWays.hireText":
    "アイデアから本番デプロイまで、あなた名義のサーバーで構築します。作業を始める前に、範囲に合わせた見積もりをお出しします。",
  "PricingWays.other":
    "そのほかのサポートも料金を公開しています。60分の戦略セッションは{session}、継続的な作業は1時間{hourly}、または月額{retainer}からです。「から」と書かれた料金は、無料の打ち合わせのあと、作業開始前に確定見積もりになります。範囲が変わる場合も、先にその分の見積もりをお出しします。",
  "DemoPlans.eyebrow": "動く課金機能",
  "DemoPlans.title": "デモのプラン：手に入る課金機能の一例",
  "DemoPlans.noticeTitle": "これはSeedの料金ではありません",
  "DemoPlans.notice":
    "これはデモアプリのプランで、プランカタログから読み込んでいます。チェックアウト、無料トライアル、メンバー単位の課金を試せます。デモはゲストアカウントで始まり、チェックアウトの前にログイン方法の追加を求められます。あなたのプロダクトのプランは、<code>libs/domain/billing</code>の1ファイルで設定します。",
  "DemoPlans.choose": "デモで試す",
  "DemoPlans.chooseName": "デモで試す：{name}",
  "DemoPlans.recommended": "おすすめ",
  "DemoPlans.member": "メンバー",
  "DemoPlans.trial": {
    "other": "最初の{count}日間は無料",
  },
  "DemoPlans.start": "デモでは無料プランから始まり、グループの請求ページでプランを変更できます。",
  "DemoPlans.tax": "表示価格には、該当する付加価値税（VAT）や売上税が含まれています。",
  "DemoPlan.freeDescription": "まずは試してみたい方に。",
  "DemoPlan.freeNotes": "グループごとにメモは10件まで",
  "DemoPlan.freeMembers": "グループごとにメンバーは3人まで",
  "DemoPlan.freeFiles": "グループごとにファイル100個、200 MBまで",
  "DemoPlan.freeGroups": "無料プランのグループは1人3つまで",
  "DemoPlan.proDescription": "グループで本格的に使う方に。",
  "DemoPlan.proBilled": "オーナーを含むメンバー単位で請求",
  "DemoPlan.proNotes": "メモは無制限",
  "DemoPlan.proFiles": "ファイル数は無制限、合計10 GBまで",
  "DemoPlan.proMembers": "メンバーは50人まで",
  "DemoPlan.proRoles": "メンバーを編集者や管理者に昇格",
  "Catalog.title": "カタログ",
  "Catalog.intro": "販売中のすべての商品を、価格・サイズ・カラーとあわせて掲載しています。",
  "Catalog.categories": "カテゴリ",
  "Catalog.all": "すべて",
  "Catalog.empty": "販売中の商品はまだありません",
  "Catalog.emptyLead": "新しい商品は準備ができしだい、ここに表示されます。",
  "Catalog.categoryIntro": "{category}：価格・サイズ・カラー",
  "CatalogItem.intro": "{item}：価格・サイズ・カラー",
  "CatalogItem.photos": "写真",
  "CatalogItem.material": "素材",
  "CatalogItem.fit": "シルエット",
  "CatalogItem.care": "お手入れ",
  "CatalogItem.inStock": "{choice}：在庫あり",
  "CatalogItem.soldOut": "{choice}：売り切れ",
} satisfies Catalog

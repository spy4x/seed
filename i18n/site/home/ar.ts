import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "جرّب العرض الحي",
  "CtaBand.title": "شاهده يعمل خلال دقيقة",
  "CtaBand.signInTitle": "هل لديك حساب بالفعل؟",
  "CtaBand.invitation": "تحتاج إلى دعوة لإنشاء حساب.",
  "CtaBand.lead": "تجوّل فيه وانظر إن كان يناسبك.",
  "CtaBand.seedLead":
    "العرض هو التطبيق نفسه الذي تحصل عليه من اليوم الأول. افتحه من دون إنشاء حساب: يبدأ حساب الضيف لديك ببيانات تجريبية.",
  "CtaBand.signUp": "إنشاء حساب",
  "Architecture.webApp": "تطبيق الويب",
  "Architecture.website": "الموقع",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "العامل",
  "Architecture.mail": "البريد والإشعارات",
  "Architecture.webAppNote": "Preact، في المتصفح",
  "Architecture.websiteNote": "Preact، على الخادم",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "كل تغيير",
  "Architecture.workerNote": "المهام البطيئة",
  "Architecture.mailNote": "والتنظيف",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "الأحداث، في المعاملة نفسها",
  "Architecture.caption": "كل شيء على خادم واحد، خلف Traefik، مع Valkey وGrafana",
  "Architecture.captionTop": "كل شيء على خادم واحد، خلف Traefik،",
  "Architecture.captionBottom": "مع Valkey وGrafana",
  "Architecture.label":
    "كيف تترابط أجزاء Seed: تطبيق الويب والموقع يتصلان بالـAPI، والـAPI يكتب كل تغيير وأحداثه في Postgres، والعامل يرسل البريد والإشعارات انطلاقًا من تلك الأحداث. وكل ذلك يعمل على خادم واحد.",
  "Home.title": "Seed: قالب SaaS المجاني المبني على معايير الويب",
  "Home.description":
    "Seed قالب SaaS مجاني بترخيص MIT: إنشاء الحساب، والمجموعات، والمدفوعات، ولوحة إدارة، وتطبيق يعمل دون اتصال. وقد بُني عليه Pursekin وIssuemill.",
  "HomeStatus.signIn":
    "إنشاء حساب، وتسجيل الدخول، وتأكيد البريد الإلكتروني، وإعادة تعيين كلمة المرور، وتسجيل الدخول عبر Google وGitHub، ومفاتيح المرور، ورموز تسجيل الدخول عبر البريد، والتحقق بخطوتين عبر تطبيق مصادقة مع رموز الاسترداد",
  "HomeStatus.guests":
    "حسابات الضيوف: جرّب التطبيق بنقرة واحدة، واحتفظ بالحساب بإضافة طريقة لتسجيل الدخول",
  "HomeStatus.groups": "مجموعات بأعضاء وأدوار ودعوات ونقل للملكية",
  "HomeStatus.export":
    "تصدير مجموعة إلى ملف، واستيراده كمجموعة جديدة، واستيراد الملاحظات من ملف CSV",
  "HomeStatus.attachments": "إرفاق الصور وملفات PDF بالملاحظات، حتى حدّ التخزين في كل خطة",
  "HomeStatus.billing": "فوترة لكل عضو مع فترات تجريبية، عبر Stripe",
  "HomeStatus.account":
    "صورة الملف الشخصي، وقائمة الأجهزة المسجّل دخولها، وتنزيل نسخة من بياناتك، وحذف الحساب مع مهلة 7 أيام للتراجع",
  "HomeStatus.tokens": "رموز API مميزة شخصية، وتوصيل مساعدي الذكاء الاصطناعي مثل Claude أو Gemini",
  "HomeStatus.realtime": "التحديث الفوري، والتطبيق دون اتصال، وإشعارات الويب",
  "HomeStatus.digest": "ملخص أسبوعي بالبريد لما تغيّر في مجموعاتك، متوقف حتى يشغّله الشخص بنفسه",
  "HomeStatus.telegram": "بوت Telegram: إشعارات في محادثة، وأوامرك الخاصة في ملف واحد",
  "HomeStatus.admin": "لوحة الإدارة",
  "HomeStatus.website": "عامل صندوق الصادر، والنشرة البريدية، وهذا الموقع",
  "HomeStatus.languages": "التطبيق ولوحة الإدارة وهذا الموقع بتسع لغات: {languages}",
  "HomeStatus.notBuiltAndroid": "تطبيق Android على متجر Play",
  "HomeStatus.notBuiltDesktop": "تطبيق لسطح المكتب على Windows وmacOS وLinux",
  "Testimonials.eyebrow": "بكلماتهم هم",
  "Testimonials.title": "آراء أشخاص جرّبوا Seed",
  "Testimonials.lead": "آراء مختارة مما أُرسل من داخل تطبيق Seed، ننشرها كاملةً بإذن أصحابها.",
  "Testimonials.pictureAlt": "صورة الملف الشخصي لصاحب الاقتباس",
  "HomeFaq.tryQuestion": "هل يمكنني تجربته من دون حساب؟",
  "HomeFaq.tryAnswer":
    "نعم. يفتح زر «جرّب العرض الحي» التطبيق في حساب ضيف فيه بيانات تجريبية، دون بريد إلكتروني أو كلمة مرور. يمكنك إضافة طريقة لتسجيل الدخول، لكن العرض يُمسح كل يوم على أي حال. أما Seed نفسه فلا يحتاج إلى أي حساب: انسخه من GitHub.",
  "HomeFaq.fastQuestion": "لماذا يبدو تطبيق Seed سريعًا؟",
  "HomeFaq.fastAnswer":
    "لأنه، بعد أن يُفتح، لا ينتظر الخادم ليعرض عليك ما رأيته من قبل. يحتفظ التطبيق بنسخة من كل قائمة على الجهاز، فيرسم الشاشة منها فورًا، ثم يحلّ ردّ الخادم محلّها حين يصل. ويعمل البحث والتصفية في قائمة الملاحظات على الجهاز نفسه. أما عند فتح التطبيق فيتحقق أولًا من تسجيل دخولك لدى الخادم، وتنزّل الزيارة الأولى البيانات، وينتظر حفظ أي تغيير الخادم.",
  "HomeFaq.freeQuestion": "هل Seed مجاني فعلًا؟",
  "HomeFaq.freeAnswer":
    "نعم. ترخيصه MIT: استخدمه في أي عدد من المنتجات، تجارية أو غير تجارية، وانشر نسختك المعدّلة، دون الحاجة إلى حساب. لا تدفع إلا ثمن الخادم الذي تستأجره والخدمات التي تفعّلها، مثل Stripe أو مزوّد البريد الإلكتروني.",
  "HomeFaq.stackQuestion": "لماذا Hono وPreact بدلًا من Next.js؟",
  "HomeFaq.stackAnswer":
    "لأنهما مبنيّان على معايير الويب (<code>fetch</code> و<code>Request</code> وWeb Crypto ووحدات ES)، ويبدآن بسرعة، ويحتاجان إلى القليل من التبعيات، فيقلّ ما يحتاج إلى تحديث وما قد يتعطّل. وإذا كنت تعمل في منظومة Next.js، فقالب مبني على Next.js سيناسبك أكثر، و<compare>المقارنة</compare> تذكر قوالب جيدة منها.",
  "HomeFaq.clientQuestion": "هل يمكنني استخدامه في مشاريع العملاء؟",
  "HomeFaq.clientAnswer":
    "نعم. ترخيص MIT يسمح بذلك، وهكذا أستخدمه أنا أيضًا. ولا يحتاج عميلك إلى ترخيص خاص به.",
  "HomeFaq.productionQuestion": "هل هو جاهز للإنتاج؟",
  "HomeFaq.productionAnswer":
    "نعم. أشغّل عليه اثنين من منتجاتي، Pursekin وIssuemill، وكل تغيير يُختبَر قبل دمجه وبعده. بعض الأجزاء لم تُبنَ بعد: <status>اطّلع على القائمة</status>.",
  "HomeFaq.buildQuestion": "لست مطوّرًا. هل يمكنك أن تبنيه لي؟",
  "HomeFaq.buildAnswer":
    "نعم. أبني منتجات على Seed ابتداءً من {price}، وكل شيء فيها باسمك. <link>اطّلع على ما تحصل عليه</link>.",
  "HomeHero.title": "كل ما يحتاجه تطبيقك قبل ميزته الأولى",
  "HomeHero.lead":
    "Seed قالب SaaS مجاني تعمل عليه منتجات حقيقية. إنشاء الحساب والمدفوعات والمجموعات ولوحة الإدارة تعمل من الآن، فلا تبني إلا ما يميّز منتجك عن غيره.",
  "HomeHero.founders":
    "لست مطوّرًا؟ أبني منتجات على Seed لروّاد الأعمال. <link>اطّلع على ما تحصل عليه وكم يكلّف</link>.",
  "HomeHero.stack": "ترخيص MIT · Deno أو Node أو Bun · خادم واحد مع Docker Compose",
  "HomeHero.github": "عرض على GitHub",
  "HomeHero.demoTitle": "Seed في دقيقة، من git clone إلى لوحة الإدارة",
  "HomeHero.demoCaption":
    "عرض مدته دقيقة واحدة مع ترجمة وموسيقى: استنسخ، شغّل، اكتب ملاحظة، افتح لوحة الإدارة.",
  "HomeHero.aiPrompt":
    "أنشئ منتجي الجديد «Acme» انطلاقًا من https://github.com/spy4x/seed وشغّله محليًا",
  "HomeFeatures.eyebrow": "ما تحصل عليه",
  "HomeFeatures.title": "ما يعمل بالفعل",
  "HomeFeatures.lead":
    "كل جزء أدناه يعمل اليوم ومُختبَر في CI. تسجيل الدخول عبر Google وGitHub وفوترة Stripe تحتاج إلى مفاتيحك الخاصة، لذا فهي معطّلة في العرض.",
  "HomeFeatures.signInTitle": "إنشاء الحساب وتسجيل الدخول",
  "HomeFeatures.signInLink": "كيف يعمل تسجيل الدخول",
  "HomeFeatures.signInAlt":
    "صفحة الأمان في الملف الشخصي: كلمة المرور، وزر «إضافة مفتاح مرور»، والتحقق بخطوتين مفعّلًا، وبداية قائمة الأجهزة المسجّلة الدخول.",
  "HomeFeatures.signInText":
    "يسجّل الناس الدخول بالبريد الإلكتروني أو Google أو GitHub أو مفتاح مرور. ويمكنهم إعداد تطبيق مصادقة، وحفظ رموز الاسترداد، وتسجيل الخروج من أي جهاز.",
  "HomeFeatures.billingTitle": "المدفوعات",
  "HomeFeatures.billingLink": "كيف تعمل الفوترة",
  "HomeFeatures.billingText":
    "تدفع كل مجموعة حسب عدد أعضائها عبر Stripe، مع خطة مجانية وفترات تجريبية ومهلة إضافية حين يفشل الدفع بالبطاقة. ويرى المالك السعر الجديد قبل أن يدعو أي شخص.",
  "HomeFeatures.realtimeTitle": "تحديث فوري، حتى دون اتصال",
  "HomeFeatures.realtimeLink": "كيف يعمل التحديث الفوري والعمل دون اتصال",
  "HomeFeatures.realtimeText":
    "يظهر أي تغيير فورًا على كل شاشة مفتوحة. ويُثبَّت التطبيق على الهاتف أو الكمبيوتر، ويفتح دون إنترنت، ويرسل تغييراتك حين يعود الاتصال.",
  "HomeFeatures.groupsTitle": "مجموعات بأدوار",
  "HomeFeatures.groupsLink": "كيف تعمل المجموعات",
  "HomeFeatures.groupsText":
    "يبدأ كل حساب بمجموعة. ادعُ الآخرين، وامنح كلًّا منهم دورًا من قارئ إلى مالك، واستعد أي مجموعة محذوفة خلال 30 يومًا.",
  "HomeFeatures.adminTitle": "لوحة إدارة",
  "HomeFeatures.adminLink": "جولة في لوحة الإدارة",
  "HomeFeatures.adminText":
    "ابحث عن أي شخص، واطّلع على ما جرى في حسابه، واسترد له مبلغ دفعة أو احظره. الإجراءات الخطرة تطلب التأكيد أولًا، وكل إجراء يُسجَّل.",
  "HomeFeatures.websiteTitle": "موقع عام",
  "HomeFeatures.websiteLink": "ما يتضمنه الموقع",
  "HomeFeatures.websiteText":
    "هذا الموقع هو المثال: صفحة رئيسية، وصفحة أسعار، وصفحات قانونية، ومدونة بتعليقات توافق عليها أولًا، ونشرة بريدية، بتسع لغات.",
  "HomeFeatures.all": "كل الميزات، مع لقطات الشاشة وحالة كل منها",
  "HomeServer.text":
    "يشغّل Docker Compose الـAPI والعامل وتطبيق الويب وPostgres وValkey وTraefik مع شهادات تلقائية. تذهب المقاييس والسجلات إلى VictoriaMetrics وVictoriaLogs مع Grafana فوقهما، وتحفظ حاوية النسخ الاحتياطي نسخة مشفّرة من قاعدة البيانات كل يوم. لا شيء يحاسبك على كل طلب، لذا لن تكلّفك ذروة الزيارات شيئًا إضافيًا.",
  "HomeServer.skip":
    "تجاوز Seed إن كنت تريد الدوال بلا خادم (serverless) أو Vercel: فهو مصمّم لخادم تتحكم فيه.",
  "HomeQuickStart.agent": "أو اطلب من وكيل الذكاء الاصطناعي: <prompt></prompt>.",
  "HomeQuickStart.terminal": "الطرفية",
  "HomeQuickStart.guide": "اقرأ الدليل خطوة بخطوة",
  "HomeStatus.eyebrow": "الحالة بصراحة",
  "HomeStatus.title": "أين وصل المشروع اليوم",
  "HomeStatus.lead":
    "أبني Seed وحدي، وأشغّل عليه اثنين من منتجاتي. إليك ما يعمل، وكله مُختبَر في CI، وما لم يُبنَ بعد.",
  "HomeStatus.works": "يعمل اليوم",
  "HomeStatus.notBuilt": "لم يُبنَ بعد",
  "HomeStatus.follow": "تابع التقدم على GitHub",
  "HomeWho.eyebrow": "من يبني Seed",
  "HomeWho.title": "يبنيه مهندس واحد، لمشاريع عملاء حقيقية",
  "HomeWho.text":
    "أنا أنطون شوبين، مهندس full-stack أول وقائد تقني، أعمل مستقلًا منذ 2013 عبر شركتي NeatSoft في سنغافورة. Seed هو الأساس الذي ظللت أعيد بناءه لعملائي، وقد جمعته الآن في مكان واحد. وأشغّل عليه منتجاتي الخاصة، لذا حين يتعطل فيه شيء، أصلحه بنفسي.",
  "HomeWho.build": "دعني أبني منتجك",
  "HomeWho.about": "عني",
  "HomeWho.upwork": "ملفي على Upwork",
  "HomeWho.issues": "المشكلات على GitHub",
  "HomeFaq.eyebrow": "أسئلة",
  "HomeFaq.title": "قبل أن تبدأ",
  "Hire.weeks": {
    "zero": "{count} أسبوع",
    "one": "أسبوع واحد",
    "two": "أسبوعين",
    "few": "{count} أسابيع",
    "many": "{count} أسبوعًا",
    "other": "{count} أسبوع",
  },
  "Hire.seedFree": "يبقى Seed مجانيًا وبترخيص MIT، سواء تعاقدت معي أم لا.",
  "BuiltOnSeed.eyebrow": "مبنيّ على Seed",
  "BuiltOnSeed.title": "منتجان من منتجاتي مبنيان عليه",
  "BuiltOnSeed.pursekin":
    "تطبيق لتتبّع الأموال لشخص أو لعائلة، بأي مزيج من العملات. يُفتح عرضه التجريبي دون حساب، والتسجيل متاح للجميع.",
  "BuiltOnSeed.pursekinDemo": "افتح العرض التجريبي لـPursekin",
  "BuiltOnSeed.issuemill":
    "يشغّل وكلاء البرمجة بالذكاء الاصطناعي لديّ على مشكلات GitHub، مع مراجعة قبل دمج أي تغيير. أستخدمه كل يوم، ولا يقبل مستخدمين جددًا بعد.",
  "BuiltOnSeed.issuemillLink": "عن Issuemill",
  "BuiltOnSeed.status": "ما يعمل اليوم وما لم يُبنَ بعد",
  "BuiltOnSeed.all": "كل المنتجات المبنية على Seed",
  "BuiltWith.title": "مبنيّ على Seed: منتجات تعمل عليه",
  "BuiltWith.description":
    "منتجان من منتجاتي، Pursekin وIssuemill، مبنيان على Seed، قالب SaaS المجاني. اطّلع على ما قدّمه Seed لكلٍّ منهما وما أضافه كلٌّ منهما.",
  "BuiltWith.crumb": "مبنيّ على Seed",
  "BuiltWith.heading": "منتجات مبنية على Seed",
  "BuiltWith.lead":
    "المنتجان هنا كلاهما من منتجاتي. أبنيهما على Seed، لذا أُصلح كل نقص أواجهه في Seed أولًا. إليك ما أخذه كلٌّ منهما منه وما أضافه.",
  "BuiltWith.gave": "ما قدّمه Seed",
  "BuiltWith.added": "ما أضافه",
  "BuiltWith.visit": "زُر <name>{site}</name>",
  "BuiltWith.demo": "افتح العرض التجريبي",
  "BuiltWith.code": "الشيفرة المصدرية على GitHub",
  "BuiltWith.end": "هل تريد بناء منتجك؟ <link>ابدأ منتجًا من Seed</link>",
  "BuiltWith.pursekin": "تطبيق لتتبّع الأموال لشخص أو لعائلة، بأي مزيج من العملات.",
  "BuiltWith.pursekinStatus":
    "يُفتح العرض التجريبي دون حساب. والتسجيل في نسخته السحابية المدفوعة متاح للجميع.",
  "BuiltWith.pursekinGave":
    "تسجيل الدخول، والأسر كمجموعات بأدوار، والمزامنة الفورية على كل جهاز، والتطبيق الذي يعمل دون اتصال، وتسع لغات، ولوحة الإدارة، والنشر على خادم واحد.",
  "BuiltWith.pursekinAdded":
    "حسابات بأي عملة بمجموع واحد، والميزانيات، والتحويلات، والمدفوعات المتكررة، والتصدير إلى جدول بيانات، وبوت على Telegram.",
  "BuiltWith.pursekinAlt":
    "نظرة Pursekin العامة على أسرة تجريبية خلال آخر 30 يومًا: دخل 3,800.00 يورو، وإنفاق 1,534.20 يورو، ومتبقٍّ 2,265.80 يورو.",
  "BuiltWith.issuemill":
    "يشغّل وكلاء البرمجة بالذكاء الاصطناعي لديّ على مشكلات GitHub، مع مراجعة قبل دمج أي تغيير.",
  "BuiltWith.issuemillStatus": "أستخدمه كل يوم. لا يقبل مستخدمين جددًا بعد، وشيفرته المصدرية خاصة.",
  "BuiltWith.issuemillGave": "تسجيل الدخول، ولوحة الإدارة، وموقعه بتسع لغات، والنشر على خادم واحد.",
  "BuiltWith.issuemillAdded":
    "التقاط المشكلات، وتشغيل الوكلاء، والمراجعة قبل كل دمج، ولوحة متابعة لكل تشغيل.",
  "TwoPaths.title": "طريقتان للبدء",
  "TwoPaths.selfTitle": "ابنِه بنفسك",
  "TwoPaths.selfText": "مجاني بترخيص MIT، مع كل الميزات.",
  "TwoPaths.tests": {
    "zero": "{count} ملف اختبار، تعمل كلها في CI",
    "one": "ملف اختبار واحد، يعمل في CI",
    "two": "ملفّا اختبار، يعملان كلاهما في CI",
    "few": "{count} ملفات اختبار، تعمل كلها في CI",
    "many": "{count} ملف اختبار، تعمل كلها في CI",
    "other": "{count} ملف اختبار، تعمل كلها في CI",
  },
  "TwoPaths.hireTitle": "دعني أبنيه لك",
  "TwoPaths.hirePrice": "منتجك على Seed ابتداءً من {price}، ونسخة أولى ابتداءً من {weeks}.",
  "TwoPaths.hireOwned": "الشيفرة والحسابات والخوادم باسمك من اليوم الأول",
  "TwoPaths.hireRefund": "استرداد المبلغ في الأيام الخمسة الأولى إذا لم ينجح الأمر",
  "TwoPaths.hireFixes": "إصلاح الأخطاء مجانًا لمدة 30 يومًا",
  "TwoPaths.hireAction": "اطّلع على ما تحصل عليه",
  "FeatureTierSettled.eyebrow": "محسوم من أجلك",
  "FeatureTierSettled.title": "قالب SaaS جاهز، فيه المجموعات والفوترة موصولة مسبقًا",
  "FeatureTierSettled.lead":
    "الحسابات والمجموعات والمال: الأجزاء التي يحتاجها كل منتج قبل ميزته الأولى، وهي أسهلها وقوعًا في الخطأ.",
  "FeatureTierSettled.status":
    "مُختبَرة في CI. تسجيل الدخول عبر Google وGitHub وStripe تحتاج إلى مفاتيحك الخاصة، لذا فهي معطّلة في العرض.",
  "FeatureTierReady.eyebrow": "جاهز حين تحتاجه",
  "FeatureTierReady.title": "التحديث الفوري، والعمل دون اتصال، والمهام في الخلفية",
  "FeatureTierReady.lead":
    "الأجزاء التي تتجاهلها معظم القوالب لصعوبتها: التحديثات الحية، وتطبيق يعمل دون شبكة، ومهام يجب ألا تضيع.",
  "FeatureTierReady.status":
    "الكتابة دون اتصال تشمل الملاحظات والوسوم، وكل قائمة أخرى تفتح دون اتصال بآخر ما عرضته.",
  "FeatureTierRuntime.eyebrow": "بيئة التشغيل",
  "FeatureTierRuntime.nav": "بيئات التشغيل",
  "FeatureTierRuntime.title": "يعمل على Deno وNode وBun",
  "FeatureTierRuntime.lead":
    "تعمل الواجهة البرمجية (API) والعامل الخلفي والموقع دون أي تعديل على Deno وNode وBun، ويشغّلها CI على البيئات الثلاث مع كل تغيير. سطر واحد في ملف env، هو APP_RUNTIME، يختار بيئة التشغيل. الشيفرة مبنية على معايير الويب (fetch وRequest وWeb Crypto وWebSocket ووحدات ES)، أما مهام Seed واختباراته فتعمل على Deno، ويثبّته لك npm أو Bun. في أكتوبر 2026 <announced>أعلن</announced> فريق Deno عن عام آخر من الدعم مع إصدارات شهرية لإصلاح الأخطاء والثغرات الأمنية، يتوقف بعده عن تطويره؛ ويبقى Deno مفتوح المصدر.",
  "FeatureTierRuntime.pick": "كيف تختار بيئة التشغيل",
  "FeatureTierOperations.eyebrow": "التشغيل",
  "FeatureTierOperations.title": "شغّله، وراقبه، وادعم مستخدميه",
  "FeatureTierOperations.lead":
    "خادم واحد تستأجره، وأدوات ترى بها ما يفعله، ولوحة يساعد منها المشغّلون مستخدمي منتجك.",
  "FeatureTierOperations.status": "كل وحدة أدناه متاحة اليوم، وما لم يُبنَ بعد مذكور تحتها.",
  "FeatureVisuals.deployCaption": "مختصر: حُذفت مخرجات rsync وCompose بين الخطوات.",
  "FeatureVisuals.services": "الخدمات على الخادم",
  "FeatureVisuals.serviceFiles": "مخزن الملفات Garage",
  "FeatureVisuals.serviceBackups": "نسخ restic الاحتياطية",
  "Loops.realtimeName": "المزامنة الفورية",
  "Loops.realtimeTitle":
    "ملاحظة محفوظة في النافذة اليسرى تظهر في النافذة اليمنى خلال ثانية، دون إعادة تحميل.",
  "Loops.realtimeCaption": "نافذتان وحساب واحد. احفظ في إحداهما فتتحدّث الأخرى من تلقاء نفسها.",
  "Loops.offlineName": "التعديل دون اتصال",
  "Loops.offlineTitle":
    "ينقطع اتصال التطبيق، وتُعدَّل ملاحظة، وعند عودة الاتصال يسأل مُختار التعارض أي نسخة تبقى.",
  "Loops.offlineCaption":
    "تنتظر التعديلات دون اتصال في صندوق الصادر. وإن غيّر أحدٌ الملاحظة نفسها، تختار أنت النسخة التي تبقى.",
  "Loops.shortcutsName": "اختصارات لوحة المفاتيح",
  "Loops.shortcutsTitle":
    "يفتح Ctrl+K لوحة الأوامر. بحث فيه خطأ إملائي، وبحث بالسيريلية، وبحث بتخطيط لوحة مفاتيح خاطئ، كلها تجد الإجراء نفسه الذي يُنفَّذ بعدها.",
  "Loops.shortcutsCaption":
    "اضغط Ctrl+K (⌘K على Mac). يتسامح البحث مع الأخطاء الإملائية والسيريلية وتخطيط لوحة المفاتيح الخاطئ.",
  "Loops.speedName": "شاشات فورية",
  "Loops.speedTitle":
    "النقرات نفسها في نافذتين. على اليسار تطبيق معتاد يعرض مؤشر تحميل قبل فتح كل ملاحظة، وعلى اليمين يفتح Seed كل ملاحظة فورًا.",
  "Loops.speedCaption":
    "النقرات نفسها في النافذتين. التطبيق المعتاد ينتظر الخادم في كل مرة، أما Seed فيفتح الملاحظات من النسخة المحفوظة على الجهاز.",
  "Loops.speedUsualLabel": "تطبيق معتاد",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog

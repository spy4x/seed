---
slug: badail-open-saas
language: ar
translationOf: open-saas-alternatives
title: "بدائل Open SaaS: ماذا تختار إن لم يناسبك قالب Wasp المجاني"
seoTitle: "بدائل Open SaaS (Wasp): قوالب SaaS مجانية ومدفوعة"
description: Open SaaS مجاني بترخيص MIT ومبني على Wasp، لكنه بلا فرق. إن كنت تبيع لفرق، أو تريد TypeScript عاديًا، أو تشغيله على خادمك، فهذه بدائله مع المصادر.
tldr:
  - Open SaaS مجاني بترخيص MIT، فيه المدفوعات ولوحة إدارة ورفع الملفات، ومبني على Wasp.
  - ليس فيه فرق ولا مؤسسات، وكل اشتراك يخص مستخدمًا واحدًا.
  - إن كان من يشتري منتجك فرقًا، فانظر إلى Seed (مجاني، MIT) أو إلى Makerkit وSupastarter المدفوعين.
  - ابقَ على Open SaaS إن كان المشتري فردًا، أو أردت النشر بأمر واحد، أو احتجت Polar وPaddle.
topic: أسئلة
intro: "Open SaaS من أفضل قوالب SaaS المجانية. لكنه يتخذ عنك قرارين: اشتراك واحد لكل شخص، وإطار Wasp. هنا ما تختاره إن لم يناسبك أحدهما."
relatedFeature: groups
coverAlt: "دفيئة زجاجية بابها مفتوح، في داخلها حوض زرع كبير مشترك فيه نباتات بنفسجية، وبجانب الباب صف من خمسة أصص صغيرة."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

Open SaaS من أكمل قوالب SaaS المجانية، وأكثر ما يدفع الناس إلى البحث عن بديل هو الفرق: كل اشتراك فيه يخص شخصًا واحدًا. وقد تفضّل أيضًا الاستغناء عن إطار Wasp، أو تشغيل كل شيء بـ Docker Compose على خادمك.

إن كانت الفرق هي من يشتري منتجك، فانظر إلى Seed. هو مجاني بترخيص MIT، وفيه الفرق والدفع لكل عضو. أنا من يطوّره، فضع ذلك في حسبانك وأنت تقرأ نصيحتي. ومن المدفوع قارن بين Makerkit وSupastarter.

## ماذا يعطيك Open SaaS؟

[Open SaaS](https://github.com/wasp-lang/open-saas) قالب مجاني من الفريق الذي يطوّر إطار Wasp. يسرد ملف README الكثير دون مقابل:

- التسجيل بالبريد مع التحقق منه، وGoogle وGitHub وDiscord يمكن تفعيلها في [إعدادات الدخول](https://github.com/wasp-lang/open-saas/blob/main/template/app/src/auth/auth.wasp.ts)؛
- المدفوعات عبر Stripe أو Polar أو Lemon Squeezy، وفي الكود أيضًا ربط مع Paddle؛
- لوحة إدارة مبنية على shadcn/ui، ورفع ملفات إلى AWS S3، وبريد عبر SendGrid أو Mailgun أو SMTP؛
- Plausible أو Google Analytics، وتطبيق تجريبي مع OpenAI، وموقع توثيق ومدونة على Astro، واختبارات شاملة بـ Playwright؛
- قواعد ومهارات وإضافة Claude Code لوكلاء البرمجة بالذكاء الاصطناعي.

المشروع حي: حين راجعتُه كان آخر commit بتاريخ 28 أكتوبر 2026.

لا فرق فيه. [مخطط قاعدة البيانات](https://github.com/wasp-lang/open-saas/blob/main/template/app/schema.prisma) فيه `User` بحقل `isAdmin`، ولا نموذج لفريق أو مؤسسة، فالاشتراك يخص شخصًا واحدًا.

هذا هو المطلوب تمامًا لأداة يشتريها كل شخص لنفسه. أما في منتج B2B، فستذهب أسابيعك الأولى في الفرق والدعوات والأدوار والدفع لكل مقعد.

## ماذا يعني البناء على Wasp؟

Wasp إطار متكامل. تصف الصفحات والمسارات والدخول والمهام وعمليات الخادم في ملف واحد، `main.wasp.ts`، فيبني Wasp منه تطبيقًا على React وNode.js وPrisma ([توثيق Wasp](https://wasp.sh/docs)). يوفّر عليك ذلك كثيرًا من كود الربط.

في المقابل يأخذ تطبيقك شكل الإطار. تتعلم مواصفته، وتحدّث حين يتحدّث. وWasp ما زال قبل الإصدار 1.0: كان أحدث إصدار [0.26.1 بتاريخ 23 أكتوبر 2026](https://github.com/wasp-lang/wasp/releases).

فرق كثيرة راضية بهذه الصفقة. لو كنت مكانك لحسمتُ الأمر قبل كتابة أول ميزة، لأن التطبيق كله يُبنى حول ذلك الملف.

النشر سهل: الأمر `wasp deploy` ينقل قاعدة البيانات والخادم والواجهة إلى Fly.io أو Railway بأمر واحد، والطريقة اليدوية تصل إلى أي استضافة ([دليل النشر](https://docs.opensaas.sh/guides/deploying/)). لا يذكر الدليل Docker.

## البدائل جنبًا إلى جنب

| الميزة         | Open SaaS                      | Seed                              | Makerkit                             | Supastarter                         |
| -------------- | ------------------------------ | --------------------------------- | ------------------------------------ | ----------------------------------- |
| السعر          | مجاني                          | مجاني                             | 299 أو 599 دولارًا مرة واحدة          | من 349 إلى 1,499 دولارًا مرة واحدة   |
| الترخيص        | MIT                            | MIT                               | مدفوع؛ مجموعة Lite بترخيص MIT        | مدفوع                               |
| التقنيات       | Wasp مع React وNode.js وPrisma | Hono وPreact؛ Postgres            | Next.js 16 أو TanStack Start وغيرهما | Next.js أو Nuxt أو TanStack Start   |
| الفرق والأدوار | لا                             | نعم، من القارئ إلى المالك         | نعم، مع دعوات وصلاحيات               | نعم، مع دعوات وأدوار                |
| المدفوعات      | Stripe وPolar وLemon Squeezy   | Stripe، لكل عضو                   | لم أتحقق                             | Stripe وLemon Squeezy وثلاثة غيرهما |
| الإدارة        | لوحة إدارة                     | تطبيق مستقل على نطاقه، وسجل تدقيق | ليست في مجموعة Lite                  | لم أتحقق                            |
| الاستضافة      | Fly.io أو Railway بأمر واحد    | Docker Compose على خادمك          | لم أتحقق                             | Vercel أو Serverless أو Docker      |

المصادر: [README الخاص بـ Open SaaS](https://github.com/wasp-lang/open-saas)، و[أسعار Makerkit](https://makerkit.dev/pricing)، و[Supastarter](https://supastarter.dev/)، و[README الخاص بـ Seed](https://github.com/spy4x/seed). أسعار Makerkit هي المخفّضة، وأسعاره الأصلية 349 و649 دولارًا. «لم أتحقق» تعني أنني لم أجد المعلومة في الصفحات التي قرأتها.

راجعتُ كل المعلومات عن المنتجات الأخرى في 4 نوفمبر 2026. وجدت شيئًا قديمًا؟ [افتح issue](https://github.com/spy4x/seed/issues) وسأصحّحه.

يضع [جدول المقارنة الكامل](/ar/compare) ستة قوالب جنبًا إلى جنب، ومنها Open SaaS.

## أي بديل يناسب منتجًا للفرق؟

لهذا بنيتُ Seed تحديدًا. يحصل كل شخص عند التسجيل على مجموعة، وللمجموعات أدوار من القارئ إلى المالك ودعوات بالبريد. شاهد كيف يبدو ذلك في [صفحة المجموعات](/ar/features/groups).

يحاسب Stripe لكل عضو، فتتبع الفاتورة عدد الأعضاء. وهناك خطة مجانية وتجربة 14 يومًا ومهلة بعد فشل الدفع ([توثيق الدفع](https://github.com/spy4x/seed/blob/main/docs/billing.md)). في الخطة المجانية لا تضيف الدعوة إلا قارئًا، والأدوار الأخرى تأتي مع الخطة المدفوعة.

وبقية الأساس جاهزة أيضًا:

- الدخول بكلمة مرور أو مفتاح مرور أو Google أو GitHub أو رمز بالبريد، وحسابات ضيف، وتطبيق مصادقة كعامل ثانٍ؛
- تطبيق إدارة على نطاق مستقل، يُسجَّل فيه كل إجراء في سجل التدقيق؛
- تحديثات فورية عبر WebSocket، وتطبيق يفتح دون اتصال ويحفظ التعديلات؛
- تخزين للملفات، وتسع لغات منها العربية من اليمين إلى اليسار، ونسخ احتياطي ومراقبة في ملف Compose.

إنه TypeScript عادي على Hono وPreact، بلا ملف مواصفات ولا مولّد كود بينك وبين الكود. ويعمل بـ Docker Compose على خادم تستأجره، فتدفع مبلغًا شهريًا ثابتًا.

تعمل الخوادم على Deno أو Node أو Bun، وتختار بينها بسطر واحد في ملف env ([عن بيئة التشغيل](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). وحدها مهام Seed واختباراته الداخلية تعمل دائمًا على Deno.

أما نقاط ضعفه، فهو مشروع حديث، وأنا وحدي من يصونه. تطبيقا [Android](https://github.com/spy4x/seed/blob/main/docs/android.md) و[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) غلاف لتطبيق الويب المستضاف، وتطبيق سطح المكتب [لم يُبنَ بعد](https://github.com/spy4x/seed/issues/203).

وإن كنت تفضّل شراء قالب جاهز، ففي Makerkit وSupastarter كليهما مؤسسات مع دعوات وأدوار، وSupastarter يحاسب لكل مقعد. أما Makerkit Lite المجاني فلا فرق فيه ولا دفع.

## متى يكون Open SaaS الخيار الأفضل؟

- تبيع لأفراد وتريد المدفوعات ولوحة الإدارة والرفع، مجانًا واليوم.
- يعجبك نموذج Wasp: ملف مواصفات واحد وكود ربط أقل بكثير.
- تريد Polar أو Lemon Squeezy أو Paddle. يحاسب Seed عبر Stripe فقط. ويمكن لـ Stripe نفسه أن يكون «التاجر المسجَّل» (Merchant of Record) ويقدّم الإقرارات الضريبية نيابةً عنك، بعد أن يوافق على حسابك ([Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)).
- تريد النشر بأمر واحد إلى Fly.io أو Railway دون صيانة خادم.
- تريد مجتمعًا كبيرًا. لدى Wasp خادم [Discord](https://discord.gg/rzdnErX)، ولدى Open SaaS نحو 16,250 نجمة على GitHub، أكثر بكثير من Seed.

## كيف أقارن بينهما في بعد ظهر واحد؟

1. أنشئ تطبيق Open SaaS بالأمر `wasp new -t saas` كما يشرح README.
2. افتح [العرض الحي](https://app.seedsaas.com) لـ Seed: نقرة واحدة تدخلك حساب ضيف فيه بيانات نموذجية. والكود في [المستودع](https://github.com/spy4x/seed).
3. جرّب في كليهما ما سيفعله عملاؤك في يومهم الأول. إن كانوا يأتون فرقًا، فادعُ زميلًا وافتح صفحة الدفع.

إن كان ShipFast أيضًا ضمن خياراتك، فمقال [بدائل ShipFast](/ar/blog/badail-shipfast) يضع سبعة قوالب في جدول واحد. ويشرح [دليل قالب SaaS المجاني](/ar/blog/qalib-saas-majani) ما يجب أن يأتي به القالب المجاني من البداية.

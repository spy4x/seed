---
slug: badail-nextjs-saas-starter
language: ar
translationOf: nextjs-saas-starter-alternatives
title: "بدائل Next.js SaaS Starter: ماذا تختار حين يصغر عليك"
seoTitle: "بدائل Next.js SaaS Starter: قوالب مجانية ومدفوعة"
description: "قالب Next.js SaaS Starter مجاني وصغير عن قصد: لا استعادة لكلمة المرور ولا رسائل دعوة. ماذا تستخدم حين تحتاج إليهما، مجانًا أو مقابل مال."
tldr:
  - قالب Next.js SaaS Starter مجاني بترخيص MIT، وفيه فرق بسيطة وStripe Checkout.
  - لا يرسل أي بريد، فالدعوات واستعادة كلمة المرور تكتبها بنفسك.
  - في Seed الاثنان وهو مجاني، لكنه ليس Next.js. أما Makerkit وSupastarter فعلى Next.js، وتدفع ثمنهما.
  - ابقَ مع القالب إن أردت كودًا صغيرًا تتعلّم منه.
topic: أسئلة
intro: "قالب Next.js SaaS Starter قاعدة نظيفة وصغيرة، وملف README نفسه يسمّيه موردًا للتعلّم. إليك ما ينقصه، وما كنت سأختاره حين يجب أن تعمل هذه الأجزاء."
relatedFeature: sign-in
coverAlt: "إطار خشبي صغير حول شتلة واحدة، أمام دفيئة زجاجية مكتملة مليئة بالنباتات البنفسجية."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

البديل المجاني لقالب Next.js SaaS Starter الذي تجد فيه الأجزاء الناقصة جاهزة هو Seed، وهو ليس على
Next.js. إن أردت البقاء على Next.js مع عمل جاهز أكثر، فاختر بين Makerkit وSupastarter، وكلاهما
مدفوع.

أنا من يبني Seed، فضع ذلك في حسابك وأنت تقرأ نصيحتي. وملف README الخاص بالقالب يحيل من يحتاج إلى
أكثر إلى مجموعات مدفوعة، منها Makerkit.

## ماذا في Next.js SaaS Starter؟

يوجد [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) ضمن مؤسسة Next.js على GitHub.
ويذكر ملف README فيه:

- صفحة هبوط وصفحة أسعار تفتح Stripe Checkout؛
- الدخول بالبريد وكلمة المرور؛
- لوحة تحكم فيها فرق من مالكين وأعضاء؛
- إدارة الاشتراك في Customer Portal الخاص بـ Stripe؛
- سجل نشاط.

بُني على Next.js وPostgres مع Drizzle وshadcn/ui. تقرؤه كاملًا في أمسية واحدة، ولهذا وُجد.

## ماذا ينقصه؟

البريد قبل كل شيء. تدعو زميلًا فتُحفظ الدعوة ولا يُرسل شيء. والكود يعترف بذلك:
[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454).
ولا توجد استعادة لكلمة المرور، فمن ينسى كلمته سيراسلك أنت.

يتوقف الدخول عند البريد وكلمة المرور. أما Google ومفاتيح المرور والعامل الثاني فتضيفها بنفسك.

الاشتراك واحد لكل فريق،
و[يبدأ Checkout بكمية واحد](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts).
ينضم العضو العاشر وتبقى الفاتورة كما هي حتى يغيّر أحدٌ الرقم في Customer Portal.

وهو متوقف منذ سنة. كان آخر commit في ديسمبر 2025 إصلاحًا أمنيًا نقله إلى `15.6.0-canary.59`، وهي
نسخة تجريبية من Next.js. حدّثها قبل أن تبني عليها.

كل هذا مقبول في مورد للتعلّم. لكن قبل أن تتقاضى مالًا من فريق، عليك أن تكتب الناقص.

## البدائل جنبًا إلى جنب

| الميزة         | Next.js SaaS Starter  | Seed                     | Open SaaS                    | Makerkit                                           | Supastarter                                                   |
| -------------- | --------------------- | ------------------------ | ---------------------------- | -------------------------------------------------- | ------------------------------------------------------------- |
| السعر          | مجاني                 | مجاني                    | مجاني                        | 349 أو 649 دولارًا مرة واحدة                        | 349 أو 799 أو 1,499 دولارًا مرة واحدة                          |
| الترخيص        | MIT                   | MIT                      | MIT                          | مدفوع؛ مجموعة Lite بترخيص MIT                      | مدفوع                                                         |
| التقنيات       | Next.js وDrizzle      | Hono وPreact؛ Postgres   | Wasp مع React وNode.js       | Next.js أو React Router أو TanStack Start          | Next.js أو TanStack Start                                     |
| الفرق والأدوار | المالك والعضو         | من القارئ إلى المالك     | لا                           | نعم، مع دعوات                                      | نعم، مع دعوات                                                 |
| بريد الدعوة    | لا يُرسل               | نعم                      | لا فرق                       | نعم                                                | [نعم](https://supastarter.dev/best-shipfast-alternative-2026) |
| الدفع          | Stripe، واحد لكل فريق | Stripe، لكل عضو          | Stripe وPolar وLemon Squeezy | Stripe أو Polar؛ ثابت أو لكل مقعد أو حسب الاستخدام | Stripe وPolar وCreem وDodo Payments؛ لكل مقعد                 |
| الاستضافة      | Vercel                | Docker Compose على خادمك | Fly.io أو Railway            | يوصي بـ Vercel؛ وCloudflare وDocker وVPS           | Vercel وDocker وCoolify وغيرها                                |

لم يعد Lemon Squeezy يقبل تسجيلات جديدة،
و[سيتوقف عن العمل في 31 مارس 2027](https://www.lemonsqueezy.com/).

المعلومات من مستودعَي [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) و
[Open SaaS](https://github.com/wasp-lang/open-saas)، ومن
[أسعار Makerkit](https://makerkit.dev/pricing) و
[توثيق البريد فيه](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration)، ومن
[Supastarter](https://supastarter.dev/) و
[توثيق الدفع فيه](https://supastarter.dev/docs/nextjs/payments/overview)، ومن
[README الخاص بـ Seed](https://github.com/spy4x/seed). قرأتها في 28 ديسمبر 2026، والأسعار هي الأسعار
المعلنة. هل تقادم شيء؟ [افتح issue](https://github.com/spy4x/seed/issues) وسأصحّحه.

في [جدول المقارنة الكامل](/ar/compare) قوالب أكثر، ميزة بميزة.

## أي بديل أختار؟

إن بقيت على Next.js فادفع ثمن Makerkit أو Supastarter. كنت سآخذ Makerkit لمنتج على Supabase،
وSupastarter لأختار بين عدة مزوّدي دفع. أما Lite، مجموعة Makerkit المجانية، فلا فرق فيها ولا دفع،
فتستبدل نقصًا بنقص أكبر.

وإن أردته مجانيًا فخذ Seed. لكل حساب مجموعة، وتخرج الدعوات بالبريد، ويحصّل Stripe عن كل عضو، فيظهر
العضو العاشر في الفاتورة. في الخطة المجانية ينضم المدعو قارئًا فقط، وتأتي الأدوار الأخرى مع الخطة
المدفوعة.

[الدخول](/ar/features/sign-in) جاهز أيضًا، بمفاتيح المرور وGoogle وGitHub وتطبيق مصادقة إلى جانب
كلمة المرور. وهناك تطبيق إدارة، ويظل التطبيق الأساسي يعمل دون اتصال.

في المقابل تتخلّى عن Next.js. Seed مبني على Hono وPreact، وحماستي لن تغيّر ذلك.

وإن كان كل عميل يستخدم التطبيق وحده وتريد إطارًا يتولى الإعداد عنك، فانظر إلى Open SaaS. لا فرق فيه.
وقد [قارنته ببدائله](/ar/blog/badail-open-saas) أيضًا.

## كم تكلّف الاستضافة: Vercel أم خادم واحد؟

ينشر README القالب على Vercel ويقبل أي عنوان Postgres. ويعمل Seed على خادم واحد تستأجره. هذا هو
الخادم بجانب Vercel Pro مع Supabase Pro. اختر الحجم وفريقك:

<HostingCost server="cx23" developers={1} />

لمطوّر واحد، يكلّف Seed على أصغر خادم 12.48 يورو في الشهر، مقابل 45 دولارًا للثنائي المُدار. أسعار
الخادم هي أسعار Hetzner في 3 نوفمبر 2026.

مع الثنائي المُدار يهتم غيرك بالخوادم، وينسخ Supabase Pro قاعدة البيانات احتياطيًا كل يوم. على خادمك
الأمران عليك. وما يتطلّبه ذلك، مع مصدر كل
سعر، في [نشر SaaS على خادم Hetzner واحد](/blog/deploy-saas-to-one-hetzner-server) (بالإنجليزية).

## متى يبقى Next.js SaaS Starter الخيار الأفضل؟

- تريد تعلّم App Router وServer Actions من كود تقرؤه كاملًا.
- ستكتب الدخول والدفع بطريقتك، ولا تريد أن تحذف الكثير أولًا.
- فريقك يعرف Next.js وReact، وتنشر على Vercel.

لـ Seed مخاطره أيضًا. هو حديث، وأنا وحدي من يعتني به. تعمل الواجهة البرمجية والعامل والموقع على Node
أو Bun أيضًا عبر
[سطر واحد في ملف env](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)، لكن الأدوات
تحتاج إلى Deno.

## كيف أجرّب Seed قبل أن أقرر؟

افتح [العرض الحي](https://app.seedsaas.com): نقرة واحدة تعطيك حساب ضيف فيه مجموعات تجريبية فيها
أعضاء. انظر إلى الأعضاء وأدوارهم، ثم افتح صفحة الدفع. دعوة شخص تحتاج إلى حساب له بريد إلكتروني، ولا
يستطيعها الضيف.

إن ناسبك فانسخ [المستودع](https://github.com/spy4x/seed). ولخيارات أكثر انظر
[بدائل ShipFast](/ar/blog/badail-shipfast).

ما زلت مترددًا؟ شغّل قالب Next.js، وادعُ عنوان بريدك الثاني إلى الفريق، وانتظر الرسالة.

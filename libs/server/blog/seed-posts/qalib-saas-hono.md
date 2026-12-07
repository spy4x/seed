---
slug: qalib-saas-hono
language: ar
translationOf: hono-saas-starter
title: "قالب SaaS على Hono: ماذا تستخدم بعد أن اخترت Hono"
seoTitle: "قالب SaaS على Hono: قوالب مجانية مفتوحة المصدر"
description: Hono إطار ويب وليس قالب SaaS. هذه القوالب المجانية المبنية على Hono وفيها الدخول والفرق والدفع، مع مصدر كل معلومة، ومتى يكون غيرها أنسب.
tldr:
  - Hono إطار ويب. يعطيك create-hono خادمًا، بلا دخول ولا فرق ولا دفع.
  - على Cloudflare Workers، أكبر قالب SaaS مجاني على Hono هو React Starter Kit، بترخيص MIT، مع المؤسسات وStripe.
  - على خادمك الخاص، Seed مجاني بترخيص MIT، فيه Hono وPreact وPostgres، ويعمل على Deno أو Node أو Bun.
  - إن كان فريقك على Next.js أو Django أو Laravel، فقالب من إطاره أنسب له.
topic: أسئلة
intro: "اخترت Hono للـ API، وتريد الآن الجزء المملّ جاهزًا: الدخول والفرق والدفع ولوحة إدارة. Hono لا يقدّم ذلك، عن قصد. هنا من يقدّمه، ومتى تختار كلًّا منها."
coverAlt: "شعلة بنفسجية وحيدة في وعاء حجري على أرض جرداء، بجانب دفيئة زجاجية مليئة بالنباتات البنفسجية وفي وسطها الشعلة نفسها."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono إطار ويب وليس قالب SaaS: يعطيك `npm create hono` خادمًا فيه مسارات وmiddleware، بلا دخول ولا فرق ولا دفع. إن أردت قالب SaaS على Hono فيه كل ذلك جاهزًا، فاختر حسب المكان الذي سيعمل فيه. على Cloudflare Workers، أكبر خيار مجاني هو React Starter Kit (بترخيص MIT، مع المؤسسات وStripe). وعلى خادمك الخاص، Seed مجاني بترخيص MIT، فيه Hono وPreact وPostgres، ويعمل على Deno أو Node أو Bun.

أنا من يطوّر Seed، فاقرأ وأنت تعرف ذلك. كل معلومة عن مشروع آخر مربوطة بمصدرها، وراجعتُها في 7 ديسمبر 2026. وجدت شيئًا قديمًا؟ [افتح issue](https://github.com/spy4x/seed/issues) وسأصحّحه.

## هل Hono نفسه قالب SaaS؟

لا، ولا يحاول أن يكون. يصف [Hono](https://github.com/honojs/hono) نفسه بأنه إطار ويب صغير وبسيط وسريع مبني على معايير الويب، والكود نفسه يعمل على Cloudflare Workers وDeno وBun وNode.js وغيرها. ترخيصه MIT، وله نحو 33,370 نجمة على GitHub.

ما يعطيك إياه Hono لتبدأ:

- [`create-hono`](https://github.com/honojs/create-hono)، أي الأمر `npm create hono@latest`. يأخذ واحدًا من [قوالب البداية](https://github.com/honojs/starter/tree/main/templates)، وهي ثلاثة عشر، تقريبًا واحد لكل منصة: Cloudflare Workers وBun وDeno وNode.js وVercel وAWS Lambda وغيرها. كل واحد منها خادم صغير لمنصته.
- [HonoX](https://github.com/honojs/honox)، إطار فوق Hono وVite فيه توجيه حسب الملفات وجزر تفاعلية. يقول ملف README إنه في مرحلة ألفا، وقد تأتي تغييرات تكسر التوافق داخل الإصدار الرئيسي نفسه.

كلاهما أساس جيد، ولا أحد منهما فيه حساب أو جلسة أو سعر. هذه الفجوة هي ما يملؤه قالب SaaS: أسابيع الدخول والفرق والأدوار والدفع ولوحة الإدارة قبل أول ميزة حقيقية تكتبها.

## ما قوالب SaaS المجانية الموجودة لـ Hono؟

بحثت في GitHub عن "hono saas starter" و"hono saas boilerplate" و"hono saas template" و"hono boilerplate"، وأبقيت ما هو قالب SaaS فعلًا: Hono على الخادم، وترخيص مفتوح، وcommits منذ أكتوبر. معظم النتائج كانت قوالب API بلا دخول ولا دفع.

| القالب                           | أين يعمل                   | الفرق           | الدفع           | النجوم | آخر commit |
| -------------------------------- | -------------------------- | --------------- | --------------- | ------ | ---------- |
| React Starter Kit                | Cloudflare Workers         | مؤسسات          | Stripe          | 23,738 | 2026/10/2  |
| Seed                             | خادمك: Deno أو Node أو Bun | مجموعات بأدوار  | Stripe، لكل عضو | 32     | 2026/12/7  |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers         | غير مذكورة      | Stripe ورصيد    | 39     | 2026/11/25 |
| Rocketflare                      | Cloudflare Workers         | مستأجرون بأدوار | لا يوجد، عن قصد | 18     | 2026/12/6  |

الأربعة كلها بترخيص MIT. المصادر: صفحات GitHub وملفات README لـ [React Starter Kit](https://github.com/kriasoft/react-starter-kit) و[Seed](https://github.com/spy4x/seed) و[Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate) و[Rocketflare](https://github.com/rocketflare-dev/rocketflare). "غير مذكورة" تعني أن قائمة الميزات لا تذكر الفرق، لا أنه لا يمكن إضافتها.

**React Starter Kit** هو الأكبر بفارق واسع. مستودع واحد فيه ثلاثة Cloudflare Workers، وواجهة React 19، وAPI بـ Hono مع tRPC. الدخول عبر Better Auth بالرموز على البريد ومفاتيح المرور وGoogle والمؤسسات، وقاعدة البيانات Neon Postgres عبر Drizzle، والدفع اشتراكات Stripe.

**Cloudflare Fullstack Boilerplate** يضع كل شيء على Cloudflare: Worker واحد يقدّم الـ API وتطبيق React من صفحة واحدة، والبيانات في D1، والمهام الخلفية على Trigger.dev. في الدفع اشتراكات Stripe ونظام رصيد وفواتير.

**Rocketflare** مصمّم لبرامج الأعمال متعددة المستأجرين: أدوار لكل مستأجر، ودعوات، ولوحة إدارة، وأداة سطر أوامر. يقول ملف README إن الدفع متروك عن قصد. ومشروعه الشقيق [Rocketpod](https://github.com/rocketflare-dev/rocketpod) يعمل دون Cloudflare.

## أين يناسب Seed؟

Seed لمن يريد تطبيق Hono على خادم مستأجر، بسعر ثابت كل شهر. الـ API فيه تطبيق Hono عادي (`new Hono().basePath("/api")` في `apps/api/app.ts`)، والتطبيق والموقع العام بـ Preact، والبيانات في Postgres. يعمل كل شيء بـ Docker Compose على جهاز واحد، والنسخ الاحتياطية ضمنه.

الـ API والـ worker والموقع تعمل دون تغيير على Deno أو Node أو Bun: سطر واحد في ملف env، `APP_RUNTIME=node` أو `bun`، هو ما يختار ([التوثيق](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). الأدوات والاختبارات ما زالت تحتاج Deno، وشرحت السبب في [مقال الانتقال](/ar/blog/seed-yaamal-ala-deno-wa-node-wa-bun).

ما هو جاهز فيه:

- الدخول بكلمة مرور أو مفتاح مرور أو Google أو GitHub أو رمز على البريد، وحسابات ضيوف، وعامل تحقق ثانٍ؛
- مجموعات بأدوار من القارئ إلى المالك، ودعوات بالبريد؛
- دفع عبر Stripe لكل عضو، ولوحة إدارة على نطاقها الخاص مع سجل تدقيق؛
- تحديثات فورية، وتطبيق يعمل دون اتصال، وتسع لغات منها العربية من اليمين إلى اليسار.

ونقاط ضعفه لتزن الأمر: المشروع حديث، وله مطوّر واحد ونجوم قليلة، ولا يعمل على Cloudflare Workers.

## متى يكون قالب آخر هو الخيار الأفضل؟

- **تنشر على Cloudflare Workers.** خذ React Starter Kit إن أردت المؤسسات وNeon، أو Cloudflare Fullstack Boilerplate إن أردت كل شيء داخل Cloudflare، ومعه D1.
- **تريد مجتمعًا كبيرًا.** لدى React Starter Kit نجوم أكثر من Seed بمئات المرات، فغالبًا تعثّر أحدهم بخطئك قبلك.
- **تحتاج API فقط.** يكفيك `create-hono` وقالب منصتك. قالب SaaS سيكون حملًا زائدًا.
- **فريقك متمسّك بـ Next.js.** هناك يكون Hono في أحسن الأحوال مسار API، وقالب Next.js أنسب؛ قارنت بينها في [بدائل Next.js SaaS Starter](/ar/blog/badail-nextjs-saas-starter).
- **فريقك يعمل بـ Django أو Laravel.** ابقَ في لغتك: لـ Laravel [قوالب بداية رسمية](https://laravel.com/docs/starter-kits)، ولـ Django هناك SaaS Pegasus والأسس المجانية التي قارنتها في [بدائل SaaS Pegasus](/ar/blog/badael-saas-pegasus).

لتجرّب Seed دون تثبيت أي شيء، افتح [العرض الحي](https://app.seedsaas.com): نقرة واحدة تدخلك حساب ضيف فيه بيانات تجريبية. ما يجب أن يكون في أي قالب مجاني موجود في [دليل قالب SaaS المجاني](/ar/blog/qalib-saas-majani)، و[صفحة المقارنة](/ar/compare) تضع Seed بجانب ShipFast وMakerkit وغيرهما.

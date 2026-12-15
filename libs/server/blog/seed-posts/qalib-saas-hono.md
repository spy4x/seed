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

Hono إطار ويب وليس قالب SaaS: يعطيك `npm create hono` خادمًا فيه مسارات وmiddleware، بلا دخول ولا فرق ولا دفع. إن أردت قالب SaaS على Hono فيه كل ذلك جاهزًا، فاختر حسب المكان الذي سيعمل فيه. على Cloudflare Workers، أكبر خيار مجاني هو React Starter Kit (بترخيص MIT، مع المؤسسات وStripe). وعلى خادمك الخاص يناسبك SaaSWeave وSeed، وكلاهما مجاني بترخيص MIT، وSeed وحده يعمل كوده نفسه على Deno أو Node أو Bun.

أنا من يطوّر Seed، فاقرأ وأنت تعرف ذلك. كل معلومة عن مشروع آخر مربوطة بمصدرها، وراجعتُها في 7 ديسمبر 2026. وجدت شيئًا قديمًا؟ [افتح issue](https://github.com/spy4x/seed/issues) وسأصحّحه.

## هل Hono نفسه قالب SaaS؟

لا، ولا يحاول أن يكون. يصف [Hono](https://github.com/honojs/hono) نفسه بأنه إطار ويب صغير وبسيط وسريع مبني على معايير الويب، والكود نفسه يعمل على Cloudflare Workers وDeno وBun وNode.js وغيرها. ترخيصه MIT، وله نحو 33,370 نجمة على GitHub.

ما يعطيك إياه Hono لتبدأ:

- [`create-hono`](https://github.com/honojs/create-hono)، أي الأمر `npm create hono@latest`. يأخذ واحدًا من [قوالب البداية](https://github.com/honojs/starter/tree/main/templates)، وهي ثلاثة عشر، تقريبًا واحد لكل منصة: Cloudflare Workers وBun وDeno وNode.js وVercel وAWS Lambda وغيرها. كل واحد منها خادم صغير لمنصته.
- [HonoX](https://github.com/honojs/honox)، إطار فوق Hono وVite فيه توجيه حسب الملفات وجزر تفاعلية. يقول ملف README إنه في مرحلة ألفا، وقد تأتي تغييرات تكسر التوافق داخل الإصدار الرئيسي نفسه.

كلاهما أساس جيد، ولا أحد منهما فيه حساب أو جلسة أو سعر. هذه الفجوة هي ما يملؤه قالب SaaS: أسابيع الدخول والفرق والأدوار والدفع ولوحة الإدارة قبل أول ميزة حقيقية تكتبها.

## ما قوالب SaaS المجانية الموجودة لـ Hono؟

بحثت في GitHub عن "hono saas starter" و"hono saas boilerplate" و"hono saas template" و"hono boilerplate"، في أسماء المستودعات وأوصافها وملفات README، وقرأت أول 30 نتيجة لكل بحث. يضم الجدول كل قالب SaaS منها يكون الـ API فيه بـ Hono، وفيه دخول مع فرق أو دفع، وترخيص مفتوح، وخمس نجوم على الأقل، وcommit منذ سبتمبر 2026. لم يظهر Seed في هذه النتائج، وهو هنا لأنه مشروعي. معظم نتائج "hono boilerplate" كانت قوالب API بلا دخول ولا دفع.

| القالب                           | أين يعمل                   | الفرق             | الدفع           | النجوم | آخر commit     |
| -------------------------------- | -------------------------- | ----------------- | --------------- | ------ | -------------- |
| React Starter Kit                | Cloudflare Workers         | مؤسسات            | Stripe          | 23,738 | 2 أكتوبر 2026  |
| ZeroStarter                      | Bun، مع Docker أو Vercel   | مؤسسات وفرق       | غير مذكور       | 65     | 5 ديسمبر 2026  |
| Svelteflare                      | Cloudflare Workers         | غير مذكورة        | Stripe          | 58     | 24 سبتمبر 2026 |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers         | غير مذكورة        | Stripe ورصيد    | 39     | 25 نوفمبر 2026 |
| Seed                             | خادمك: Deno أو Node أو Bun | مجموعات بأدوار    | Stripe، لكل عضو | 32     | 7 ديسمبر 2026  |
| Rocketflare                      | Cloudflare Workers         | مستأجرون بأدوار   | لا يوجد، عن قصد | 18     | 6 ديسمبر 2026  |
| Alchemist Template               | Deno، داخل حاوية           | مؤسسات بأدوار     | Stripe ورصيد    | 8      | 4 ديسمبر 2026  |
| SaaSWeave                        | خادمك: Docker Compose      | مساحات عمل بأدوار | Stripe          | 7      | 8 نوفمبر 2026  |

الثمانية كلها بترخيص MIT. المصادر: صفحات GitHub وملفات README لـ [React Starter Kit](https://github.com/kriasoft/react-starter-kit) و[ZeroStarter](https://github.com/nrjdalal/zerostarter) و[Svelteflare](https://github.com/pinebasedev/svelteflare) و[Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate) و[Seed](https://github.com/spy4x/seed) و[Rocketflare](https://github.com/rocketflare-dev/rocketflare) و[Alchemist Template](https://github.com/chipp-ai/alchemist-template) و[SaaSWeave](https://github.com/mathias7799/SaaSWeave). "غير مذكورة" و"غير مذكور" تعنيان أن قائمة الميزات لا تذكر ذلك، لا أنه لا يمكن إضافته.

**React Starter Kit** هو الأكبر بفارق واسع. مستودع واحد فيه ثلاثة Cloudflare Workers، وواجهة React 19، وAPI بـ Hono مع tRPC. الدخول عبر Better Auth بالرموز على البريد ومفاتيح المرور وGoogle والمؤسسات، وقاعدة البيانات Neon Postgres عبر Drizzle، والدفع اشتراكات Stripe.

**ZeroStarter** يضع API بـ Hono خلف واجهة Next.js 16، ويعمل على Bun. الدخول عبر Better Auth مع GitHub وGoogle والمؤسسات والفرق، وقاعدة البيانات Postgres. يأتي بإعدادات لـ Docker وVercel، ولا تذكر قائمة ميزاته الدفع.

**Svelteflare** خيار من يكتب Svelte: تطبيق SvelteKit يكلّم Worker بـ Hono عبر عميل محدد الأنواع، ومعه Better Auth واشتراكات Stripe وD1، وكله على Cloudflare.

**Cloudflare Fullstack Boilerplate** يضع كل شيء على Cloudflare: Worker واحد يقدّم الـ API وتطبيق React من صفحة واحدة، والبيانات في D1، والمهام الخلفية على Trigger.dev. في الدفع اشتراكات Stripe ونظام رصيد وفواتير.

**Rocketflare** مصمّم لبرامج الأعمال متعددة المستأجرين: أدوار لكل مستأجر، ودعوات، ولوحة إدارة، وأداة سطر أوامر. يقول ملف README إن الدفع متروك عن قصد. ومشروعه الشقيق [Rocketpod](https://github.com/rocketflare-dev/rocketpod) يعمل على Node داخل حاوية، دون Cloudflare.

**Alchemist Template** فيه Deno وHono وSvelte 5 وPostgres وRedis، مع المؤسسات واشتراكات Stripe والرصيد. منه يبدأ كل تطبيق على منصة Chipp، ويأتي معه شرح مكتوب للوكلاء الذين يكتبون الكود.

**SaaSWeave** يعمل هو أيضًا على خادمك الخاص: Hono مع oRPC، وواجهة TanStack Start، ومساحات عمل بأدوار ودعوات، ودخول بعاملين وSSO، واشتراكات Stripe، وعمّال BullMQ على Postgres وRedis، وكله بـ Docker Compose.

## أين يناسب Seed؟

Seed لمن يريد تطبيق Hono على خادم مستأجر دون أن يرتبط ببيئة تشغيل واحدة. الـ API فيه تطبيق Hono عادي (`new Hono().basePath("/api")` في `apps/api/app.ts`)، والتطبيق والموقع العام بـ Preact، والبيانات في Postgres. يعمل كل شيء بـ Docker Compose على جهاز واحد، والنسخ الاحتياطية ضمنه.

هو القالب الوحيد في الجدول الذي يتيح لك اختيار Deno أو Node أو Bun للكود نفسه. الـ API والـ worker والموقع تعمل دون تغيير على أيٍّ منها: سطر واحد في ملف env، `APP_RUNTIME=node` أو `bun`، هو ما يختار ([التوثيق](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). الأدوات والاختبارات ما زالت تحتاج Deno، وشرحت السبب في [مقال الانتقال](/ar/blog/seed-yaamal-ala-deno-wa-node-wa-bun).

ما هو جاهز فيه:

- الدخول بكلمة مرور أو مفتاح مرور أو Google أو GitHub أو رمز على البريد، وحسابات ضيوف، وعامل تحقق ثانٍ؛
- مجموعات بأدوار من القارئ إلى المالك، ودعوات بالبريد؛
- دفع عبر Stripe لكل عضو، ولوحة إدارة على نطاقها الخاص مع سجل تدقيق؛
- تحديثات فورية، وتطبيق يعمل دون اتصال، وتسع لغات منها العربية من اليمين إلى اليسار.

ونقاط ضعفه لتزن الأمر: المشروع حديث، وله مطوّر واحد ونجوم قليلة، ولا يعمل على Cloudflare Workers.

## متى يكون قالب آخر هو الخيار الأفضل؟

- **تنشر على Cloudflare Workers.** خذ React Starter Kit إن أردت المؤسسات وNeon، أو Cloudflare Fullstack Boilerplate إن أردت كل شيء داخل Cloudflare، ومعه D1.
- **عملاؤك يطلبون الدخول الموحّد عبر SAML.** يذكر SaaSWeave دعم SSO عبر SAML، وليس في Seed.
- **تكتب Svelte.** Svelteflare على Cloudflare أو Alchemist Template على Deno يبقيانك فيه.
- **تريد مجتمعًا كبيرًا.** لدى React Starter Kit نجوم أكثر من Seed بمئات المرات، فغالبًا تعثّر أحدهم بخطئك قبلك.
- **تحتاج API فقط.** يكفيك `create-hono` وقالب منصتك. قالب SaaS سيكون حملًا زائدًا.
- **فريقك متمسّك بـ Next.js.** هناك يكون Hono في أحسن الأحوال مسار API، وقالب Next.js أنسب؛ قارنت بينها في [بدائل Next.js SaaS Starter](/ar/blog/badail-nextjs-saas-starter).
- **فريقك يعمل بـ Django أو Laravel.** ابقَ في لغتك: لـ Laravel [قوالب بداية رسمية](https://laravel.com/docs/starter-kits)، ولـ Django هناك SaaS Pegasus والأسس المجانية التي قارنتها في [بدائل SaaS Pegasus](/ar/blog/badael-saas-pegasus).

لتجرّب Seed دون تثبيت أي شيء، افتح [العرض الحي](https://app.seedsaas.com): نقرة واحدة تدخلك حساب ضيف فيه بيانات تجريبية. ما يجب أن يكون في أي قالب مجاني موجود في [دليل قالب SaaS المجاني](/ar/blog/qalib-saas-majani)، و[صفحة المقارنة](/ar/compare) تضع Seed بجانب ShipFast وMakerkit وغيرهما.

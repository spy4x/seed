import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Founding.month": "{price} por mês",
  "Founding.year": "{price} por ano",
  "Founding.memberMonth": "{price} por membro por mês",
  "Founding.memberYear": "{price} por membro por ano",
  "Founding.either": "{month} ou {year}",
  "Founding.orYear": "ou {price}",
  "Founding.regular": "preço normal",
  "Founding.offer": "Preço de fundador: restam {count} de {places} vagas.",
  "Founding.kept": "Mantenha este preço enquanto continuar assinando no mesmo período de cobrança",
  "Founding.faqQuestion": "O que é o preço de fundador?",
  "Founding.faqAnswer":
    "Os primeiros {places} grupos pagantes pagam {price}, em vez de {regular}. Eles mantêm esse preço enquanto continuarem assinando. Ele acaba de vez se a assinatura terminar ou se trocarem entre mensal e anual. O número de vagas restantes é o real. Um pagamento aberto reserva uma vaga por {minutes} minutos, então o número pode voltar a subir.",
  "Pricing.title": "Preço do Seed: um starter kit de SaaS gratuito, com licença MIT",
  "Pricing.description":
    "O Seed é gratuito sob a licença MIT, sem plano pago. Para rodar, você paga um servidor Linux pelo preço do seu provedor, mais os serviços que ativar.",
  "Pricing.crumb": "Preços",
  "Pricing.savingMember":
    "{plan} custa {monthly} por mês ou {yearly} por ano por membro. Cada membro economiza {saving} em relação ao pagamento mensal.",
  "Pricing.saving":
    "{plan} custa {monthly} por mês ou {yearly} por ano: {saving} a menos do que pagando todo mês.",
  "PricingFaq.paidQuestion": "Existe uma versão paga do Seed?",
  "PricingFaq.paidAnswer":
    "Não. Não há plano pro, chave de licença nem recurso reservado para quem paga. Se quiser ajuda, me contrate: meu tempo é a única coisa que eu vendo.",
  "PricingFaq.serverQuestion": "Quanto custa um servidor?",
  "PricingFaq.serverAnswer":
    "O que o seu provedor cobrar por uma máquina Linux com Docker. O Seed não cobra nada por usuário nem por requisição.",
  "PricingFaq.oweQuestion": "Devo algo se o meu produto der dinheiro?",
  "PricingFaq.oweAnswer":
    "Não. A MIT só pede que você mantenha o aviso de copyright e de licença junto com o código.",
  "PricingFaq.mvpQuestion": "De onde vem o valor de {price}?",
  "PricingFaq.mvpAnswer":
    "É o preço inicial de um MVP típico: cadastro, pagamentos, uma API, um painel de administração e o deploy. Seu orçamento depende dos recursos que você quer e é fechado antes de o trabalho começar.",
  "PricingFaq.mvpLink": "Como funciona a criação de um MVP",
  "PricingFaq.referralQuestion": "Ganho algo por convidar um amigo?",
  "PricingFaq.referralAnswer":
    "Sim, em um plano pago no app: compartilhe seu link de indicação e os dois grupos ganham um mês grátis quando o grupo do seu amigo pagar. O Seed em si continua gratuito.",
  "PricingHero.eyebrow": "Preços",
  "PricingHero.title": "O Seed é gratuito. Veja quanto custa rodá-lo.",
  "PricingHero.lead":
    "O Seed é um starter kit de SaaS gratuito, com licença MIT, sem plano pago e sem conta. Você só paga o servidor que alugar e serviços opcionais, como o Stripe.",
  "PricingFaq.title": "Sobre o preço",
  "PricingWays.eyebrow": "O que você paga",
  "PricingWays.title": "Três formas de usar o Seed, e quanto custa cada uma",
  "PricingWays.lead":
    "O Seed não tem plano pago nem chave de licença. Eu ganho a vida criando produtos para clientes com ele, por isso o código continua gratuito.",
  "PricingWays.useTitle": "Use o Seed você mesmo",
  "PricingWays.useUnit": "Licença MIT, sem conta",
  "PricingWays.useText":
    "O código completo sob a licença MIT, todos os recursos, todas as atualizações. Quantos produtos você quiser, comerciais ou não, projetos para clientes incluídos.",
  "PricingWays.runTitle": "Coloque em produção",
  "PricingWays.runPrice": "Um servidor",
  "PricingWays.runUnit": "pelo preço do seu provedor",
  "PricingWays.runAction": "Ler o guia de deploy",
  "PricingWays.runText":
    "O Seed roda num servidor Linux que você aluga, e vários produtos podem dividi-lo. Stripe, provedor de e-mail e login com Google ou GitHub são opcionais, e cada um cobra de você diretamente.",
  "PricingWays.hireTitle": "Eu crio o seu produto com ele",
  "PricingWays.hirePrice": "A partir de {price}",
  "PricingWays.hireUnit": "de {weeks} até o produto no ar",
  "PricingWays.hireAction": "Veja como funciona",
  "PricingWays.hireText":
    "Seu produto da ideia até o deploy, em servidores no seu nome. Um orçamento para o seu escopo antes de qualquer trabalho começar.",
  "PricingWays.other":
    "Os outros serviços também têm preço aberto: uma sessão de estratégia de 60 minutos custa {session}, e o trabalho contínuo sai por {hourly} a hora ou a partir de {retainer} por mês. Um preço “a partir de” vira um orçamento fechado depois de uma conversa gratuita, antes de qualquer trabalho, e uma mudança de escopo ganha seu próprio orçamento antes.",
  "DemoPlans.eyebrow": "Cobrança funcionando",
  "DemoPlans.title": "Os planos da demo: um exemplo da cobrança que você recebe pronta",
  "DemoPlans.noticeTitle": "Estes não são preços do Seed",
  "DemoPlans.notice":
    "Estes são os planos do app de demo, lidos do catálogo de planos dele, para você testar o checkout, o período de teste e a cobrança por membro. A demo começa numa conta de visitante; para fazer o checkout, você precisa antes adicionar uma forma de entrar. Seu produto define os próprios planos num só arquivo, <code>libs/domain/billing</code>.",
  "DemoPlans.choose": "Testar na demo",
  "DemoPlans.chooseName": "Testar na demo: {name}",
  "DemoPlans.recommended": "Recomendado",
  "DemoPlans.member": "membro",
  "DemoPlans.trial": {
    "one": "O primeiro {count} dia grátis",
    "many": "Os primeiros {count} dias grátis",
    "other": "Os primeiros {count} dias grátis",
  },
  "DemoPlans.start":
    "Na demo, você começa no plano Gratuito e troca de plano na página de cobrança do seu grupo.",
  "DemoPlans.tax": "Os preços já incluem IVA e impostos sobre vendas, quando aplicáveis.",
  "DemoPlan.freeDescription": "Para experimentar.",
  "DemoPlan.freeNotes": "Até 10 notas por grupo",
  "DemoPlan.freeMembers": "Até 3 membros por grupo",
  "DemoPlan.freeFiles": "100 arquivos, 200 MB por grupo",
  "DemoPlan.freeGroups": "Até 3 grupos Gratuitos por pessoa",
  "DemoPlan.proDescription": "Para um grupo que depende dele.",
  "DemoPlan.proBilled": "Cobrado por membro, incluindo o dono",
  "DemoPlan.proNotes": "Notas ilimitadas",
  "DemoPlan.proFiles": "Arquivos ilimitados, 10 GB no total",
  "DemoPlan.proMembers": "Até 50 membros",
  "DemoPlan.proRoles": "Promova membros a editor ou administrador",
  "Catalog.title": "Catálogo",
  "Catalog.intro": "Tudo o que vendemos, com preços, tamanhos e cores.",
  "Catalog.categories": "Categorias",
  "Catalog.all": "Tudo",
  "Catalog.empty": "Ainda não há nada à venda",
  "Catalog.emptyLead": "Os novos itens aparecem aqui assim que ficarem prontos.",
  "Catalog.categoryIntro": "{category}: preços, tamanhos e cores.",
  "CatalogItem.intro": "{item}: preço, tamanhos e cores.",
  "CatalogItem.photos": "Fotos",
  "CatalogItem.material": "Material",
  "CatalogItem.fit": "Caimento",
  "CatalogItem.care": "Cuidados",
  "CatalogItem.inStock": "{choice}: em estoque",
  "CatalogItem.soldOut": "{choice}: esgotado",
} satisfies Catalog

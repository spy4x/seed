import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "Teste a demo ao vivo",
  "CtaBand.title": "Veja funcionando em um minuto",
  "CtaBand.signInTitle": "Já tem uma conta?",
  "CtaBand.invitation": "Você precisa de um convite para criar uma conta.",
  "CtaBand.lead": "Explore à vontade e veja se é o que você procura.",
  "CtaBand.seedLead":
    "A demo é o app que você recebe no primeiro dia. Abra sem criar conta: sua conta de visitante já começa com dados de exemplo.",
  "CtaBand.signUp": "Criar conta",
  "Architecture.webApp": "App web",
  "Architecture.website": "Site",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "Worker",
  "Architecture.mail": "E-mail, push",
  "Architecture.webAppNote": "Preact, no navegador",
  "Architecture.websiteNote": "Preact, no servidor",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "cada alteração",
  "Architecture.workerNote": "o trabalho pesado",
  "Architecture.mailNote": "e a limpeza",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "eventos, na mesma transação",
  "Architecture.caption": "Tudo num só servidor, atrás do Traefik, com Valkey e Grafana",
  "Architecture.captionTop": "Tudo num só servidor, atrás do Traefik,",
  "Architecture.captionBottom": "com Valkey e Grafana",
  "Architecture.label":
    "Como as peças do Seed se encaixam: o app web e o site chamam a API, a API grava cada alteração e seus eventos no Postgres, e o worker envia e-mails e notificações push a partir desses eventos. Tudo roda num só servidor.",
  "Home.title": "Seed: o starter kit de SaaS gratuito com padrões da web",
  "Home.description":
    "O Seed é um starter kit de SaaS gratuito, com licença MIT: cadastro, grupos, pagamentos, painel de administração e app offline. O Pursekin e o Issuemill são feitos com ele.",
  "HomeStatus.signIn":
    "Cadastro, login, confirmação de e-mail, redefinição de senha, entrar com Google e GitHub, chaves de acesso, códigos de login por e-mail e verificação em duas etapas com app autenticador e códigos de recuperação",
  "HomeStatus.guests":
    "Contas de visitante: experimente o app com um clique e fique com a conta adicionando uma forma de entrar",
  "HomeStatus.groups": "Grupos com membros, funções, convites e transferência de dono",
  "HomeStatus.export":
    "Exportar um grupo para um arquivo, importá-lo como um grupo novo e importar notas de um CSV",
  "HomeStatus.attachments":
    "Imagens e PDFs anexados às notas, até o limite de armazenamento de cada plano",
  "HomeStatus.billing": "Cobrança por membro com período de teste, pelo Stripe",
  "HomeStatus.account":
    "Foto de perfil, lista de dispositivos conectados, download dos seus dados e exclusão da conta com 7 dias para desistir",
  "HomeStatus.tokens":
    "Tokens de API pessoais e conexão de assistentes de IA como o Claude ou o Gemini",
  "HomeStatus.realtime": "Tempo real, app offline e notificações push na web",
  "HomeStatus.digest":
    "Um resumo semanal por e-mail do que mudou nos seus grupos, desligado até alguém ativar",
  "HomeStatus.telegram":
    "Um bot do Telegram: notificações num chat e seus próprios comandos num só arquivo",
  "HomeStatus.admin": "O painel de administração",
  "HomeStatus.website": "O worker da outbox, a newsletter e este site",
  "HomeStatus.languages":
    "O app, o painel de administração e este site em nove idiomas: {languages}",
  "HomeStatus.notBuiltAndroid": "Um app Android na Play Store",
  "HomeStatus.notBuiltDesktop": "Um app para desktop no Windows, macOS e Linux",
  "Testimonials.eyebrow": "Nas palavras de quem usou",
  "Testimonials.title": "O que diz quem testou o Seed",
  "Testimonials.lead":
    "Escolhidos entre os comentários enviados pelo app do Seed e publicados na íntegra, com a permissão de quem escreveu.",
  "Testimonials.pictureAlt": "Foto de perfil da pessoa citada",
  "HomeFaq.tryQuestion": "Dá para testar sem criar conta?",
  "HomeFaq.tryAnswer":
    "Dá. “Teste a demo ao vivo” abre o app numa conta de visitante com dados de exemplo, sem e-mail nem senha. Você pode adicionar uma forma de entrar, mas a demo continua sendo apagada todo dia. Já o Seed em si não pede conta nenhuma: é só clonar do GitHub.",
  "HomeFaq.fastQuestion": "Por que um app feito com Seed é tão rápido?",
  "HomeFaq.fastAnswer":
    "Depois de aberto, ele não espera o servidor para mostrar o que você já viu. O app guarda uma cópia de cada lista no dispositivo, monta a tela com ela na hora e troca pela resposta do servidor quando ela chega. A busca e os filtros da lista de notas rodam no dispositivo. Ao abrir, o app primeiro confere seu login com o servidor, a primeira visita baixa os dados, e salvar uma alteração espera o servidor.",
  "HomeFaq.freeQuestion": "O Seed é gratuito mesmo?",
  "HomeFaq.freeAnswer":
    "É. A licença é MIT: use em quantos produtos quiser, comerciais ou não, publique seu fork, sem precisar de conta. Você só paga o servidor que alugar e os serviços que ativar, como o Stripe ou um provedor de e-mail.",
  "HomeFaq.stackQuestion": "Por que Hono e Preact em vez de Next.js?",
  "HomeFaq.stackAnswer":
    "Eles se apoiam em padrões da web (<code>fetch</code>, <code>Request</code>, Web Crypto, módulos ES), iniciam rápido e precisam de poucas dependências, então há menos para atualizar e menos para quebrar. Se você trabalha no ecossistema do Next.js, um starter de Next.js vai servir melhor; <compare>a comparação</compare> indica bons exemplos.",
  "HomeFaq.clientQuestion": "Posso usar em projetos para clientes?",
  "HomeFaq.clientAnswer":
    "Pode. A licença MIT permite, e é assim que eu uso. Seu cliente não precisa de licença própria.",
  "HomeFaq.productionQuestion": "Está pronto para produção?",
  "HomeFaq.productionAnswer":
    "Está. Dois produtos meus, o Pursekin e o Issuemill, rodam nele, e toda alteração é testada antes e depois de entrar. Algumas partes ainda não existem: <status>veja a lista</status>.",
  "HomeFaq.buildQuestion": "Não sou desenvolvedor. Você pode criar o produto para mim?",
  "HomeFaq.buildAnswer":
    "Posso. Eu crio produtos com o Seed a partir de {price}, com tudo no seu nome. <link>Veja o que você recebe</link>.",
  "HomeHero.title": "Tudo o que seu app precisa antes do primeiro recurso",
  "HomeHero.lead":
    "O Seed é o starter kit de SaaS gratuito que já roda produtos reais. Cadastro, pagamentos, grupos e painel de administração já funcionam, então você só constrói a parte que torna o produto seu.",
  "HomeHero.founders":
    "Não é desenvolvedor? Eu crio produtos com o Seed para fundadores. <link>Veja o que você recebe e quanto custa</link>.",
  "HomeHero.stack": "Licença MIT · Deno, Node ou Bun · um servidor com Docker Compose",
  "HomeHero.github": "Ver no GitHub",
  "HomeHero.demoTitle": "Seed em um minuto, do git clone ao painel de administração",
  "HomeHero.demoCaption":
    "Demo de 1 minuto com legendas e música: clonar, rodar, escrever uma nota, abrir o painel de administração.",
  "HomeHero.aiPrompt":
    "Crie meu novo produto “Acme” a partir de https://github.com/spy4x/seed e rode localmente",
  "HomeFeatures.eyebrow": "O que vem pronto",
  "HomeFeatures.title": "O que já funciona",
  "HomeFeatures.lead":
    "Cada parte abaixo já funciona e é testada no CI. Login com Google e GitHub e cobrança pelo Stripe precisam das suas próprias chaves, por isso ficam desligados na demo.",
  "HomeFeatures.signInTitle": "Cadastro e login",
  "HomeFeatures.signInLink": "Como funciona o login",
  "HomeFeatures.signInAlt":
    "A página de segurança de um perfil: a senha, um botão Adicionar chave de acesso, a verificação em duas etapas ativada e o começo da lista de dispositivos conectados.",
  "HomeFeatures.signInText":
    "As pessoas entram com e-mail, Google, GitHub ou uma chave de acesso. Podem configurar um app autenticador, salvar códigos de recuperação e sair de qualquer dispositivo.",
  "HomeFeatures.billingTitle": "Pagamentos",
  "HomeFeatures.billingLink": "Como funciona a cobrança",
  "HomeFeatures.billingText":
    "Cada grupo paga por membro pelo Stripe, com plano gratuito, período de teste e um prazo extra quando o cartão falha. O dono vê o novo preço antes de convidar alguém.",
  "HomeFeatures.realtimeTitle": "Ao vivo, mesmo offline",
  "HomeFeatures.realtimeLink": "Como funcionam o tempo real e o offline",
  "HomeFeatures.realtimeText":
    "Uma alteração aparece na hora em todas as telas abertas. O app pode ser instalado no celular ou no computador, abre sem internet e envia suas alterações quando a conexão volta.",
  "HomeFeatures.groupsTitle": "Grupos com funções",
  "HomeFeatures.groupsLink": "Como funcionam os grupos",
  "HomeFeatures.groupsText":
    "Toda conta começa com um grupo. Convide pessoas, dê a cada uma uma função, de leitor a dono, e restaure um grupo excluído em até 30 dias.",
  "HomeFeatures.adminTitle": "Painel de administração",
  "HomeFeatures.adminLink": "Conheça o painel de administração",
  "HomeFeatures.adminText":
    "Encontre qualquer pessoa, veja o que aconteceu na conta dela, reembolse um pagamento ou bloqueie a pessoa. Ações arriscadas pedem confirmação antes, e toda ação fica registrada.",
  "HomeFeatures.websiteTitle": "Site público",
  "HomeFeatures.websiteLink": "O que vem no site",
  "HomeFeatures.websiteText":
    "Este site é o exemplo: página inicial, preços, páginas legais, um blog com comentários que você aprova antes de aparecerem e uma newsletter, em nove idiomas.",
  "HomeFeatures.all": "Todos os recursos, com capturas de tela e status",
  "HomeServer.text":
    "O Docker Compose sobe a API, o worker, o app web, o Postgres, o Valkey e o Traefik com certificados automáticos. Métricas e logs vão para o VictoriaMetrics e o VictoriaLogs, com o Grafana por cima, e um contêiner de backup salva uma cópia criptografada do banco todo dia. Nada é cobrado por requisição, então um pico de acessos não custa nada a mais.",
  "HomeServer.skip":
    "Se você quer funções serverless ou a Vercel, o Seed não é para você: ele foi feito para um servidor que você controla.",
  "HomeQuickStart.agent": "Ou peça ao seu agente de IA: <prompt></prompt>.",
  "HomeQuickStart.terminal": "Terminal",
  "HomeQuickStart.guide": "Leia o guia passo a passo",
  "HomeStatus.eyebrow": "Status sem rodeios",
  "HomeStatus.title": "Como está hoje",
  "HomeStatus.lead":
    "Eu construo o Seed sozinho e rodo dois produtos meus nele. Aqui está o que já funciona, tudo testado no CI, e o que ainda não existe.",
  "HomeStatus.works": "Já funciona",
  "HomeStatus.notBuilt": "Ainda não existe",
  "HomeStatus.follow": "Acompanhe no GitHub",
  "HomeWho.eyebrow": "Quem faz o Seed",
  "HomeWho.title": "Feito por um engenheiro, para trabalho real com clientes",
  "HomeWho.text":
    "Sou Anton Shubin, engenheiro full-stack sênior e tech lead, freelancer desde 2013 pela minha empresa, a NeatSoft, em Singapura. O Seed é a base que eu vivia reconstruindo para clientes, agora num só lugar. Rodo meus próprios produtos nele, então, quando algo quebra, eu conserto.",
  "HomeWho.build": "Me contrate para criar seu produto",
  "HomeWho.about": "Sobre mim",
  "HomeWho.upwork": "Perfil no Upwork",
  "HomeWho.issues": "Issues no GitHub",
  "HomeFaq.eyebrow": "Perguntas",
  "HomeFaq.title": "Antes de começar",
  "Hire.weeks": {
    "one": "{count} semana",
    "many": "{count} semanas",
    "other": "{count} semanas",
  },
  "Hire.seedFree": "O Seed continua gratuito e com licença MIT, você me contratando ou não.",
  "BuiltOnSeed.eyebrow": "Feito com o Seed",
  "BuiltOnSeed.title": "Dois produtos meus são feitos com ele",
  "BuiltOnSeed.pursekin":
    "Um app de controle financeiro para uma pessoa ou uma família, com qualquer mistura de moedas. A demo abre sem conta, e qualquer pessoa pode se cadastrar.",
  "BuiltOnSeed.pursekinDemo": "Abrir a demo do Pursekin",
  "BuiltOnSeed.issuemill":
    "Ele coloca meus agentes de IA para programar em issues do GitHub, com uma revisão antes de cada mudança entrar. Uso todo dia, e ele ainda não aceita novos usuários.",
  "BuiltOnSeed.issuemillLink": "Sobre o Issuemill",
  "BuiltOnSeed.status": "O que já funciona e o que ainda não foi construído",
  "BuiltOnSeed.all": "Todos os produtos feitos com o Seed",
  "BuiltWith.title": "Feito com o Seed: produtos que rodam nele",
  "BuiltWith.description":
    "O Pursekin e o Issuemill, dois produtos meus, são feitos com o Seed, o starter kit de SaaS gratuito. Veja o que o Seed deu a cada um e o que eles somaram.",
  "BuiltWith.crumb": "Feito com o Seed",
  "BuiltWith.heading": "Produtos feitos com o Seed",
  "BuiltWith.lead":
    "Os dois produtos daqui são meus. Eu os construo com o Seed, então cada lacuna que encontro é corrigida primeiro no Seed. Veja o que cada um pegou dele e o que acrescentou.",
  "BuiltWith.gave": "O que o Seed deu",
  "BuiltWith.added": "O que ele acrescentou",
  "BuiltWith.visit": "Visitar <name>{site}</name>",
  "BuiltWith.demo": "Abrir a demo",
  "BuiltWith.code": "Código no GitHub",
  "BuiltWith.end": "Quer criar o seu? <link>Comece um produto com o Seed</link>",
  "BuiltWith.pursekin":
    "Um app de controle financeiro para uma pessoa ou uma família, com qualquer mistura de moedas.",
  "BuiltWith.pursekinStatus":
    "A demo abre sem conta. Qualquer pessoa pode se cadastrar na versão paga na nuvem.",
  "BuiltWith.pursekinGave":
    "Login, famílias como grupos com papéis, sincronização ao vivo em todos os aparelhos, o app offline, nove idiomas, o painel de administração e o deploy em um só servidor.",
  "BuiltWith.pursekinAdded":
    "Contas em qualquer moeda com um total único, orçamentos, transferências, pagamentos recorrentes, exportação para planilha e um bot no Telegram.",
  "BuiltWith.pursekinAlt":
    "Visão geral do Pursekin de uma família de exemplo nos últimos 30 dias: € 3.800,00 de receitas, € 1.534,20 de gastos e € 2.265,80 guardados.",
  "BuiltWith.issuemill":
    "Ele coloca meus agentes de IA para programar em issues do GitHub, com uma revisão antes de cada mudança entrar.",
  "BuiltWith.issuemillStatus":
    "Uso todo dia. Ele ainda não aceita novos usuários, e o código é privado.",
  "BuiltWith.issuemillGave":
    "Login, o painel de administração, o site em nove idiomas e o deploy em um só servidor.",
  "BuiltWith.issuemillAdded":
    "Pegar issues, rodar os agentes, a revisão antes de cada merge e um painel com cada execução.",
  "TwoPaths.title": "Duas formas de começar",
  "TwoPaths.selfTitle": "Faça você mesmo",
  "TwoPaths.selfText": "Gratuito sob a licença MIT, com todos os recursos.",
  "TwoPaths.tests": {
    "one": "{count} arquivo de teste, rodando no CI",
    "many": "{count} arquivos de teste, todos rodando no CI",
    "other": "{count} arquivos de teste, todos rodando no CI",
  },
  "TwoPaths.hireTitle": "Eu crio para você",
  "TwoPaths.hirePrice":
    "Seu produto no Seed, a partir de {price}. Uma primeira versão a partir de {weeks}.",
  "TwoPaths.hireOwned": "Código, contas e servidores no seu nome desde o primeiro dia",
  "TwoPaths.hireRefund": "Reembolso nos primeiros cinco dias se não estiver dando certo",
  "TwoPaths.hireFixes": "Correção de bugs grátis por 30 dias",
  "TwoPaths.hireAction": "Veja o que você recebe",
  "FeatureTierSettled.eyebrow": "Já resolvido para você",
  "FeatureTierSettled.title": "Um starter kit de SaaS com grupos e cobrança já integrados",
  "FeatureTierSettled.lead":
    "Contas, grupos e dinheiro: as partes de que todo produto precisa antes do primeiro recurso, e as mais fáceis de errar.",
  "FeatureTierSettled.status":
    "Testado no CI. Login com Google e GitHub e o Stripe precisam das suas próprias chaves, por isso ficam desligados na demo.",
  "FeatureTierReady.eyebrow": "Pronto quando você precisar",
  "FeatureTierReady.title": "Tempo real, offline e tarefas em segundo plano",
  "FeatureTierReady.lead":
    "As partes que a maioria dos starters deixa de fora, porque são difíceis: atualizações ao vivo, um app que funciona sem internet e trabalho que não pode se perder.",
  "FeatureTierReady.status":
    "A edição offline cobre notas e etiquetas; todas as outras listas abrem offline com o que mostraram por último.",
  "FeatureTierRuntime.eyebrow": "Runtime",
  "FeatureTierRuntime.nav": "Runtimes",
  "FeatureTierRuntime.title": "Roda no Deno, no Node e no Bun",
  "FeatureTierRuntime.lead":
    "A API, o worker e o site rodam sem nenhuma mudança no Deno, no Node e no Bun, e o CI os inicia nos três runtimes a cada alteração. Uma única linha no arquivo env, APP_RUNTIME, escolhe o runtime. O código é feito com padrões da web (fetch, Request, Web Crypto, WebSocket, módulos ES); as tarefas e os testes do próprio Seed rodam no Deno, que o npm ou o Bun instala para você. Em outubro de 2026, a equipe do Deno <announced>anunciou</announced> mais um ano de suporte, com versões mensais de correções e de segurança, e depois deixará de desenvolvê-lo; o Deno continua de código aberto.",
  "FeatureTierRuntime.pick": "Como escolher o runtime",
  "FeatureTierOperations.eyebrow": "Operação",
  "FeatureTierOperations.title": "Rode, acompanhe e dê suporte a quem usa",
  "FeatureTierOperations.lead":
    "Um servidor que você aluga, as ferramentas para ver o que ele faz e um painel em que seus operadores ajudam quem usa o seu produto.",
  "FeatureTierOperations.status":
    "Todos os módulos abaixo já estão no ar. O que ainda não existe aparece listado embaixo de cada um.",
  "FeatureVisuals.deployCaption":
    "Resumido: a saída do rsync e do Compose entre os passos foi omitida.",
  "FeatureVisuals.services": "Serviços no servidor",
  "FeatureVisuals.serviceFiles": "Armazenamento de arquivos Garage",
  "FeatureVisuals.serviceBackups": "Backups com restic",
  "Loops.realtimeName": "Sincronização em tempo real",
  "Loops.realtimeTitle":
    "Uma nota salva na janela da esquerda aparece na da direita em menos de um segundo, sem recarregar.",
  "Loops.realtimeCaption": "Duas janelas, uma conta. Salve em uma, e a outra se atualiza sozinha.",
  "Loops.offlineName": "Edição offline",
  "Loops.offlineTitle":
    "O app fica offline, uma nota é editada e, ao reconectar, o seletor de conflitos pergunta qual versão manter.",
  "Loops.offlineCaption":
    "As edições offline esperam numa caixa de saída. Se alguém mudou a mesma nota, você escolhe qual versão manter.",
  "Loops.shortcutsName": "Atalhos de teclado",
  "Loops.shortcutsTitle":
    "Ctrl+K abre a paleta de comandos. Uma busca com erro de digitação, uma em cirílico e uma no layout de teclado errado encontram a mesma ação, que então é executada.",
  "Loops.shortcutsCaption":
    "Pressione Ctrl+K (⌘K no Mac). A busca perdoa erros de digitação, cirílico e o layout de teclado errado.",
  "Loops.speedName": "Telas na hora",
  "Loops.speedTitle":
    "Os mesmos cliques em duas janelas. À esquerda, um app comum mostra um “carregando” antes de abrir cada nota; à direita, o Seed abre cada nota na hora.",
  "Loops.speedCaption":
    "Os mesmos cliques nas duas janelas. O app comum espera o servidor toda vez; o Seed abre as notas a partir da cópia no dispositivo.",
  "Loops.speedUsualLabel": "Um app comum",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog

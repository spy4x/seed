import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "Contas e login",
  "FeatureSignIn.title": "Login resolvido",
  "FeatureSignIn.lead":
    "As pessoas criam conta com e-mail e senha e confirmam o e-mail com um código. Podem redefinir uma senha esquecida, continuar com Google ou GitHub, entrar com uma chave de acesso ou receber por e-mail um código de login que também cria a conta. Ou experimentam o app primeiro numa conta de visitante e adicionam uma forma de entrar depois. Um app autenticador ativa a verificação em duas etapas (2FA) com códigos de recuperação de uso único. Cada pessoa vê todos os dispositivos em que está conectada e pode desconectar os outros. Mudar uma forma de entrar exige confirmação e gera um e-mail de aviso.",
  "FeatureSignIn.fact1":
    "Senhas com hash PBKDF2-SHA-256 via Web Crypto, 600.000 iterações por padrão",
  "FeatureSignIn.fact2":
    "Cookies de sessão assinados e um histórico de auditoria de cada evento de login",
  "FeatureSignIn.fact3": "Tokens de API pessoais, guardados só como hashes com chave",
  "FeatureSignIn.mcp":
    "Um endpoint MCP, <code>/api/v1/mcp</code>: a pessoa aprova o Claude ou o Gemini para um grupo e pode revogar o acesso quando quiser. <guide>Como configurar</guide>",
  "FeatureSignIn.fact4":
    "Chaves de acesso: só a chave pública é guardada, e cada desafio de login vale uma vez",
  "FeatureSignIn.fact5":
    "Códigos de login por e-mail: um código de 8 caracteres serve para entrar ou criar a conta, vale uma vez, por 10 minutos, só no navegador que o pediu, e é guardado só como hash",
  "FeatureSignIn.fact6":
    "Contas de visitante (login anônimo): a pessoa começa com um clique, sem forma de entrar, e depois adiciona e-mail e senha, Google, GitHub ou uma chave de acesso à mesma conta",
  "FeatureSignIn.fact7":
    "Senhas erradas contadas por nome de login em todos os endereços de rede, seguidas de um bloqueio curto",
  "FeatureSignIn.code": "Ler o código de login",
  "FeatureTeams.nav": "Grupos e funções",
  "FeatureTeams.title": "Grupos com funções, desde o primeiro minuto",
  "FeatureTeams.lead":
    "Toda conta ganha um grupo pessoal ao se cadastrar. As pessoas criam grupos compartilhados, convidam outras, dão funções de leitor a dono e passam a posse adiante num passo só. Um grupo excluído pode ser restaurado em até 30 dias, e cada grupo mantém um registro de atividades.",
  "FeatureTeams.fact1":
    "O grupo é a única fronteira de isolamento: dados pessoais e compartilhados passam pela mesma verificação",
  "FeatureTeams.fact2": "O app, o código e este site usam o mesmo nome: grupo",
  "FeatureTeams.fact3":
    "Nenhum segundo modelo de permissões para manter em sincronia com o primeiro",
  "FeatureTeams.fact4":
    "Convites, mudanças de função e transferência de dono, cada um com seus próprios testes",
  "FeatureTeams.code": "Ler o domínio de grupos",
  "FeatureOverview.nav": "Visão geral do grupo",
  "FeatureOverview.title": "Uma visão geral para cada grupo",
  "FeatureOverview.lead":
    "Os principais números e um gráfico para qualquer período. Cada pessoa pode esconder e reordenar os widgets, e o layout dela a acompanha nos outros dispositivos.",
  "FeatureOverview.fact1":
    "Cada número comparado com o período anterior, sem veredito em vermelho ou verde",
  "FeatureOverview.fact2": "Só contagens: nenhum texto de nota e nenhum ranking de pessoas",
  "FeatureOverview.fact3": "Cada widget carrega, falha e tenta de novo por conta própria",
  "FeatureOverview.fact4":
    "Um novo agregado traz seus próprios widgets, e o painel de administração também os mostra",
  "FeatureOverview.code": "Ler o código dos widgets",
  "FeatureBilling.nav": "Cobrança por membro",
  "FeatureBilling.title": "Cobrança por membro, pelo Stripe",
  "FeatureBilling.lead":
    "As pessoas veem uma tabela de preços, um plano gratuito com limites e 14 dias de teste do plano pago. O dono vê quanto custa mais um membro antes de convidá-lo e, quando um cartão falha, recebe um aviso claro, com data.",
  "FeatureBilling.fact1":
    "Stripe Checkout e portal do cliente; o webhook é a única fonte de verdade do plano",
  "FeatureBilling.fact2": "Quantidades que acompanham o número de membros",
  "FeatureBilling.fact3": "Um prazo de tolerância após um pagamento recusado, 7 dias por padrão",
  "FeatureBilling.fact4": "Limites do plano verificados no servidor, não só no app",
  "FeatureBilling.fact5": "Compras avulsas, como um pacote de créditos, pelo mesmo Stripe Checkout",
  "FeatureBilling.fact6":
    "Stripe Managed Payments, opcional: o Stripe vende como merchant of record e declara os impostos, depois de aprovar a conta",
  "FeatureBilling.referral":
    "Uma recompensa por indicação: compartilhe seu link e os dois grupos ganham um mês grátis quando o amigo pagar",
  "FeatureBilling.notYet1": "Outros provedores de pagamento além do Stripe",
  "FeatureBilling.code": "Ler o guia de cobrança",
  "FeaturePrivacy.nav": "Privacidade",
  "FeaturePrivacy.title": "Contas que as pessoas podem deixar",
  "FeaturePrivacy.lead":
    "As pessoas baixam uma cópia dos próprios dados e excluem a conta pelo perfil, com 7 dias para mudar de ideia. Notificações lidas são excluídas depois de 90 dias.",
  "FeaturePrivacy.fact1":
    "Baixar meus dados: um ZIP com arquivos JSON e CSV, preparado em segundo plano e guardado por 7 dias",
  "FeaturePrivacy.fact2": "A exclusão espera 7 dias; entrar de novo cancela",
  "FeaturePrivacy.fact3":
    "Limpeza noturna de notificações lidas, convites vencidos ou já usados e eventos de auditoria antigos",
  "FeaturePrivacy.code": "Ler o código de exclusão de conta",
  "FeatureExport.nav": "Exportar e importar",
  "FeatureExport.title": "Seus dados vão com você",
  "FeatureExport.lead":
    "Exporte qualquer grupo para um arquivo JSON aberto e importe depois como um grupo novo, ou baixe em planilhas. O grupo original nunca é sobrescrito.",
  "FeatureExport.fact1": "O dono exporta; quem pode criar um grupo pode importar",
  "FeatureExport.fact2":
    "O arquivo inteiro é verificado antes de qualquer gravação e depois importado de uma vez",
  "FeatureExport.fact3":
    "Cada nota e etiqueta ganha um id novo, então uma importação nunca colide com o que já existe",
  "FeatureExport.fact4": "Cada agregado registra a própria parte do arquivo",
  "FeatureExport.fact5":
    "As notas também chegam de um CSV: associe as colunas, veja cada linha recusada, salve tudo em um lote e desfaça em um passo",
  "FeatureExport.code": "Ler o código de exportação",
  "FeatureLanguages.nav": "Idiomas",
  "FeatureLanguages.title": "Nove idiomas desde o início",
  "FeatureLanguages.lead":
    "O app, o painel de administração e este site falam {languages}. Cada pessoa escolhe o idioma no app, e ele fica salvo na conta. Cada página deste site tem um endereço próprio em cada idioma.",
  "FeatureLanguages.fact1":
    "Um catálogo em TypeScript por idioma, verificado por um teste que aponta cada mensagem faltando ou desatualizada",
  "FeatureLanguages.fact2":
    "Plurais, números e datas pelo próprio Intl da plataforma, sem biblioteca de i18n",
  "FeatureLanguages.fact3":
    "Links hreflang em todas as páginas do site e um sitemap que lista cada idioma",
  "FeatureLanguages.fact4": "As páginas em árabe são lidas da direita para a esquerda",
  "FeatureLanguages.fact5": "Os e-mails chegam no idioma de quem os lê",
  "FeatureLanguages.code": "Ler o guia de tradução",
  "FeatureRealtime.nav": "Tempo real",
  "FeatureRealtime.title": "Alterações aparecem sem recarregar",
  "FeatureRealtime.lead":
    "A alteração de um membro aparece em todas as abas abertas do grupo, e um notebook que acorda da suspensão recupera o que perdeu.",
  "FeatureRealtime.fact1": "Um WebSocket padrão, com um número de sequência em cada alteração",
  "FeatureRealtime.fact2": "Uma aba que acorda da suspensão reconecta e busca o que perdeu",
  "FeatureRealtime.fact3":
    "O tempo real pode ser desligado: aí o app consulta o servidor de tempos em tempos e funciona igual",
  "FeatureRealtime.code": "Ler o design do tempo real",
  "FeatureFast.nav": "Rápido de fábrica",
  "FeatureFast.title": "As telas abrem do dispositivo e depois se atualizam",
  "FeatureFast.lead":
    "Toda lista que o app já mostrou, exceto as notas e os grupos excluídos, fica guardada no dispositivo. A tela mostra essa cópia na hora e troca pela resposta do servidor quando ela chega, então navegar pelo app aberto não espera uma ida e volta ao servidor. Ao abrir, o app primeiro confere o login com o servidor, a primeira visita baixa os dados, e algumas telas sempre consultam o servidor.",
  "FeatureFast.fact1":
    "A cópia do dispositivo aparece primeiro, e a resposta do servidor a substitui (cachedRead sobre IndexedDB)",
  "FeatureFast.fact2":
    "A busca e os filtros da lista de notas percorrem a lista no dispositivo, sem uma requisição por tecla",
  "FeatureFast.fact3":
    "Ainda esperam o servidor: a conferência do login ao abrir o app, as notas e os grupos excluídos e todo salvamento, como trocar de plano ou enviar um convite",
  "FeatureFast.fact4":
    "Sem internet, uma alteração em nota ou etiqueta espera numa fila até a conexão voltar",
  "FeatureFast.code": "Ler como funciona a cópia no dispositivo",
  "FeatureOffline.nav": "App offline",
  "FeatureOffline.title": "Um app que abre sem internet",
  "FeatureOffline.lead":
    "O app se instala como um nativo, abre sem internet e envia as alterações da fila quando a conexão volta. Uma alteração desatualizada aparece como um conflito para você resolver, nunca como uma sobrescrita silenciosa.",
  "FeatureOffline.fact1":
    "Uma cópia de cada lista no IndexedDB e uma fila de gravações com chaves de idempotência",
  "FeatureOffline.fact2": "“Manter a minha versão” ou “Usar a do servidor” em cada conflito",
  "FeatureOffline.fact3":
    "Desligue com uma configuração, ou remova: apague uma pasta e siga um checklist escrito",
  "FeatureOffline.code": "Ler o guia offline",
  "FeatureShortcuts.nav": "Atalhos de teclado",
  "FeatureShortcuts.title": "Atalhos de teclado no app e no painel de administração",
  "FeatureShortcuts.lead":
    "Aperte ? para ver todos os atalhos. N cria uma nota de qualquer página sem sair dela, e G seguido de uma letra abre uma seção. Os atalhos não atrapalham enquanto você digita num campo.",
  "FeatureShortcuts.fact1": "Ctrl K (⌘K no Mac) ou / abre a busca",
  "FeatureShortcuts.fact2":
    "Uma lista por app define as teclas e preenche a janela do ?, então ela nunca mostra uma tecla que não faz nada",
  "FeatureShortcuts.fact3":
    "Os atalhos de uma tecla podem ser desligados em cada dispositivo; Ctrl K e Esc continuam funcionando",
  "FeatureShortcuts.fact4": "No painel de administração, G seguido de uma letra abre cada módulo",
  "FeatureShortcuts.code": "Ler o código dos atalhos",
  "FeaturePush.nav": "Notificações",
  "FeaturePush.title":
    "Notificações no app, no celular, no desktop e no Telegram, mais um resumo semanal",
  "FeaturePush.lead":
    "As pessoas recebem uma notificação quando são convidadas, ganham uma nova função ou recebem um grupo: no app, por push no celular ou no desktop, e no Telegram depois de conectá-lo.",
  "FeaturePush.fact1":
    "Push na web com suas próprias chaves, geradas por uma tarefa: deno task vapid-key:create",
  "FeaturePush.fact2": "Um contador de não lidas no app, e “Marcar todas como lidas”",
  "FeaturePush.fact3": "A inscrição de push de cada dispositivo listada no perfil",
  "FeaturePush.fact4":
    "Um bot do Telegram, desligado até você definir o token: conectado com um código de uso único, e os comandos do seu produto adicionados num só arquivo",
  "FeaturePush.fact5":
    "Um resumo semanal por e-mail do que mudou nos seus grupos, desligado até alguém ativar: a pessoa escolhe o dia, a hora e o fuso horário no perfil",
  "FeaturePush.code": "Ler o serviço de push na web",
  "FeatureWorker.nav": "Tarefas em segundo plano",
  "FeatureWorker.title": "Trabalho que sobrevive a uma queda",
  "FeatureWorker.lead":
    "E-mails e notificações saem mesmo se o servidor reiniciar no meio do caminho, porque o trabalho é salvo antes de ser feito. Suas próprias tarefas rodam agora, mais tarde ou num horário programado.",
  "FeatureWorker.fact1":
    "Cada comando grava seu evento na mesma transação do banco que a alteração",
  "FeatureWorker.fact2":
    "Um worker esvazia essa outbox e envia e-mails, push e atualizações ao vivo",
  "FeatureWorker.fact3":
    "Uma tarefa é uma única definição: um nome, um handler e, se ela se repete, o horário",
  "FeatureWorker.fact4":
    "Uma tentativa que falha é repetida com esperas cada vez maiores; os operadores veem cada execução no painel de administração",
  "FeatureWorker.code": "Ler docs/jobs.md",
  "FeatureCatalog.nav": "Catálogo",
  "FeatureCatalog.title": "Um catálogo para loja, cardápio ou aluguel",
  "FeatureCatalog.lead":
    "Seus operadores cadastram itens com fotos, cores e tamanhos no painel de administração, e o site mostra tudo em páginas que os buscadores entendem, com o que está esgotado marcado.",
  "FeatureCatalog.fact1":
    "Desligado até você definir CATALOG=true; a moeda e os idiomas são mais duas configurações",
  "FeatureCatalog.fact2":
    "Preços na menor unidade, textos em cada idioma que você mantém, esgotado por cor e tamanho",
  "FeatureCatalog.fact3":
    "O worker converte as fotos para AVIF e WebP, e cada mudança no painel de administração fica no registro de auditoria",
  "FeatureCatalog.fact4":
    "Um link de rastreamento para cada lugar onde você compartilha um item, contado no Umami: <guide>leia o guia do catálogo</guide>",
  "FeatureCatalog.code": "Ler o código do catálogo",
  "FeatureYourFeature.nav": "Seus próprios recursos",
  "FeatureYourFeature.title": "Crie um recurso copiando outro",
  "FeatureYourFeature.lead":
    "Notas é um recurso completo em todas as camadas: banco de dados, API, tela, offline e testes. Um recurso novo é uma cópia dele, arquivo por arquivo, seguindo uma lista que nomeia cada arquivo na ordem.",
  "FeatureYourFeature.fact1":
    "Um só formato para todos os recursos, então o código continua fácil de achar",
  "FeatureYourFeature.fact2": "Cada camada tem seus próprios testes para copiar junto",
  "FeatureYourFeature.fact3": "Todo id é um UUID ordenado no tempo (versão 7)",
  "FeatureYourFeature.code": "Ler docs/aggregates.md",
  "FeatureAdmin.nav": "Painel de administração",
  "FeatureAdmin.title": "Um painel de administração para seus operadores",
  "FeatureAdmin.lead":
    "Seus operadores encontram uma pessoa pelo nome ou pelo e-mail e veem suas formas de entrar, sessões, grupos e histórico. No mesmo lugar, gerenciam grupos, reembolsam um pagamento, cuidam dos inscritos na newsletter, veem todas as tarefas em segundo plano, rodam de novo uma que falhou e conferem a saúde do sistema.",
  "FeatureAdmin.watch": "Assista em {seconds} segundos",
  "FeatureAdmin.fact1": "Um app separado, num host próprio, com seu próprio cookie de sessão",
  "FeatureAdmin.fact2": {
    "one": "{count} módulo, do painel aos tokens de API",
    "many": "{count} módulos, do painel aos tokens de API",
    "other": "{count} módulos, do painel aos tokens de API",
  },
  "FeatureAdmin.fact3":
    "Ações arriscadas pedem confirmação, e toda ação fica registrada no registro de auditoria",
  "FeatureAdmin.fact4":
    "Feedback no app: as pessoas apertam F e você responde por e-mail direto do painel",
  "FeatureAdmin.fact5":
    "O suporte pode abrir o app como a pessoa vê, em modo somente leitura, e nada muda na conta dela",
  "FeatureAdmin.code": "Ler o código do painel",
  "FeatureDeploy.nav": "Deploy e monitoramento",
  "FeatureDeploy.title": "Um servidor, um comando",
  "FeatureDeploy.lead":
    "O Seed roda em qualquer servidor Linux que você alugar, com Docker Compose tanto no desenvolvimento quanto em produção. Vários produtos podem dividir o mesmo servidor.",
  "FeatureDeploy.fact1": "Traefik na frente, com certificados automáticos",
  "FeatureDeploy.fact2": "Postgres e Valkey ao lado dos apps",
  "FeatureDeploy.fact3":
    "Garage, um armazenamento de arquivos compatível com S3, para imagens e PDFs nas notas e para fotos de perfil. Os uploads passam por links assinados e são verificados pelo conteúdo. Fotos, inclusive HEIC, viram versões leves em AVIF e WebP, sem localização e outros metadados",
  "FeatureDeploy.fact4": "VictoriaMetrics, VictoriaLogs e Grafana, com alertas",
  "FeatureDeploy.fact5":
    "Um backup diário e criptografado do banco com restic, que você ativa se quiser, e um passo a passo de restauração",
  "FeatureDeploy.fact6":
    "Imagens de release publicadas pelo CI quando você envia uma tag de versão",
  "FeatureDeploy.code": "Ler os arquivos do Compose",
  "FeatureWebsite.nav": "Site público",
  "FeatureWebsite.title": "Um site público para você adaptar",
  "FeatureWebsite.lead":
    "Este site: rápido, renderizado no servidor e usável com o JavaScript desligado, com preços, páginas legais, blog e newsletter.",
  "FeatureWebsite.fact1":
    "Preact no servidor, compilado com Vite; toda ação é um link ou formulário de verdade",
  "FeatureWebsite.fact2":
    "Uma tabela de planos lida do catálogo de planos do app, pronta para a sua página de preços",
  "FeatureWebsite.fact3":
    "Uma newsletter com confirmação por e-mail, cancelamento com um clique e e-mails no idioma de quem lê",
  "FeatureWebsite.fact4":
    "Um blog escrito no painel de administração, com posts em cada idioma e suas traduções, tópicos, figuras interativas que o leitor pode testar, comentários que um operador aprova antes de aparecerem abaixo dos posts, feed RSS, dados estruturados de artigo, links antigos que redirecionam quando a URL de um post muda, capas nas listas, imagens enviadas pelo editor, uma cópia opcional no Dev.to que aponta o post como original, publicação automática no Telegram, Mastodon, Bluesky, Hashnode e LinkedIn e um aviso ao IndexNow, desligado até você definir a chave, para que o Bing e outros buscadores saibam na hora de um post novo ou alterado",
  "FeatureWebsite.fact5":
    "Links de contato definidos no painel de administração, exibidos no rodapé e nos dados estruturados",
  "FeatureWebsite.fact6":
    "Um catálogo opcional para uma loja, editado no painel de administração: itens com fotos, cores, tamanhos, tabela de medidas e tamanhos esgotados, em todos os idiomas em que você vende, com um link curto de rastreamento por item e por lugar onde você o compartilha",
  "FeatureWebsite.fact7": "sitemap.xml, robots.txt, links canônicos e imagens Open Graph",
  "FeatureWebsite.fact8":
    "Análise de acessos opcional e sem cookies no seu próprio Umami, com um evento em cada chamada para ação, e uma página de estatísticas no painel de administração: visitas e cliques em pedidos por origem e por item, além das etapas no app, do cadastro ao plano pago",
  "FeatureWebsite.code": "Ler o código do site",
  "FeatureQuality.nav": "Testes",
  "FeatureQuality.title": "Testado onde importa",
  "FeatureQuality.lead": {
    "one":
      "{count} suíte de testes no navegador para o app, além de testes unitários e de tela, todos rodando no CI. Toda alteração passa por um pull request e uma revisão antes do merge.",
    "many":
      "{count} de suítes de testes no navegador para o app, além de testes unitários e de tela, todos rodando no CI. Toda alteração passa por um pull request e uma revisão antes do merge.",
    "other":
      "{count} suítes de testes no navegador para o app, além de testes unitários e de tela, todos rodando no CI. Toda alteração passa por um pull request e uma revisão antes do merge.",
  },
  "FeatureQuality.leadUncounted":
    "Suítes de testes no navegador para o app, além de testes unitários e de tela, todos rodando no CI. Toda alteração passa por um pull request e uma revisão antes do merge.",
  "FeatureQuality.fact1": "Testes no navegador com Playwright, contra a API e o banco de verdade",
  "FeatureQuality.fact2": "Testes unitários e de tela ao lado do código que testam",
  "FeatureQuality.fact3": "Testes de integração contra o Postgres",
  "FeatureQuality.code": "Ler os testes de navegador",
  "FeaturesFaq.serverlessQuestion": "O Seed roda na Vercel ou em funções serverless?",
  "FeaturesFaq.serverlessAnswer":
    "Não. O Seed roda como contêineres de longa duração com Docker Compose num servidor Linux que você aluga, porque a API mantém conexões WebSocket abertas e um worker esvazia uma fila.",
  "FeaturesFaq.runtimeQuestion": "O Seed roda no Node.js ou no Bun?",
  "FeaturesFaq.runtimeAnswer":
    "Sim. A API, o worker em segundo plano e o site rodam no Deno, no Node ou no Bun: uma única configuração no arquivo env, APP_RUNTIME, escolhe o runtime. As tarefas e os testes do próprio Seed rodam no Deno, que o npm ou o Bun instala para você, então não é preciso instalar o Deno à parte.",
  "FeaturesFaq.databaseQuestion": "O Seed funciona com outro banco além do Postgres?",
  "FeaturesFaq.databaseAnswer":
    "Não. O Seed foi feito sobre o Postgres: as migrações, as consultas e os testes de integração contam com ele.",
  "FeaturesFaq.nativeQuestion": "O Seed pode virar um app para celular ou desktop?",
  "FeaturesFaq.nativeAnswer":
    "Sim, no celular. O Seed vem com apps para Android e iOS que abrem o seu app web hospedado: você os compila a partir do repositório e os publica no Google Play e na App Store com o seu próprio nome. O app web também se instala pelo navegador em celulares e computadores e abre sem internet. Um app para desktop está nos planos.",
  "FeatureWebsite.fact9":
    "Todas as páginas em nove idiomas, cada uma com endereço próprio e links hreflang; as páginas legais ficam em inglês",
  "FeatureTeams.alt":
    "O registro de atividades de um grupo: quem adicionou cada nota ou etiqueta e quando, com um link para abrir cada nota.",
  "FeatureBilling.alt":
    "A aba Cobrança de um grupo de exemplo, com os preços de exemplo da demo: plano Pro com data de renovação, € 36,00 por mês, para 4 membros a € 9,00 cada, incluindo o dono, com botões para trocar o cartão, ver as faturas e cancelar o plano.",
  "FeaturePush.alt":
    "A página de notificações: três avisos não lidos sobre um novo dono de grupo, uma mudança de função e um convite, cada linha abrindo o assunto dela.",
  "FeatureBilling.catalog":
    "Os planos ficam num só arquivo de catálogo; <pricing>a tabela de planos abaixo</pricing> sai dele",
  "Features.title": "Recursos do Seed: login, grupos, cobrança, offline, admin",
  "Features.description":
    "O que vem no Seed: 2FA e login social, grupos com funções, cobrança por membro no Stripe, tempo real, app offline, painel de administração, monitoramento e backups.",
  "FeaturesHero.title": "Tudo o que vem no Seed, e o que ainda não vem",
  "FeaturesHero.lead":
    "O Seed é um starter kit de SaaS gratuito, com licença MIT, que traz login por e-mail, Google e GitHub, chaves de acesso, códigos de login por e-mail, contas de visitante, 2FA, grupos com funções, cobrança por membro no Stripe, atualizações em tempo real, um app offline, um painel de administração, monitoramento e backups diários criptografados opcionais. Cada seção abaixo leva ao código correspondente.",
  "FeaturesHero.note":
    "O Seed já pode ser usado e é construído à vista de todos. O que falta aparece marcado como “Ainda não existe” ao lado do recurso afetado, com um link para a issue quando houver uma aberta.",
  "Features.compare": "Como o Seed se compara",
  "FeaturesFaq.title": "O Seed faz isso?",
  "FeatureSection.issue": "issue #{number}",
  "FeatureSection.forDevelopers": "Para desenvolvedores",
} satisfies Catalog

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeaturePage.what": "O que você recebe",
  "FeaturePage.how": "Como funciona",
  "FeaturePage.limits": "Limites",
  "FeaturePage.questions": "Perguntas",
  "FeaturePage.updated": "Atualizado em <time>{date}</time>",
  "FeaturePage.sectionLink": "Link para esta seção",
  "FeaturePage.guide": "Ler o guia",
  "FeaturePage.code": "Ler o código: <path>{path}</path>",
  "FeaturePage.otherFeatures": "Outros recursos",
  "FeaturePage.readMore": "Saiba mais sobre {name}",
  "FeaturePage.all": "Todos os recursos",
  "FeaturePage.runtimeQuestion": "O Seed roda no Node ou no Bun?",
  "FeaturePage.runtimeAnswer":
    "Sim. A API, o worker em segundo plano e o site rodam no Deno, no Node ou no Bun, escolhidos por uma única configuração (APP_RUNTIME). As tarefas do próprio Seed rodam no Deno, que o npm ou o Bun instala para você. Veja a seção de runtimes na página de recursos.",
  "FeaturePageMissing.title": "Esta página de recurso não está aqui",
  "FeaturePageMissing.description":
    "Ela pode ter mudado de lugar. Todos os recursos que o Seed oferece estão na página de recursos.",
  "FeaturePageMissing.action": "Ver todos os recursos",
  "FeaturePageSignIn.name": "Login",
  "FeaturePageSignIn.title": "Login para seu SaaS sem serviço de autenticação",
  "FeaturePageSignIn.description":
    "Chaves de acesso, códigos por e-mail, Google, GitHub e 2FA, verificados pela sua API, sem serviço de autenticação nem taxa por usuário. Grátis, MIT.",
  "FeaturePageSignIn.h1":
    "Chaves de acesso (passkeys) e login para seu SaaS, sem serviço de autenticação",
  "FeaturePageSignIn.answer":
    "O Seed faz o login com chaves de acesso, códigos de login por e-mail, Google e GitHub, verificados pela própria API no seu servidor, sem serviço de autenticação de terceiros. Senhas, chaves de acesso e códigos de login funcionam assim que você faz o deploy, sem taxa por usuário; Google e GitHub precisam, cada um, de duas chaves no arquivo de ambiente.",
  "FeaturePageSignIn.summary":
    "Chaves de acesso, códigos de login por e-mail, Google, GitHub e 2FA, sem serviço de autenticação.",
  "FeaturePageSignIn.how1":
    "A API verifica cada login por conta própria e responde com um cookie de sessão assinado. Uma chave de acesso usa o WebAuthn do próprio navegador: o servidor guarda só a chave pública, e cada desafio de login vale uma vez. Um código de login por e-mail serve para entrar ou criar a conta, vale uma vez, por 10 minutos, só no navegador que o pediu, e é guardado só como hash.",
  "FeaturePageSignIn.how2":
    "Um app autenticador ativa a verificação em duas etapas com códigos de recuperação de uso único. O perfil lista todas as formas de entrar na conta e todos os dispositivos conectados, e mudar uma forma de entrar exige confirmação e envia um e-mail. Quem chega também pode começar numa conta de visitante e adicionar uma forma de entrar depois.",
  "FeaturePageSignIn.authServiceQuestion": "Preciso de um serviço de autenticação?",
  "FeaturePageSignIn.authServiceAnswer":
    "Não. A própria API do Seed verifica senhas, chaves de acesso, códigos de login e as respostas do Google e do GitHub, no seu servidor, então nada é cobrado por usuário.",
  "FeaturePageSignIn.passkeysQuestion": "O Seed tem suporte a chaves de acesso (passkeys)?",
  "FeaturePageSignIn.passkeysAnswer":
    "Sim. As pessoas adicionam uma chave de acesso no perfil e entram com ela; o servidor guarda só a chave pública, e cada desafio de login vale uma vez.",
  "FeaturePageSignIn.twoFactorQuestion": "O Seed tem autenticação de dois fatores (2FA)?",
  "FeaturePageSignIn.twoFactorAnswer":
    "Sim. Ao entrar, você precisa de um código de uso único do app autenticador, mesmo se entrar com Google ou GitHub. Se perder seu dispositivo, use um dos 10 códigos de recuperação que você salvou ao ativar a verificação em duas etapas. Cada código só funciona uma vez.",
  "FeaturePageSignIn.providersOffQuestion": "Posso deixar de fora o login com Google ou GitHub?",
  "FeaturePageSignIn.providersOffAnswer":
    "Sim. Cada um fica desligado até que as duas variáveis dele estejam definidas no arquivo de ambiente; então, sem elas, ele fica desligado.",
  "FeaturePageGroups.name": "Grupos e funções",
  "FeaturePageGroups.title": "Grupos e funções para seu SaaS, sem montar do zero",
  "FeaturePageGroups.description":
    "Grupos com funções de leitor a dono, convites, transferência de dono e registro de atividades, com uma verificação de isolamento para tudo. Grátis, MIT.",
  "FeaturePageGroups.h1": "Grupos e funções para seu SaaS, sem implementar multi-tenancy",
  "FeaturePageGroups.answer":
    "O Seed dá a cada conta um grupo pessoal no cadastro, e as pessoas criam grupos compartilhados, convidam outras e dão funções de leitor a dono. O grupo é a única fronteira de isolamento, então um recurso que você adiciona passa pela mesma verificação assim que copia o agregado de notas.",
  "FeaturePageGroups.summary":
    "Grupos com funções de leitor a dono, convites e registro de atividades.",
  "FeaturePageGroups.how1":
    "Cada linha de dados compartilhados pertence a um grupo, e a API verifica a função da pessoa nesse grupo antes de ler ou gravar. Um leitor lê, um editor também altera os dados do grupo, e um administrador e o dono também gerenciam membros e leem o registro de atividades.",
  "FeaturePageGroups.how2":
    "O dono passa a posse adiante num passo só, e um grupo excluído pode ser restaurado em até 30 dias. Só uma conta com o endereço de e-mail confirmado pode convidar.",
  "FeaturePageGroups.personalGroupQuestion": "Toda conta ganha um grupo?",
  "FeaturePageGroups.personalGroupAnswer":
    "Sim. Cada conta ganha um grupo pessoal no cadastro; um grupo pessoal e um compartilhado passam pela mesma verificação.",
  "FeaturePageGroups.viewerQuestion": "Um leitor pode alterar os dados de um grupo?",
  "FeaturePageGroups.viewerAnswer":
    "Não. Um leitor lê os dados do grupo; um editor, um administrador ou o dono podem alterá-los.",
  "FeaturePageGroups.restoreQuestion": "Dá para recuperar um grupo excluído?",
  "FeaturePageGroups.restoreAnswer":
    "Sim. O dono pode restaurá-lo em até 30 dias; depois disso, o processo em segundo plano o remove de vez.",
  "FeaturePageGroups.secondModelQuestion":
    "Preciso de um segundo sistema de permissões para meus próprios recursos?",
  "FeaturePageGroups.secondModelAnswer":
    "Não. Um novo agregado copia o agregado de notas e a verificação de grupo dele, então há um só modelo de permissões para manter.",
  "FeaturePageBilling.name": "Cobrança",
  "FeaturePageBilling.title": "Cobrança com Stripe para seu SaaS, sem lidar com webhooks",
  "FeaturePageBilling.description":
    "Cobrança por membro no Stripe com plano gratuito, 14 dias de teste, prazo de tolerância e limites no servidor, sincronizada por webhooks. Grátis, MIT.",
  "FeaturePageBilling.h1": "Cobrança por membro com Stripe para seu SaaS, sem escrever do zero",
  "FeaturePageBilling.answer":
    "O Seed cobra cada grupo por membro pelo Stripe Checkout e pelo portal do cliente, com um plano gratuito, 14 dias de teste e um prazo de tolerância após um pagamento recusado. Você adiciona três chaves do Stripe ao arquivo de ambiente e define o Stripe como provedor de cobrança.",
  "FeaturePageBilling.summary":
    "Cobrança por membro no Stripe com plano gratuito, período de teste e prazo de tolerância.",
  "FeaturePageBilling.how1":
    "O Stripe cuida do dinheiro e da assinatura. O app guarda só o que os webhooks do Stripe informam e nunca decide um plano sozinho; a quantidade acompanha o número de membros, e os limites do plano são verificados no servidor.",
  "FeaturePageBilling.how2":
    "Todo membro vê o plano na aba Cobrança do grupo, e só o dono vê os botões de checkout e do portal. Um pagamento recusado mantém o plano por 7 dias por padrão; depois, o grupo volta para o Gratuito.",
  "FeaturePageBilling.withoutStripeQuestion": "A cobrança funciona sem o Stripe?",
  "FeaturePageBilling.withoutStripeAnswer":
    "Não. Hoje o Stripe é o único provedor; sem ele, a cobrança fica desligada e todo grupo fica no Gratuito, sem limites.",
  "FeaturePageBilling.trialQuestion": "Tem período de teste grátis?",
  "FeaturePageBilling.trialAnswer": "Sim. O plano pago começa com 14 dias de teste.",
  "FeaturePageBilling.failedPaymentQuestion": "Um grupo mantém o plano quando o cartão é recusado?",
  "FeaturePageBilling.failedPaymentAnswer":
    "Sim. Ele mantém o plano durante um prazo de tolerância, 7 dias por padrão, e o dono vê um aviso com a data; depois, o grupo volta para o Gratuito.",
  "FeaturePageBilling.cutQuestion": "O Seed fica com uma parte dos pagamentos?",
  "FeaturePageBilling.cutAnswer":
    "Não. O Seed tem licença MIT; você paga só as taxas do próprio Stripe.",
  "FeaturePageRealtime.name": "Sincronização em tempo real",
  "FeaturePageRealtime.title": "Sincronização em tempo real para seu SaaS, sem serviço pago",
  "FeaturePageRealtime.description":
    "Uma alteração salva numa aba aparece em todas as outras abas abertas do grupo em até um segundo, por um WebSocket da sua própria API. Grátis, MIT.",
  "FeaturePageRealtime.h1":
    "Atualizações em tempo real para seu SaaS, sem um serviço de tempo real de terceiros",
  "FeaturePageRealtime.answer":
    "O Seed envia cada alteração salva para todas as abas abertas do grupo por um WebSocket da própria API, então uma nota salva numa janela aparece nas outras em até um segundo, sem recarregar. Roda no seu servidor, sem serviço de tempo real para pagar; um recurso que você adiciona ganha isso ao copiar o exemplo de notas.",
  "FeaturePageRealtime.summary":
    "Uma alteração salva numa aba aparece em todas as outras abas abertas, sem recarregar.",
  "FeaturePageRealtime.how1":
    "Cada gravação é confirmada com o próximo número de sequência do grupo, e a API a envia para o socket aberto de cada membro. Uma aba só aplica uma alteração quando o número dela vem logo depois do último que a aba tem; se faltar algum, ela pede ao servidor tudo o que veio depois do seu cursor, então uma mensagem perdida custa uma requisição a mais e nunca uma lista errada.",
  "FeaturePageRealtime.how2":
    "Um notebook que sai da suspensão reconecta e busca o que perdeu. Com o socket desligado, o app lê e grava por HTTP e verifica se há alterações a cada 30 segundos.",
  "FeaturePageRealtime.realtimeQuestion": "O Seed atualiza em tempo real?",
  "FeaturePageRealtime.realtimeAnswer":
    "Sim. Uma alteração salva aparece em todas as abas abertas do grupo em até um segundo, sem recarregar.",
  "FeaturePageRealtime.realtimeServiceQuestion":
    "Preciso do Pusher, do Ably ou de outro serviço de tempo real?",
  "FeaturePageRealtime.realtimeServiceAnswer":
    "Não. O WebSocket é servido pela própria API do Seed, no seu servidor.",
  "FeaturePageRealtime.realtimeSleepQuestion":
    "Uma aba se atualiza depois que o notebook sai da suspensão?",
  "FeaturePageRealtime.realtimeSleepAnswer":
    "Sim. Ela reconecta e busca todas as alterações depois da última que tinha.",
  "FeaturePageRealtime.realtimeOffQuestion": "Posso desligar o tempo real?",
  "FeaturePageRealtime.realtimeOffAnswer":
    "Sim. Defina SPA_REALTIME=false: o app passa a verificar se há alterações a cada 30 segundos e funciona igual.",
  "FeaturePageOffline.name": "App offline",
  "FeaturePageOffline.title": "App offline para seu SaaS, sem criar a sincronização",
  "FeaturePageOffline.description":
    "Um app instalável que abre sem internet, guarda todas as listas no dispositivo e enfileira edições até a conexão voltar. Grátis, MIT.",
  "FeaturePageOffline.h1":
    "Um app offline-first para seu SaaS, sem construir um motor de sincronização",
  "FeaturePageOffline.answer":
    "O app do Seed se instala como um app nativo, abre sem internet, mostra todas as listas que viu por último e deixa as pessoas criar, editar e excluir notas e etiquetas offline. Seu próprio recurso escolhe um de três níveis, só online, legível offline ou editável offline, e segue a receita escrita para ele.",
  "FeaturePageOffline.summary":
    "Um app instalável que abre sem internet e sincroniza quando ela volta.",
  "FeaturePageOffline.how1":
    "O dispositivo guarda uma cópia de cada lista no IndexedDB, e as gravações esperam numa fila com chaves de idempotência, então uma alteração enviada duas vezes é aplicada uma vez só. Uma alteração que o servidor não pode aceitar aparece como conflito, com “Manter a minha versão” ou “Usar a do servidor”; nada é sobrescrito sozinho.",
  "FeaturePageOffline.how2":
    "Um service worker guarda a página, os scripts e os estilos do app, então ele abre sem internet. Login, itens excluídos e a configuração da verificação em duas etapas precisam de internet.",
  "FeaturePageOffline.offlineQuestion": "O Seed funciona offline?",
  "FeaturePageOffline.offlineAnswer":
    "Sim. O app abre sem internet e mostra todas as listas que viu por último.",
  "FeaturePageOffline.offlineEditsQuestion": "Dá para editar offline?",
  "FeaturePageOffline.offlineEditsAnswer":
    "Sim. Notas e etiquetas funcionam offline; outras alterações precisam de internet, e a tela avisa.",
  "FeaturePageOffline.conflictQuestion": "O Seed percebe quando duas pessoas alteram a mesma nota?",
  "FeaturePageOffline.conflictAnswer":
    "Sim. A alteração que chega depois aparece como conflito, e quem a fez escolhe “Manter a minha versão” ou “Usar a do servidor”.",
  "FeaturePageOffline.removeOfflineQuestion": "Posso remover o suporte offline?",
  "FeaturePageOffline.removeOfflineAnswer":
    "Sim. Desligue com uma única configuração, ou exclua uma pasta e siga a checklist escrita; um teste falha quando um passo é esquecido.",
  "FeaturePageShortcuts.name": "Atalhos de teclado",
  "FeaturePageShortcuts.title": "Atalhos de teclado para seu SaaS, sem biblioteca",
  "FeaturePageShortcuts.description":
    "Busca com Ctrl+K que tolera erros de digitação, cirílico e o layout de teclado errado, e uma tecla para cada seção do app. Grátis, MIT.",
  "FeaturePageShortcuts.h1": "Paleta de comandos e atalhos de teclado para seu SaaS, já incluídos",
  "FeaturePageShortcuts.answer":
    "O app e o painel de administração do Seed abrem uma busca com Ctrl+K (⌘K no Mac) que encontra páginas e ações mesmo com erro de digitação, em cirílico ou no layout de teclado errado. Aperte ? para ver todos os atalhos; um recurso que você adiciona coloca as próprias teclas na mesma lista, e elas aparecem nesse diálogo.",
  "FeaturePageShortcuts.summary":
    "Busca com Ctrl+K que tolera erros de digitação e o layout errado, e uma tecla para cada seção.",
  "FeaturePageShortcuts.how1":
    "Uma lista por app associa as teclas e preenche o diálogo do ?, então o diálogo nunca mostra uma tecla que não faz nada. G seguido de uma letra abre uma seção, N cria uma nota de qualquer página, e os atalhos de uma tecla não disparam enquanto você digita num campo.",
  "FeaturePageShortcuts.how2":
    "A busca encontra cada palavra em qualquer ordem, por prefixo, com um erro de digitação numa palavra mais longa, e entende uma busca digitada no outro layout de teclado ou no outro alfabeto; por isso, na interface em inglês, “зкщашду” encontra “Open profile”.",
  "FeaturePageShortcuts.shortcutsQuestion": "O Seed tem atalhos de teclado?",
  "FeaturePageShortcuts.shortcutsAnswer":
    "Sim. Aperte ? no app ou no painel de administração para ver todos.",
  "FeaturePageShortcuts.paletteQuestion": "Tem paleta de comandos?",
  "FeaturePageShortcuts.paletteAnswer":
    "Sim. Ctrl+K (⌘K no Mac) ou / abre a busca de páginas e ações.",
  "FeaturePageShortcuts.shortcutsTypingQuestion": "Os atalhos disparam enquanto eu digito?",
  "FeaturePageShortcuts.shortcutsTypingAnswer":
    "Não. Os atalhos de uma tecla não disparam num campo, e cada dispositivo pode desligá-los; Ctrl+K e Esc continuam funcionando.",
  "FeaturePageDeploy.name": "Deploy",
  "FeaturePageDeploy.title": "Deploy do seu SaaS sem a conta de uma plataforma de nuvem",
  "FeaturePageDeploy.description":
    "Docker Compose num servidor Linux alugado: Traefik, Postgres, Valkey, arquivos no S3, monitoramento e backups, com deploy em um comando. Grátis, MIT.",
  "FeaturePageDeploy.h1":
    "Hospede seu SaaS num único servidor, sem a conta de uma plataforma de nuvem",
  "FeaturePageDeploy.answer":
    "O Seed roda num servidor Linux que você aluga, com Docker Compose tanto em desenvolvimento quanto em produção, e um comando faz o deploy. Você prepara o servidor uma vez seguindo os passos escritos, e depois cada deploy é só esse comando.",
  "FeaturePageDeploy.summary": "Um servidor Linux, Docker Compose e um comando para o deploy.",
  "FeaturePageDeploy.how1":
    "O deploy copia o projeto para o servidor por SSH e o inicia com o Compose; a cada deploy, um serviço de execução única aplica as migrações do banco de dados. O Traefik fica na frente e pede ao Let's Encrypt o certificado de cada host.",
  "FeaturePageDeploy.how2":
    "Postgres, Valkey, um armazenamento de arquivos S3, métricas, logs e painéis com alertas rodam ao lado dos apps, e vários produtos podem dividir um servidor atrás do mesmo proxy.",
  "FeaturePageDeploy.kubernetesQuestion": "Preciso de Kubernetes?",
  "FeaturePageDeploy.kubernetesAnswer":
    "Não. O Docker Compose num único servidor roda o produto inteiro, em desenvolvimento e em produção.",
  "FeaturePageDeploy.severalQuestion": "Vários produtos podem dividir um servidor?",
  "FeaturePageDeploy.severalAnswer":
    "Sim. Eles dividem um proxy, e cada um mantém o próprio diretório, banco de dados e dados; só divida um servidor entre produtos em que você confia por igual.",
  "FeaturePageDeploy.backupQuestion": "Tem backup?",
  "FeaturePageDeploy.backupAnswer":
    "Sim. Um backup diário criptografado do banco de dados com restic, opcional, com instruções escritas de restauração.",
} satisfies Catalog

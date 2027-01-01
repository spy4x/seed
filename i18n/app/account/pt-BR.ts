import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "NotificationsScreen.loadFailed": "Não foi possível carregar as notificações",
  "NotificationsScreen.loadMoreFailed": "Não foi possível carregar mais notificações",
  "NotificationsScreen.readFailed": "Não foi possível marcar como lida",
  "NotificationsScreen.readAllFailed": "Não foi possível marcar como lidas",
  "NotificationsScreen.invitedViewer":
    "Você foi convidado para o grupo “<group>{group}</group>” como leitor.",
  "NotificationsScreen.invitedEditor":
    "Você foi convidado para o grupo “<group>{group}</group>” como editor.",
  "NotificationsScreen.invitedAdmin":
    "Você foi convidado para o grupo “<group>{group}</group>” como administrador.",
  "NotificationsScreen.invitedOwner":
    "Você foi convidado para o grupo “<group>{group}</group>” como dono.",
  "NotificationsScreen.invitedMember":
    "Você foi convidado para o grupo “<group>{group}</group>” como membro.",
  "NotificationsScreen.roleViewer": "Agora você é leitor em “<group>{group}</group>”.",
  "NotificationsScreen.roleEditor": "Agora você é editor em “<group>{group}</group>”.",
  "NotificationsScreen.roleAdmin": "Agora você é administrador em “<group>{group}</group>”.",
  "NotificationsScreen.roleOwner": "Agora você é dono de “<group>{group}</group>”.",
  "NotificationsScreen.roleMember": "Agora você é membro de “<group>{group}</group>”.",
  "NotificationsScreen.invited": "Você foi convidado para o grupo “<group>{group}</group>”.",
  "NotificationsScreen.invitedUnnamed": "Você foi convidado para um grupo.",
  "NotificationsScreen.roleChanged": "Sua função em “<group>{group}</group>” mudou.",
  "NotificationsScreen.roleChangedUnnamed": "Sua função em um grupo mudou.",
  "NotificationsScreen.removed": "Você foi removido de “<group>{group}</group>”.",
  "NotificationsScreen.removedUnnamed": "Você foi removido de um grupo.",
  "NotificationsScreen.owned": "Agora o grupo “<group>{group}</group>” é seu.",
  "NotificationsScreen.ownedUnnamed": "Agora você é dono de um grupo.",
  "NotificationsScreen.reminderFirstNote":
    "Não perca a nota que você acabou de escrever. Por enquanto, ela só existe neste navegador. Adicione uma forma de entrar para abri-la em qualquer dispositivo.",
  "NotificationsScreen.reminderThirdVisit":
    "Quer usar esta conta nos seus outros dispositivos? Agora, só este navegador consegue abri-la. Adicione uma forma de entrar para usá-la em qualquer lugar.",
  "NotificationsScreen.reminderInvite":
    "Adicione uma forma de entrar para convidar pessoas: quem você convidar vê quem fez o convite. Depois, convide pelas configurações do grupo.",
  "NotificationsScreen.reminderKeep": "Adicione uma forma de entrar para não perder sua conta.",
  "NotificationsScreen.exportReady": "Seus dados estão prontos. Baixe-os no seu perfil.",
  "NotificationsScreen.exportReadyUntil":
    "Seus dados estão prontos. Baixe-os no seu perfil até {date}.",
  "NotificationsScreen.unknown": "Você tem uma nova notificação.",
  "NotificationsScreen.title": "Notificações",
  "NotificationsScreen.unread": {
    "one": "{count} não lida",
    "many": "{count} não lidas",
    "other": "{count} não lidas",
  },
  "NotificationsScreen.readAll": "Marcar todas como lidas",
  "NotificationsScreen.loading": "Carregando…",
  "NotificationsScreen.empty": "Tudo em dia por aqui.",
  "NotificationsScreen.emptyText": "Convites e mudanças nos seus grupos aparecem aqui.",
  "NotificationsScreen.loadMore": "Carregar mais",
  "NotificationsScreen.unreadMark": "Não lida:",
  "Preferences.example": "As datas e horas vão aparecer assim: <value>{date}</value>.",
  "Preferences.conflict":
    "Outro dispositivo acabou de mudar estas opções. Agora você está vendo o que ele salvou.",
  "Preferences.language": "Idioma",
  "Preferences.changeLanguage": "Mudar idioma",
  "Preferences.formats": "Formatos",
  "Preferences.formatsHint": "Como aparecem datas, horas e números. Isso não muda o idioma.",
  "Preferences.formatsPlaceholder": "Busque por idioma ou país",
  "Preferences.formatsEmpty": "Nenhum formato encontrado para “{query}”.",
  "Preferences.automatic": "Automático: {value}",
  "Preferences.automaticSearch": "automático automática dispositivo",
  "Preferences.timeZone": "Fuso horário",
  "Preferences.timeZoneHint":
    "O fuso que você escolher vale para todos os seus dispositivos. No automático, cada dispositivo usa o seu.",
  "Preferences.timeZonePlaceholder": "Busque por cidade",
  "Preferences.timeZoneEmpty":
    "Nenhum fuso horário encontrado para “{query}”. Tente uma cidade ou uma diferença como GMT+2.",
  "Preferences.clock": "Relógio",
  "Preferences.clockFromFormat": "Conforme o formato ({clock})",
  "Preferences.clock12": "12 horas",
  "Preferences.clock24": "24 horas",
  "Preferences.firstDay": "Primeiro dia da semana",
  "Preferences.firstDayFromFormat": "Conforme o formato ({day})",
  "Preferences.deviceZone": "Este dispositivo está no horário de {city} ({offset}).",
  "Preferences.useZone": "Usar o horário de {city}",
  "Preferences.keepZone": "Manter o horário de {city}",
  "Preferences.theme": "Tema",
  "Preferences.themeSystem": "Sistema",
  "Preferences.themeLight": "Claro",
  "Preferences.themeDark": "Escuro",
  "Preferences.themeSystemLight": "Sistema (claro neste dispositivo)",
  "Preferences.themeSystemDark": "Sistema (escuro neste dispositivo)",
  "Preferences.failedNetwork":
    "Não foi possível salvar sua alteração. Confira sua conexão e tente de novo.",
  "Preferences.failedOffline":
    "Você está offline, então nada foi salvo. Tente de novo quando estiver online.",
  "Preferences.failedInvalid": "Escolha cada opção na lista.",
  "Preferences.updatedElsewhere": "Preferências atualizadas em outro dispositivo.",
  "Preferences.saved": "Salvo",
  "ProfileAccount.name": "Nome",
  "ProfileAccount.notSet": "Não informado",
  "ProfileAccount.editName": "Editar<hidden> nome</hidden>",
  "ProfileAccount.email": "E-mail",
  "ProfileAccount.addEmail": "Adicionar<hidden> e-mail</hidden>",
  "ProfileAccount.changeEmail": "Alterar<hidden> e-mail</hidden>",
  "ProfileAccount.editTitle": "Editar nome",
  "ProfileAccount.firstName": "Nome",
  "ProfileAccount.lastName": "Sobrenome",
  "ProfileAccount.save": "Salvar",
  "ProfileAccount.noneUsername": "Nenhum. Você entra com seu nome de usuário.",
  "ProfileAccount.none": "Nenhum.",
  "ProfileAccount.noneProvider": "Nenhum. O {provider} não compartilhou um e-mail confirmado.",
  "ProfileAccount.loadingEmail": "Carregando seu e-mail",
  "ProfileAccount.pendingEmail": "O novo endereço <email>{email}</email> está aguardando o código.",
  "ProfileExport.asking": "Pedindo…",
  "ProfileExport.never":
    "Um ZIP com os dados da sua conta em arquivos JSON e CSV, incluindo seu perfil, grupos e notas. Leva alguns minutos, e avisamos por e-mail quando estiver pronto.",
  "ProfileExport.neverPlain":
    "Um ZIP com os dados da sua conta em arquivos JSON e CSV, incluindo seu perfil e grupos. Leva alguns minutos, e avisamos por e-mail quando estiver pronto.",
  "ProfileExport.download": "Baixar meus dados",
  "ProfileExport.preparing":
    "Preparando seu arquivo. Quando estiver pronto, avisamos por e-mail e por notificação.",
  "ProfileExport.ready":
    "<hidden>Seu arquivo está pronto. </hidden>Pronto: {size}, disponível até <day></day>.",
  "ProfileExport.changed": "Mudou algo desde então? <button>Prepare um novo arquivo.</button>",
  "ProfileExport.downloadZip": "Baixar ZIP",
  "ProfileExport.expired": "Seu último arquivo expirou em <day></day>.",
  "ProfileExport.prepareNew": "Preparar um novo arquivo",
  "ProfileExport.failed": "Não conseguimos preparar seu arquivo. Tente de novo.",
  "ProfileExport.label": "Seus dados",
  "ProfileExport.network":
    "Não foi possível pedir seu arquivo. Confira sua conexão e tente de novo.",
  "ProfileExport.tooSoonToday":
    "Você pode pedir um arquivo por dia. Tente de novo hoje, depois das {time}.",
  "ProfileExport.tooSoonTomorrow":
    "Você pode pedir um arquivo por dia. Tente de novo amanhã, depois das {time}.",
  "DigestUnsubscribe.title": "Parar o resumo semanal",
  "DigestUnsubscribe.question": "Parar de receber o resumo semanal por e-mail?",
  "DigestUnsubscribe.submit": "Parar o resumo",
  "DigestUnsubscribe.unsubscribing": "Parando…",
  "DigestUnsubscribe.unavailable":
    "Não foi possível parar o resumo agora. Tente de novo mais tarde.",
  "DigestUnsubscribe.doneTitle": "O resumo foi desativado",
  "DigestUnsubscribe.doneText": "Você não vai mais receber o resumo semanal por e-mail.",
  "DigestUnsubscribe.settings": "Configurações de notificações",
  "DigestUnsubscribe.invalidTitle": "Este link não funciona",
  "DigestUnsubscribe.invalidText":
    "O link está incompleto ou não funciona mais. Abra o link do último resumo que você recebeu por e-mail.",
  "ProfileNotifications.emptyTitle": "Nenhum dispositivo ainda",
  "ProfileNotifications.emptyText": "Adicione este navegador para receber notificações nele.",
  "ProfileNotifications.unknownDevice": "Dispositivo desconhecido",
  "ProfileNotifications.thisDevice": "Este dispositivo",
  "ProfileNotifications.added": "Adicionado em {date}",
  "ProfileNotifications.remove": "Remover<hidden> {device}, adicionado em {date}</hidden>",
  "ProfileNotifications.working": "Aguarde…",
  "ProfileNotifications.add": "Adicionar este dispositivo",
  "ProfileNotifications.unsupported": "Este navegador ou app não pode receber notificações push.",
  "ProfileWeeklyDigest.title": "Resumo semanal",
  "ProfileWeeklyDigest.on": "Resumo semanal por e-mail",
  "ProfileWeeklyDigest.onHint": "O que outras pessoas mudaram nos seus grupos, uma vez por semana.",
  "ProfileWeeklyDigest.weekday": "Dia",
  "ProfileWeeklyDigest.hour": "Hora",
  "ProfileWeeklyDigest.save": "Salvar",
  "ProfileWeeklyDigest.next": "Próximo resumo: {date}",
  "ProfileWeeklyDigest.loadFailed":
    "Não foi possível ler sua configuração do resumo agora. Tente novamente mais tarde.",
  "ProfileWeeklyDigest.saveFailed":
    "Não foi possível salvar sua configuração do resumo agora. Tente novamente mais tarde.",
  "ProfilePicture.network":
    "Não foi possível enviar sua foto. Confira sua conexão e tente de novo.",
  "ProfilePicture.offline": "Você está offline. Envie sua foto quando estiver online de novo.",
  "ProfilePicture.removeFailed":
    "Não foi possível remover sua foto. Confira sua conexão e tente de novo.",
  "ProfilePicture.type":
    "{name} não é uma imagem JPEG, PNG, WebP ou HEIC. Escolha uma imagem em um desses formatos.",
  "ProfilePicture.size": "{name} tem {size}. Escolha uma imagem de até {max}.",
  "ProfilePicture.content":
    "{name} não é uma imagem de verdade, por isso não a usamos. Escolha outro arquivo.",
  "ProfilePicture.pending": "Espere os envios em andamento terminarem e tente de novo.",
  "ProfilePicture.budget": "Você atingiu o limite de envios por hora. Tente de novo mais tarde.",
  "ProfilePicture.saved": "Foto do perfil salva.",
  "ProfilePicture.removed": "Foto do perfil removida.",
  "ProfilePicture.preparing": "Preparando sua foto…",
  "ProfilePicture.refused": "Não conseguimos usar essa foto. Escolha outra.",
  "ProfilePicture.label": "Foto do perfil",
  "ProfilePicture.rule": "JPEG, PNG, WebP ou HEIC, de até {max}.",
  "ProfilePicture.changeHidden": "Trocar<hidden> foto do perfil</hidden>",
  "ProfilePicture.uploadHidden": "Enviar<hidden> foto do perfil</hidden>",
  "ProfilePicture.uploading": "Enviando…",
  "ProfilePicture.removeHidden": "Remover<hidden> foto do perfil</hidden>",
  "ProfilePicture.removeTitle": "Remover sua foto do perfil?",
  "ProfilePicture.removeText": "No lugar dela aparecem suas iniciais, aqui e em todos os grupos.",
  "ProfilePicture.removeButton": "Remover foto",
  "ProfileScreen.profileFailed":
    "Não foi possível salvar seu nome. Confira sua conexão e tente de novo.",
  "ProfileScreen.passwordFailed":
    "Não foi possível trocar sua senha. Confira sua conexão e tente de novo.",
  "ProfileScreen.passwordSetFailed":
    "Não foi possível definir sua senha. Confira sua conexão e tente de novo.",
  "ProfileScreen.totpFinishFailed":
    "Não foi possível ativar a verificação em duas etapas. Confira o código no app e tente de novo.",
  "ProfileScreen.totpDisableFailed":
    "Não foi possível desativar a verificação em duas etapas. Confira sua conexão e tente de novo.",
  "ProfileScreen.pushFailed":
    "Não foi possível adicionar este dispositivo. Permita notificações deste site no navegador e tente de novo.",
  "ProfileScreen.pushRemoveFailed":
    "Não foi possível remover este dispositivo. Confira sua conexão e tente de novo.",
  "ProfileScreen.pushUnavailable":
    "Não é possível adicionar este dispositivo agora. Tente de novo mais tarde.",
  "ProfileScreen.account": "Conta",
  "ProfileScreen.accountText": "Sua foto, nome, e-mail e uma cópia dos seus dados.",
  "ProfileScreen.security": "Acesso e segurança",
  "ProfileScreen.securityText": "Como você entra e onde sua conta está conectada.",
  "ProfileScreen.region": "Idioma e região",
  "ProfileScreen.regionText": "Seu idioma e como aparecem datas, horas e números.",
  "ProfileScreen.appearance": "Aparência",
  "ProfileScreen.appearanceText": "Como o app aparece neste dispositivo.",
  "ProfileScreen.notifications": "Notificações",
  "ProfileScreen.notificationsText": "Onde avisamos você quando algo muda nos seus grupos.",
  "ProfileScreen.apiTokens": "Tokens de API e apps",
  "ProfileScreen.apiTokensText":
    "Deixe um script, um assistente de IA ou outro serviço usar um dos seus grupos sem a sua senha.",
  "ProfileScreen.dangerZone": "Excluir conta",
  "ProfileScreen.dangerZoneText": "Exclua sua conta e tudo o que só você pode ver.",
  "ProfileScreen.codeTitle": "Digite seu código de uso único",
  "ProfileScreen.codeText": "Digite o código do seu app autenticador para abrir seu perfil.",
  "ProfileScreen.signInTitle": "Entre para ver seu perfil",
  "ProfileScreen.signInText": "Entre para ver seu nome, sua senha e seus dispositivos.",
  "ProfileScreen.createAccount": "Criar conta",
  "ProfileScreen.twoFactorOn": "2FA ativada",
  "ProfileScreen.twoFactorOff": "2FA desativada",
  "ProfileScreen.title": "Perfil",
  "ProfileScreen.noName": "Sem nome",
  "ProfileScreen.push": "Notificações push",
  "ProfileScreen.pushText":
    "Receba avisos nos seus navegadores e celulares, mesmo com o app fechado.",
  "ProfileScreen.passkeys": {
    "one": "uma chave de acesso",
    "many": "chaves de acesso",
    "other": "chaves de acesso",
  },
  "ProfileSecurity.setPasswordHidden": "Definir<hidden> senha</hidden>",
  "ProfileSecurity.changePasswordHidden": "Trocar<hidden> senha</hidden>",
  "ProfileSecurity.noPassword": "Nenhuma. Você entra com {names}.",
  "ProfileSecurity.passwordAsked": "Pedida quando você entra em um dispositivo novo.",
  "ProfileSecurity.twoFactor": "Verificação em duas etapas",
  "ProfileSecurity.saveCodes": "Salve seus códigos de recuperação",
  "ProfileSecurity.codesHint":
    "Se perder o acesso ao app autenticador, use um destes códigos para entrar. Cada código só funciona uma vez. Guarde os códigos em um lugar seguro. Você não vai poder vê-los de novo.",
  "ProfileSecurity.downloadCodes": "Baixar códigos",
  "ProfileSecurity.savedCodes": "Já salvei meus códigos",
  "ProfileSecurity.twoFactorText":
    "Ao entrar, também pedimos um código de um app autenticador. Assim, uma senha vazada não basta.",
  "ProfileSecurity.app": "App autenticador",
  "ProfileSecurity.on": "Ativada",
  "ProfileSecurity.onText":
    "Ao entrar, pedimos um código, a menos que você use uma chave de acesso.",
  "ProfileSecurity.off": "Desativada",
  "ProfileSecurity.turnOffHidden": "Desativar<hidden> verificação em duas etapas</hidden>",
  "ProfileSecurity.turnOnHidden": "Ativar<hidden> verificação em duas etapas</hidden>",
  "ProfileSecurity.setTitle": "Definir uma senha",
  "ProfileSecurity.changeTitle": "Trocar senha",
  "ProfileSecurity.setText": "Adicione uma senha para também poder entrar com seu e-mail.",
  "ProfileSecurity.setNeedsEmail":
    "Para entrar com senha, você precisa de um e-mail, e esta conta ainda não tem nenhum. Adicione um e-mail primeiro e depois volte aqui para definir a senha.",
  "ProfileSecurity.setNeedsCode":
    "Para entrar com senha, você precisa de um e-mail confirmado. Confirme <email>{email}</email> com o código que enviamos para esse endereço e depois volte aqui para definir a senha.",
  "ProfileSecurity.addEmail": "Adicionar e-mail",
  "ProfileSecurity.codeFromAuthenticator": "Código do seu app autenticador",
  "ProfileSecurity.updating": "Atualizando…",
  "ProfileSecurity.setButton": "Definir senha",
  "ProfileSecurity.turnOnTitle": "Ativar a verificação em duas etapas",
  "ProfileSecurity.turnOnText":
    "Depois de ativada, ao entrar também pedimos um código do seu app autenticador, e seus outros dispositivos são desconectados.",
  "ProfileSecurity.turnOnPassword":
    "Depois de ativada, ao entrar também pedimos um código do seu app autenticador, e seus outros dispositivos são desconectados. Digite sua senha para confirmar que é você.",
  "ProfileSecurity.preparing": "Preparando…",
  "ProfileSecurity.scan":
    "Escaneie o código com seu app autenticador e digite os seis dígitos que ele mostrar.",
  "ProfileSecurity.qr": "QR code para o seu app autenticador",
  "ProfileSecurity.key": "Não consegue escanear? Digite esta chave: <key>{key}</key>",
  "ProfileSecurity.codeFromApp": "Código do app",
  "ProfileSecurity.turningOn": "Ativando…",
  "ProfileSecurity.turnOn": "Ativar",
  "ProfileSecurity.turnOffTitle": "Desativar a verificação em duas etapas?",
  "ProfileSecurity.usePasskey": "Usar meu acesso recente com chave de acesso",
  "ProfileSecurity.turnOffWarning": "Não vamos mais pedir um código ao entrar.",
  "ProfileSecurity.passkeyRetry":
    "Se você entrou de outra forma na última vez ou se já se passaram mais de cinco minutos, entre novamente com sua chave de acesso. Depois, volte aqui e tente de novo em até cinco minutos.",
  "ProfileSecurity.turnOffCode":
    "Não vamos mais pedir um código ao entrar. Digite um código do seu app autenticador para confirmar que é você. Você pode reativar a verificação quando quiser.",
  "ProfileSecurity.turnOffPassword":
    "Ao entrar, vamos pedir só a sua senha. Digite sua senha para confirmar que é você. Você pode reativar a verificação quando quiser.",
  "ProfileSecurity.turningOff": "Desativando…",
  "ProfileSecurity.turnOff": "Desativar",
  "ProfileTelegram.title": "Telegram",
  "ProfileTelegram.statusFailed":
    "Não foi possível carregar a vinculação com o Telegram. Confira sua conexão e tente de novo.",
  "ProfileTelegram.codeFailed":
    "Não foi possível criar um código de vinculação. Confira sua conexão e tente de novo.",
  "ProfileTelegram.unlinkFailed":
    "Não foi possível desvincular o Telegram. Confira sua conexão e tente de novo.",
  "ProfileTelegram.theBot": "o bot",
  "ProfileTelegram.description":
    "Receba suas notificações em um chat com {bot} e use os comandos dele por lá.",
  "ProfileTelegram.chat": "Chat",
  "ProfileTelegram.linked": "Vinculado em <day></day>",
  "ProfileTelegram.notLinked": "Não vinculado",
  "ProfileTelegram.unlinkHidden": "Desvincular<hidden> Telegram</hidden>",
  "ProfileTelegram.link": "Vincular Telegram",
  "ProfileTelegram.unlinkTitle": "Desvincular o Telegram?",
  "ProfileTelegram.unlinkText":
    "As notificações deixam de ir para o Telegram, e {bot} não pode mais agir em seu nome por lá. Para vincular de novo, você vai precisar de um novo código.",
  "ProfileTelegram.open":
    "Abra o chat com <strong>{bot}</strong>, toque em Iniciar e depois em {button}. Esta janela fecha sozinha quando sua conta for vinculada.",
  "ProfileTelegram.openButton": "Abrir o Telegram",
  "ProfileTelegram.elsewhere":
    "O Telegram está em outro dispositivo? Envie esta mensagem para {bot}:",
  "ProfileTelegram.message": "Mensagem para enviar",
  "ProfileTelegram.copy": "Copiar mensagem",
  "ProfileTelegram.copied": "Mensagem copiada",
  "ProfileTelegram.waiting": {
    "one": "Esperando o Telegram… O código funciona uma vez, por {count} minuto.",
    "many": "Esperando o Telegram… O código funciona uma vez, por {count} de minutos.",
    "other": "Esperando o Telegram… O código funciona uma vez, por {count} minutos.",
  },
  "ProfileView.codeMissing": "Digite o código do seu app autenticador",
  "ProfileView.nameInvalid":
    "Use de 1 a {max} caracteres em uma só linha, sem caracteres invisíveis.",
  "ProfileView.telegramLinked": "Telegram vinculado",
  "ProfileView.telegramLinkedBody": "Agora suas notificações chegam pelo Telegram.",
  "ProfileView.switched": "Você entrou na sua conta",
  "ProfileView.switchedMoved": {
    "one": "{count} grupo veio da sua conta de visitante.",
    "many": "{count} de grupos vieram da sua conta de visitante.",
    "other": "{count} grupos vieram da sua conta de visitante.",
  },
  "ProfileView.switchedDeleted": "Sua conta de visitante foi excluída.",
  "ProfileView.methodLinked": "Forma de entrar vinculada",
  "ProfileView.methodAlreadyLinked": "Essa forma de entrar já estava vinculada",
  "ProfileView.methodNotLinked": "Forma de entrar não vinculada",
  "ProfileView.unlinked": "{method} desvinculado",
  "ProfileView.methodUnlinked": "Forma de entrar desvinculada",
  "ProfileView.unlinkedBody": "Os dispositivos que entraram com ela foram desconectados.",
  "ProfileView.signedOut": "Desconectado",
  "ProfileView.deviceSignedOut": "Esse dispositivo foi desconectado.",
  "ProfileView.othersSignedOut": "Todos os outros dispositivos foram desconectados.",
  "ProfileView.profileSaved": "Perfil salvo",
  "ProfileView.profileSavedBody": "Seu perfil foi atualizado.",
  "ProfileView.passwordChanged": "Senha alterada",
  "ProfileView.tokensRevoked": {
    "one": "{count} token de API ou app foi revogado.",
    "many": "Seus {count} de tokens de API e apps foram revogados.",
    "other": "Seus {count} tokens de API e apps foram revogados.",
  },
  "ProfileView.usePassword": "Use a nova senha da próxima vez que entrar.",
  "ProfileView.passwordSet": "Senha definida",
  "ProfileView.passwordSetBody": "Agora você também pode entrar com seu e-mail e esta senha.",
  "ProfileView.accountDeleted": "Conta excluída",
  "ProfileView.accountDeletedBody":
    "Ela será excluída de vez em {day}. Entre antes disso se quiser mantê-la.",
  "ProfileView.guestDeleted": "Conta de visitante excluída",
  "ProfileView.guestDeletedBody": "Tudo o que havia nela foi apagado.",
  "ProfileView.emailVerified": "E-mail confirmado",
  "ProfileView.emailVerifiedBody": "Seu e-mail foi confirmado.",
  "ProfileView.tokenRevoked": "Token revogado",
  "ProfileView.tokenRevokedBody": "“{name}” não funciona mais.",
  "ProfileView.appRevoked": "Acesso revogado",
  "ProfileView.appRevokedBody": "{app} não pode mais usar seu grupo.",
  "ProfileView.credentialsDeleted": "Credenciais excluídas",
  "ProfileView.credentialsDeletedBody": "“{name}” não consegue mais se conectar.",
  "TelegramNotification.open": "Abrir",
  "TelegramBot.linkButton": "Vincular",
  "TelegramBot.confirmNameAddress":
    "Vincular este Telegram à conta de {name} no {app} ({address})? Toque em “{button}” só se a conta for sua. Se você não pediu isso, ignore esta mensagem.",
  "TelegramBot.confirmName":
    "Vincular este Telegram à conta de {name} no {app}? Toque em “{button}” só se a conta for sua. Se você não pediu isso, ignore esta mensagem.",
  "TelegramBot.confirmAddress":
    "Vincular este Telegram a uma conta no {app} ({address})? Toque em “{button}” só se a conta for sua. Se você não pediu isso, ignore esta mensagem.",
  "TelegramBot.confirmAnonymous":
    "Vincular este Telegram a uma conta no {app} sem nome nem e-mail? Toque em “{button}” só se a conta for sua. Se você não pediu isso, ignore esta mensagem.",
  "TelegramBot.linked":
    "Pronto: este chat está vinculado à sua conta. Agora suas notificações chegam aqui. Envie /help para ver o que eu sei fazer.",
  "TelegramBot.already": "Esta conta do Telegram já está vinculada à sua conta.",
  "TelegramBot.taken":
    "Esta conta do Telegram está vinculada a outra conta. Envie /unlink primeiro e depois o código de novo.",
  "TelegramBot.invalid": {
    "one":
      "Esse código não funciona. Ele pode ter sido digitado errado, já ter sido usado ou ter mais de {count} minuto. Gere um novo no app.",
    "many":
      "Esse código não funciona. Ele pode ter sido digitado errado, já ter sido usado ou ter mais de {count} de minutos. Gere um novo no app.",
    "other":
      "Esse código não funciona. Ele pode ter sido digitado errado, já ter sido usado ou ter mais de {count} minutos. Gere um novo no app.",
  },
  "TelegramBot.stale": {
    "one":
      "Este botão não funciona mais: ele já foi usado, foi substituído por um mais novo, tem mais de {count} minuto, a senha da conta foi redefinida ou alterada, ou a conta foi excluída ou bloqueada. Para vincular este chat, gere um novo código no app.",
    "many":
      "Este botão não funciona mais: ele já foi usado, foi substituído por um mais novo, tem mais de {count} de minutos, a senha da conta foi redefinida ou alterada, ou a conta foi excluída ou bloqueada. Para vincular este chat, gere um novo código no app.",
    "other":
      "Este botão não funciona mais: ele já foi usado, foi substituído por um mais novo, tem mais de {count} minutos, a senha da conta foi redefinida ou alterada, ou a conta foi excluída ou bloqueada. Para vincular este chat, gere um novo código no app.",
  },
  "TelegramBot.privateOnly": "Me mande isso em um chat privado.",
  "TelegramBot.codeSpent":
    "Esse código foi enviado onde outras pessoas podem ler, então ele não funciona mais. Gere um novo no app e me mande em um chat privado.",
  "TelegramBot.unlinked": "Desvinculado. Este chat não recebe mais notificações da sua conta.",
  "TelegramBot.notLinked": "Esta conta do Telegram não está vinculada a nenhuma conta.",
  "TelegramBot.howToLink":
    "Para vincular sua conta, abra {url}, escolha “{action}” e me mande o código que aparecer.",
  "TelegramBot.hello": "Oi! Sua conta está vinculada. Envie /help para ver o que eu sei fazer.",
  "TelegramBot.helloName":
    "Oi, {name}! Sua conta está vinculada. Envie /help para ver o que eu sei fazer.",
  "AccountDelete.members":
    "Outras pessoas ainda usam este grupo. Transfira-o ou remova essas pessoas.",
  "AccountDelete.subscription": "Ele ainda tem um plano pago. Cancele o plano primeiro.",
  "AccountDelete.planEnding": "O plano foi cancelado, mas continua até {day}. Espere ele terminar.",
  "AccountDelete.planEndingPeriod":
    "O plano foi cancelado, mas continua até o fim do período. Espere ele terminar.",
  "AccountDelete.title": "Excluir minha conta",
  "AccountDelete.summary": {
    "one":
      "Sua conta e os grupos que só você usa são excluídos de vez {count} dia depois do pedido. Entre antes disso para mantê-los.",
    "many":
      "Sua conta e os grupos que só você usa são excluídos de vez {count} de dias depois do pedido. Entre antes disso para mantê-los.",
    "other":
      "Sua conta e os grupos que só você usa são excluídos de vez {count} dias depois do pedido. Entre antes disso para mantê-los.",
  },
  "AccountDelete.copyFirst": "Quer uma cópia antes? <link>Baixe seus dados</link>.",
  "AccountDelete.deleteHidden": "Excluir<hidden> minha conta</hidden>",
  "AccountDelete.checking": "Verificando sua conta…",
  "AccountDelete.explain": {
    "one":
      "Você vai sair da conta na hora, em todos os dispositivos. Sua conta e os grupos que só você usa serão excluídos de vez em {count} dia. Entre antes disso para recuperar sua conta. As notas que você escreveu em grupos de outras pessoas continuam lá, assinadas como “Usuário excluído”.",
    "many":
      "Você vai sair da conta na hora, em todos os dispositivos. Sua conta e os grupos que só você usa serão excluídos de vez em {count} de dias. Entre antes disso para recuperar sua conta. As notas que você escreveu em grupos de outras pessoas continuam lá, assinadas como “Usuário excluído”.",
    "other":
      "Você vai sair da conta na hora, em todos os dispositivos. Sua conta e os grupos que só você usa serão excluídos de vez em {count} dias. Entre antes disso para recuperar sua conta. As notas que você escreveu em grupos de outras pessoas continuam lá, assinadas como “Usuário excluído”.",
  },
  "AccountDelete.deleting": "Excluindo…",
  "AccountDelete.blocked": "Antes de excluir sua conta, resolva cada item abaixo.",
  "AccountDelete.personalPlan": "Seu plano pessoal",
  "AccountDelete.personalSubscription": "Cancele primeiro seu plano pessoal.",
  "AccountDelete.personalEnding":
    "Seu plano foi cancelado, mas continua ativo até {day}. Aguarde o fim do plano.",
  "AccountDelete.personalEndingPeriod": "Seu plano foi cancelado. Aguarde o fim do período pago.",
} satisfies Catalog

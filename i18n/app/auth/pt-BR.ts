import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "Não deu para entrar assim. Tente de novo.",
  "OAuthNotice.linked": "Vinculado. Agora você pode entrar com ele.",
  "OAuthNotice.linkExists": "Já estava vinculado. Você pode entrar com ele como antes.",
  "OAuthNotice.linkTaken": "Não vinculado: essa conta já está vinculada a outra conta aqui.",
  "OAuthNotice.busy": "Muitas tentativas. Espere um minuto e tente de novo.",
  "OAuthNotice.kept": "Forma de entrar adicionada. Agora você pode usá-la em qualquer dispositivo.",
  "OAuthNotice.guestTaken": "Essa forma de entrar pertence a outra conta.",
  "PasswordResetScreen.forgotFailed": "Não foi possível enviar o código",
  "PasswordResetScreen.resetFailed": "Não foi possível trocar a senha",
  "PasswordResetScreen.sentTitle": "Digite o código para redefinir a senha",
  "PasswordResetScreen.sent":
    "Se houver uma conta com <email>{email}</email>, enviamos um código para ela.",
  "PasswordResetScreen.forgotDescription": {
    "one":
      "Digite o e-mail que você usou no cadastro. Vamos enviar um código para você escolher uma nova senha. Ele funciona por {count} minuto.",
    "many":
      "Digite o e-mail que você usou no cadastro. Vamos enviar um código para você escolher uma nova senha. Ele funciona por {count} de minutos.",
    "other":
      "Digite o e-mail que você usou no cadastro. Vamos enviar um código para você escolher uma nova senha. Ele funciona por {count} minutos.",
  },
  "PasswordResetScreen.remembered": "Lembrou? <link>Voltar para o login</link>",
  "PasswordResetScreen.send": "Enviar código",
  "PasswordResetScreen.doneTitle": "Senha alterada",
  "PasswordResetScreen.done":
    "Você saiu da conta em todos os dispositivos. Entre com sua nova senha.",
  "PasswordResetScreen.signIn": "Entrar",
  "PasswordResetScreen.chooseTitle": "Escolha uma nova senha",
  "PasswordResetScreen.choose":
    "Para <email>{email}</email>. Ao salvar, você sai da conta em todos os dispositivos.",
  "PasswordResetScreen.expired": "Demorou demais? <link>Peça um novo código</link>",
  "PasswordResetScreen.tookTooLong": "Demorou demais. Peça um novo código.",
  "PasswordResetScreen.newPassword": "Nova senha",
  "PasswordResetScreen.newPasswordHint": "De {min} a {max} caracteres.",
  "PasswordResetScreen.saving": "Salvando…",
  "PasswordResetScreen.save": "Salvar nova senha",
  "ProviderProof.passkey": "uma chave de acesso",
  "ProviderProof.link": "um código por e-mail",
  "ProviderProof.fresh": "Você entrou com {methods} agora há pouco, então não precisa de senha.",
  "ProviderProof.needed": {
    "one":
      "Esta conta não tem senha para confirmar isso. Entre de novo com {methods} e volte aqui em até {count} minuto.",
    "many":
      "Esta conta não tem senha para confirmar isso. Entre de novo com {methods} e volte aqui em até {count} de minutos.",
    "other":
      "Esta conta não tem senha para confirmar isso. Entre de novo com {methods} e volte aqui em até {count} minutos.",
  },
  "ProviderProof.passkeyAgain": "Entrar de novo com uma chave de acesso",
  "ProviderProof.providerAgain": "Entrar de novo com {provider}",
  "SignInCodeScreen.sendFailed": "Não foi possível enviar o código. Tente de novo em instantes.",
  "SignInCodeScreen.title": "Entrar com um código por e-mail",
  "SignInCodeScreen.description":
    "Vamos enviar por e-mail um código para você digitar aqui. Ainda não tem conta com esse e-mail? O código cria uma.",
  "SignInCodeScreen.ratherPassword": "Prefere usar senha? <link>Voltar para o login</link>",
  "SignInCodeScreen.submit": "Receber código por e-mail",
  "SignInCodeScreen.confirmTitle": "Confirme que é você",
  "SignInCodeScreen.confirmDescription":
    "Vamos enviar um código para <email>{email}</email>. Digite-o na próxima etapa para confirmar que é você.",
  "CodeStep.sent": "Enviamos um código para <email>{email}</email>.",
  "CodeStep.invalid":
    "Um código tem 8 caracteres: letras, números, - ou _. Confira e tente de novo.",
  "SignInCodeScreen.guest":
    "Você está usando o app como visitante. Ao entrar, o que você criou aqui fica salvo com este e-mail. Se ele já tiver uma conta, perguntamos antes.",
  "CodeStep.deadTitle": "Este código não funciona mais",
  "CodeStep.dead": {
    "one":
      "Cada código funciona uma vez, por {count} minuto, e só algumas tentativas erradas são permitidas. Peça um novo e use o e-mail mais recente.",
    "many":
      "Cada código funciona uma vez, por {count} de minutos, e só algumas tentativas erradas são permitidas. Peça um novo e use o e-mail mais recente.",
    "other":
      "Cada código funciona uma vez, por {count} minutos, e só algumas tentativas erradas são permitidas. Peça um novo e use o e-mail mais recente.",
  },
  "CodeStep.differentEmail": "Usar outro e-mail",
  "SignInMethods.failed": "Não foi possível alterar suas formas de entrar",
  "SignInMethods.loadFailed":
    "Não foi possível carregar suas formas de entrar. Confira sua conexão e tente de novo.",
  "SignInMethods.renameFailed": "Não foi possível salvar o nome. Tente de novo.",
  "SignInMethods.password": "Senha",
  "SignInMethods.passkey": "Chave de acesso",
  "SignInMethods.title": "Formas de entrar",
  "SignInMethods.reloading": "Carregando as formas de entrar…",
  "SignInMethods.loading": "Carregando suas formas de entrar…",
  "SignInMethods.removeNamed": "Remover<name> {name}</name>",
  "SignInMethods.unlinkNamed": "Desvincular<name> {name}</name>",
  "SignInMethods.addPasskey": "Adicionar chave de acesso",
  "SignInMethods.link": "Vincular {provider}",
  "SignInMethods.linkTitle": "Vincular",
  "SignInMethods.offline": "Você precisa de conexão para adicionar uma chave de acesso.",
  "SignInMethods.cancelled": "Nenhuma chave de acesso foi adicionada.",
  "SignInMethods.added":
    "Chave de acesso adicionada como “<name>{name}</name>”. Se quiser, mude o nome.",
  "SignInMethods.passkeyAsks":
    "Uma chave de acesso é mais uma forma de entrar, por isso pedimos sua senha primeiro.",
  "SignInMethods.linkAsks":
    "Uma conta vinculada é mais uma forma de entrar, por isso pedimos sua senha primeiro.",
  "SignInMethods.opening": "Abrindo…",
  "SignInMethods.continueTo": "Continuar para {provider}",
  "SignInMethods.removeTitle": "Remover “{name}”?",
  "SignInMethods.unlinkTitle": "Desvincular {name}?",
  "SignInMethods.remove":
    "Você não vai mais conseguir entrar com esta chave de acesso, e todos os dispositivos que entraram com ela serão desconectados. Apague-a também do seu gerenciador de senhas.",
  "SignInMethods.removeCurrent":
    "Você não vai mais conseguir entrar com esta chave de acesso, e todos os dispositivos que entraram com ela serão desconectados, inclusive este. Apague-a também do seu gerenciador de senhas.",
  "SignInMethods.unlinkCurrent":
    "Você entrou neste dispositivo com {name}, então ele também será desconectado, junto com todos os outros que usaram essa forma de entrar.",
  "SignInMethods.unlink":
    "Todos os dispositivos que entraram com {name} serão desconectados. Este dispositivo continua conectado.",
  "SignInMethods.removing": "Removendo…",
  "SignInMethods.unlinking": "Desvinculando…",
  "SignInMethods.removePasskey": "Remover chave de acesso",
  "SignInMethods.unlinkButton": "Desvincular",
  "SignInMethods.rename": "Renomear {name}",
  "SignInMethods.passkeyName": "Nome da chave de acesso",
  "SignInMethods.addedUsed": "Adicionada em <added></added> · Último uso <used></used>",
  "SignInMethods.addedUnused": "Adicionada em <added></added> · Ainda não usada",
  "SignInMethods.addedLinked": "Adicionada em <added></added>",
  "SignInMethods.usedHere": "Usada neste dispositivo",
  "SignInMethods.linkedAccount": "Conta vinculada",
  "SignInMethods.onlyPasskey": "Esta é sua única forma de entrar, então você não pode removê-la.",
  "SignInMethods.onlyLinked":
    "Esta é sua única forma de entrar, então você não pode desvinculá-la.",
  "SignInMethods.passkeyNotSaved": "Não foi possível salvar a chave de acesso. Tente de novo.",
  "SignInMethods.passkeyOnDevice": "Este dispositivo já tem uma chave de acesso para sua conta.",
  "SignInReview.notice": "Você redefiniu sua senha. Ainda há outras formas de acessar sua conta.",
  "SignInReview.review": "Revisar",
  "SignInReview.title": "Outras formas de acessar sua conta",
  "SignInReview.intro":
    "Você redefiniu sua senha em <date></date>. Mantenha o que você adicionou. Está em dúvida? Remova. Você pode adicionar de novo.",
  "SignInReview.someInSecurity": "Gerenciar métodos de entrada em Segurança",
  "SignInReview.removing":
    "Ao remover esses métodos de entrada, você sai da conta em todos os dispositivos que os usaram. Sua senha continua funcionando.",
  "SignInReview.removingCurrent":
    "Ao remover esses métodos de entrada, você sai da conta em todos os dispositivos que os usaram, inclusive neste. Entre de novo com sua senha.",
  "SignInReview.passkeysToo":
    "Apague também do seu gerenciador de senhas as chaves de acesso removidas.",
  "SignInReview.telegramToo":
    "Isso também desvincula seu chat do Telegram, que pode agir em seu nome. Para desvincular só o chat, abra Notificações no seu perfil.",
  "SignInReview.telegramOnly":
    "A remoção desvincula seu chat do Telegram, que recebe suas notificações e pode agir em seu nome. Sua senha continua funcionando. Para voltar a usar o chat, vincule-o em Notificações no seu perfil.",
  "SignInReview.password": "Sua nova senha",
  "SignInReview.passwordHint": "As duas opções exigem sua senha.",
  "SignInReview.removeAll": "Remover tudo",
  "SignInReview.removeBusy": "Removendo…",
  "SignInReview.keepAll": "Manter tudo",
  "SignInReview.keepBusy": "Salvando…",
  "SignInReview.failed": "Não foi possível salvar sua escolha. Tente de novo.",
  "SignInReview.removed": "Acessos removidos",
  "SignInReview.removedBody":
    "Os dispositivos que entraram assim foram desconectados. Sua senha continua funcionando.",
  "SignInReview.removedHere": "Este dispositivo também foi desconectado. Entre com sua senha.",
  "SignInReview.kept": "Nada foi removido",
  "SignInReview.telegramRemoved":
    "Seu chat do Telegram foi desvinculado. Sua senha continua funcionando.",
  "SignInReview.keptBody":
    "Você pode remover qualquer um desses acessos quando quiser no seu perfil.",
  "SignUpCodeScreen.checkFailed": "Não foi possível verificar o código",
  "SignUpCodeScreen.offline": "Não foi possível falar com o servidor. Tente de novo.",
  "SignUpCodeScreen.title": "Confira seu e-mail",
  "SignUpCodeScreen.loading": "Carregando…",
  "SignUpCodeScreen.code": "Código",
  "SignUpCodeScreen.checking": "Verificando…",
  "SignUpCodeScreen.resend": "Enviar novo código",
  "SignUpCodeScreen.resendFailed": "Não foi possível enviar um novo código",
  "SignUpCodeScreen.existsTitle": "Você já tem uma conta",
  "SignUpCodeScreen.exists":
    "Já existe uma conta com <email>{email}</email> aqui. Nenhuma conta nova foi criada.",
  "SignUpCodeScreen.existsWith":
    "Já existe uma conta com <email>{email}</email> aqui, que entra com {providers}. Nenhuma conta nova foi criada.",
  "SignUpCodeScreen.signInInstead": "Entrar na conta",
  "SignUpCodeScreen.expiredTitle": "Este cadastro expirou",
  "SignUpCodeScreen.expired": {
    "one":
      "Levou mais de {count} minuto, ou o código foi digitado errado vezes demais. Nada foi criado.",
    "many":
      "Levou mais de {count} de minutos, ou o código foi digitado errado vezes demais. Nada foi criado.",
    "other":
      "Levou mais de {count} minutos, ou o código foi digitado errado vezes demais. Nada foi criado.",
  },
  "SignUpCodeScreen.startAgain": "Começar de novo",
  "SignUpCodeScreen.label": "Use só o e-mail marcado com <label>{label}</label>.",
  "SignedInDevices.failed": "Não foi possível desconectar esse dispositivo",
  "SignedInDevices.savedTitle": "Cópia salva dos seus dispositivos",
  "SignedInDevices.savedBody":
    "Não foi possível falar com o servidor. Mostrando a lista salva neste dispositivo: {time}. Dispositivos conectados ou desconectados depois disso não aparecem.",
  "SignedInDevices.title": "Dispositivos conectados",
  "SignedInDevices.description":
    "Onde sua conta está conectada. Desconecte qualquer dispositivo que você não reconheça.",
  "SignedInDevices.loading": "Carregando seus dispositivos…",
  "SignedInDevices.signOutDevice": "Desconectar<device> {device}</device>",
  "SignedInDevices.signingOut": "Desconectando…",
  "SignedInDevices.signOutOthers": "Sair de todos os outros dispositivos",
  "SignedInDevices.othersTitle": "Sair de todos os outros dispositivos?",
  "SignedInDevices.othersMessage": {
    "one":
      "{count} outro dispositivo vai precisar da sua senha para entrar de novo. Este dispositivo continua conectado.",
    "many":
      "{count} de outros dispositivos vão precisar da sua senha para entrar de novo. Este dispositivo continua conectado.",
    "other":
      "{count} outros dispositivos vão precisar da sua senha para entrar de novo. Este dispositivo continua conectado.",
  },
  "SignedInDevices.signOut": "Desconectar",
  "SignedInDevices.oneTitle": "Desconectar {device}?",
  "SignedInDevices.oneMessage": "Esse dispositivo vai precisar da sua senha para entrar de novo.",
  "SignedInDevices.thisDevice": "Este dispositivo",
  "SignedInDevices.lastActive": "Ativo pela última vez <when></when>",
  "SignedInDevices.ip": "<label>Endereço IP</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "Conectar {app} · {product}",
  "ApprovalPage.title": "Conectar {app} a {product}?",
  "ApprovalPage.selfNamed":
    "O app se apresenta como “<name>{selfName}</name>”. Não verificamos esse nome.",
  "ApprovalPage.ownCredentials": "Você criou estas credenciais em {date}.",
  "ApprovalPage.signedInAs": "Você entrou como",
  "ApprovalPage.sendsBackTo": "Leva você de volta para",
  "ApprovalPage.thisComputer": "Este computador ({redirectHost})",
  "ApprovalPage.accessEnds": "O acesso termina",
  "ApprovalPage.accessEndsValue": "{date} ou quando você revogar",
  "ApprovalPage.replaces":
    "Você aprovou {app} em {date}. Quando ele se conectar de novo, esta aprovação substituirá a anterior.",
  "ApprovalPage.oneAccount":
    "Um grupo funciona com uma só conta de {app}. Se você conectar outra ao mesmo grupo, a primeira deixará de funcionar.",
  "ApprovalPage.oneGroup": "O app vai funcionar só no seu grupo “<name>{group}</name>”.",
  "ApprovalPage.group": "Grupo",
  "ApprovalPage.groupHint": "O app vai funcionar só neste grupo.",
  "ApprovalPage.access": "Acesso",
  "ApprovalPage.accessHint": "<label>{label}.</label> {text}",
  "ApprovalPage.readOnlyHint": "O app pode ler as notas do grupo. Não pode mudar nada.",
  "ApprovalPage.readWriteHint": "Ele também pode adicionar e editar notas. Não pode excluí-las.",
  "ApprovalPage.readOnlyDataHint": "O app pode ler os dados do grupo. Não pode mudar nada.",
  "ApprovalPage.readWriteDataHint": "Ele também pode adicionar e editar os dados do grupo.",
  "ApprovalPage.cannot": "O app nunca recebe sua senha, seu perfil nem seus outros grupos.",
  "ApprovalPage.data":
    "O que {app} lê é enviado à empresa responsável pelo app e tratado conforme os termos dela. Revogar o acesso impede novas leituras, mas não apaga o que já foi enviado.",
  "ApprovalPage.loopbackTitle": "Isto conecta um programa no seu computador",
  "ApprovalPage.loopback":
    "Aprove só se você estiver usando {app} neste computador agora. Outro programa pode estar usando o nome dele.",
  "ApprovalPage.startedByYou":
    "Aprove só se você mesmo acabou de iniciar isto em {app}. Se alguém enviou este link para você, cancele.",
  "ApprovalPage.password": "Sua senha",
  "ApprovalPage.passwordHint":
    "O app nunca vê sua senha. Pedimos para que ninguém mais possa aprovar um app por você.",
  "ApprovalPage.code": "Código do seu app autenticador",
  "ApprovalPage.approve": "Aprovar acesso",
  "ApprovalPage.cancel": "Cancelar",
  "ApprovalPage.groupMissing": "Escolha o grupo em que ele vai funcionar.",
  "ApprovalPage.passwordMissing": "Digite sua senha para aprovar o acesso.",
  "ApprovalPage.codeMissing": "Digite sua senha de novo e o código do seu app autenticador.",
  "ApprovalPage.codeInvalid":
    "Esse código não funcionou. Digite sua senha de novo e um código novo.",
  "ApprovalPage.lockedMinutes": {
    "one": "Muitas tentativas erradas. Tente de novo em {count} minuto.",
    "many": "Muitas tentativas erradas. Tente de novo em {count} de minutos.",
    "other": "Muitas tentativas erradas. Tente de novo em {count} minutos.",
  },
  "ApprovalPage.lockedHours": {
    "one": "Muitas tentativas erradas. Tente de novo em {count} hora.",
    "many": "Muitas tentativas erradas. Tente de novo em {count} de horas.",
    "other": "Muitas tentativas erradas. Tente de novo em {count} horas.",
  },
  "ApprovalPage.failed": "Algo deu errado do nosso lado. Nada foi aprovado. Tente de novo.",
  "ApprovalPage.expiredTitle": "Esta solicitação expirou",
  "ApprovalPage.expiredText": "Nada foi aprovado aqui. Volte ao app e conecte de novo.",
  "ApprovalPage.unknownTitle": "Não reconhecemos este app",
  "ApprovalPage.unknownText":
    "Confira o Client ID que você digitou no app. Se você excluiu as credenciais dele, crie novas.",
  "ApprovalPage.unreachableTitle": "Não conseguimos verificar este app",
  "ApprovalPage.unreachableText":
    "{app} não enviou os dados de que precisamos. Espere alguns minutos e conecte de novo pelo app.",
  "ApprovalPage.untrustedTitle": "Não dá para conectar este app assim",
  "ApprovalPage.untrustedText":
    "{app} não está na lista de apps confiáveis deste servidor. Se ele permitir que você digite um Client ID e um Client secret, crie credenciais para ele no seu perfil.",
  "ApprovalPage.redirectTitle": "O endereço de redirecionamento não confere",
  "ApprovalPage.redirectText":
    "Paramos aqui para proteger seus dados. Conecte de novo pelo app. Se isso continuar, avise quem desenvolve o app.",
  "ApprovalPage.redirectOwnText":
    "Paramos aqui para proteger seus dados. Exclua estas credenciais e crie novas com o endereço exato que o app mostra.",
  "ApprovalPage.notYoursTitle": "Estas credenciais são de outra conta",
  "ApprovalPage.notYoursText":
    "Só a conta que as criou pode aprová-las. Se ela for sua, entre com ela e conecte de novo. Se não, crie suas próprias credenciais.",
  "ApprovalPage.noGroupTitle": "Você precisa de um grupo primeiro",
  "ApprovalPage.noGroupText":
    "Um app funciona em um grupo, e você não está em nenhum. Crie um grupo e conecte de novo pelo app.",
  "ApprovalPage.noPasswordTitle": "Defina uma senha primeiro",
  "ApprovalPage.noPasswordText":
    "Para aprovar um app é preciso sua senha, e esta conta não tem uma. Defina uma no seu perfil e conecte de novo pelo app.",
  "ApprovalPage.limitTitle": "Você chegou ao limite de tokens e apps",
  "ApprovalPage.limitText":
    "Você pode ter {max} ao mesmo tempo. Revogue um que não usa mais e conecte de novo pelo app.",
  "ApprovalPage.brokenTitle": "Este link está incompleto",
  "ApprovalPage.brokenText": "Volte ao app e conecte de novo. Não use um link copiado.",
  "ApprovalPage.createGroup": "Criar um grupo",
  "ApprovalPage.openTokens": "Abrir tokens de API e apps",
  "ApprovalPage.openCredentials": "Abrir credenciais de apps",
  "ApprovalPage.openProduct": "Abrir {product}",
  "AuthScreen.demoNote":
    "Esta demo pública é apagada todo dia, e outros visitantes podem ver seu e-mail.",
  "AuthScreen.demoMore": "Mais sobre a demo",
  "AuthScreen.demoDetails":
    "Contas novas já vêm com dados de exemplo para explorar. O painel de administração da demo também é público, então até a próxima limpeza outros visitantes podem ver seu e-mail e seu endereço IP.",
  "AuthScreen.demoGuestDetails":
    "Toda conta nova, de visitante ou não, já vem com dados de exemplo para explorar. O painel de administração da demo também é público, então até a próxima limpeza outros visitantes podem ver seu e-mail e seu endereço IP.",
  "AuthScreen.tryFirst": "Experimente o app primeiro ou crie uma conta com seu e-mail.",
  "AuthScreen.invitedTitle": "Você foi convidado para um grupo",
  "AuthScreen.invitedSignIn": "Entre para ver o convite e participar.",
  "AuthScreen.invitedSignUp":
    "Crie uma conta para ver o convite e participar. Já tem conta? Então entre.",
  "AuthScreen.inviteOnlyTitle": "Você precisa de um convite",
  "AuthScreen.inviteOnly":
    "Neste servidor, só dá para criar conta com um convite. Peça a um membro que envie um link de convite para você.",
  "AuthScreen.signIn": "Entrar",
  "AuthScreen.loginOrUsername": "E-mail ou nome de usuário",
  "AuthScreen.email": "E-mail",
  "AuthScreen.signInTitle": "Que bom te ver de novo",
  "AuthScreen.signInDescription": "Entre com seu e-mail ou nome de usuário.",
  "AuthScreen.signInFailed": "Não conseguimos fazer você entrar. Tente de novo.",
  "AuthScreen.signUpTitle": "Crie sua conta",
  "AuthScreen.signUpDescription":
    "Só um e-mail e uma senha. Vamos enviar um código para confirmar seu e-mail.",
  "AuthScreen.signUpFailed": "Não foi possível criar sua conta. Tente de novo.",
  "AuthScreen.codeTitle": "Digite seu código",
  "AuthScreen.codeDescription":
    "Abra seu app autenticador e digite o código de seis dígitos que ele mostrar.",
  "AuthScreen.codeFailed": "Esse código não funcionou. Tente de novo.",
  "AuthScreen.forgotten": "Pronto. Este navegador não vai mais lembrar como você entrou.",
  "AuthScreen.lastPassword": "Da última vez, você entrou com sua senha<email> ({email})</email>.",
  "AuthScreen.lastPasskey":
    "Da última vez, você entrou com uma chave de acesso<email> ({email})</email>.",
  "AuthScreen.lastLink":
    "Da última vez, você entrou com um código por e-mail<email> ({email})</email>.",
  "AuthScreen.emailSignInCode": "Receber código de login por e-mail",
  "AuthScreen.emailSignUpCode": "Receber código de cadastro por e-mail",
  "AuthScreen.lastProvider": "Da última vez, você entrou com {provider}<email> ({email})</email>.",
  "AuthScreen.forget": "Não é você? Use outra conta",
  "AuthScreen.openProfile": "Abrir seu perfil",
  "AuthScreen.noCodeTitle": "Não precisa de código",
  "AuthScreen.noCodeText": "Este acesso não precisa de código.",
  "AuthScreen.signedInTitle": "Você já entrou",
  "AuthScreen.signedInText": "Não há nada a fazer aqui.",
  "AuthScreen.newHere": "Primeira vez aqui? <link>Crie uma conta</link>",
  "AuthScreen.haveAccount": "Já tem uma conta? <link>Entrar</link>",
  "AuthScreen.lostDevice": "Perdeu seu dispositivo? Use um código de recuperação",
  "AuthScreen.recoveryTitle": "Use um código de recuperação",
  "AuthScreen.recoveryHint":
    "Digite um dos códigos que você salvou ao ativar a verificação em duas etapas. Cada código só funciona uma vez.",
  "AuthScreen.recoveryCode": "Código de recuperação",
  "AuthScreen.recoveryMissing": "Digite um código de recuperação.",
  "AuthScreen.recoveryRejected":
    "Este código está incorreto ou já foi usado. Confira o código ou tente outro código de recuperação.",
  "AuthScreen.useAuthenticator": "Usar um código do app autenticador",
  "AuthScreen.sending": "Enviando…",
  "AuthScreen.orCreate": "ou crie uma conta",
  "AuthScreen.price": "Você começa no plano gratuito.",
  "AuthScreen.seePricing": "Ver preços",
  "AuthScreen.dataProtection": "Como seus dados são protegidos",
  "AuthScreen.createAccount": "Criar conta",
  "AuthScreen.connectSignIn": "Entre para continuar conectando o app.",
  "AuthScreen.connectSignUp": "Crie uma conta para continuar conectando o app.",
  "AuthScreen.connectAgain": "Entre de novo para continuar conectando o app.",
  "AuthScreen.continue": "Continuar",
  "AuthScreen.codeHint": "Seis dígitos do seu app autenticador.",
  "AuthScreen.forgotPassword": "Esqueceu a senha?",
  "AuthScreen.otherWays": "Outras formas de entrar",
  "AuthScreen.waitingDevice": "Esperando seu dispositivo…",
  "AuthScreen.passkey": "Entrar com chave de acesso",
  "AuthScreen.continueWith": "Continuar com {provider}",
  "Honeypot.label": "Deixe este campo em branco",
  "ConfirmSignUpScreen.failed": "Não foi possível criar sua conta",
  "AppSignInScreen.title": "Termine no app",
  "AppSignInScreen.openApp": "Você começou a entrar pelo app. Volte ao app para terminar.",
  "AppSignInScreen.signInHere": "Entrar aqui mesmo",
  "AppSignInScreen.pending": "Fazendo você entrar…",
  "ConfirmSignUpScreen.title": "Criar uma conta nova?",
  "ConfirmSignUpScreen.goneTitle": "Nada para confirmar",
  "ConfirmSignUpScreen.gone":
    "Este pedido expirou depois de dez minutos, ou você já respondeu a ele. Nenhuma conta foi criada.",
  "ConfirmSignUpScreen.backToSignIn": "Voltar para o login",
  "ConfirmSignUpScreen.unknown": "Esta conta {provider} não está vinculada a nenhuma conta aqui.",
  "ConfirmSignUpScreen.unknownColon":
    "Esta conta {provider} não está vinculada a nenhuma conta aqui:",
  "ConfirmSignUpScreen.goBack":
    "Já tem uma conta? Volte, entre do jeito de sempre e depois vincule {provider} no seu perfil. Nada foi criado ainda.",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>Já existe uma conta aqui com este e-mail, mas ele nunca foi confirmado.</strong> Se você criar uma conta nova, aquela será bloqueada: a senha dela para de funcionar e os dispositivos dela são desconectados. Para mantê-la, volte, entre com a senha dela e confirme o e-mail com o código que vamos enviar.",
  "ConfirmSignUpScreen.back": "Já tenho uma conta. Voltar para o login",
  "ConfirmSignUpScreen.creating": "Criando sua conta…",
  "ConfirmSignUpScreen.create": "Criar uma conta nova",
  "EmailScreen.verifyFailed": "Não foi possível verificar o código",
  "EmailScreen.sendFailed": "Não foi possível enviar um novo código",
  "EmailScreen.changeFailed": "Não foi possível alterar seu e-mail",
  "EmailScreen.loadFailed": "Não foi possível carregar seu e-mail",
  "EmailScreen.enterCode": "Digitar o código",
  "EmailScreen.banner": "Confirme <email>{email}</email> com o código que vamos enviar para lá.",
  "EmailScreen.tryAgain": "Tentar de novo",
  "EmailScreen.changeTitle": "Alterar e-mail",
  "EmailScreen.addTitle": "Adicionar um e-mail",
  "EmailScreen.close": "Fechar",
  "EmailScreen.cancel": "Cancelar",
  "EmailScreen.codeSent": {
    "one":
      "Digite o código do e-mail enviado para <email>{email}</email>. Ele funciona uma vez, por {count} minuto.",
    "many":
      "Digite o código do e-mail enviado para <email>{email}</email>. Ele funciona uma vez, por {count} de minutos.",
    "other":
      "Digite o código do e-mail enviado para <email>{email}</email>. Ele funciona uma vez, por {count} minutos.",
  },
  "EmailScreen.codeResent": "Um novo código está a caminho de <email>{email}</email>.",
  "EmailScreen.codeSentKeep": {
    "one":
      "Digite o código do e-mail enviado para <email>{email}</email>. Ele funciona uma vez, por {count} minuto. Até lá, você continua entrando com <current>{current}</current>.",
    "many":
      "Digite o código do e-mail enviado para <email>{email}</email>. Ele funciona uma vez, por {count} de minutos. Até lá, você continua entrando com <current>{current}</current>.",
    "other":
      "Digite o código do e-mail enviado para <email>{email}</email>. Ele funciona uma vez, por {count} minutos. Até lá, você continua entrando com <current>{current}</current>.",
  },
  "EmailScreen.verify": "Confirmar e-mail",
  "EmailScreen.noMail": "Não recebeu? <button>Enviar novo código</button>",
  "EmailScreen.changeProvider":
    "Vamos enviar um código para o novo e-mail. Seu e-mail muda assim que você digitar o código. Você continua entrando com {providers}.",
  "EmailScreen.changeKeep":
    "Vamos enviar um código para o novo e-mail. Até você digitar o código, continua entrando com <current>{current}</current>.",
  "EmailScreen.changeNew":
    "Vamos enviar um código para o novo e-mail. Depois de digitar o código, você passa a entrar com esse e-mail.",
  "EmailScreen.newAddress": "Novo e-mail",
  "EmailScreen.currentPassword": "Senha atual",
  "EmailScreen.sendCode": "Enviar código",
  "EmailScreen.verified": "Confirmado",
  "EmailScreen.notVerified": "Não confirmado",
} satisfies Catalog

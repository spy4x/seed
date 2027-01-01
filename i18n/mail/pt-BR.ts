import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Mail.sentBy": "— Enviado por",
  "Mail.signIn": "Entrar",
  "Mail.openProfile": "Abrir seu perfil",
  "Mail.openGroup": "Abrir o grupo",
  "Mail.dontShare": "Não compartilhe este código. {host} nunca vai pedir esse código a você.",
  "PasswordResetMail.subject": "Seu código para redefinir a senha",
  "PasswordResetMail.asked":
    "Alguém pediu para redefinir a senha da sua conta em {host}. Digite este código na aba em que fez o pedido:",
  "PasswordResetMail.valid": {
    "one":
      "Ele só funciona uma vez, por {count} minuto. Ao usá-lo, você sai da conta em todos os dispositivos.",
    "many":
      "Ele só funciona uma vez, por {count} minutos. Ao usá-lo, você sai da conta em todos os dispositivos.",
    "other":
      "Ele só funciona uma vez, por {count} minutos. Ao usá-lo, você sai da conta em todos os dispositivos.",
  },
  "PasswordResetMail.ignore": "Se não foi você, ignore este e-mail. Sua senha continua a mesma.",
  "PasswordResetNoticeMail.subject": "Redefina sua senha",
  "PasswordResetNoticeMail.asked":
    "A equipe de {host} enviou este e-mail para você escolher uma senha nova para a sua conta.",
  "PasswordResetNoticeMail.how":
    "Abra a página abaixo e digite este e-mail. Lá, você recebe um código e escolhe a senha nova.",
  "PasswordResetNoticeMail.button": "Redefinir a senha",
  "PasswordResetNoticeMail.ignore":
    "Se você não quer uma senha nova, ignore este e-mail. Sua senha não vai mudar.",
  "SignInCodeMail.subject": "Seu código para entrar em {host}",
  "SignInCodeMail.asked":
    "Alguém pediu para entrar em {host} com este e-mail em {when}. Digite este código na aba em que fez o pedido:",
  "SignInCodeMail.valid": {
    "one":
      "Ele só funciona uma vez, por {count} minuto. Se ainda não houver uma conta com este e-mail, ele cria uma.",
    "many":
      "Ele só funciona uma vez, por {count} minutos. Se ainda não houver uma conta com este e-mail, ele cria uma.",
    "other":
      "Ele só funciona uma vez, por {count} minutos. Se ainda não houver uma conta com este e-mail, ele cria uma.",
  },
  "SignInCodeMail.ignore":
    "Se não foi você, ignore este e-mail. Ninguém consegue entrar sem o código.",
  "EmailCodeMail.subject": "Seu código para confirmar o e-mail",
  "EmailCodeMail.asked": "Digite este código em {host} para confirmar seu e-mail.",
  "EmailCodeMail.valid": {
    "one": "Ele vale uma única vez, por {count} minuto.",
    "many": "Ele vale uma única vez, por {count} minutos.",
    "other": "Ele vale uma única vez, por {count} minutos.",
  },
  "EmailCodeMail.ignore": "Se não foi você, ignore este e-mail. Nada vai mudar.",
  "EmailCodeMail.label":
    "Este código é do cadastro marcado com {label}. Use-o só se a página de cadastro mostrar a mesma marca.",
  "InvitationMail.subject": "Um convite para o grupo “{group}”",
  "InvitationMail.invited":
    "<strong>{who}</strong> convidou você para entrar no grupo “{group}” em {host} como {role}.",
  "InvitationMail.invitedNoName":
    "Você recebeu um convite para entrar no grupo “{group}” em {host} como {role}.",
  "InvitationMail.open": {
    "one": "Abra o convite em até {count} dia para aceitar ou recusar.",
    "many": "Abra o convite em até {count} dias para aceitar ou recusar.",
    "other": "Abra o convite em até {count} dias para aceitar ou recusar.",
  },
  "InvitationMail.button": "Abrir o convite",
  "InvitationMail.account":
    "O convite é para este e-mail, então aceite pela conta que usa este endereço.",
  "InvitationMail.ignore": "Se não quiser entrar, é só ignorar este e-mail.",
  "AccountDeletionMail.subject": "Sua conta será excluída em {date}",
  "AccountDeletionMail.asked":
    "Como você pediu, sua conta em {host} será excluída de vez em <strong>{date}</strong>.",
  "AccountDeletionMail.keep": "Mudou de ideia? Entre antes dessa data para manter sua conta.",
  "AccountDeletionMail.notYou":
    "Se não foi você, entre agora para manter sua conta e depois troque sua senha.",
  "AccountRestoredMail.subject": "Sua conta não será mais excluída",
  "AccountRestoredMail.restored":
    "Alguém entrou na sua conta em {host}, então ela não será mais excluída.",
  "AccountRestoredMail.notYou":
    "Se não foi você, entre, troque sua senha e peça a exclusão da conta de novo.",
  "DataExportReadyMail.subject": "Seus dados estão prontos",
  "DataExportReadyMail.ready": "Baixe pelo seu perfil até <strong>{date}</strong>.",
  "DataExportReadyMail.notYou":
    "Se não foi você, troque sua senha e saia da conta nos outros dispositivos.",
  "SignInMethodMail.passkeyAddedSubject": "Uma chave de acesso foi adicionada à sua conta",
  "SignInMethodMail.passkeyAdded":
    "Uma chave de acesso foi adicionada à sua conta em {host} em {when}. A partir de agora, ela pode ser usada para entrar.",
  "SignInMethodMail.passkeyAddedNotYou":
    "Se não foi você, remova a chave de acesso no seu perfil e troque sua senha.",
  "SignInMethodMail.passkeyRemovedSubject": "Uma chave de acesso foi removida da sua conta",
  "SignInMethodMail.passkeyRemoved":
    "Uma chave de acesso foi removida da sua conta em {host} em {when}. Ela não serve mais para entrar.",
  "SignInMethodMail.passkeyRemovedNotYou":
    "Se não foi você, entre, troque sua senha e adicione sua chave de acesso de novo.",
  "SignInMethodMail.linkedSubject": "{provider} foi vinculado à sua conta",
  "SignInMethodMail.linked":
    "{provider} foi vinculado à sua conta em {host} em {when}. Agora você pode entrar com ele.",
  "SignInMethodMail.linkedNotYou":
    "Se não foi você, desvincule {provider} no seu perfil e troque sua senha.",
  "SignInMethodMail.unlinkedSubject": "{provider} foi desvinculado da sua conta",
  "SignInMethodMail.unlinked":
    "{provider} foi desvinculado da sua conta em {host} em {when}. Você não pode mais entrar com ele.",
  "SignInMethodMail.unlinkedNotYou":
    "Se não foi você, entre, troque sua senha e vincule {provider} de novo.",
  "EmailChangedMail.subject": "Seu e-mail para entrar foi alterado",
  "EmailChangedMail.changed": "O e-mail para entrar da sua conta em {host} foi alterado em {when}.",
  "EmailChangedMail.notYou":
    "Se não foi você, entre com outra forma de entrar para alterá-lo de volta e troque sua senha, ou entre em contato com a equipe responsável por {host}.",
  "ApiTokenMail.subject": "Um novo token de API foi criado",
  "ApiTokenMail.created": "Um token de API chamado “{name}” foi criado para sua conta em {host}.",
  "ApiTokenMail.readUntil": "Ele pode ler o grupo “{group}” e expira em {date}.",
  "ApiTokenMail.readForever": "Ele pode ler o grupo “{group}” e não expira.",
  "ApiTokenMail.writeUntil": "Ele pode ler e alterar o grupo “{group}” e expira em {date}.",
  "ApiTokenMail.writeForever": "Ele pode ler e alterar o grupo “{group}” e não expira.",
  "ApiTokenMail.notYou":
    "Se não foi você, revogue o token no seu perfil e troque sua senha. Trocar a senha revoga todos os tokens de API e o acesso de todos os apps.",
  "AppApprovedMail.subject": "Um app foi aprovado para usar sua conta",
  "AppApprovedMail.approved": "Em {when}, {app} foi aprovado para sua conta em {host}.",
  "AppApprovedMail.read": "Ele pode ler o grupo “{group}” até {date}.",
  "AppApprovedMail.write": "Ele pode ler e alterar o grupo “{group}” até {date}.",
  "AppApprovedMail.data": "O que ele lê é enviado à empresa responsável pelo app.",
  "AppApprovedMail.notYou":
    "Se não foi você, revogue o acesso dele no seu perfil e troque sua senha. Trocar a senha revoga todos os tokens de API e o acesso de todos os apps.",
  "AppCredentialsMail.subject": "Novas credenciais de app na sua conta em {host}",
  "AppCredentialsMail.created":
    "Credenciais com o nome “{name}” foram criadas em {date}. Um app pode usá-las para pedir acesso à sua conta. Nada pode ler seus dados até você aprovar.",
  "AppCredentialsMail.sendsBackTo": "O app vai levar você de volta para {host}.",
  "AppCredentialsMail.notYou":
    "Se não foi você, troque sua senha e exclua as credenciais no seu perfil.",
  "PersonalBillingMail.trialWhat":
    "Seu teste grátis do plano {plan} termina em <strong>{date}</strong>.",
  "PersonalBillingMail.trialWithCard":
    "Depois disso, a assinatura começa e o seu cartão é cobrado. Para evitar a cobrança, cancele antes dessa data no seu perfil.",
  "PersonalBillingMail.trialWithoutCard":
    "Para manter o plano, adicione um cartão no seu perfil antes dessa data. Quando o período de teste terminar, a assinatura começa e o cartão é cobrado. Sem cartão, você passa para o plano gratuito.",
  "PersonalBillingMail.paymentWhat": "Um pagamento do seu plano {plan} falhou.",
  "PersonalBillingMail.paymentKept":
    "Você mantém o plano até <strong>{date}</strong> enquanto tentamos cobrar de novo. Para continuar com ele depois disso, atualize o cartão no seu perfil.",
  "PersonalBillingMail.paymentFree":
    "Agora você está no plano gratuito. Para recuperar o plano, atualize o cartão no seu perfil.",
  "PersonalBillingMail.planWhat":
    "Seu plano {plan} foi cancelado e termina em <strong>{date}</strong>. Depois disso, você passa para o plano gratuito.",
  "PersonalBillingMail.planNext": "Mudou de ideia? Renove no seu perfil antes dessa data.",

  "BillingNoticeMail.paidPlan": "pago",
  "BillingNoticeMail.trialSubject": "Seu teste grátis do plano {plan} termina em {date}",
  "BillingNoticeMail.trialWhat":
    "O teste grátis do plano {plan} no grupo “{group}” termina em <strong>{date}</strong>.",
  "BillingNoticeMail.trialWithCard":
    "Depois disso, a assinatura começa e o seu cartão é cobrado. Para evitar a cobrança, cancele antes dessa data na página do grupo.",
  "BillingNoticeMail.trialWithoutCard":
    "Para manter o plano, adicione um cartão na página do grupo antes dessa data. Aí a assinatura começa e o cartão é cobrado. Sem cartão, o grupo passa para o plano gratuito.",
  "BillingNoticeMail.paymentSubject": "Um pagamento do plano {plan} falhou",
  "BillingNoticeMail.paymentWhat": "Um pagamento do plano {plan} do grupo “{group}” falhou.",
  "BillingNoticeMail.paymentKept":
    "Você mantém o plano até <strong>{date}</strong> enquanto tentamos cobrar de novo. Para continuar com ele depois disso, atualize o cartão na página do grupo.",
  "BillingNoticeMail.paymentFree":
    "Agora o grupo está no plano gratuito. Para recuperar o plano, atualize o cartão na página do grupo.",
  "BillingNoticeMail.planSubject": "Seu plano {plan} termina em {date}",
  "BillingNoticeMail.planWhat":
    "O plano {plan} do grupo “{group}” foi cancelado e termina em <strong>{date}</strong>. Depois disso, o grupo passa para o plano gratuito.",
  "BillingNoticeMail.planNext": "Mudou de ideia? Renove na página do grupo antes dessa data.",
  "GiftEndingMail.subject": "Seu plano {plan} de presente termina em {date}",
  "GiftEndingMail.what":
    "O plano {plan} do grupo “{group}” é um presente, sem custo, e termina em <strong>{date}</strong>.",
  "GiftEndingMail.next":
    "Depois disso, o grupo volta ao próprio plano: o gratuito, a menos que você assine na página do grupo.",
  "FeedbackReplyMail.subject": "Resposta ao seu feedback sobre {host}",
  "FeedbackReplyMail.intro": "Esta é a nossa resposta ao feedback que você enviou de {host}:",
  "FeedbackReplyMail.yours": "Você escreveu:",
  "SubscriberConfirmMail.subject": "Confirme sua inscrição em {host}",
  "SubscriberConfirmMail.asked": "Alguém inscreveu este e-mail para receber novidades de {host}.",
  "SubscriberConfirmMail.within": "Confirme em até três dias para começar a receber.",
  "SubscriberConfirmMail.button": "Confirmar",
  "SubscriberConfirmMail.ignore":
    "Se não foi você, ignore este e-mail. Não vamos mandar nada para você.",
  "SubscriberWelcomeMail.subject": "Sua inscrição em {host} está confirmada",
  "SubscriberWelcomeMail.subscribed": "Pronto, você vai receber as novidades de {host}.",
  "SubscriberWelcomeMail.reason": "Você recebeu este e-mail porque se inscreveu em {host}.",
  "SubscriberWelcomeMail.unsubscribe": "Cancelar inscrição",
  "SubscriberIssue.reason": "Você recebeu este e-mail porque se inscreveu em {host}.",
  "SubscriberIssue.readPost": "Ler o post",
  "SubscriberIssue.inShort": "Em resumo",
  "WeeklyDigestMail.subject": "Sua semana nos grupos",
  "WeeklyDigestMail.intro":
    "Veja o que outras pessoas fizeram nos seus grupos em {host} desde o seu último resumo.",
  "WeeklyDigestMail.group": "<strong>{group}</strong>: {changes}.",
  "WeeklyDigestMail.created": {
    "one": "{count} nota nova",
    "many": "{count} de notas novas",
    "other": "{count} notas novas",
  },
  "WeeklyDigestMail.edited": {
    "one": "{count} nota editada",
    "many": "{count} de notas editadas",
    "other": "{count} notas editadas",
  },
  "WeeklyDigestMail.joined": {
    "one": "{count} pessoa entrou",
    "many": "{count} de pessoas entraram",
    "other": "{count} pessoas entraram",
  },
  "WeeklyDigestMail.more": {
    "one": "Também houve novidades em mais {count} grupo.",
    "many": "Também houve novidades em mais {count} de grupos.",
    "other": "Também houve novidades em mais {count} grupos.",
  },
  "WeeklyDigestMail.allGroups": "Ver todos os seus grupos",
  "WeeklyDigestMail.why":
    "Você está recebendo este e-mail porque ativou o resumo semanal. Dá para desativar com um clique:",
  "WeeklyDigestMail.unsubscribe": "Desativar o resumo semanal",
} satisfies Catalog

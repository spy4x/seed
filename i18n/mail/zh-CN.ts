import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Mail.sentBy": "— 发自",
  "Mail.signIn": "登录",
  "Mail.openProfile": "打开个人资料",
  "Mail.openGroup": "打开群组",
  "Mail.dontShare": "不要把这个验证码告诉任何人。{host} 绝不会向你索要它。",
  "PasswordResetMail.subject": "你的重置密码验证码",
  "PasswordResetMail.asked":
    "有人请求重置你在 {host} 的账号密码。请在发起请求的标签页中输入这个验证码：",
  "PasswordResetMail.valid": {
    "other": "验证码只能使用一次，{count} 分钟内有效。使用后，你会在所有设备上退出登录。",
  },
  "PasswordResetMail.ignore": "如果这不是你本人的操作，请忽略这封邮件，你的密码不会改变。",
  "PasswordResetNoticeMail.subject": "重置你的密码",
  "PasswordResetNoticeMail.asked": "这封邮件由 {host} 团队发送，方便你为账号设置新密码。",
  "PasswordResetNoticeMail.how":
    "打开下方页面，输入这个邮箱地址。我们会给你发送验证码，然后你就可以设置新密码。",
  "PasswordResetNoticeMail.button": "重置密码",
  "PasswordResetNoticeMail.ignore": "如果你不需要新密码，请忽略这封邮件，你的密码不会改变。",
  "SignInCodeMail.subject": "你的 {host} 登录验证码",
  "SignInCodeMail.asked":
    "有人于{when}请求用这个邮箱登录 {host}。请在发起请求的标签页中输入这个验证码：",
  "SignInCodeMail.valid": {
    "other": "验证码只能使用一次，{count} 分钟内有效。如果这个邮箱还没有账号，会为你创建一个。",
  },
  "SignInCodeMail.ignore":
    "如果这不是你本人的操作，请忽略这封邮件。没有这个验证码，任何人都无法登录。",
  "EmailCodeMail.subject": "你的邮箱验证码",
  "EmailCodeMail.asked": "请在 {host} 输入此验证码，以验证你的邮箱。",
  "EmailCodeMail.valid": {
    "other": "验证码只能使用一次，{count} 分钟内有效。",
  },
  "EmailCodeMail.ignore": "如果这不是你本人的操作，请忽略这封邮件，什么都不会改变。",
  "EmailCodeMail.label": "此验证码属于标记为 {label} 的注册。只有注册页面显示相同标记时才使用它。",
  "InvitationMail.subject": "你受邀加入“{group}”",
  "InvitationMail.invited": "<strong>{who}</strong>邀请你以{role}身份加入 {host} 上的“{group}”。",
  "InvitationMail.invitedNoName": "你受邀以{role}身份加入 {host} 上的“{group}”。",
  "InvitationMail.open": {
    "other": "请在 {count} 天内打开邀请，选择接受或拒绝。",
  },
  "InvitationMail.button": "打开邀请",
  "InvitationMail.account": "这份邀请是发给这个邮箱的，请用绑定这个邮箱的账号接受邀请。",
  "InvitationMail.ignore": "如果你不想加入，忽略这封邮件即可。",
  "AccountDeletionMail.subject": "你的账号将于{date}删除",
  "AccountDeletionMail.asked":
    "按照你的请求，你在 {host} 的账号将于<strong>{date}</strong>永久删除。",
  "AccountDeletionMail.keep": "改变主意了？在此之前登录即可保留你的账号。",
  "AccountDeletionMail.notYou": "如果这不是你本人的操作，请立即登录以保留账号，然后修改密码。",
  "AccountRestoredMail.subject": "你的账号不会被删除了",
  "AccountRestoredMail.restored": "有人登录了你在 {host} 的账号，因此账号不会被删除。",
  "AccountRestoredMail.notYou": "如果这不是你本人，请登录、修改密码，然后重新删除账号。",
  "DataExportReadyMail.subject": "你的数据已准备好",
  "DataExportReadyMail.ready": "<strong>{date}</strong>之前，你可以在个人资料中下载。",
  "DataExportReadyMail.notYou": "如果这不是你本人的操作，请修改密码，并在其他设备上退出登录。",
  "SignInMethodMail.passkeyAddedSubject": "你的账号添加了一个通行密钥",
  "SignInMethodMail.passkeyAdded":
    "{when}，你在 {host} 的账号添加了一个通行密钥，现在可以用它登录。",
  "SignInMethodMail.passkeyAddedNotYou":
    "如果这不是你本人，请在个人资料中移除该通行密钥，并修改密码。",
  "SignInMethodMail.passkeyRemovedSubject": "你的账号移除了一个通行密钥",
  "SignInMethodMail.passkeyRemoved":
    "{when}，你在 {host} 的账号移除了一个通行密钥，之后无法再用它登录。",
  "SignInMethodMail.passkeyRemovedNotYou":
    "如果这不是你本人，请登录、修改密码，然后重新添加你的通行密钥。",
  "SignInMethodMail.linkedSubject": "你的账号已关联 {provider}",
  "SignInMethodMail.linked": "{when}，你在 {host} 的账号关联了 {provider}，现在可以用它登录。",
  "SignInMethodMail.linkedNotYou":
    "如果这不是你本人，请在个人资料中取消关联 {provider}，并修改密码。",
  "SignInMethodMail.unlinkedSubject": "你的账号已取消关联 {provider}",
  "SignInMethodMail.unlinked":
    "{when}，你在 {host} 的账号取消关联了 {provider}，之后无法再用它登录。",
  "SignInMethodMail.unlinkedNotYou":
    "如果这不是你本人，请登录、修改密码，然后重新关联 {provider}。",
  "EmailChangedMail.subject": "你的登录邮箱已更改",
  "EmailChangedMail.changed": "{when}，你在 {host} 的账号更改了登录邮箱。",
  "EmailChangedMail.notYou":
    "如果这不是你本人，请使用其他方式登录以改回原邮箱并修改密码，或联系 {host} 的团队。",
  "ApiTokenMail.subject": "已创建新的 API 令牌",
  "ApiTokenMail.created": "你在 {host} 的账号创建了一个名为“{name}”的 API 令牌。",
  "ApiTokenMail.readUntil": "它可以读取群组“{group}”，将于{date}过期。",
  "ApiTokenMail.readForever": "它可以读取群组“{group}”，永不过期。",
  "ApiTokenMail.writeUntil": "它可以读取和修改群组“{group}”，将于{date}过期。",
  "ApiTokenMail.writeForever": "它可以读取和修改群组“{group}”，永不过期。",
  "ApiTokenMail.notYou":
    "如果这不是你本人，请在个人资料中撤销该令牌，并修改密码。修改密码会撤销所有 API 令牌和所有应用的访问权限。",
  "AppApprovedMail.subject": "已批准一个应用使用你的账号",
  "AppApprovedMail.approved": "{when}，{app} 获准使用你在 {host} 的账号。",
  "AppApprovedMail.read": "它可以读取群组“{group}”，有效期至{date}。",
  "AppApprovedMail.write": "它可以读取和修改群组“{group}”，有效期至{date}。",
  "AppApprovedMail.data": "它读取的内容会发送给提供该应用的公司。",
  "AppApprovedMail.notYou":
    "如果这不是你本人，请在个人资料中撤销它的访问权限，并修改密码。修改密码会撤销所有 API 令牌和所有应用的访问权限。",
  "AppCredentialsMail.subject": "你在 {host} 的账号有新的应用凭据",
  "AppCredentialsMail.created":
    "名为“{name}”的凭据已于{date}创建。应用可以用它请求访问你的账号。在你批准之前，任何应用都无法读取你的数据。",
  "AppCredentialsMail.sendsBackTo": "应用会将你带回 {host}。",
  "AppCredentialsMail.notYou": "如果这不是你本人，请修改密码，并在个人资料中删除这组凭据。",
  "PersonalBillingMail.trialWhat": "你的 {plan} 试用期将于<strong>{date}</strong>结束。",
  "PersonalBillingMail.trialWithCard":
    "届时订阅将开始，并从你的银行卡扣款。如果不想继续，请在此之前到个人资料页取消。",
  "PersonalBillingMail.trialWithoutCard":
    "如果想保留这个套餐，请在此之前到个人资料页添加银行卡。试用期结束时，订阅将开始，并从你的银行卡扣款。如果没有添加银行卡，你会转为免费版。",
  "PersonalBillingMail.paymentWhat": "你的 {plan} 套餐有一笔付款失败了。",
  "PersonalBillingMail.paymentKept":
    "我们会重新尝试扣款，在<strong>{date}</strong>之前你仍可继续使用这个套餐。如果之后还想继续使用，请到个人资料页更新银行卡。",
  "PersonalBillingMail.paymentFree": "你现已转为免费版。如果想恢复套餐，请到个人资料页更新银行卡。",
  "PersonalBillingMail.planWhat":
    "你的 {plan} 套餐已取消，将于<strong>{date}</strong>结束，之后你会转为免费版。",
  "PersonalBillingMail.planNext": "改变主意了？在此之前到个人资料页续订即可。",

  "BillingNoticeMail.paidPlan": "付费",
  "BillingNoticeMail.trialSubject": "你的 {plan} 试用期将于{date}结束",
  "BillingNoticeMail.trialWhat": "“{group}”的 {plan} 试用期将于<strong>{date}</strong>结束。",
  "BillingNoticeMail.trialWithCard":
    "届时订阅将开始，并从你的银行卡扣款。如果不想继续，请在此之前到群组页面取消。",
  "BillingNoticeMail.trialWithoutCard":
    "如果想保留这个套餐，请在此之前到群组页面添加银行卡。届时订阅将开始，并从你的银行卡扣款。如果没有添加银行卡，群组会转为免费版。",
  "BillingNoticeMail.paymentSubject": "{plan} 的一笔付款失败了",
  "BillingNoticeMail.paymentWhat": "“{group}”的 {plan} 套餐有一笔付款失败了。",
  "BillingNoticeMail.paymentKept":
    "我们会重新尝试扣款，在<strong>{date}</strong>之前你仍可继续使用这个套餐。如果之后还想继续使用，请到群组页面更新银行卡。",
  "BillingNoticeMail.paymentFree": "群组现已转为免费版。如果想恢复套餐，请到群组页面更新银行卡。",
  "BillingNoticeMail.planSubject": "你的 {plan} 套餐将于{date}结束",
  "BillingNoticeMail.planWhat":
    "“{group}”的 {plan} 套餐已取消，将于<strong>{date}</strong>结束，之后群组会转为免费版。",
  "BillingNoticeMail.planNext": "改变主意了？在此之前到群组页面续订即可。",
  "GiftEndingMail.subject": "你获赠的 {plan} 套餐将于{date}结束",
  "GiftEndingMail.what": "“{group}”的 {plan} 套餐为免费赠送，将于<strong>{date}</strong>结束。",
  "GiftEndingMail.next": "之后群组会恢复为自己的套餐：除非你在群组页面订阅，否则将是免费版。",
  "FeedbackReplyMail.subject": "回复你对 {host} 的反馈",
  "FeedbackReplyMail.intro": "这是我们对你从 {host} 发来的反馈的回复：",
  "FeedbackReplyMail.yours": "你写道：",
  "SubscriberConfirmMail.subject": "确认订阅 {host}",
  "SubscriberConfirmMail.asked": "有人用这个邮箱订阅了 {host} 的动态。",
  "SubscriberConfirmMail.within": "请在三天内确认，之后就会开始收到邮件。",
  "SubscriberConfirmMail.button": "确认订阅",
  "SubscriberConfirmMail.ignore":
    "如果这不是你本人的操作，请忽略这封邮件，我们不会给你发送任何内容。",
  "SubscriberWelcomeMail.subject": "你已订阅 {host}",
  "SubscriberWelcomeMail.subscribed": "你已订阅 {host} 的动态。",
  "SubscriberWelcomeMail.reason": "你收到这封邮件，是因为你在 {host} 订阅了邮件简报。",
  "SubscriberWelcomeMail.unsubscribe": "退订",
  "SubscriberIssue.reason": "你收到这封邮件，是因为你在 {host} 订阅了邮件简报。",
  "SubscriberIssue.readPost": "阅读全文",
  "SubscriberIssue.inShort": "简而言之",
  "WeeklyDigestMail.subject": "你的群组本周动态",
  "WeeklyDigestMail.intro": "自上次摘要以来，你在 {host} 的群组里有这些来自其他成员的动态。",
  "WeeklyDigestMail.group": "<strong>{group}</strong>：{changes}。",
  "WeeklyDigestMail.created": {
    "other": "{count} 条新笔记",
  },
  "WeeklyDigestMail.edited": {
    "other": "{count} 条笔记有更新",
  },
  "WeeklyDigestMail.joined": {
    "other": "{count} 位新成员加入",
  },
  "WeeklyDigestMail.more": {
    "other": "另外还有 {count} 个群组有动态。",
  },
  "WeeklyDigestMail.allGroups": "查看全部群组",
  "WeeklyDigestMail.why": "你收到这封邮件，是因为你开启了每周摘要。一键即可关闭：",
  "WeeklyDigestMail.unsubscribe": "关闭每周摘要",
} satisfies Catalog

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Mail.sentBy": "— Sent by",
  "Mail.signIn": "Sign in",
  "Mail.openProfile": "Open your profile",
  "Mail.openGroup": "Open the group",
  "Mail.dontShare": "Don't share this code. {host} will never ask you for it.",
  "PasswordResetMail.subject": "Your code to reset your password",
  "PasswordResetMail.asked":
    "Someone asked to reset the password of your account at {host}. Enter this code in the tab where you asked:",
  "PasswordResetMail.valid": {
    "one": "It works once, for {count} minute. Using it signs you out on every device.",
    "other": "It works once, for {count} minutes. Using it signs you out on every device.",
  },
  "PasswordResetMail.ignore":
    "If you didn't ask for this, ignore this email. Your password won't change.",
  "PasswordResetNoticeMail.subject": "Reset your password",
  "PasswordResetNoticeMail.asked":
    "The team behind {host} sent you this so you can choose a new password for your account.",
  "PasswordResetNoticeMail.how":
    "Open the page below and enter this email. We'll send you a code there, and you choose the new password.",
  "PasswordResetNoticeMail.button": "Reset your password",
  "PasswordResetNoticeMail.ignore":
    "If you don't want a new password, ignore this email. Your password won't change.",
  "SignInCodeMail.subject": "Your sign-in code for {host}",
  "SignInCodeMail.asked":
    "Someone asked to sign in to {host} with this email on {when}. Enter this code in the tab where you asked:",
  "SignInCodeMail.valid": {
    "one": "It works once, for {count} minute. If no account uses this email yet, it creates one.",
    "other":
      "It works once, for {count} minutes. If no account uses this email yet, it creates one.",
  },
  "SignInCodeMail.ignore":
    "If you didn't ask for this, ignore this email. Nobody can sign in without the code.",
  "EmailCodeMail.subject": "Your code to confirm your email",
  "EmailCodeMail.asked": "Enter this code at {host} to confirm your email.",
  "EmailCodeMail.valid": {
    "one": "It works once, for {count} minute.",
    "other": "It works once, for {count} minutes.",
  },
  "EmailCodeMail.ignore": "If you didn't ask for this, ignore this email. Nothing will change.",
  "EmailCodeMail.label":
    "This code answers the sign-up marked {label}. Use it only if the sign-up page shows the same mark.",
  "InvitationMail.subject": 'You\'re invited to join "{group}"',
  "InvitationMail.invited":
    '<strong>{who}</strong> invited you to join "{group}" at {host} as {role}.',
  "InvitationMail.invitedNoName": 'You\'re invited to join "{group}" at {host} as {role}.',
  "InvitationMail.open": {
    "one": "Open the invitation within {count} day to accept or decline it.",
    "other": "Open the invitation within {count} days to accept or decline it.",
  },
  "InvitationMail.button": "Open the invitation",
  "InvitationMail.account":
    "The invitation is for this email, so accept it from the account that uses this email.",
  "InvitationMail.ignore": "If you don't want to join, just ignore this email.",
  "AccountDeletionMail.subject": "Your account will be deleted on {date}",
  "AccountDeletionMail.asked":
    "As you asked, your account at {host} will be deleted for good on <strong>{date}</strong>.",
  "AccountDeletionMail.keep": "Changed your mind? Sign in before then to keep your account.",
  "AccountDeletionMail.notYou":
    "If you didn't ask for this, sign in now to keep your account, then change your password.",
  "AccountRestoredMail.subject": "Your account won't be deleted",
  "AccountRestoredMail.restored":
    "Someone signed in to your account at {host}, so it won't be deleted after all.",
  "AccountRestoredMail.notYou":
    "If this wasn't you, sign in, change your password and delete your account again.",
  "DataExportReadyMail.subject": "Your data is ready",
  "DataExportReadyMail.ready": "Download it from your profile until <strong>{date}</strong>.",
  "DataExportReadyMail.notYou":
    "If you didn't ask for this, change your password and sign out of your other devices.",
  "SignInMethodMail.passkeyAddedSubject": "A passkey was added to your account",
  "SignInMethodMail.passkeyAdded":
    "A passkey was added to your account at {host} on {when}. It can now be used to sign in.",
  "SignInMethodMail.passkeyAddedNotYou":
    "If this wasn't you, remove the passkey in your profile and change your password.",
  "SignInMethodMail.passkeyRemovedSubject": "A passkey was removed from your account",
  "SignInMethodMail.passkeyRemoved":
    "A passkey was removed from your account at {host} on {when}. It can no longer be used to sign in.",
  "SignInMethodMail.passkeyRemovedNotYou":
    "If this wasn't you, sign in, change your password and add your passkey again.",
  "SignInMethodMail.linkedSubject": "{provider} was linked to your account",
  "SignInMethodMail.linked":
    "{provider} was linked to your account at {host} on {when}. You can now sign in with it.",
  "SignInMethodMail.linkedNotYou":
    "If this wasn't you, unlink {provider} in your profile and change your password.",
  "SignInMethodMail.unlinkedSubject": "{provider} was unlinked from your account",
  "SignInMethodMail.unlinked":
    "{provider} was unlinked from your account at {host} on {when}. You can no longer sign in with it.",
  "SignInMethodMail.unlinkedNotYou":
    "If this wasn't you, sign in, change your password and link {provider} again.",
  "EmailChangedMail.subject": "Your sign-in email was changed",
  "EmailChangedMail.changed": "The sign-in email for your account at {host} was changed on {when}.",
  "EmailChangedMail.notYou":
    "If this wasn't you, sign in with another method to change it back and change your password, or contact the team behind {host}.",
  "ApiTokenMail.subject": "A new API token was created",
  "ApiTokenMail.created": 'An API token named "{name}" was created for your account at {host}.',
  "ApiTokenMail.readUntil": 'It can read the group "{group}" and expires on {date}.',
  "ApiTokenMail.readForever": 'It can read the group "{group}" and never expires.',
  "ApiTokenMail.writeUntil": 'It can read and change the group "{group}" and expires on {date}.',
  "ApiTokenMail.writeForever": 'It can read and change the group "{group}" and never expires.',
  "ApiTokenMail.notYou":
    "If this wasn't you, revoke the token in your profile and change your password. Changing it revokes every API token and app.",
  "AppApprovedMail.subject": "An app was approved to use your account",
  "AppApprovedMail.approved": "{app} was approved for your account at {host} on {when}.",
  "AppApprovedMail.read": 'It can read the group "{group}" until {date}.',
  "AppApprovedMail.write": 'It can read and change the group "{group}" until {date}.',
  "AppApprovedMail.data": "What it reads is sent to the company behind it.",
  "AppApprovedMail.notYou":
    "If this wasn't you, revoke its access in your profile and change your password. Changing it revokes every API token and app.",
  "AppCredentialsMail.subject": "New app credentials on your {host} account",
  "AppCredentialsMail.created":
    'Credentials named "{name}" were created on {date}. An app can use them to ask for access to your account. Nothing can read your data until you approve it.',
  "AppCredentialsMail.sendsBackTo": "It will send you back to {host}.",
  "AppCredentialsMail.notYou":
    "If this wasn't you, change your password and delete the credentials in your profile.",
  "PersonalBillingMail.trialWhat": "Your {plan} trial ends on <strong>{date}</strong>.",
  "PersonalBillingMail.trialWithCard":
    "Your subscription then starts and your card is charged automatically. To avoid the charge, cancel in your profile before then.",
  "PersonalBillingMail.trialWithoutCard":
    "To keep your plan, add a card in your profile before then. When the trial ends, your subscription starts and your card is charged. Without a card, you switch to the free plan.",
  "PersonalBillingMail.paymentWhat": "A payment for your {plan} plan failed.",
  "PersonalBillingMail.paymentKept":
    "You keep your plan until <strong>{date}</strong> while we retry the payment. To keep it after that, update your card in your profile.",
  "PersonalBillingMail.paymentFree":
    "You are now on the free plan. To get your plan back, update your card in your profile.",
  "PersonalBillingMail.planWhat":
    "Your {plan} plan was cancelled and ends on <strong>{date}</strong>. You then switch to the free plan.",
  "PersonalBillingMail.planNext": "Changed your mind? Renew it in your profile before then.",

  "BillingNoticeMail.paidPlan": "paid",
  "BillingNoticeMail.trialSubject": "Your {plan} trial ends on {date}",
  "BillingNoticeMail.trialWhat": 'The {plan} trial for "{group}" ends on <strong>{date}</strong>.',
  "BillingNoticeMail.trialWithCard":
    "Then the subscription starts and your card is charged. To stop it, cancel before then on the group's page.",
  "BillingNoticeMail.trialWithoutCard":
    "To keep the plan, add a card on the group's page before then. The subscription then starts and your card is charged. Without a card, the group moves to the free plan.",
  "BillingNoticeMail.paymentSubject": "A payment for {plan} failed",
  "BillingNoticeMail.paymentWhat": 'A payment for the {plan} plan of "{group}" failed.',
  "BillingNoticeMail.paymentKept":
    "You keep the plan until <strong>{date}</strong> while we try the payment again. To keep it after that, update the card on the group's page.",
  "BillingNoticeMail.paymentFree":
    "The group is now on the free plan. To get the plan back, update the card on the group's page.",
  "BillingNoticeMail.planSubject": "Your {plan} plan ends on {date}",
  "BillingNoticeMail.planWhat":
    'The {plan} plan of "{group}" was cancelled and ends on <strong>{date}</strong>. Then the group moves to the free plan.',
  "BillingNoticeMail.planNext": "Changed your mind? Renew it on the group's page before then.",
  "GiftEndingMail.subject": "Your free {plan} plan ends on {date}",
  "GiftEndingMail.what":
    'The {plan} plan of "{group}" is a gift, free of charge, and it ends on <strong>{date}</strong>.',
  "GiftEndingMail.next":
    "Then the group goes back to its own plan: the free plan, unless you subscribe on the group's page.",
  "WithdrawalReceiptMail.subject": "Confirmation of your withdrawal",
  "WithdrawalReceiptMail.intro":
    "We have received your withdrawal notice for {group} on {timestamp}.",
  "WithdrawalReceiptMail.details": "Buyer: {buyer}. Contract: {contractKind} {contractId}.",
  "WithdrawalReceiptMail.statement": "Statement recorded:",
  "WithdrawalReceiptMail.receivedAt": "Exact receipt timestamp (UTC): {timestamp}",
  "FeedbackReplyMail.subject": "Reply to your feedback about {host}",
  "FeedbackReplyMail.intro": "Here is our reply to the feedback you sent from {host}:",
  "FeedbackReplyMail.yours": "You wrote:",
  "SubscriberConfirmMail.subject": "Confirm your subscription to {host}",
  "SubscriberConfirmMail.asked": "Someone signed this email up for news from {host}.",
  "SubscriberConfirmMail.within": "Confirm within three days to start getting it.",
  "SubscriberConfirmMail.button": "Confirm",
  "SubscriberConfirmMail.ignore":
    "If you didn't ask for this, ignore this email. We won't send you anything.",
  "SubscriberWelcomeMail.subject": "You're subscribed to {host}",
  "SubscriberWelcomeMail.subscribed": "You're subscribed to news from {host}.",
  "SubscriberWelcomeMail.reason": "You're getting this email because you subscribed at {host}.",
  "SubscriberWelcomeMail.unsubscribe": "Unsubscribe",
  "SubscriberIssue.reason": "You're getting this email because you subscribed at {host}.",
  "SubscriberIssue.readPost": "Read the post",
  "SubscriberIssue.inShort": "In short",
  "WeeklyDigestMail.subject": "Your week in your groups",
  "WeeklyDigestMail.intro":
    "Here's what others did in your groups at {host} since your last digest.",
  "WeeklyDigestMail.group": "<strong>{group}</strong>: {changes}.",
  "WeeklyDigestMail.created": {
    "one": "{count} new note",
    "other": "{count} new notes",
  },
  "WeeklyDigestMail.edited": {
    "one": "{count} note edited",
    "other": "{count} notes edited",
  },
  "WeeklyDigestMail.joined": {
    "one": "{count} person joined",
    "other": "{count} people joined",
  },
  "WeeklyDigestMail.more": {
    "one": "And {count} more group changed.",
    "other": "And {count} more groups changed.",
  },
  "WeeklyDigestMail.allGroups": "See all your groups",
  "WeeklyDigestMail.why":
    "You're getting this email because you turned on the weekly digest. You can turn it off with one click:",
  "WeeklyDigestMail.unsubscribe": "Turn off the weekly digest",
} satisfies Catalog

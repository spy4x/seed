import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "That sign-in did not work. Try again.",
  "OAuthNotice.linked": "Linked. You can now sign in with it.",
  "OAuthNotice.linkExists": "Already linked. You can sign in with it as before.",
  "OAuthNotice.linkTaken": "Not linked: that account is already linked to another account here.",
  "OAuthNotice.busy": "Too many attempts. Wait a minute, then try again.",
  "OAuthNotice.kept": "Sign-in method added. You can now sign in with it on any device.",
  "OAuthNotice.guestTaken": "That sign-in method belongs to another account.",
  "PasswordResetScreen.forgotFailed": "Could not send the code",
  "PasswordResetScreen.resetFailed": "Could not change the password",
  "PasswordResetScreen.sentTitle": "Enter your reset code",
  "PasswordResetScreen.sent": "If an account uses <email>{email}</email>, we sent it a code.",
  "PasswordResetScreen.forgotDescription": {
    "one":
      "Enter the email you signed up with. We'll send you a code to choose a new password. It works for {count} minute.",
    "other":
      "Enter the email you signed up with. We'll send you a code to choose a new password. It works for {count} minutes.",
  },
  "PasswordResetScreen.remembered": "Remembered it? <link>Back to sign in</link>",
  "PasswordResetScreen.send": "Send a code",
  "PasswordResetScreen.doneTitle": "Password changed",
  "PasswordResetScreen.done": "You've been signed out everywhere. Sign in with your new password.",
  "PasswordResetScreen.signIn": "Sign in",
  "PasswordResetScreen.chooseTitle": "Choose a new password",
  "PasswordResetScreen.choose":
    "For <email>{email}</email>. Saving it signs you out on every device.",
  "PasswordResetScreen.expired": "Took too long? <link>Ask for a new code</link>",
  "PasswordResetScreen.tookTooLong": "That took too long. Ask for a new code.",
  "PasswordResetScreen.newPassword": "New password",
  "PasswordResetScreen.newPasswordHint": "{min} to {max} characters.",
  "PasswordResetScreen.saving": "Saving…",
  "PasswordResetScreen.save": "Save new password",
  "ProviderProof.passkey": "a passkey",
  "ProviderProof.link": "an email code",
  "ProviderProof.fresh": "You signed in with {methods} a moment ago, so you don't need a password.",
  "ProviderProof.needed": {
    "one":
      "This account has no password to confirm this with. Sign in with {methods} again, then come back here within {count} minute.",
    "other":
      "This account has no password to confirm this with. Sign in with {methods} again, then come back here within {count} minutes.",
  },
  "ProviderProof.passkeyAgain": "Sign in with a passkey again",
  "ProviderProof.providerAgain": "Sign in with {provider} again",
  "SignInCodeScreen.sendFailed": "Could not send the code. Try again in a moment.",
  "SignInCodeScreen.title": "Sign in with an email code",
  "SignInCodeScreen.description":
    "We'll email you a code to type here. No account with that email yet? The code creates one.",
  "SignInCodeScreen.ratherPassword": "Prefer a password? <link>Back to sign in</link>",
  "SignInCodeScreen.submit": "Email me a code",
  "SignInCodeScreen.confirmTitle": "Confirm it's you",
  "SignInCodeScreen.confirmDescription":
    "We'll email a code to <email>{email}</email>. Type it on the next step to confirm it's you.",
  "CodeStep.sent": "We sent a code to <email>{email}</email>.",
  "CodeStep.invalid": "A code is 8 letters, digits, - or _. Check it and try again.",
  "SignInCodeScreen.guest":
    "You're using the app as a guest. Signing in saves what you made here under this email. If it already has an account, we'll ask you first.",
  "CodeStep.deadTitle": "This code no longer works",
  "CodeStep.dead": {
    "one":
      "Codes work once, for {count} minute, and only a few wrong tries are allowed. Send a new one and use the latest email.",
    "other":
      "Codes work once, for {count} minutes, and only a few wrong tries are allowed. Send a new one and use the latest email.",
  },
  "CodeStep.differentEmail": "Use a different email",
  "SignInMethods.failed": "Could not change your sign-in methods",
  "SignInMethods.loadFailed":
    "Could not load your sign-in methods. Check your connection and try again.",
  "SignInMethods.renameFailed": "Could not save the name. Try again.",
  "SignInMethods.password": "Password",
  "SignInMethods.passkey": "Passkey",
  "SignInMethods.title": "Ways to sign in",
  "SignInMethods.reloading": "Loading sign-in methods…",
  "SignInMethods.loading": "Loading your sign-in methods…",
  "SignInMethods.removeNamed": "Remove<name> {name}</name>",
  "SignInMethods.unlinkNamed": "Unlink<name> {name}</name>",
  "SignInMethods.addPasskey": "Add a passkey",
  "SignInMethods.link": "Link {provider}",
  "SignInMethods.linkTitle": "Link",
  "SignInMethods.offline": "You need a connection to add a passkey.",
  "SignInMethods.cancelled": "No passkey was added.",
  "SignInMethods.added": 'Passkey added as "<name>{name}</name>". Rename it if you like.',
  "SignInMethods.passkeyAsks":
    "A passkey is another way to sign in, so we ask for your password first.",
  "SignInMethods.linkAsks":
    "A linked account is another way to sign in, so we ask for your password first.",
  "SignInMethods.opening": "Opening…",
  "SignInMethods.continueTo": "Continue to {provider}",
  "SignInMethods.removeTitle": 'Remove "{name}"?',
  "SignInMethods.unlinkTitle": "Unlink {name}?",
  "SignInMethods.remove":
    "You won't be able to sign in with this passkey anymore, and every device that signed in with it is signed out. Delete it from your password manager too.",
  "SignInMethods.removeCurrent":
    "You won't be able to sign in with this passkey anymore, and every device that signed in with it is signed out, this one included. Delete it from your password manager too.",
  "SignInMethods.unlinkCurrent":
    "You signed in on this device with {name}, so this device is signed out too, along with every other device that used it.",
  "SignInMethods.unlink":
    "Every device that signed in with {name} will be signed out. This device stays signed in.",
  "SignInMethods.removing": "Removing…",
  "SignInMethods.unlinking": "Unlinking…",
  "SignInMethods.removePasskey": "Remove passkey",
  "SignInMethods.unlinkButton": "Unlink",
  "SignInMethods.rename": "Rename {name}",
  "SignInMethods.passkeyName": "Passkey name",
  "SignInMethods.addedUsed": "Added <added></added> · Last used <used></used>",
  "SignInMethods.addedUnused": "Added <added></added> · Not used yet",
  "SignInMethods.addedLinked": "Added <added></added>",
  "SignInMethods.usedHere": "Used on this device",
  "SignInMethods.linkedAccount": "Linked account",
  "SignInMethods.onlyPasskey": "This is your only way to sign in, so you can't remove it.",
  "SignInMethods.onlyLinked": "This is your only way to sign in, so you can't unlink it.",
  "SignInMethods.passkeyNotSaved": "Could not save the passkey. Try again.",
  "SignInMethods.passkeyOnDevice": "This device already has a passkey for your account.",
  "SignInReview.notice": "You reset your password. There are still other ways into your account.",
  "SignInReview.review": "Review",
  "SignInReview.title": "Other ways into your account",
  "SignInReview.intro":
    "You reset your password on <date></date>. Keep what you added yourself. Not sure? Remove it. You can add it again.",
  "SignInReview.someInSecurity": "Manage sign-in methods in Security",
  "SignInReview.removing":
    "Removing signs out every device that used these sign-in methods. Your password still works.",
  "SignInReview.removingCurrent":
    "Removing signs out every device that used these sign-in methods, this one included. Sign in again with your password.",
  "SignInReview.passkeysToo": "Delete removed passkeys from your password manager too.",
  "SignInReview.telegramToo":
    "This also unlinks your Telegram chat, which can act for you. To unlink only the chat, go to Notifications in your profile.",
  "SignInReview.telegramOnly":
    "Removing unlinks your Telegram chat, which gets your notifications and can act for you. Your password still works. To use the chat again, link it in Notifications in your profile.",
  "SignInReview.password": "Your new password",
  "SignInReview.passwordHint": "Both choices need your password.",
  "SignInReview.removeAll": "Remove all",
  "SignInReview.removeBusy": "Removing…",
  "SignInReview.keepAll": "Keep all",
  "SignInReview.keepBusy": "Saving…",
  "SignInReview.failed": "Could not save your choice. Try again.",
  "SignInReview.removed": "Removed from your account",
  "SignInReview.removedBody":
    "The devices that signed in this way were signed out. Your password still works.",
  "SignInReview.removedHere": "This device was signed out too. Sign in with your password.",
  "SignInReview.kept": "Nothing was removed",
  "SignInReview.telegramRemoved": "Your Telegram chat was unlinked. Your password still works.",
  "SignInReview.keptBody": "You can remove any of these anytime in your profile.",
  "SignUpCodeScreen.checkFailed": "Could not check the code",
  "SignUpCodeScreen.offline": "Can't reach the server. Try again.",
  "SignUpCodeScreen.title": "Check your inbox",
  "SignUpCodeScreen.loading": "Loading…",
  "SignUpCodeScreen.code": "Code",
  "SignUpCodeScreen.checking": "Checking…",
  "SignUpCodeScreen.resend": "Send a new code",
  "SignUpCodeScreen.resendFailed": "Could not send a new code",
  "SignUpCodeScreen.existsTitle": "You already have an account",
  "SignUpCodeScreen.exists":
    "<email>{email}</email> already has an account here. Nothing new was created.",
  "SignUpCodeScreen.existsWith":
    "<email>{email}</email> already has an account here that signs in with {providers}. Nothing new was created.",
  "SignUpCodeScreen.signInInstead": "Sign in instead",
  "SignUpCodeScreen.expiredTitle": "This sign-up expired",
  "SignUpCodeScreen.expired": {
    "one":
      "It took longer than {count} minute, or the code was entered wrong too many times. Nothing was created.",
    "other":
      "It took longer than {count} minutes, or the code was entered wrong too many times. Nothing was created.",
  },
  "SignUpCodeScreen.startAgain": "Start again",
  "SignUpCodeScreen.label": "Use only the email marked <label>{label}</label>.",
  "SignedInDevices.failed": "Could not sign that device out",
  "SignedInDevices.savedTitle": "Saved copy of your devices",
  "SignedInDevices.savedBody":
    "Can't reach the server. Showing the list saved on this device: {time}. Devices signed in or out since then are missing.",
  "SignedInDevices.title": "Signed-in devices",
  "SignedInDevices.description":
    "Where your account is signed in. Sign out of any device you don't recognise.",
  "SignedInDevices.loading": "Loading your devices…",
  "SignedInDevices.signOutDevice": "Sign out<device> {device}</device>",
  "SignedInDevices.signingOut": "Signing out…",
  "SignedInDevices.signOutOthers": "Sign out of all other devices",
  "SignedInDevices.othersTitle": "Sign out of all other devices?",
  "SignedInDevices.othersMessage": {
    "one":
      "{count} other device will need your password to sign in again. This device stays signed in.",
    "other":
      "{count} other devices will need your password to sign in again. This device stays signed in.",
  },
  "SignedInDevices.signOut": "Sign out",
  "SignedInDevices.oneTitle": "Sign out of {device}?",
  "SignedInDevices.oneMessage": "That device will need your password to sign in again.",
  "SignedInDevices.thisDevice": "This device",
  "SignedInDevices.lastActive": "Last active <when></when>",
  "SignedInDevices.ip": "<label>IP address</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "Connect {app} · {product}",
  "ApprovalPage.title": "Connect {app} to {product}?",
  "ApprovalPage.selfNamed":
    "It calls itself “<name>{selfName}</name>”. We have not checked that name.",
  "ApprovalPage.ownCredentials": "You created these credentials on {date}.",
  "ApprovalPage.signedInAs": "Signed in as",
  "ApprovalPage.sendsBackTo": "Sends you back to",
  "ApprovalPage.thisComputer": "This computer ({redirectHost})",
  "ApprovalPage.accessEnds": "Access ends",
  "ApprovalPage.accessEndsValue": "{date}, or when you revoke it",
  "ApprovalPage.replaces":
    "You approved {app} on {date}. Once it connects again, this replaces that approval.",
  "ApprovalPage.oneAccount":
    "A group works with one {app} account. If you connect a second account to the same group, the first stops working.",
  "ApprovalPage.oneGroup": "It will work in your group “<name>{group}</name>” only.",
  "ApprovalPage.group": "Group",
  "ApprovalPage.groupHint": "It will work in this group only.",
  "ApprovalPage.access": "Access",
  "ApprovalPage.accessHint": "<label>{label}.</label> {text}",
  "ApprovalPage.readOnlyHint": "It can read the group's notes. It can't change anything.",
  "ApprovalPage.readWriteHint": "It can also add and edit notes. It can't delete them.",
  "ApprovalPage.readOnlyDataHint": "It can read the group's data. It can't change anything.",
  "ApprovalPage.readWriteDataHint": "It can also add and edit the group's data.",
  "ApprovalPage.cannot": "It never gets your password, your profile or your other groups.",
  "ApprovalPage.data":
    "What {app} reads is sent to the company behind it and handled under that company's terms. Revoking access stops new reading. It doesn't delete what was already sent.",
  "ApprovalPage.loopbackTitle": "This connects a program on your computer",
  "ApprovalPage.loopback":
    "Approve only if you are running {app} on this computer right now. Another program here could be using its name.",
  "ApprovalPage.startedByYou":
    "Approve only if you just started this in {app} yourself. If someone sent you this link, cancel.",
  "ApprovalPage.password": "Your password",
  "ApprovalPage.passwordHint":
    "The app never sees it. We ask so that nobody else can approve an app for you.",
  "ApprovalPage.code": "Code from your authenticator app",
  "ApprovalPage.approve": "Approve access",
  "ApprovalPage.cancel": "Cancel",
  "ApprovalPage.groupMissing": "Choose the group it will work in.",
  "ApprovalPage.passwordMissing": "Enter your password to approve access.",
  "ApprovalPage.codeMissing":
    "Enter your password again, and the code from your authenticator app.",
  "ApprovalPage.codeInvalid": "That code didn't work. Enter your password again and a new code.",
  "ApprovalPage.lockedMinutes": {
    "one": "Too many wrong attempts. Try again in {count} minute.",
    "other": "Too many wrong attempts. Try again in {count} minutes.",
  },
  "ApprovalPage.lockedHours": {
    "one": "Too many wrong attempts. Try again in {count} hour.",
    "other": "Too many wrong attempts. Try again in {count} hours.",
  },
  "ApprovalPage.failed": "Something went wrong on our side. Nothing was approved. Try again.",
  "ApprovalPage.expiredTitle": "This request has expired",
  "ApprovalPage.expiredText": "Nothing was approved here. Go back to the app and connect again.",
  "ApprovalPage.unknownTitle": "We don't recognise this app",
  "ApprovalPage.unknownText":
    "Check the Client ID you entered in the app. If you deleted its credentials, create new ones.",
  "ApprovalPage.unreachableTitle": "We couldn't check this app",
  "ApprovalPage.unreachableText":
    "{app} didn't send the details we need. Wait a few minutes, then connect again from the app.",
  "ApprovalPage.untrustedTitle": "This app can't connect this way",
  "ApprovalPage.untrustedText":
    "{app} isn't on this server's list of trusted apps. If it lets you enter a Client ID and a Client secret, create credentials for it in your profile.",
  "ApprovalPage.redirectTitle": "The redirect address doesn't match",
  "ApprovalPage.redirectText":
    "We stopped here to keep your data safe. Connect again from the app. If this keeps happening, tell the people who make it.",
  "ApprovalPage.redirectOwnText":
    "We stopped here to keep your data safe. Delete these credentials, then create new ones with the exact address the app shows.",
  "ApprovalPage.notYoursTitle": "These credentials belong to another account",
  "ApprovalPage.notYoursText":
    "Only the account that created them can approve them. If it's yours, sign in with it and connect again. If not, create your own credentials.",
  "ApprovalPage.noGroupTitle": "You need a group first",
  "ApprovalPage.noGroupText":
    "An app works in one group, and you're not in any. Create a group, then connect again from the app.",
  "ApprovalPage.noPasswordTitle": "Set a password first",
  "ApprovalPage.noPasswordText":
    "Approving an app needs your password, and this account has none. Set one in your profile, then connect again from the app.",
  "ApprovalPage.limitTitle": "You've reached the limit of tokens and apps",
  "ApprovalPage.limitText":
    "You can have {max} at a time. Revoke one you no longer use, then connect again from the app.",
  "ApprovalPage.brokenTitle": "This link is incomplete",
  "ApprovalPage.brokenText": "Go back to the app and connect again. Don't use a copied link.",
  "ApprovalPage.createGroup": "Create a group",
  "ApprovalPage.openTokens": "Open API tokens and apps",
  "ApprovalPage.openCredentials": "Open app credentials",
  "ApprovalPage.openProduct": "Open {product}",
  "AuthScreen.demoNote":
    "This public demo is wiped every day, and other visitors can see your email address.",
  "AuthScreen.demoMore": "More about the demo",
  "AuthScreen.demoDetails":
    "New accounts come with demo data to explore. The demo's admin panel is public too, so other visitors can see your email address and IP address until the next wipe.",
  "AuthScreen.demoGuestDetails":
    "Every new account, guest or not, comes with demo data to explore. The demo's admin panel is public too, so other visitors can see your email address and IP address until the next wipe.",
  "AuthScreen.tryFirst": "Try the app first, or sign up with your email.",
  "AuthScreen.invitedTitle": "You're invited to a group",
  "AuthScreen.invitedSignIn": "Sign in to see the invitation and join.",
  "AuthScreen.invitedSignUp":
    "Create an account to see the invitation and join. Already have one? Sign in instead.",
  "AuthScreen.inviteOnlyTitle": "You need an invitation",
  "AuthScreen.inviteOnly":
    "Sign-up is by invitation on this server. Ask a member to send you an invitation link.",
  "AuthScreen.signIn": "Sign in",
  "AuthScreen.loginOrUsername": "Email or username",
  "AuthScreen.email": "Email",
  "AuthScreen.signInTitle": "Welcome back",
  "AuthScreen.signInDescription": "Sign in with your email or username.",
  "AuthScreen.signInFailed": "Could not sign you in. Try again.",
  "AuthScreen.signUpTitle": "Create your account",
  "AuthScreen.signUpDescription":
    "Just an email and a password. We'll send you a code to verify your email.",
  "AuthScreen.signUpFailed": "Could not create your account. Try again.",
  "AuthScreen.codeTitle": "Enter your code",
  "AuthScreen.codeDescription":
    "Open your authenticator app and enter the six-digit code it shows.",
  "AuthScreen.codeFailed": "That code didn't work. Try again.",
  "AuthScreen.forgotten": "Done. This browser won't remember how you signed in.",
  "AuthScreen.lastPassword": "Last time you signed in with your password<email> ({email})</email>.",
  "AuthScreen.lastPasskey": "Last time you signed in with a passkey<email> ({email})</email>.",
  "AuthScreen.lastLink": "Last time you signed in with an email code<email> ({email})</email>.",
  "AuthScreen.emailSignInCode": "Email me a sign-in code",
  "AuthScreen.emailSignUpCode": "Email me a sign-up code",
  "AuthScreen.lastProvider": "Last time you signed in with {provider}<email> ({email})</email>.",
  "AuthScreen.forget": "Not you? Use another account",
  "AuthScreen.openProfile": "Open your profile",
  "AuthScreen.noCodeTitle": "No code needed",
  "AuthScreen.noCodeText": "This sign-in doesn't need a code.",
  "AuthScreen.signedInTitle": "You're signed in",
  "AuthScreen.signedInText": "Nothing to do here.",
  "AuthScreen.newHere": "New here? <link>Create an account</link>",
  "AuthScreen.haveAccount": "Already have an account? <link>Sign in</link>",
  "AuthScreen.lostDevice": "Lost your device? Use a recovery code",
  "AuthScreen.recoveryTitle": "Use a recovery code",
  "AuthScreen.recoveryHint":
    "Enter one of the codes you saved when you set up two-factor authentication. Each code works once.",
  "AuthScreen.recoveryCode": "Recovery code",
  "AuthScreen.recoveryMissing": "Enter a recovery code.",
  "AuthScreen.recoveryRejected":
    "This code is incorrect or has already been used. Check it or try another recovery code.",
  "AuthScreen.useAuthenticator": "Use an authenticator code instead",
  "AuthScreen.sending": "Sending…",
  "AuthScreen.orCreate": "or create an account",
  "AuthScreen.price": "You start on the free plan.",
  "AuthScreen.seePricing": "See pricing",
  "AuthScreen.dataProtection": "How your data is protected",
  "AuthScreen.createAccount": "Create account",
  "AuthScreen.connectSignIn": "Sign in to continue connecting the app.",
  "AuthScreen.connectSignUp": "Create an account to continue connecting the app.",
  "AuthScreen.connectAgain": "Please sign in again to continue connecting the app.",
  "AuthScreen.continue": "Continue",
  "AuthScreen.codeHint": "Six digits from your authenticator app.",
  "AuthScreen.forgotPassword": "Forgot your password?",
  "AuthScreen.otherWays": "Other ways in",
  "AuthScreen.waitingDevice": "Waiting for your device…",
  "AuthScreen.passkey": "Sign in with a passkey",
  "AuthScreen.continueWith": "Continue with {provider}",
  "Honeypot.label": "Leave this field blank",
  "ConfirmSignUpScreen.failed": "Could not create your account",
  "AppSignInScreen.title": "Finish in the app",
  "AppSignInScreen.openApp":
    "You started this sign-in in the app. Go back to the app to finish it.",
  "AppSignInScreen.signInHere": "Sign in here instead",
  "AppSignInScreen.pending": "Signing you in…",
  "ConfirmSignUpScreen.title": "Create a new account?",
  "ConfirmSignUpScreen.goneTitle": "Nothing to confirm",
  "ConfirmSignUpScreen.gone":
    "This request expired after ten minutes, or you already answered it. No account was created.",
  "ConfirmSignUpScreen.backToSignIn": "Back to sign in",
  "ConfirmSignUpScreen.unknown": "This {provider} account isn't linked to any account here.",
  "ConfirmSignUpScreen.unknownColon": "This {provider} account isn't linked to any account here:",
  "ConfirmSignUpScreen.goBack":
    "Already have an account? Go back and sign in the way you usually do, then link {provider} on your profile. Nothing has been created yet.",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>An account here already uses this email but never verified it.</strong> Creating a new account locks that one: its password stops working and its devices are signed out. To keep it, go back, sign in with its password and verify the email with the code we send you.",
  "ConfirmSignUpScreen.back": "I already have an account. Back to sign in",
  "ConfirmSignUpScreen.creating": "Creating your account…",
  "ConfirmSignUpScreen.create": "Create a new account",
  "EmailScreen.verifyFailed": "Could not check the code",
  "EmailScreen.sendFailed": "Could not send a new code",
  "EmailScreen.changeFailed": "Could not change your email",
  "EmailScreen.loadFailed": "Could not load your email",
  "EmailScreen.enterCode": "Enter the code",
  "EmailScreen.banner": "Verify <email>{email}</email> with the code we send there.",
  "EmailScreen.tryAgain": "Try again",
  "EmailScreen.changeTitle": "Change email",
  "EmailScreen.addTitle": "Add an email",
  "EmailScreen.close": "Close",
  "EmailScreen.cancel": "Cancel",
  "EmailScreen.codeSent": {
    "one":
      "Enter the code from the email to <email>{email}</email>. It works once, for {count} minute.",
    "other":
      "Enter the code from the email to <email>{email}</email>. It works once, for {count} minutes.",
  },
  "EmailScreen.codeResent": "A new code is on its way to <email>{email}</email>.",
  "EmailScreen.codeSentKeep": {
    "one":
      "Enter the code from the email to <email>{email}</email>. It works once, for {count} minute. Until then, you'll keep signing in with <current>{current}</current>.",
    "other":
      "Enter the code from the email to <email>{email}</email>. It works once, for {count} minutes. Until then, you'll keep signing in with <current>{current}</current>.",
  },
  "EmailScreen.verify": "Verify email",
  "EmailScreen.noMail": "Didn't get it? <button>Send a new code</button>",
  "EmailScreen.changeProvider":
    "We'll send a code to your new email. Your email changes once you enter it. You'll keep signing in with {providers}.",
  "EmailScreen.changeKeep":
    "We'll send a code to your new email. Until you enter it, you'll keep signing in with <current>{current}</current>.",
  "EmailScreen.changeNew":
    "We'll send a code to your new email. Once you enter it, you'll sign in with that email.",
  "EmailScreen.newAddress": "New email",
  "EmailScreen.currentPassword": "Current password",
  "EmailScreen.sendCode": "Send code",
  "EmailScreen.verified": "Verified",
  "EmailScreen.notVerified": "Not verified",
} satisfies Catalog

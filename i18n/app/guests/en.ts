import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GuestProfile.accountType": "Account type",
  "GuestProfile.guestAccount": "Guest account. Only this browser can open it.",
  "GuestProfile.methods": "Sign-in methods",
  "GuestProfile.noMethods": "No sign-in methods yet",
  "GuestProfile.noMethodsText": "Add one so you can sign in on another device.",
  "GuestProfile.danger": "Danger zone",
  "GuestProfile.deleteSummary": "Deletes this guest account and everything in it, right away.",
  "GuestProfile.deleteTitle": "Delete this guest account?",
  "GuestProfile.deleteText":
    "This permanently deletes your notes and groups right away. A guest account has no sign-in method, so you can’t recover it. To keep a copy, export each group first. Exports don’t include attachments. Save those separately.",
  "GuestProfile.typeWord": "Type “{word}” to confirm",
  "GuestProfile.deleteForGood": "Delete for good",
  "GuestProfile.inviteTitle": "Inviting needs a sign-in method",
  "GuestProfile.inviteText":
    "People you invite see who invited them, and a guest account disappears if this browser's data is cleared. Add a sign-in method first.",
  "GuestProfile.pushTitle": "Notifications on this device need a sign-in method",
  "GuestProfile.pushText": "Add one, then turn them on here.",
  "GuestProfile.apiTokenTitle": "API tokens need a sign-in method",
  "GuestProfile.apiTokenText":
    "A token opens this account from outside the browser. Add a sign-in method first.",
  "GuestProfile.uploadTitle": "Importing needs a sign-in method",
  "GuestProfile.uploadText": "Add one to your account first, then import the file.",
  "GuestProfile.billingTitle": "Paying needs a sign-in method",
  "GuestProfile.billingText":
    "Payments belong to an account you can always sign back in to. Add a sign-in method first.",
  "GuestProfile.telegramTitle": "Telegram needs a sign-in method",
  "GuestProfile.telegramText":
    "A linked chat acts as you from outside the browser. Add a sign-in method first.",
  "GuestProfile.commentTitle": "Comments need a sign-in method",
  "GuestProfile.commentText": "Add one to your account first, then write your comment.",
  "GuestProfile.pictureTitle": "Profile pictures need a sign-in method",
  "GuestProfile.pictureText": "Add one to your account first, then upload a picture.",
  "GuestProfile.otherTitle": "This needs a sign-in method",
  "GuestProfile.otherText": "Add one to your account first, then try again.",
  "GuestProfile.notNow": "Not now",
  "GuestScreens.keep": "Keep your account",
  "GuestScreens.createAccount": "Create an account",
  "GuestScreens.createInstead": "Create an account instead",
  "GuestScreens.tryTitle": "Try the app",
  "GuestScreens.opening": "Opening the app…",
  "GuestScreens.rateLimited": "Too many new accounts from your network",
  "GuestScreens.failed": "Could not open the app",
  "GuestScreens.failedText": "Check your connection and try again.",
  "GuestScreens.tryAgain": "Try again",
  "GuestScreens.signedIn": "You're already signed in",
  "GuestScreens.signedInText":
    "Your account is open in this browser. Sign out first to try the app as a guest.",
  "GuestScreens.openApp": "Open the app",
  "GuestScreens.off": "Create an account to start",
  "GuestScreens.offText": "Trying the app without an account isn't available here.",
  "GuestScreens.terms":
    "By continuing you agree to the <terms>terms</terms> and <privacy>privacy notice</privacy>.",
  "GuestScreens.termsForBoth":
    "By trying the app or creating an account, you agree to the <terms>terms</terms> and <privacy>privacy notice</privacy>.",
  "GuestScreens.privacyOnly":
    "Read the <privacy>privacy notice</privacy> to see how your data is used.",
  "GuestScreens.tryNow": "Try it now",
  "GuestScreens.dailyWipe": "We delete all demo data every day.",
  "GuestScreens.noTransfer": "Your demo work doesn't transfer to a real account.",
  "GuestScreens.tryLine": "No account needed. Add a sign-in method later to keep your work.",
  "GuestScreens.noAccount": "No account yet?",
  "GuestScreens.tryWithout": "Try it without an account",
  "GuestScreens.tryFromSignIn": "You'll get a fresh, empty account in this browser.",
  "GuestScreens.tryFromSignInDemo": "You'll get a fresh account with demo data to play with.",
  "GuestScreens.demoWipe": "Public demo, wiped every day at {time}.",
  "GuestScreens.createRealAccount": "Create your real account",
  "GuestScreens.demoTask": "Try it: <task>Open a sample note</task>",
  "GuestScreens.banner":
    "This account lives only in this browser. If the browser's data is cleared, it's gone. Add a sign-in method to keep it.",
  "GuestScreens.hide": "Hide this message",
  "GuestScreens.keptPasskey":
    "You can now sign in with a passkey on any device. Nothing in your account changed.",
  "GuestScreens.keptEmail":
    "You can now sign in with your email on any device. Nothing in your account changed.",
  "GuestScreens.keptProvider":
    "You can now sign in with {provider} on any device. Nothing in your account changed.",
  "GuestScreens.added": "Sign-in method added",
  "GuestScreens.done": "Done",
  "GuestScreens.isKept": "Your account is saved",
  "GuestScreens.isKeptText": "It has a sign-in method, so you can open it on any device.",
  "GuestScreens.keepText":
    "Add a way to sign in, and you can open this account on any device. Your notes and groups stay as they are.",
  "GuestScreens.ways": "Ways to sign in",
  "GuestScreens.openingProvider": "Opening {provider}…",
  "GuestScreens.addPasskey": "Add a passkey",
  "GuestScreens.orEmail": "or use an email and password",
  "GuestScreens.email": "Email",
  "GuestScreens.passwordHint": {
    "one": "At least {count} character.",
    "other": "At least {count} characters.",
  },
  "GuestScreens.saving": "Saving…",
  "GuestScreens.takenProvider": "{provider} is already linked to another account.",
  "GuestScreens.takenAddress": "That email already has an account.",
  "GuestScreens.takenEmail": "<email>{email}</email> already has an account.",
  "GuestScreens.takenRest":
    "Your guest account wasn't changed. Choose what to do with what you made as a guest.",
  "GuestScreens.moveOne":
    "Sign in to that account and move <name>{name}</name> there. Then the guest account is deleted.",
  "GuestScreens.moveMany": {
    "one":
      "Sign in to that account and move {count} group from this guest account there. Then the guest account is deleted.",
    "other":
      "Sign in to that account and move {count} groups from this guest account there. Then the guest account is deleted.",
  },
  "GuestScreens.checking": "Checking…",
  "GuestScreens.loading": "Loading…",
  "GuestScreens.nothing": "Nothing to choose here",
  "GuestScreens.nothingText":
    "This choice expired or was already made. Your guest account wasn't changed.",
  "GuestScreens.move": "Switch and move my groups",
  "GuestScreens.delete": "Switch and delete guest data",
  "GuestScreens.deleteHint":
    "Sign in to that account and delete this guest account with everything in it.",
  "GuestScreens.keepGuest": "Keep the guest account",
  "GuestScreens.keepGuestHint": "Nothing changes. You can add a different sign-in method.",
  "GuestScreens.linked": "Already linked to another account",
  "GuestScreens.legend": "What happens to this guest account",
  "GuestScreens.choose": "Choose what to do with what you made as a guest.",
  "GuestScreens.passwordOf": "The password for {email}.",
  "GuestScreens.passwordOfThat": "The password for that account.",
  "GuestScreens.otp": "Code from that account's authenticator app",
  "GuestScreens.sixDigits": "Six digits.",
  "GuestScreens.deleteAndSwitch": "Delete and switch",
  "GuestScreens.notes": {
    "one": "{count} note",
    "other": "{count} notes",
  },
  "GuestScreens.groups": {
    "one": "{count} group",
    "other": "{count} groups",
  },
  "GuestScreens.confirmEmail":
    "This deletes its {notes} and {groups} and signs you in to <email>{email}</email>. You can't undo this.",
  "GuestScreens.confirmAccount":
    "This deletes its {notes} and {groups} and signs you in to that account. You can't undo this.",
  "GuestScreens.sendTitle": "Send your latest changes first?",
  "GuestScreens.sendText":
    "Some changes are saved only on this device. We'll send them to your guest account, then switch and move your groups.",
  "GuestScreens.sendAndSwitch": "Send and switch",
  "GuestScreens.moveConflict":
    "Some of your changes conflict with newer ones, so nothing was moved. Choose which version to keep in your notes or tags, then try again.",
  "GuestScreens.moveBlocked":
    "Couldn't confirm that your latest changes were sent, so nothing was moved. Check your connection and try again. If it keeps happening, reload the page.",
  "GuestScreens.deleteUnsent": "You'll also lose changes that haven't been sent yet.",
  "GuestScreens.deleteUnchecked":
    "We couldn't check for changes that haven't been sent yet. You'll lose any there are.",
  "GuestScreens.signOutTitle": "Sign out of a guest account?",
  "GuestScreens.signOutAnyway": "Sign out anyway",
  "GuestScreens.signOutText":
    "This account has no sign-in method, so you won't be able to sign back in. You'll lose everything in it.",
  "GuestScreens.offline": "Can't reach the server. Try again.",
  "GuestScreens.providerFailed":
    "{provider} didn't finish. Your account wasn't changed. Try again or choose another method.",
  "GuestScreens.noPasskey": "No passkey was added. Your account is still a guest account.",
  "GuestScreens.didNotWork": "That didn't work. Try again.",
} satisfies Catalog

import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FooterNewsletter.title": "Newsletter",
  "FooterNewsletter.lead":
    "A short email when {site} changes. Confirm once by email, unsubscribe in one click.",
  "NewsletterForm.email": "Email",
  "NewsletterForm.placeholder": "you@example.com",
  "NewsletterForm.submit": "Subscribe",
  "NewsletterForm.honeypot": "Leave this field blank",
  "SubscribeFailure.subscribe": "Couldn't send the link",
  "SubscribeFailure.confirm": "Couldn't confirm your subscription. Try again in a minute.",
  "SubscribeFailure.unsubscribe": "Couldn't unsubscribe you. Try again in a minute.",
  "SubscribeForm.sentTitle": "Check your inbox",
  "SubscribeForm.sentText":
    "We've sent you a link to confirm your subscription. It works for three days.",
  "SubscribeForm.title": "Get the news by email",
  "SubscribeForm.intro":
    "Enter your email. We'll send a link to confirm it, and every email has an unsubscribe link.",
  "SubscribeForm.email": "Email",
  "SubscribeForm.sending": "Sending…",
  "SubscribeForm.submit": "Subscribe",
  "SubscribeForm.botCheckHandoff":
    "One more step: once the bot check below passes, this page sends your sign-up by itself. If nothing happens, press Subscribe.",
  "SubscribeForm.botCheckRefused": "Confirm you are a person, then try again.",
  "SubscribeForm.botCheckNoScript":
    "The bot check needs JavaScript. Turn it on in your browser to subscribe.",
  "SubscribeForm.ticketRefused":
    "This form wasn't ready, so nothing was sent. Wait a few seconds, then press Subscribe again.",
  "SubscriptionConfirm.askAgain": "Ask for a new link",
  "SubscriptionConfirm.doneTitle": "You're subscribed",
  "SubscriptionConfirm.doneText":
    "Thanks! A welcome email is on its way, with a link to unsubscribe.",
  "SubscriptionConfirm.expiredTitle": "This link has expired",
  "SubscriptionConfirm.expiredText": "Confirm links work for three days. Ask for a new one.",
  "SubscriptionConfirm.invalidTitle": "This link doesn't work",
  "SubscriptionConfirm.invalidText": "Open the link from the email again, or ask for a new one.",
  "SubscriptionConfirm.title": "Confirm your subscription",
  "SubscriptionConfirm.question": "Send the news to {email}?",
  "SubscriptionConfirm.questionNoEmail": "Send the news to your email?",
  "SubscriptionConfirm.confirming": "Confirming…",
  "SubscriptionConfirm.submit": "Confirm",
  "Unsubscribe.doneTitle": "You're unsubscribed",
  "Unsubscribe.doneText": "We won't send any more news to this email.",
  "Unsubscribe.again": "Subscribe again",
  "Unsubscribe.invalidText":
    "This email may already be unsubscribed. Open the link in the latest email.",
  "Unsubscribe.title": "Unsubscribe",
  "Unsubscribe.question": "Stop sending the news to {email}?",
  "Unsubscribe.questionNoEmail": "Stop sending the news to your email?",
  "Unsubscribe.unsubscribing": "Unsubscribing…",
  "Unsubscribe.submit": "Unsubscribe",
  "NewsletterPage.title": "Newsletter",
  "NewsletterPage.description": "Confirm or end your subscription to the {site} newsletter.",
  "NewsletterPage.subscribeTitle": "{site} newsletter: short news by email",
  "NewsletterPage.subscribeDescription":
    "A short email when {site} changes: what shipped, what broke, what I learned building it. Double opt-in, one-click unsubscribe.",
  "NewsletterPage.about": "About the newsletter",
  "NewsletterPage.heading": "Get a short email when {site} has news",
  "NewsletterPage.lead":
    "What shipped, what broke and what I learned building it, written by me. No other emails.",
  "NewsletterPage.promiseConfirm": "You confirm with a link first, so nobody else can sign you up.",
  "NewsletterPage.promiseUnsubscribe": "Every email has a link that unsubscribes you in one click.",
  "NewsletterPage.promisePrivate": "Your email is used for this newsletter and nothing else.",
  "NewsletterOff.title": "The {site} newsletter",
  "NewsletterOff.signupUnavailable":
    "Signup is temporarily unavailable. Please try again in a minute.",
  "NewsletterOff.noticeTitle": "The newsletter is off",
  "NewsletterOff.notice":
    "This site isn't taking subscriptions right now and isn't sending the newsletter. Confirm and unsubscribe links will work again once it's back on.",
  "NewsletterOff.lead":
    "To hear when {site} changes, watch its releases on GitHub. Or see what it does today.",
  "NewsletterOff.releases": "Releases on GitHub",
} satisfies Catalog

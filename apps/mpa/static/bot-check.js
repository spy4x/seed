// Sends the subscribe form once Cloudflare's bot check passes (docs/bot-check.md), so a visitor
// whose address came from the footer's form does not press Subscribe twice. Only that hand-off page
// loads this file, before Cloudflare's script, which calls the function named in the widget's
// `data-callback`. A file, because the pages' policy allows no inline script.
;(() => {
  let passed = false
  globalThis.sendAfterBotCheck = () => {
    // Once: Turnstile calls again each time it renews the token.
    if (passed) return
    passed = true
    // Not after Back or Forward, which would send the visitor forward again on every return.
    if (performance.getEntriesByType("navigation")[0]?.type === "back_forward") return
    const form = document.querySelector(".cf-turnstile").closest("form")
    const email = form.elements.namedItem("email")
    // The address the visitor last sent, here or in the first form.
    let sent = email.defaultValue
    const send = () => {
      // Not an address the visitor is changing, which may be half typed: the button sends it.
      if (email.value === sent) form.requestSubmit()
    }
    // The API mails nothing for a form ticket under two seconds old (SUBSCRIBE_TICKET_MIN_AGE_MS).
    // The ticket came with the page before this one, so it is older than this page.
    const wait = 2_000 - performance.now()
    if (wait <= 0) return send()
    // A press meanwhile would mail nothing either: it is sent when the wait ends.
    const hold = (event) => {
      event.preventDefault()
      sent = email.value
    }
    form.addEventListener("submit", hold)
    setTimeout(() => {
      form.removeEventListener("submit", hold)
      send()
    }, wait)
  }
})()

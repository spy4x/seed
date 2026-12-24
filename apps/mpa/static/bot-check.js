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
    // Not an address the visitor is changing, which may be half typed: the button sends it.
    if (email.value !== email.defaultValue) return
    form.requestSubmit()
  }
})()

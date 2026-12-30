// The ticket was minted before the response started. Without that timing, count from here.
;(() => {
  const start = performance.getEntriesByType("navigation")[0]?.responseStart || performance.now()
  const ready = start + Number(document.currentScript.dataset.minAge)
  // The footer and blog mark the form itself, /subscribe its wrapper. The bot-check handoff
  // deliberately has no marker: bot-check.js already waits for that form.
  const form = document.querySelector(
    'form[data-analytics-submit="newsletter-subscribe"], [data-analytics-submit="newsletter-subscribe"] form',
  )
  if (!form) return
  const email = form.elements.namedItem("email")
  let timer
  const cancel = () => clearTimeout(timer)
  addEventListener("pagehide", cancel)
  email.addEventListener("input", cancel)
  addEventListener("submit", (event) => {
    if (event.target !== form) return
    cancel()
    const wait = ready - performance.now()
    if (wait <= 0) return
    event.preventDefault()
    // Only the eventual, validated submit should reach the document's analytics listener.
    event.stopPropagation()
    const address = email.value
    timer = setTimeout(() => {
      if (email.value === address) form.requestSubmit()
    }, Math.ceil(wait))
  }, true)
})()

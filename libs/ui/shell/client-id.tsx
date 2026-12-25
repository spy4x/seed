import type { JSX } from "preact"

/** The start of a Client ID, a UUID: enough to find it in "App credentials". */
export function clientIdStart(clientId: string): string {
  return `${clientId.slice(0, 13)}…`
}

/**
 * A name told apart from an equal one by the start of its Client ID. The direction isolates keep
 * the ID left to right inside a right-to-left sentence.
 */
export function nameWithClientId(name: string, clientId: string): string {
  return `\u2068${name} (\u2066${clientIdStart(clientId)}\u2069)\u2069`
}

/** `text` with each such start on one line: it never breaks at its hyphen, and copies unchanged. */
export function UnbrokenClientIds({ text }: { text: string }): JSX.Element {
  return (
    <>
      {text.split(/(\u2066[0-9a-f-]{13}…\u2069)/i).map((part, index) =>
        index % 2 === 1 ? <span key={index} class="whitespace-nowrap">{part}</span> : part
      )}
    </>
  )
}

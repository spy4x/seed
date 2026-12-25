import { unzipSync } from "fflate"

/** The ZIP's files as text, a byte-order mark kept. */
export function unzip(bytes: Uint8Array): Record<string, string> {
  const decoder = new TextDecoder(`utf-8`, { ignoreBOM: true })
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([name, file]) => [name, decoder.decode(file)]),
  )
}

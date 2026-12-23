/** The addresses a screen of the admin panel video may show, checked before anything is encoded. */
import { ipInRanges, parseIp } from "@spy4x/net/ip"

/** The ranges reserved for documentation (RFC 5737, RFC 3849), which the demo data uses. */
const DOCUMENTATION = [`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`]

/**
 * Throws unless `text`, the text of the filmed `screen`, shows at least one IP address and every
 * one it shows lies in a documentation range. A session's hint (`192.0.2.*`) counts as an address.
 */
export function checkAddresses(screen: string, text: string): void {
  let found = 0
  for (const word of text.split(/\s+/)) {
    const shown = word.replace(/^\(|[),.;]+$/g, ``)
    // A hint stands for its network: any address in it.
    const address = shown.replace(/\.\*$/, `.0`).replace(/:\*$/, `::`)
    if (!parseIp(address)) continue
    if (!ipInRanges(address, DOCUMENTATION)) {
      throw new Error(`${screen} shows ${shown}, which is not a documentation address`)
    }
    found++
  }
  if (!found) throw new Error(`${screen} shows no address, so nothing was checked`)
}

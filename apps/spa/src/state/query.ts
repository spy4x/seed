import { useRouter } from "wouter-preact"

/**
 * The page's query, as the address has it. wouter's own `useSearch` runs `decodeURI` over it first,
 * so a value that is itself an address with a query (`next`) would be decoded twice: a `%26` inside
 * it became a `&` and cut it in two.
 */
export function useQuery(): URLSearchParams {
  const router = useRouter()
  return new URLSearchParams(router.searchHook(router))
}

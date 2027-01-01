/**
 * Reads the search insights' switch (docs/search-insights.md): `SEARCH_INSIGHTS=false` leaves
 * `POST /api/search-events` unmounted, so a product that holds private data stores no query;
 * anything else, unset included, keeps it on. Read as `isFilesOn` reads `FILES`.
 */
export function isSearchInsightsOn(env: { get(name: string): string | undefined }): boolean {
  return env.get(`SEARCH_INSIGHTS`)?.trim() !== `false`
}

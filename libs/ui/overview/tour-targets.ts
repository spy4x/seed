/**
 * The onboarding tour's targets, by step id: the control of the rail that each step spotlights. A
 * step whose target matches nothing loses its spotlight without failing anything else, so the unit
 * test pins these strings and the browser specs read them too. It has no imports, so Playwright
 * loads it.
 */
export const TOUR_TARGETS = {
  notes: `[data-e2e="rail-shell-rail"] a[href="/notes"]`,
  groups: `[data-e2e="rail-shell-rail"] a[href="/groups"]`,
  notifications: `[data-e2e="rail-shell-bottom"] a[href="/notifications"]`,
  profile: `[data-e2e="rail-shell-bottom"] [data-e2e="account-menu-button"]`,
}

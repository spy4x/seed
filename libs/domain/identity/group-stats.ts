/**
 * Group activity and weekly cohorts for the operator dashboard: whether groups keep using the
 * product, and whether more than one of their members does. Counts only, never a group's name, id,
 * member or content.
 *
 * A group is active in a window when a person (not an operator acting from the admin area) did
 * something its activity log records in that window. Groups owned by a guest account count
 * nowhere.
 *
 * @module
 */

import type { AdminStatChange } from "./admin-users.ts"

/** The weeks after its sign-up week for which a cohort counts its active groups. */
export const ADMIN_COHORT_WEEKS = [1, 2, 4, 8] as const

/** How many sign-up weeks the cohort list covers, the current week included. */
export const ADMIN_COHORT_COUNT = 12

/** The groups that signed up in one UTC week, and how many of them were active later. */
export interface AdminGroupCohort {
  /** The week's Monday (UTC), `YYYY-MM-DD`. */
  weekOf: string
  /**
   * Groups created that week, deleted ones included, also after they are removed for good (30 days
   * after the deletion, or with their owner's account): a deleted group is one that left.
   */
  groups: number
  /**
   * One count per {@link ADMIN_COHORT_WEEKS}: the cohort's groups active in week `n`, the seven
   * days that start `7 × n` days after `weekOf`. `null` while that week has not ended.
   */
  active: (number | null)[]
}

/** The dashboard's group numbers. */
export interface AdminGroupStats {
  /** Groups active in the last 7 days, and in the 7 days before. */
  active: AdminStatChange
  /** Of those, groups with two or more different active people in the same 7 days. */
  activeTogether: AdminStatChange
  /**
   * Groups paying now: their subscription has paid at least once and is active or past due. A
   * trial, a gifted plan and an ended subscription do not pay.
   */
  paying: number
  /**
   * Groups that have paid and whose subscription first became active in the last 7 days, and in the
   * 7 days before, whatever its status now and also after another subscription replaced it. A group
   * counts once in each window. One active before this was recorded never counts.
   */
  newPaying: AdminStatChange
  /**
   * Groups whose paid subscription was cancelled in the last 7 days, and in the 7 days before. A
   * trial that ended without paying does not count. A group counts once in each window, however often
   * it cancelled, and still counts after it starts another subscription.
   */
  cancelled: AdminStatChange
  /** {@link ADMIN_COHORT_COUNT} sign-up weeks, oldest first, ending with the current week. */
  cohorts: AdminGroupCohort[]
}

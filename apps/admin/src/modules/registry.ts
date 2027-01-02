/**
 * Every module of the operator area, in the sidebar's order (`docs/admin-modules.md`). The API's
 * list (`apps/api/routes/admin/registry.ts`) names the same ids in the same order.
 *
 * Each module's views and screens load on demand via dynamic `import()` so the entry bundle keeps
 * only the shell and static navigation metadata.
 *
 * @module
 */

import {
  IconArrowDownTray,
  IconChatBubble,
  IconClock,
  IconCreditCard,
  IconFolder,
  IconHome,
  IconKey,
  IconLens,
  IconLightBulb,
  IconMail,
  IconPackage,
  IconPencilSquare,
  IconServer,
  IconShieldCheck,
  IconTrendingUp,
  IconUsers,
} from "@spy4x/preact-icons"
import { ADMIN_PATHS } from "@ui/admin/frame.tsx"
import { lazyModule } from "./lazy.tsx"
import type { AdminModule, AdminPersonTab } from "./types.ts"

export const ADMIN_MODULES: readonly AdminModule[] = [
  lazyModule({
    id: `dashboard`,
    nav: { name: `AdminNav.dashboard`, href: ADMIN_PATHS.dashboard, Icon: IconHome },
    routes: [{ path: ADMIN_PATHS.dashboard }],
    load: () => import("./dashboard/module.tsx").then((m) => m.dashboardModule),
  }),
  lazyModule({
    id: `stats`,
    nav: { name: `AdminNav.stats`, href: `/stats`, Icon: IconTrendingUp },
    routes: [{ path: `/stats` }],
    load: () => import("./stats/module.tsx").then((m) => m.statsModule),
  }),
  lazyModule({
    id: `users`,
    nav: { name: `AdminNav.users`, href: ADMIN_PATHS.users, Icon: IconUsers },
    routes: [
      { path: ADMIN_PATHS.users },
      { path: `/users/:id` },
    ],
    personTabs: [{ id: `data-exports`, label: `AdminPersonTab.dataExports` }],
    load: () => import("./users/module.tsx").then((m) => m.usersModule),
  }),
  lazyModule({
    id: `groups`,
    nav: { name: `AdminNav.groups`, href: `/groups`, Icon: IconFolder },
    routes: [
      { path: `/groups` },
      { path: `/groups/:id` },
    ],
    load: () => import("./groups/module.tsx").then((m) => m.groupsModule),
  }),
  lazyModule({
    id: `billing`,
    nav: { name: `AdminNav.billing`, href: `/billing`, Icon: IconCreditCard },
    routes: [
      { path: `/billing` },
      { path: `/billing/never-paid` },
      { path: `/billing/:groupId` },
    ],
    load: () => import("./billing/module.tsx").then((m) => m.billingModule),
  }),
  lazyModule({
    id: `newsletter`,
    nav: { name: `AdminNav.newsletter`, href: `/newsletter`, Icon: IconMail },
    routes: [{ path: `/newsletter` }],
    load: () => import("./newsletter/module.tsx").then((m) => m.newsletterModule),
  }),
  lazyModule({
    id: `blog`,
    nav: { name: `AdminNav.blog`, href: `/blog`, Icon: IconPencilSquare },
    routes: [
      { path: `/blog` },
      { path: `/blog/channels` },
      { path: `/blog/channels/:id` },
      { path: `/blog/comments` },
      { path: `/blog/:id/sharing` },
      { path: `/blog/:id/video` },
      { path: `/blog/:id` },
    ],
    load: () => import("./blog/module.tsx").then((m) => m.blogModule),
  }),
  lazyModule({
    id: `contact-links`,
    nav: { name: `AdminNav.contactLinks`, href: `/contact-links`, Icon: IconChatBubble },
    routes: [
      { path: `/contact-links` },
      { path: `/contact-links/:id` },
    ],
    load: () => import("./contact-links/module.tsx").then((m) => m.contactLinksModule),
  }),
  lazyModule({
    id: `catalog`,
    optional: true,
    nav: { name: `AdminNav.catalog`, href: `/catalog`, Icon: IconPackage },
    routes: [
      { path: `/catalog` },
      { path: `/catalog/categories` },
      { path: `/catalog/categories/:id` },
      { path: `/catalog/sources` },
      { path: `/catalog/sources/:id` },
      { path: `/catalog/:id` },
    ],
    load: () => import("./catalog/module.tsx").then((m) => m.catalogModule),
  }),
  lazyModule({
    id: `feedback`,
    nav: { name: `AdminNav.feedback`, href: `/feedback`, Icon: IconLightBulb },
    routes: [{ path: `/feedback` }],
    load: () => import("./feedback/module.tsx").then((m) => m.feedbackModule),
  }),
  lazyModule({
    id: `search`,
    nav: { name: `AdminNav.search`, href: `/search`, Icon: IconLens },
    routes: [{ path: `/search` }],
    load: () => import("./search/module.tsx").then((m) => m.searchModule),
  }),
  lazyModule({
    id: `audit`,
    nav: { name: `AdminNav.auditLog`, href: `/audit`, Icon: IconShieldCheck },
    routes: [{ path: `/audit` }],
    load: () => import("./audit/module.tsx").then((m) => m.auditModule),
  }),
  lazyModule({
    id: `jobs`,
    nav: { name: `AdminNav.jobs`, href: `/jobs`, Icon: IconClock },
    routes: [
      { path: `/jobs` },
      { path: `/jobs/:id` },
    ],
    load: () => import("./jobs/module.tsx").then((m) => m.jobsModule),
  }),
  lazyModule({
    id: `imports`,
    nav: { name: `AdminNav.imports`, href: `/imports`, Icon: IconArrowDownTray },
    routes: [{ path: `/imports` }],
    load: () => import("./imports/module.tsx").then((m) => m.importsModule),
  }),
  lazyModule({
    id: `system`,
    nav: { name: `AdminNav.system`, href: `/system`, Icon: IconServer },
    routes: [{ path: `/system` }],
    load: () => import("./system/module.tsx").then((m) => m.systemModule),
  }),
  lazyModule({
    id: `api-tokens`,
    nav: { name: `AdminNav.apiTokens`, href: `/api-tokens`, Icon: IconKey },
    routes: [
      { path: `/api-tokens` },
      { path: `/api-tokens/apps`, title: `AdminAppCredentials.title` },
      { path: `/api-tokens/upload`, title: `AdminBlogUploadTokens.title` },
      { path: `/api-tokens/upload/new`, title: `AdminBlogUploadTokens.newTitle` },
      { path: `/api-tokens/operator`, title: `AdminOperatorTokens.title` },
      { path: `/api-tokens/operator/new`, title: `AdminOperatorTokens.newTitle` },
    ],
    personTabs: [
      { id: `api-tokens`, label: `AdminPersonTab.apiTokens` },
      { id: `devices`, label: `AdminPersonTab.devices` },
      { id: `notifications`, label: `AdminPersonTab.notifications` },
    ],
    load: () => import("./api-tokens/module.tsx").then((m) => m.apiTokensModule),
  }),
]

/** The modules to show: every one that is not optional, and the optional ones `on` lists. */
export function shownModules(
  modules: readonly AdminModule[],
  on: ReadonlySet<string>,
): AdminModule[] {
  return modules.filter((module) => !module.optional || on.has(module.id))
}

/** Every module's person tabs, in registry order. */
export function adminPersonTabs(modules: readonly AdminModule[]): AdminPersonTab[] {
  return modules.flatMap((module) => module.personTabs ?? [])
}

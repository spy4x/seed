import type { JSX } from "preact"
import { useEffect, useState } from "preact/hooks"
import { IconHome } from "@spy4x/preact-icons"
import type { AdminStats, StrategyReport } from "@domain/identity"
import { ADMIN_PATHS } from "@ui/admin/frame.tsx"
import { AdminDashboardScreen } from "@ui/admin/dashboard-screen.tsx"
import type { AdminContext, AdminModule } from "../types.ts"

/** The numbers, read from `GET /api/admin/stats` each time the page opens. */
function DashboardView({ context }: { context: AdminContext }): JSX.Element {
  const [reports, setReports] = useState<StrategyReport[] | null>(null)
  const [failed, setFailed] = useState(false)
  async function loadReports() {
    setFailed(false)
    const result = await context.request<StrategyReport[]>("/api/admin/strategy-reports")
    if (result.ok) setReports(result.data)
    else setFailed(true)
  }
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load(): Promise<void> {
    setError(null)
    const result = await context.request<AdminStats>(`/api/admin/stats`)
    if (result.ok) setStats(result.data)
    else setError(result.error.message)
  }

  useEffect(() => {
    load()
    loadReports()
  }, [context])

  // `null` until `GET /api/admin/modules` is read: drawn as with the notes on, like the group page.
  const moduleIds = context.moduleIds.value
  const notes = moduleIds === null || moduleIds.has(`notes`)
  return (
    <AdminDashboardScreen
      stats={stats}
      error={error}
      onRetry={load}
      notes={notes}
      strategy={{ reports, failed, onRetry: loadReports }}
    />
  )
}

/** The operator area's first page: stat cards and a 30-day sign-ups chart. */
export const dashboardModule: AdminModule = {
  id: `dashboard`,
  nav: { name: `AdminNav.dashboard`, href: ADMIN_PATHS.dashboard, Icon: IconHome },
  routes: [{ path: ADMIN_PATHS.dashboard, View: DashboardView }],
}

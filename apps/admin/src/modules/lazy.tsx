import type { ComponentChildren, JSX } from "preact"
import { useEffect, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { LoadingSpinner } from "@spy4x/preact-ui/loading-spinner"
import { useAdminText } from "@ui/shell/i18n.ts"
import type { AdminContext, AdminModule, AdminPersonTab, AdminRoute } from "./types.ts"

/** Static metadata and dynamic loader for one lazily loaded admin module. */
export interface LazyAdminModuleSpec {
  id: string
  optional?: true
  nav: AdminModule["nav"]
  routes: readonly { path: string; title?: string }[]
  personTabs?: readonly { id: string; label: string }[]
  load: () => Promise<AdminModule>
}

const loaders = new WeakMap<AdminModule, () => Promise<AdminModule>>()

/** Loads the backing module behind a descriptor returned by {@link lazyModule}. */
export function loadAdminModule(module: AdminModule): Promise<AdminModule> {
  const loader = loaders.get(module)
  if (!loader) {
    return Promise.reject(new Error(`Module "${module.id}" was not registered with lazyModule`))
  }
  return loader()
}

function LoadError({ onRetry }: { onRetry: () => void }): JSX.Element {
  const t = useAdminText()
  return (
    <div class="flex flex-col items-start gap-3">
      <ErrorState message={t.t(`AdminApp.failure`)} dataE2E="admin-page-load-error" />
      <Button variant="secondary" onClick={onRetry} data-e2e="admin-page-load-retry">
        {t.t(`AdminApp.retry`)}
      </Button>
    </div>
  )
}

function Loading(): JSX.Element {
  const t = useAdminText()
  return <LoadingSpinner size="lg" label={t.t(`AdminApp.loading`)} class="py-12" />
}

/**
 * Wraps an admin module's static rail and route metadata with a cached dynamic loader so the
 * entry bundle omits every module's views and screens until one of its routes or tabs opens.
 */
export function lazyModule(spec: LazyAdminModuleSpec): AdminModule {
  let loaded: AdminModule | null = null
  let inFlight: Promise<AdminModule> | null = null

  function ensure(): Promise<AdminModule> {
    if (loaded) return Promise.resolve(loaded)
    if (inFlight) return inFlight
    let next: Promise<AdminModule>
    try {
      next = spec.load()
    } catch (error) {
      return Promise.reject(error)
    }
    inFlight = next.then(
      (module) => {
        loaded = module
        inFlight = null
        return module
      },
      (error) => {
        inFlight = null
        throw error
      },
    )
    return inFlight
  }

  function useLoaded() {
    const [module, setModule] = useState<AdminModule | null>(() => loaded)
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
      if (module) return
      let mounted = true
      setFailed(false)
      ensure().then(
        (resolved) => {
          if (mounted) setModule(resolved)
        },
        () => {
          if (mounted) setFailed(true)
        },
      )
      return () => {
        mounted = false
      }
    }, [attempt])

    return {
      module,
      failed,
      retry: () => setAttempt((count) => count + 1),
    }
  }

  const routes: AdminRoute[] = spec.routes.map(({ path, title }) => {
    function LazyRouteView(
      props: { context: AdminContext; params: Record<string, string> },
    ): JSX.Element {
      const { module, failed, retry } = useLoaded()
      if (failed) return <LoadError onRetry={retry} />
      if (!module) return <Loading />
      const route = module.routes.find((entry) => entry.path === path)
      if (!route) return <LoadError onRetry={retry} />
      const View = route.View
      return <View context={props.context} params={props.params} />
    }
    return title === undefined
      ? { path, View: LazyRouteView }
      : { path, title, View: LazyRouteView }
  })

  const personTabs: AdminPersonTab[] | undefined = spec.personTabs?.map(({ id, label }) => {
    function LazyPersonTab(
      props: { context: AdminContext; userId: number },
    ): JSX.Element {
      const { module, failed, retry } = useLoaded()
      if (failed) return <LoadError onRetry={retry} />
      if (!module) return <Loading />
      const tab = module.personTabs?.find((entry) => entry.id === id)
      if (!tab) return <LoadError onRetry={retry} />
      return <>{tab.render(props)}</>
    }
    return {
      id,
      label,
      render: (props): ComponentChildren => <LazyPersonTab {...props} />,
    }
  })

  const descriptor: AdminModule = {
    id: spec.id,
    ...(spec.optional ? { optional: true as const } : {}),
    nav: spec.nav,
    routes,
    ...(personTabs ? { personTabs } : {}),
  }
  loaders.set(descriptor, ensure)
  return descriptor
}

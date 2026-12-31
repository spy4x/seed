/// <reference lib="deno.ns" />
/**
 * Holds the monitoring services in `infra/compose` to what docs/stack.md's "Monitoring" section
 * promises: the stack is VictoriaMetrics and VictoriaLogs, never Prometheus, Loki or promtail
 * again; the databases and Grafana run only in the `monitoring` profile, while vmagent and Vector
 * run in the `telemetry` and `monitoring` profiles and take their destination from the
 * environment (spy4x/template#159, https://github.com/spy4x/seed/issues/987).
 */

import { expect } from "@std/expect"
import { fromFileUrl } from "@std/path"
import { parse } from "@std/yaml"

const COMPOSE_DIR = new URL("../infra/compose/", import.meta.url)
const COMPOSE_FILES = [
  `compose.shared.yml`,
  `compose.dev.yml`,
  `compose.prod.yml`,
  `compose.proxy.yml`,
  `compose.monitoring-network.yml`,
]
const CONFIGS_PREFIX = `../../infra/configs/`

interface ComposeService {
  image?: string
  profiles?: string[]
  command?: string[]
  entrypoint?: string[]
  environment?: string[]
  ports?: unknown[]
  cap_drop?: string[]
  user?: string
  read_only?: boolean
  security_opt?: string[]
  volumes?: (string | { source?: string })[]
  networks?: string[]
  depends_on?: string[] | Record<string, unknown>
  labels?: string[]
}

interface ComposeNetwork {
  internal?: boolean
  external?: boolean
}

async function services(file = `compose.shared.yml`): Promise<Record<string, ComposeService>> {
  const path = fromFileUrl(new URL(file, COMPOSE_DIR))
  const compose = parse(await Deno.readTextFile(path)) as {
    services?: Record<string, ComposeService>
  }
  if (!compose.services) throw new Error(`${file} has no services`)
  return compose.services
}

/** The image's last path segment without its tag: `grafana/loki:3.7.8` gives `loki`. */
function imageName(image = ``): string {
  return image.split(`/`).at(-1)!.split(/[:@]/)[0]
}

const REPLACED = [`prometheus`, `loki`, `promtail`]

Deno.test("no Compose file runs Prometheus, Loki or promtail", async () => {
  let checked = 0
  for (const file of COMPOSE_FILES) {
    for (const [name, service] of Object.entries(await services(file))) {
      const fix =
        `Monitoring is VictoriaMetrics and VictoriaLogs, never Prometheus, Loki or promtail (docs/stack.md, "Monitoring"); remove or replace ${name} (${service.image}) in ${file}.`
      expect(REPLACED, fix).not.toContain(name)
      expect(REPLACED, fix).not.toContain(
        imageName(service.image),
      )
      checked++
    }
  }
  expect(checked).toBeGreaterThan(10)
})

Deno.test("the databases, Grafana and the alerting run only in the monitoring profile", async () => {
  const all = await services()
  for (const name of [`victoriametrics`, `victorialogs`, `grafana`, `vmalert`, `alertmanager`]) {
    expect(
      all[name]?.profiles,
      `The monitoring databases, Grafana and the alerting run only in the monitoring profile (docs/stack.md, "Monitoring"); give ${name} profiles: [monitoring] in compose.shared.yml.`,
    ).toEqual([`monitoring`])
  }
})

Deno.test("vmagent, Vector and the Postgres exporter run with the telemetry or the monitoring profile", async () => {
  const all = await services()
  for (const name of [`vmagent`, `vector`, `postgres-prometheus-exporter`]) {
    const fix =
      `The shippers run with the telemetry or the monitoring profile (docs/stack.md, "Monitoring"); give ${name} profiles: [telemetry, monitoring] in compose.shared.yml.`
    expect(all[name], fix).toBeDefined()
    expect(all[name].profiles, fix).toEqual([`telemetry`, `monitoring`])
  }
})

Deno.test("both monitoring databases flush to disk once a minute, not every 5 seconds", async () => {
  const all = await services()
  for (const name of [`victoriametrics`, `victorialogs`]) {
    const flags = all[name].command?.filter((flag) => flag.includes(`inmemoryDataFlushInterval`))
    expect({ name, flags }).toEqual({ name, flags: [`-inmemoryDataFlushInterval=60s`] })
  }
})

Deno.test("vmagent pushes to VM_REMOTE_WRITE_URL, or to the bundled VictoriaMetrics", async () => {
  const { vmagent } = await services()
  expect(vmagent.command).toContain(
    "-remoteWrite.url=${VM_REMOTE_WRITE_URL:-http://victoriametrics:8428/api/v1/write}",
  )
  expect(vmagent.command).toContain(
    "-remoteWrite.basicAuth.username=${VM_REMOTE_WRITE_USERNAME:-}",
  )
  // The password travels in the container's environment; the flag only names the variable.
  expect(vmagent.command).toContain("-remoteWrite.basicAuth.password=%{VM_REMOTE_WRITE_PASSWORD}")
  expect(vmagent.environment).toContain("VM_REMOTE_WRITE_PASSWORD=${VM_REMOTE_WRITE_PASSWORD:-}")
})

Deno.test("Vector probes this project's API on its configured port and exports the heartbeat", async () => {
  const { vector } = await services()
  expect(vector.environment).toContain("API_PORT=${API_PORT:-8000}")
  const config = parse(await Deno.readTextFile(VECTOR_CONFIG)) as {
    sources: { api_health: { endpoint: string } }
    sinks: { metrics: { inputs: string[] } }
  }
  expect(config.sources.api_health.endpoint).toBe(
    "http://${PROJECT}-api:${API_PORT:-8000}/api/health",
  )
  expect(config.sinks.metrics.inputs).toContain("api_health_metrics")
})

Deno.test("Vector ships to VLOGS_URL, or to the bundled VictoriaLogs", async () => {
  const { vector } = await services()
  expect(vector.environment).toContain("VLOGS_URL=${VLOGS_URL:-http://victorialogs:9428}")
  expect(vector.environment).toContain("VLOGS_USERNAME=${VLOGS_USERNAME:-}")
  expect(vector.environment).toContain("VLOGS_PASSWORD=${VLOGS_PASSWORD:-}")
})

Deno.test("the API and the worker are told nothing about monitoring", async () => {
  const all = await services()
  for (const name of [`api`, `worker`]) {
    // The worker may know the operators' ntfy topic: it sends them alerts of its own.
    const allowed = name === `worker` ? /^ALERT_NTFY_(URL|TOPIC|TOKEN)=/ : /^$/
    const told = (all[name].environment ?? []).filter((entry) =>
      /^(VM_|VLOGS_|ALERT_)/.test(entry) && !allowed.test(entry)
    )
    expect(
      told,
      `The API and the worker know nothing of the monitoring mode, only vmagent's address (docs/stack.md, "Monitoring"), and the worker the operators' ALERT_NTFY_* topic; remove each variable below from ${name} in compose.shared.yml.`,
    ).toEqual([])
  }
})

Deno.test("the API and the worker send only their metrics to vmagent over OpenTelemetry", async () => {
  const all = await services()
  for (const name of [`api`, `worker`]) {
    const otel = (all[name].environment ?? []).filter((entry) => entry.startsWith(`OTEL_`))
    expect(otel.toSorted(), `${name} OTEL_ entries in compose.shared.yml`).toEqual([
      `OTEL_DENO=\${OTEL_DENO:-true}`,
      `OTEL_DENO_CONSOLE=ignore`,
      `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=http://\${PROJECT}-vmagent:8429/opentelemetry/v1/metrics`,
      `OTEL_SERVICE_NAME=\${PROJECT}-${name}`,
      `OTEL_TRACES_SAMPLER=always_off`,
    ])
  }
})

Deno.test("only the API and the worker turn Deno's OpenTelemetry on", async () => {
  const others = Object.entries(await services())
    .filter(([name]) => name !== `api` && name !== `worker`)
    .filter(([, service]) => {
      // An environment is a list of `KEY=value` or a map of keys.
      const env = service.environment ?? []
      return (Array.isArray(env) ? env : Object.keys(env)).some((key) => key.startsWith(`OTEL_`))
    })
    .map(([name]) => name)
  expect(others).toEqual([])
})

Deno.test("vmagent names OpenTelemetry metrics the Prometheus way", async () => {
  const { vmagent } = await services()
  expect(vmagent.command).toContain(`-opentelemetry.usePrometheusNaming`)
})

Deno.test("vmagent folds every non-standard HTTP method into _OTHER before it sends", async () => {
  const { vmagent } = await services()
  expect(vmagent.command).toContain(`-remoteWrite.relabelConfig=/etc/vmagent/relabel.yml`)
  expect(vmagent.volumes).toContain(
    `${CONFIGS_PREFIX}vmagent-relabel.yml:/etc/vmagent/relabel.yml:ro,Z`,
  )
  const rules = parse(
    await Deno.readTextFile(new URL("../infra/configs/vmagent-relabel.yml", import.meta.url)),
  ) as { if: string; target_label: string; replacement: string }[]
  expect(rules.length).toBe(1)
  const [rule] = rules
  const standard = `GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE`
  expect(rule.if).toBe(`{http_request_method!~"${standard}|"}`)
  expect(rule.target_label).toBe(`http_request_method`)
  expect(rule.replacement).toBe(`_OTHER`)
})

Deno.test("every config file a service mounts from infra/configs is in the repository", async () => {
  // infra/configs/vapid.json is made on each machine (`deno task vapid-key:create`), never tracked.
  const mounted = Object.values(await services())
    .flatMap((service) => service.volumes ?? [])
    .map((volume) => typeof volume === `string` ? volume.split(`:`)[0] : volume.source ?? ``)
    .filter((source) => source.startsWith(CONFIGS_PREFIX) && !source.endsWith(`/vapid.json`))
  expect(mounted.length).toBeGreaterThanOrEqual(4)
  for (const source of mounted) {
    const stat = await Deno.stat(fromFileUrl(new URL(source, COMPOSE_DIR)))
    expect(
      stat.isFile,
      `Every config file a service mounts from infra/configs is tracked (tests/compose-monitoring.test.ts); commit ${source} as a file, or drop its mount.`,
    ).toBe(true)
  }
})

Deno.test("a service that root cannot serve reads its mounted config as the checkout's user", async () => {
  const dev = await services(`compose.dev.yml`)
  // Under umask 077 a checked-out file is its owner's alone, so root without capabilities and any
  // other user cannot read it. vapid.json is left out: it is a generated secret, owner-only by
  // design, not a file of the checkout.
  const readers = Object.entries(await services()).filter(([, service]) => {
    const mountsConfig = (service.volumes ?? [])
      .map((volume) => typeof volume === `string` ? volume.split(`:`)[0] : volume.source ?? ``)
      .some((source) => source.startsWith(CONFIGS_PREFIX) && !source.endsWith(`/vapid.json`))
    const notRoot = service.user !== undefined && !/^(0|root)(:|$)/.test(service.user)
    return mountsConfig && (service.cap_drop?.includes(`ALL`) || notRoot)
  }).map(([name]) => name)
  expect(readers.sort()).toEqual([`errors`, `errors-db`, `garage`, `vector`])
  for (const name of readers) {
    expect(
      dev[name]?.user,
      `A service that drops all capabilities or runs as another user reads a file from infra/configs only as its owner (tests/compose-monitoring.test.ts); give ${name} in compose.dev.yml user: "\${DEV_USER:-1000:1000}".`,
    ).toBe(`\${DEV_USER:-1000:1000}`)
  }
})

const VECTOR_CONFIG = new URL("../infra/configs/vector.yml", import.meta.url)
const VECTOR_LOGS_CONFIG = new URL("../infra/configs/vector-logs.yml", import.meta.url)

/**
 * Runs Vector's entrypoint script with `env`, in place of Vector a command that prints VLOGS_AUTH
 * on the first line and then each argument Vector would get, one per line.
 */
async function runVectorEntrypoint(
  env: Record<string, string>,
): Promise<{ success: boolean; stdout: string; stderr: string }> {
  const { vector } = await services()
  // Compose turns `$$` into `$` before the container's shell reads the script.
  const [shell, flags, script, name] = vector.entrypoint!
  const fake = [`/bin/sh`, `-c`, `printf '%s\\n' "$VLOGS_AUTH" "$@"`, `vector`]
  const { success, stdout, stderr } = await new Deno.Command(shell, {
    args: [flags, script.replaceAll(`$$`, `$`), name, ...fake],
    // Only what Compose gives the container, and nothing from the environment the tests run in,
    // so an unset VLOGS_SHIP is unset.
    env: { VLOGS_USERNAME: ``, VLOGS_PASSWORD: ``, ...env },
    clearEnv: true,
  }).output()
  const decoder = new TextDecoder()
  return { success, stdout: decoder.decode(stdout).trimEnd(), stderr: decoder.decode(stderr) }
}

Deno.test("Vector drops new log copies when the VictoriaLogs buffer fills (#2907)", async () => {
  expect(parse(await Deno.readTextFile(VECTOR_LOGS_CONFIG))).toMatchObject({
    transforms: { logs: { inputs: [`containers`] } },
    sinks: {
      victorialogs: {
        inputs: [`logs`],
        buffer: { type: `memory`, max_events: 500, when_full: `drop_newest` },
      },
    },
  })
})

Deno.test("Vector loads the log shipping file unless VLOGS_SHIP is false", async () => {
  const main = [`--config`, `/etc/vector/vector.yaml`]
  const logs = [`--config`, `/etc/vector/vector-logs.yaml`]
  for (const ship of [undefined, ``, `true`]) {
    const { success, stdout, stderr } = await runVectorEntrypoint(
      ship === undefined ? {} : { VLOGS_SHIP: ship },
    )
    expect(stderr, `VLOGS_SHIP=${ship}`).toBe(``)
    expect(success, `VLOGS_SHIP=${ship}`).toBe(true)
    expect(stdout.split(`\n`).slice(1), `VLOGS_SHIP=${ship}`).toEqual([...logs, ...main])
  }
  const off = await runVectorEntrypoint({ VLOGS_SHIP: `false` })
  expect(off.success).toBe(true)
  expect(off.stdout.split(`\n`).slice(1)).toEqual(main)
  // Both files are mounted where the script looks for them.
  const { vector } = await services()
  expect(vector.volumes).toEqual([
    `${CONFIGS_PREFIX}vector.yml:/etc/vector/vector.yaml:ro,Z`,
    `${CONFIGS_PREFIX}vector-logs.yml:/etc/vector/vector-logs.yaml:ro,Z`,
  ])
  expect(vector.environment).toContain("VLOGS_SHIP=${VLOGS_SHIP:-}")
})

Deno.test("Vector refuses to start on a VLOGS_SHIP that is not empty, true or false", async () => {
  for (const ship of [`bogus`, `False`, `0`]) {
    const { success, stdout, stderr } = await runVectorEntrypoint({ VLOGS_SHIP: ship })
    expect(success, ship).toBe(false)
    expect(stdout, ship).toBe(``)
    expect(stderr, ship).toContain(`VLOGS_SHIP must be true, false or empty, got "${ship}"`)
  }
})

Deno.test("only the log shipping file sends to VictoriaLogs; the metrics stay in the main file", async () => {
  const main = parse(await Deno.readTextFile(VECTOR_CONFIG)) as {
    transforms: Record<string, unknown>
    sinks: Record<string, { type: string }>
  }
  const logs = parse(await Deno.readTextFile(VECTOR_LOGS_CONFIG)) as {
    transforms: Record<string, { inputs: string[] }>
    sinks: Record<string, { type: string; inputs: string[] }>
  }
  expect(Object.keys(main.sinks)).toEqual([`metrics`])
  expect(main.sinks.metrics.type).toBe(`prometheus_exporter`)
  expect(Object.keys(main.transforms)).not.toContain(`logs`)
  expect(Object.keys(logs.sinks)).toEqual([`victorialogs`])
  expect(logs.sinks.victorialogs.inputs).toEqual([`logs`])
  // It reads the main file's source, so it has no meaning alone.
  expect(logs.transforms.logs.inputs).toEqual([`containers`])
  expect(Object.keys(logs)).toEqual([`transforms`, `sinks`])
})

async function overlay(): Promise<{
  networks: Record<string, ComposeNetwork & { name?: string }>
  services: Record<string, ComposeService>
}> {
  const path = fromFileUrl(new URL(`compose.monitoring-network.yml`, COMPOSE_DIR))
  return parse(await Deno.readTextFile(path)) as Awaited<ReturnType<typeof overlay>>
}

Deno.test("MONITORING_NETWORK puts vmagent alone on that external network, with its own scrape list", async () => {
  const { networks, services: overlaid } = await overlay()
  expect(networks).toEqual({ monitoring: { external: true, name: "${MONITORING_NETWORK}" } })
  expect(Object.keys(overlaid)).toEqual([`vmagent`])
  expect(overlaid.vmagent.networks).toEqual([`default`, `monitoring`])
  // The same path in the container as the bundled list, so Compose replaces that mount.
  const [shared] = (await services()).vmagent.volumes as string[]
  expect(shared.split(`:`)[1]).toBe(`/etc/vmagent/scrape.yml`)
  expect(overlaid.vmagent.volumes).toEqual([
    `${CONFIGS_PREFIX}vmagent.shared-host.yml:/etc/vmagent/scrape.yml:ro,Z`,
  ])
  const stat = await Deno.stat(
    fromFileUrl(new URL(`${CONFIGS_PREFIX}vmagent.shared-host.yml`, COMPOSE_DIR)),
  )
  expect(stat.isFile).toBe(true)
})

Deno.test("on the host's network vmagent scrapes only this project's own targets", async () => {
  const path = new URL("../infra/configs/vmagent.shared-host.yml", import.meta.url)
  const config = parse(await Deno.readTextFile(path)) as {
    scrape_configs: { job_name: string; static_configs: { targets: string[] }[] }[]
  }
  const jobs = Object.fromEntries(
    config.scrape_configs.map((
      job,
    ) => [job.job_name, job.static_configs.flatMap((c) => c.targets)]),
  )
  // The bundled-only jobs would stay down and fire the host's TargetDown rule, and the names
  // `vmagent` and `cadvisor` resolve to the host stack's containers on that network.
  expect(jobs).toEqual({
    vmagent: [`localhost:8429`],
    vector: [`vector:9598`],
    postgres: [`postgres-prometheus-exporter:9187`],
  })
})

Deno.test("Vector takes containers by the exact Compose project label, not by a name prefix", async () => {
  const config = parse(await Deno.readTextFile(VECTOR_CONFIG)) as {
    sources: { containers: { include_labels?: string[]; include_containers?: string[] } }
  }
  const { containers } = config.sources
  // Compose lower-cases the project name on the label, so the filter takes Compose's own
  // variable; PROJECT as typed would match nothing when it holds a capital letter.
  expect(containers.include_labels).toEqual([
    "com.docker.compose.project=${COMPOSE_PROJECT_NAME}",
  ])
  const { vector } = await services()
  expect(vector.environment).toContain("COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME}")
  // A name is matched as a prefix, so `app-` would also take the project `app-staging`.
  expect(containers.include_containers).toBeUndefined()
})

Deno.test("a Vector password with a quote reaches the config only inside base64", async () => {
  const { success, stdout, stderr } = await runVectorEntrypoint({
    VLOGS_USERNAME: `shipper`,
    VLOGS_PASSWORD: `ab'cd #x`,
  })
  expect(stderr).toBe(``)
  expect(success).toBe(true)
  expect(atob(stdout.split(`\n`)[0])).toBe(`shipper:ab'cd #x`)

  const text = await Deno.readTextFile(VECTOR_LOGS_CONFIG)
  expect(text).not.toContain("${VLOGS_PASSWORD")
  expect(text).not.toContain("${VLOGS_USERNAME")
  const config = parse(text) as {
    sinks: { victorialogs: { auth?: unknown; request?: { headers?: Record<string, string> } } }
  }
  expect(config.sinks.victorialogs.auth).toBeUndefined()
  expect(config.sinks.victorialogs.request?.headers?.Authorization).toBe("Basic ${VLOGS_AUTH}")
})

// Grafana is the one monitoring service a person opens: tests/compose-exposure.test.ts holds its
// port to this machine.
Deno.test("no monitoring service except Grafana publishes a port on the host", async () => {
  const monitoring = [
    `vmagent`,
    `vector`,
    `socket-proxy`,
    `postgres-prometheus-exporter`,
    `victoriametrics`,
    `victorialogs`,
    `vmalert`,
    `alertmanager`,
    `nodeexporter`,
    `cadvisor`,
  ]
  let checked = 0
  for (const file of COMPOSE_FILES) {
    for (const [name, service] of Object.entries(await services(file))) {
      if (!monitoring.includes(name)) continue
      expect(
        service.ports,
        `No monitoring service but Grafana publishes a port on the host (docs/stack.md, "Monitoring"); remove the ports of ${name} in ${file}.`,
      ).toBeUndefined()
      checked++
    }
  }
  expect(checked).toBeGreaterThanOrEqual(monitoring.length)
})

const DOCKER_SOCKET = `/var/run/docker.sock`

/** What a volume entry mounts from the host: the left side of `source:target[:options]`. */
function mountSource(volume: string | { source?: string }): string {
  return typeof volume === `string` ? volume.split(`:`)[0] : volume.source ?? ``
}

/** Whether mounting `source` puts the Docker socket in the container: the socket or a folder above it. */
function holdsDockerSocket(source: string): boolean {
  const folder = source.endsWith(`/`) ? source : `${source}/`
  return source === DOCKER_SOCKET || DOCKER_SOCKET.startsWith(folder) ||
    `/run/docker.sock`.startsWith(folder)
}

Deno.test("no service but the socket proxy mounts the Docker socket", async () => {
  const holders: string[] = []
  for (const file of COMPOSE_FILES) {
    for (const [name, service] of Object.entries(await services(file))) {
      if ((service.volumes ?? []).map(mountSource).some(holdsDockerSocket)) {
        holders.push(`${file}: ${name}`)
      }
    }
  }
  expect(
    holders.sort(),
    `Only the socket proxy mounts the Docker socket, and every other service reads it through that proxy (docs/stack.md, "The Docker socket"); remove the socket mount from each new service below.`,
  ).toEqual([
    // Traefik reads the containers' labels from it; it is not behind a proxy (docs/stack.md).
    `compose.proxy.yml: traefik`,
    // The two host exporters mount the host's `/`, and cAdvisor `/var/run` too. They exist only
    // in the `host-monitoring` profile, which the next lines hold them to.
    `compose.shared.yml: cadvisor`,
    `compose.shared.yml: nodeexporter`,
    `compose.shared.yml: socket-proxy`,
  ])
  const all = await services()
  for (const name of [`cadvisor`, `nodeexporter`]) {
    expect(
      all[name].profiles,
      `The host exporters mount the host's folders, so they run only in the host-monitoring profile (docs/stack.md, "The Docker socket"); give ${name} profiles: [host-monitoring].`,
    ).toEqual([`host-monitoring`])
  }
  expect(all[`socket-proxy`].volumes).toEqual([`${DOCKER_SOCKET}:${DOCKER_SOCKET}:ro`])
})

Deno.test("the socket proxy runs with Vector's profiles, from a pinned image", async () => {
  const all = await services()
  const proxy = all[`socket-proxy`]
  expect(proxy.profiles).toEqual(all.vector.profiles)
  expect(proxy.image).toMatch(/^docker\.io\/wollomatic\/socket-proxy:\d+\.\d+\.\d+$/)
})

/** The proxy's allow-list flags as `[method, pattern]`; Compose writes a dollar sign as `$$`. */
function allowList(command: string[] = []): [string, string][] {
  return command.flatMap((flag): [string, string][] => {
    const match = flag.match(/^-allow([A-Z]+)=(.*)$/)
    return match ? [[match[1], match[2].replaceAll(`$$`, `$`)]] : []
  })
}

Deno.test("the socket proxy passes on GET only, and only the paths Vector's Docker source reads", async () => {
  const proxy = (await services())[`socket-proxy`]
  const allowed = allowList(proxy.command)
  expect(allowed.map(([method]) => method)).toEqual([`GET`])
  // The proxy matches the whole path (it wraps the pattern in `^` and `$` itself); the pattern
  // says so too, so the check below reads it as the proxy does.
  const pattern = allowed[0][1]
  expect(pattern.startsWith(`^`) && pattern.endsWith(`$`), pattern).toBe(true)
  const get = new RegExp(pattern)
  const id = `e5db820ac11461ed2736807d3edec5829b7118eb682e04b416d2e73170cb8e4d`

  for (
    const path of [
      `/_ping`,
      `/version`,
      `/events`,
      `/containers/json`,
      `/containers/${id}/json`,
      `/containers/${id}/logs`,
      `/v1.44/containers/json`,
      `/v1.44/containers/${id}/logs`,
      `/v1.44/events`,
    ]
  ) expect({ path, allowed: get.test(path) }).toEqual({ path, allowed: true })

  for (
    const path of [
      `/containers/${id}/archive`,
      `/v1.44/containers/${id}/archive`,
      `/containers/${id}/export`,
      `/containers/${id}/top`,
      `/containers/${id}/changes`,
      `/containers/${id}/attach/ws`,
      `/containers/${id}/json/../archive`,
      `/containers/${id}/logs/../export`,
      // An id is one path segment: nothing may climb out of `/containers` and still end in `json`.
      `/containers/${id}/../../images/${id}/json`,
      `/containers/${id}/exec/json`,
      `//containers/${id}/archive`,
      `/exec/${id}/json`,
      `/images/json`,
      `/images/${id}/get`,
      `/volumes`,
      `/networks`,
      `/secrets`,
      `/configs`,
      `/info`,
      `/system/df`,
      `/v1.44/info`,
      `/v2/containers/json`,
      `/`,
    ]
  ) expect({ path, allowed: get.test(path) }).toEqual({ path, allowed: false })
})

Deno.test("the socket proxy is on a network of its own that only Vector joins, and answers Vector's address only", async () => {
  const path = fromFileUrl(new URL(`compose.shared.yml`, COMPOSE_DIR))
  const { networks } = parse(await Deno.readTextFile(path)) as {
    networks: Record<string, ComposeNetwork>
  }
  expect(networks[`docker-socket`]).toEqual({ internal: true })

  const members: string[] = []
  for (const file of COMPOSE_FILES) {
    for (const [name, service] of Object.entries(await services(file))) {
      if (service.networks?.includes(`docker-socket`)) members.push(`${file}: ${name}`)
      if (name !== `socket-proxy`) continue
      // Not on the project's network, not on the reverse proxy's, no route, no port.
      expect(service.networks, file).toEqual([`docker-socket`])
      expect(service.labels, file).toBeUndefined()
      expect(service.ports, file).toBeUndefined()
    }
  }
  expect(members.sort()).toEqual([`compose.shared.yml: socket-proxy`, `compose.shared.yml: vector`])

  // The host can reach any address on a Docker network, `internal` or not, so the proxy itself
  // refuses every caller but the one the name `vector` resolves to: exactly one such flag.
  const proxy = (await services())[`socket-proxy`]
  expect(proxy.command?.filter((flag) => flag.startsWith(`-allowfrom`))).toEqual([
    `-allowfrom=vector`,
  ])
})

Deno.test("Vector reads the Docker API through the socket proxy and starts after it", async () => {
  const config = parse(await Deno.readTextFile(VECTOR_CONFIG)) as {
    sources: { containers: { type: string; docker_host?: string } }
  }
  expect(config.sources.containers.type).toBe(`docker_logs`)
  // The proxy's port is its default, 2375: its command sets no other.
  expect(config.sources.containers.docker_host).toBe(`tcp://socket-proxy:2375`)
  const all = await services()
  expect(all[`socket-proxy`].command?.filter((flag) => flag.startsWith(`-proxyport`))).toEqual([])
  expect(all[`socket-proxy`].command).toContain(`-listenip=0.0.0.0`)
  expect(all.vector.depends_on).toEqual([`socket-proxy`])
  // Still on the project's network, where VictoriaLogs and vmagent are.
  expect(all.vector.networks).toEqual([`default`, `docker-socket`])
})

Deno.test("Vector and the socket proxy have no capability and a read-only file system", async () => {
  const all = await services()
  for (const name of [`vector`, `socket-proxy`]) {
    expect(all[name].cap_drop, name).toEqual([`ALL`])
    expect(all[name].read_only, name).toBe(true)
    expect(all[name].security_opt, name).toContain(`no-new-privileges:true`)
  }
  // Only the socket's holder needs SELinux labelling off.
  expect(all.vector.security_opt).toEqual([`no-new-privileges:true`])
})

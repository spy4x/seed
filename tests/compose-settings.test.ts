/// <reference lib="deno.ns" />
/**
 * A changed settings file must recreate the services that mount it, and no other. Compose only
 * recreates a service whose definition changed, so each one names its files' hashes in labels
 * (infra/scripts/compose-settings.ts).
 */
import { expect } from "@std/expect"
import { parse } from "@std/yaml"
import { settingsHashes, settingsVariable } from "../infra/scripts/compose-settings.ts"

const COMPOSE_DIR = `infra/compose`
const CONFIGS_DIR = `infra/configs`
const CONFIGS_PREFIX = `../../infra/configs/`

interface ComposeService {
  volumes?: (string | { source?: string; target?: string })[]
  labels?: string[]
}

/** Every service of every compose file, as that file defines it. */
async function definitions() {
  const found: { file: string; name: string; service: ComposeService }[] = []
  for await (const { name: file } of Deno.readDir(COMPOSE_DIR)) {
    const compose = parse(await Deno.readTextFile(`${COMPOSE_DIR}/${file}`)) as {
      services?: Record<string, ComposeService>
    }
    for (const [name, service] of Object.entries(compose.services ?? {})) {
      found.push({ file, name, service })
    }
  }
  return found
}

Deno.test("each service that mounts a settings file names its hash in a label", async () => {
  const hashes = await settingsHashes(CONFIGS_DIR)
  const missing: string[] = []
  let mounts = 0
  for (const { file, name, service } of await definitions()) {
    for (const volume of service.volumes ?? []) {
      const [source, target] = typeof volume === `string`
        ? volume.split(`:`)
        : [volume.source, volume.target]
      if (!source?.startsWith(CONFIGS_PREFIX)) continue
      const settings = source.slice(CONFIGS_PREFIX.length)
      if (settings === `vapid.json`) continue
      mounts++
      const variable = settingsVariable(settings)
      const label = `settings.${target}=\${${variable}:-}`
      if (!(variable in hashes) || !service.labels?.includes(label)) {
        missing.push(
          `${COMPOSE_DIR}/${file}: a changed ${settings} would not recreate ${name}. ` +
            `Mount a file of ${CONFIGS_DIR} and give ${name} the label '${label}'.`,
        )
      }
    }
  }
  expect(missing).toEqual([])
  expect(mounts).toBeGreaterThan(0)
})

Deno.test("on a shared monitoring network, vmagent names only the files it then mounts", async () => {
  // Compose merges both lists of the two files by key: a volume's path in the container, a label.
  const mounted = new Map<string, string>()
  const named = new Map<string, string>()
  const all = await definitions()
  for (const file of [`compose.shared.yml`, `compose.monitoring-network.yml`]) {
    const { service } = all.find((d) => d.file === file && d.name === `vmagent`)!
    for (const volume of service.volumes ?? []) {
      const [source, target] = String(volume).split(`:`)
      if (source.startsWith(CONFIGS_PREFIX)) {
        const variable = settingsVariable(source.slice(CONFIGS_PREFIX.length))
        mounted.set(`settings.${target}`, `\${${variable}:-}`)
      }
    }
    for (const label of service.labels ?? []) {
      const at = label.indexOf(`=`)
      named.set(label.slice(0, at), label.slice(at + 1))
    }
  }
  expect([...mounted.values()]).toContain(`\${SETTINGS_VMAGENT_SHARED_HOST_YML:-}`)
  expect(Object.fromEntries(named)).toEqual(Object.fromEntries(mounted))
})

Deno.test("a changed settings file changes only the services that mount it", async () => {
  const dir = await Deno.makeTempDir({ dir: `tests`, prefix: `.scratch-compose-settings-` })
  try {
    for await (const { name, isFile } of Deno.readDir(CONFIGS_DIR)) {
      if (isFile && name !== `vapid.json`) {
        await Deno.copyFile(`${CONFIGS_DIR}/${name}`, `${dir}/${name}`)
      }
    }
    const services = await definitions()
    const resolve = async () => {
      const hashes = await settingsHashes(dir)
      return services.map(({ service }) =>
        JSON.stringify(service).replace(
          /\$\{(SETTINGS_[A-Z0-9_]+):-\}/g,
          (_, variable) => hashes[variable] ?? ``,
        )
      )
    }
    /** The names of the services whose definition differs after `change`. */
    const changedBy = async (change: () => Promise<void>) => {
      const before = await resolve()
      await change()
      const after = await resolve()
      return [...new Set(services.filter((_, i) => before[i] !== after[i]).map((s) => s.name))]
    }

    expect(await changedBy(async () => {})).toEqual([])
    const expected = {
      "vector.yml": `vector`,
      "vmagent.yml": `vmagent`,
      "vmagent-relabel.yml": `vmagent`,
      "alerts.yml": `vmalert`,
      "grafana-datasources.yml": `grafana`,
      "garage.toml": `garage`,
    }
    for (const [file, service] of Object.entries(expected)) {
      const changed = await changedBy(() =>
        Deno.writeTextFile(`${dir}/${file}`, `# changed\n`, { append: true })
      )
      expect({ file, changed }).toEqual({ file, changed: [service] })
    }
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})

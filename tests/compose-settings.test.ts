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
  volumes?: (string | { source?: string })[]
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
      const source = typeof volume === `string` ? volume.split(`:`)[0] : volume.source
      if (!source?.startsWith(CONFIGS_PREFIX)) continue
      const settings = source.slice(CONFIGS_PREFIX.length)
      if (settings === `vapid.json`) continue
      mounts++
      const variable = settingsVariable(settings)
      const label = `settings.${settings}=\${${variable}:-}`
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

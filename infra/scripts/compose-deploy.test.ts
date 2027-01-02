/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type ComposeHost, runCompose } from "./compose.ts"

const marker = `MIGRATION_PENDING_COUNT=0`
interface Answers {
  count?: string
  code?: number
  fresh?: boolean
  dryRun?: string
  timeout?: boolean
  exit?: number
  previewCode?: number
  firstConfigFails?: boolean
  unhealthy?: boolean
  covered?: boolean
  stale?: string[]
}
const stagedCheck = [`check-migrations`, `--existing-data`, `--deploy=../app/infra/compose`]
const liveStart = [`up`, `-d`, `--deploy`]
const stable =
  ` Container app-db Running \n Container app-db Waiting \n Container app-db Healthy \n Container app-garage Running \n Container app-api Recreate `

/** Both deploy commands against one Docker engine. The routes outlive a failed live start. */
function rollout(answers: Answers = {}, env = {}, failure = ``, active = false) {
  const config = JSON.stringify({
    name: `app`,
    services: {
      db: {},
      garage: {},
      api: {},
      spa: {
        labels: {
          "traefik.http.routers.spa-app.rule": `Host(app.example.org)`,
          "traefik.http.services.spa-app.loadbalancer.server.port": `80`,
        },
      },
    },
    networks: { default: { name: `app_default` }, proxy: { name: `proxy` } },
  })
  const events: string[] = []
  let covered = answers.covered
  const h: ComposeHost = {
    readPublicEnvAllow: () => Promise.resolve(``),
    readEnv: () =>
      Promise.resolve({
        ENV: `prod`,
        PROJECT: `app`,
        COMPOSE_PROFILES: `files`,
        DOMAIN: `app.example.org`,
        ...env,
      }),
    facts: () =>
      Promise.resolve({
        source: undefined,
        dataExists: false,
        markedFrom: undefined,
        markedSourceChanged: false,
      }),
    exists: () => Promise.resolve(true),
    ensureProxyNetwork: () => Promise.resolve(false),
    portInUse: () => Promise.resolve(false),
    sleep: () => Promise.resolve(),
    now: Date.now,
    log() {},
    error() {},
    run(_engine, args) {
      if (args.includes(`stop`)) {
        expect(args.slice(-2)).toEqual([`api`, `worker`])
        events.push(`stop`)
        if (failure === `stop`) return Promise.resolve(1)
      }
      if (args.includes(`backup`)) {
        events.push(`backup`)
        if (failure === `backup`) return Promise.resolve(1)
      }
      if (args.includes(`up`)) {
        events.push(`live`)
        expect(args).not.toContain(`--deploy`)
      }
      if (args.includes(`rm`) && args.includes(`--stop`)) {
        events.push(`rm:${args.slice(args.indexOf(`--force`) + 1).join(`,`)}`)
      }
      return Promise.resolve(args.includes(`build`) ? answers.exit ?? 0 : 0)
    },
    ask(_engine, args, _timeout, input?: string) {
      const reply = (stdout = ``, code = 0, stderr = ``) =>
        Promise.resolve({ code, stdout, stderr })
      if (args.includes(`MIGRATION_CHECK_ONLY=1`)) {
        events.push(`check`)
        return reply(answers.count ?? marker, answers.code, marker)
      }
      if (args.includes(`label=com.docker.compose.service=cover`)) {
        return reply(covered ? `cover-id` : ``)
      }
      if (args.includes(`--name`)) return reply(`probe-id`)
      if (args[0] === `ps` && args.includes(`--filter`)) return reply(active ? `route-id` : ``)
      if (args[0] === `ps`) return reply(answers.fresh ? `` : `app-db`)
      if (args.includes(`--dry-run`)) {
        if (args.includes(`--project-directory`)) {
          events.push(`preview`)
          expect(args[args.indexOf(`--project-directory`) + 1]).toBe(`../app/infra/compose`)
          expect(args).not.toContain(`./infra/compose/compose.check-migrations.yml`)
          if (answers.timeout) return Promise.reject(new Error(`timeout`))
        }
        return reply(``, answers.previewCode ?? 0, answers.dryRun ?? stable)
      }
      if (args.includes(`config`) && answers.firstConfigFails) {
        answers.firstConfigFails = false
        return reply(``, 1)
      }
      if (args.includes(`config`)) return reply(config)
      if (args.includes(`--env-file`)) {
        const services = [
          `db`,
          `garage`,
          `api`,
          `spa`,
          ...(args.includes(`--profile`) ? answers.stale ?? [] : []),
        ]
        return reply(
          JSON.stringify(
            services.map((Service) => ({
              Service,
              State: `running`,
              Health: answers.unhealthy ? `unhealthy` : `healthy`,
            })),
          ),
        )
      }
      if (args[0] === `image`) return reply(`image`)
      if (args.includes(`-q`)) return reply(`a b`)
      if (args[0] === `inspect`) {
        return reply(JSON.stringify([`api`, `spa`].map((name) => ({
          Name: `/candidate-${name}`,
          Image: `image`,
          State: { Running: true },
          Config: { Labels: { "com.docker.compose.service": `candidate-${name}` } },
          NetworkSettings: {
            Networks: {
              "app-candidate_candidate": {},
              ...(name === `api` ? { app_default: {} } : {}),
            },
          },
        }))))
      }
      if (args.includes(`infra/scripts/staged-probe.ts`)) {
        const ok = { status: 200 }
        return reply(
          JSON.stringify({ health: ok, posts: ok, spa: ok, config: { ...ok, body: `{}` } }),
        )
      }
      if (args.includes(`exec`)) {
        const { want } = JSON.parse(args.at(-1)!)
        if (want === `live`) events.push(`verify`)
        if (want === `covered`) events.push(`covered`)
        return reply(JSON.stringify({ ok: want !== failure, answers: [] }))
      }
      if (args.includes(`up`)) {
        if (!input) return reply(``, 1)
        if (args[2] === `app-candidate`) {
          events.push(`candidate`)
          if (failure === `start`) return reply(``, 1)
        } else if (args.at(-1) === `cover`) {
          events.push(`cover`)
          covered = true
        } else if (args.at(-1) === `routes`) {
          events.push(`switch`)
          active = true
        }
      }
      if (args[0] === `rm` && args.at(-1) === `route-id`) {
        if (failure === `unroute`) return reply(``, 1)
        events.push(covered ? `unroute` : `back`)
        active = false
      } else if (args[0] === `rm` && args.at(-1) !== `probe-id`) {
        expect(args.at(-1)).toBe(`cover-id`)
        covered = false
        events.push(`back`)
      }
      if (args.includes(`down`) && active) {
        events.push(`down ${args[2]}`)
        if (args[2] === `app-switch`) active = false
      }
      return reply()
    },
  }
  return { h, events }
}

Deno.test(`a deploy covers live replacement with a candidate only after one verified zero`, async () => {
  const { h, events } = rollout()
  expect(await runCompose(stagedCheck, h)).toBe(0)
  expect(events).toEqual([`check`, `preview`, `candidate`, `switch`])
  expect(await runCompose(liveStart, h)).toBe(0)
  expect(events).toEqual([`check`, `preview`, `candidate`, `switch`, `live`, `verify`, `back`])
})

Deno.test(`a failed candidate or switch stops the migration step before the file copy`, async () => {
  for (const failure of [`start`, `candidate`]) {
    const { h, events } = rollout({}, {}, failure)
    expect(await runCompose(stagedCheck, h)).toBe(1)
    expect(events).toEqual(
      failure === `start`
        ? [`check`, `preview`, `candidate`]
        : [`check`, `preview`, `candidate`, `switch`, `down app-switch`],
    )
  }
})

Deno.test(`a failed live start keeps the switch until a later start and proxy check succeed`, async () => {
  const { h, events } = rollout({ exit: 7 }, {}, ``, true)
  expect(await runCompose(stagedCheck, h)).toBe(0)
  expect(await runCompose(liveStart, h)).toBe(7)
  expect(events).toEqual([`check`])
  const unhealthy = rollout({ unhealthy: true }, {}, ``, true)
  expect(await runCompose(liveStart, unhealthy.h)).toBe(1)
  expect(unhealthy.events).toEqual([`live`])
  const retry = rollout({}, {}, ``, true)
  expect(await runCompose(stagedCheck, retry.h)).toBe(0)
  expect(await runCompose(liveStart, retry.h)).toBe(0)
  expect(retry.events).toEqual([`check`, `live`, `verify`, `back`])
  const failed = rollout({}, {}, `live`, true)
  expect(await runCompose(liveStart, failed.h)).toBe(1)
  expect(failed.events).toEqual([`live`, `verify`])
})

Deno.test(`a successful single start recovers an active switch when the first config failed`, async () => {
  const { h, events } = rollout({ firstConfigFails: true }, {}, ``, true)
  expect(await runCompose(liveStart, h)).toBe(0)
  expect(events).toEqual([`live`, `verify`, `back`])
})

Deno.test(`a manual check and start leave the operator's switch alone`, async () => {
  const { h, events } = rollout({}, {}, ``, true)
  expect(await runCompose([`check-migrations`], h)).toBe(0)
  expect(await runCompose([`up`, `-d`], h)).toBe(0)
  expect(events).toEqual([`check`, `live`])
})

Deno.test(`an external file store needs only the running database in the preview`, async () => {
  const { h, events } = rollout({ dryRun: `DRY-RUN MODE -  Container app-db  Running` }, {
    COMPOSE_PROFILES: ``,
  })
  expect(await runCompose(stagedCheck, h)).toBe(0)
  expect(events).toEqual([`check`, `preview`, `candidate`, `switch`])
})

Deno.test(`a first install starts normally without a candidate`, async () => {
  const fresh = rollout({ fresh: true })
  expect(await runCompose([stagedCheck[0], stagedCheck[2]], fresh.h)).toBe(0)
  expect(await runCompose(liveStart, fresh.h)).toBe(0)
  expect(fresh.events).toEqual([`live`])
})

const pending = { count: `MIGRATION_PENDING_COUNT=1` }
const approved = [...stagedCheck, `--allow-no-backup`]
const backup = { COMPOSE_PROFILES: `backup`, DB_NAME: `app` }

Deno.test(`#3832 pending migrations cover reads after backup before stopping writers`, async () => {
  const { h, events } = rollout(pending, backup)
  expect(await runCompose(stagedCheck, h)).toBe(0)
  expect(events).toEqual([`check`, `backup`, `cover`, `covered`, `stop`])
  expect(await runCompose(liveStart, h)).toBe(0)
  expect(events.slice(5)).toEqual([`live`, `verify`, `back`])
})

Deno.test(`pending migrations stop before the copy on a failed safeguard`, async () => {
  const refused = rollout(pending)
  expect(await runCompose(stagedCheck, refused.h)).toBe(1)
  expect(refused.events).toEqual([`check`])
  for (const failure of [`backup`, `unroute`, `covered`, `stop`]) {
    const { h, events } = rollout(
      pending,
      failure === `backup` ? backup : {},
      failure,
      failure === `unroute`,
    )
    expect(await runCompose(approved, h)).toBe(1)
    expect(events.includes(`stop`)).toBe(failure === `stop`)
  }
})

Deno.test(`a retry with pending files takes the public reads over from the candidate`, async () => {
  const { h, events } = rollout(pending, {}, ``, true)
  expect(await runCompose(approved, h)).toBe(0)
  expect(events).toEqual([`check`, `cover`, `covered`, `unroute`, `stop`])
  expect(await runCompose(liveStart, h)).toBe(0)
  expect(events.slice(5)).toEqual([`live`, `verify`, `back`])
})

Deno.test(`pending migrations deploy while a live front is down or not created yet`, async () => {
  const { h, events } = rollout(pending, {}, `reachable`)
  expect(await runCompose(approved, h)).toBe(0)
  expect(events).toEqual([`check`, `cover`, `covered`, `stop`])
})

Deno.test(`a retry rechecks maintenance even after the migration completed`, async () => {
  for (const count of [pending.count, marker]) {
    const { h, events } = rollout({ count, covered: true })
    expect(await runCompose(approved, h)).toBe(0)
    expect(events).toEqual(count === marker ? [`check`, `covered`] : [`check`, `covered`, `stop`])
    expect(await runCompose(liveStart, h)).toBe(0)
    expect(events.slice(-3)).toEqual([`live`, `verify`, `back`])
  }
})

Deno.test(`a failed start or readiness check keeps maintenance on`, async () => {
  for (const failure of [`build`, `unhealthy`, `live`]) {
    const { h, events } = rollout(
      {
        covered: true,
        unhealthy: failure === `unhealthy`,
        exit: failure === `build` ? 1 : 0,
      },
      {},
      failure,
    )
    expect(await runCompose(liveStart, h)).toBe(1)
    expect(events).not.toContain(`back`)
  }
})

Deno.test(`removed-profile containers are stopped only after finish restores live traffic`, async () => {
  const ok = rollout({ stale: [`mpa`, `admin`] }, {}, ``, true)
  expect(await runCompose(liveStart, ok.h)).toBe(0)
  expect(ok.events).toEqual([`live`, `verify`, `back`, `rm:mpa,admin`])

  const failedFinish = rollout({ stale: [`mpa`] }, {}, `live`, true)
  expect(await runCompose(liveStart, failedFinish.h)).toBe(1)
  expect(failedFinish.events).toEqual([`live`, `verify`])
})

for (
  const answers of [{ code: 7 }, { count: `` }, { count: `${marker}\n${marker}` }, {
    count: `${marker}0`,
  }]
) {
  Deno.test(`failed or unverified migration blocks a candidate: ${JSON.stringify(answers)}`, async () => {
    const { h, events } = rollout(answers)
    expect(await runCompose(stagedCheck, h)).toBe(answers.code ?? 1)
    expect(events).toEqual([`check`])
  })
}

for (
  const env of [{ SPA: `false` }, { CATALOG: `true` }, { APP_RUNTIME: `node` }, {
    CONTAINER_PROVIDER: `podman`,
  }]
) {
  Deno.test(`no candidate for ${JSON.stringify(env)}`, async () => {
    const { h, events } = rollout({}, env)
    expect(await runCompose(stagedCheck, h)).toBe(0)
    expect(events).toEqual([`check`])
    const migration = rollout(pending, env)
    expect(await runCompose(approved, migration.h)).toBe(0)
    expect(migration.events).toEqual(
      env.CATALOG ? [`check`, `cover`, `covered`, `stop`] : [`check`],
    )
  })
}

for (
  const answers of [
    { dryRun: `${stable}\n Container app-db Recreate` },
    { dryRun: `${stable}\n Container app-garage Recreated` },
    { dryRun: `${stable}\n Network app_monitoring Removing` },
    { dryRun: `${stable}\n Network app_default Creating` },
    { dryRun: `Container app-db Running` },
    { dryRun: `unknown` },
    { dryRun: `${stable}\n Container app-db Unknown` },
    { previewCode: 1 },
    { timeout: true },
  ]
) {
  Deno.test(`unsafe or unknown preview keeps the normal start: ${JSON.stringify(answers)}`, async () => {
    const { h, events } = rollout(answers)
    expect(await runCompose(stagedCheck, h)).toBe(0)
    expect(events).toEqual([`check`, `preview`])
  })
}

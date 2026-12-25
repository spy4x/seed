// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import { TerminalText, useSite } from "../use-site.tsx"
import { ArchitectureDiagram } from "./architecture-diagram.tsx"

interface Box {
  x: number
  y: number
  w: number
  title: string
  note: string
  accent?: boolean
}

const BOX_HEIGHT = 56

const BOXES: readonly Box[] = [
  { x: 20, y: 24, w: 170, title: "Outbox.change", note: "Outbox.changeNote" },
  { x: 210, y: 24, w: 170, title: "Outbox.event", note: "Outbox.eventNote" },
  { x: 115, y: 168, w: 170, title: "Architecture.worker", note: "Outbox.workerNote", accent: true },
  { x: 8, y: 280, w: 120, title: "Outbox.mail", note: "Outbox.mailNote" },
  { x: 140, y: 280, w: 120, title: "Outbox.push", note: "Outbox.pushNote" },
  { x: 272, y: 280, w: 120, title: "Outbox.live", note: "Outbox.liveNote" },
]

const ARROWS = [
  `M200 128 L200 164`,
  `M170 224 L80 276`,
  `M200 224 L200 276`,
  `M230 224 L320 276`,
] as const

/**
 * What the diagram shows, for a screen reader. An `aria-label`, not an SVG `<title>`: the website's
 * renderer (`@spy4x/preact-server`) treats every `<title>` as the page's.
 */
const OUTBOX_LABEL = `Outbox.label`

/** A change and its event in one transaction, then the worker fanning out to mail, push and tabs. */
export function OutboxDiagram(): JSX.Element {
  const { t } = useSite()
  return (
    <svg
      dir="ltr"
      viewBox="0 0 400 352"
      role="img"
      aria-label={t.t(OUTBOX_LABEL)}
      class="mx-auto h-auto w-full max-w-md text-foreground"
    >
      <defs>
        <marker
          id="outbox-head"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 z" class="fill-current" />
        </marker>
      </defs>
      <rect x="8" y="8" width="384" height="88" rx="14" class="arch-frame" />
      <text x="16" y="118" class="arch-note text-[14px]">{t.t(`Outbox.transaction`)}</text>
      {ARROWS.map((d) => (
        <path
          key={d}
          d={d}
          class="stroke-current"
          fill="none"
          stroke-width="1.5"
          marker-end="url(#outbox-head)"
        />
      ))}
      {BOXES.map((box) => (
        <g key={box.title}>
          <rect
            x={box.x}
            y={box.y}
            width={box.w}
            height={BOX_HEIGHT}
            rx="10"
            class={box.accent ? "arch-box arch-accent" : "arch-box"}
          />
          <text x={box.x + 14} y={box.y + 23} class="fill-current text-[17px] font-semibold">
            {t.t(box.title)}
          </text>
          <text x={box.x + 14} y={box.y + 44} class="arch-note text-[14px]">{t.t(box.note)}</text>
        </g>
      ))}
    </svg>
  )
}

/** The notes aggregate's files, in the order `docs/aggregates.md` adds them, by its step numbers. */
const AGGREGATE_FILES = [
  `libs/domain/notes/+lib.ts`,
  `libs/server/db/migrations/…_notes.sql`,
  `libs/server/notes/`,
  `apps/api/features/notes/handlers.ts`,
  `apps/api/features/notes/operations.ts`,
  `libs/ui/notes/notes-screen.tsx`,
  `apps/spa/src/state/notes.ts`,
  `e2e/notes.e2e.ts`,
] as const

/** The guide the file list comes from, the terminal's title: a path, the same in every language. */
const AGGREGATES_DOC = `docs/aggregates.md`

/** The file list a new aggregate copies, numbered, as a terminal shows it. */
export function AggregateFiles(): JSX.Element {
  return (
    <WindowFrame variant="terminal" title={AGGREGATES_DOC}>
      <TerminalText>
        {AGGREGATE_FILES.map((path, index) => `${index + 1}  ${path}`).join(`\n`)}
      </TerminalText>
    </WindowFrame>
  )
}

/** The env file's catalog lines, as `docs/catalog.md` sets them: the switch and two settings. */
const CATALOG_ENV = [
  `CATALOG=true`,
  `CATALOG_CURRENCY=VND`,
  `CATALOG_LANGUAGES=vi,en`,
] as const

/** The env file those lines go in, the terminal's title: a path, the same in every language. */
const CATALOG_ENV_FILE = `infra/envs/.env`

/** The env file that turns the catalog on, as a terminal shows it. */
export function CatalogEnv(): JSX.Element {
  return (
    <WindowFrame variant="terminal" title={CATALOG_ENV_FILE}>
      <TerminalText>{CATALOG_ENV.join(`\n`)}</TerminalText>
    </WindowFrame>
  )
}

/** What `deno task deploy` prints: its step labels, without the rsync and Compose output between. */
const DEPLOY_OUTPUT = [
  `$ deno task deploy`,
  `Copying files...`,
  `Copying infra/envs/.env.prod to infra/envs/.env...`,
  `Creating web push keys if missing...`,
  `Starting the app...`,
  `Deploy completed.`,
] as const

/**
 * The services Compose starts on the server whose label is a name alone, the same in every
 * language. The file store and the backups follow them with a translated label.
 */
const SERVICES = [
  `Traefik`,
  `Postgres`,
  `Valkey`,
  `VictoriaMetrics`,
  `VictoriaLogs`,
  `Grafana`,
  `Alertmanager`,
] as const

/**
 * The deploy's output in a terminal, and the services it starts as labels. On a phone a line too
 * long for the box wraps under its own start, indented, instead of running off the edge. From `sm`
 * up every line fits, so the lines stay unwrapped and unindented, as a terminal prints them. Each
 * label keeps its own width as the row wraps.
 */
export function DeployVisual(): JSX.Element {
  const { t } = useSite()
  return (
    <div class="flex flex-col gap-4">
      <WindowFrame
        variant="terminal"
        title={t.t(`HomeQuickStart.terminal`)}
        caption={t.t(`FeatureVisuals.deployCaption`)}
      >
        <TerminalText>
          {DEPLOY_OUTPUT.map((line) => (
            <span
              key={line}
              class="block whitespace-pre-wrap ps-4 -indent-4 sm:whitespace-pre sm:ps-0 sm:indent-0"
            >
              {line}
            </span>
          ))}
        </TerminalText>
      </WindowFrame>
      <ul aria-label={t.t(`FeatureVisuals.services`)} class="flex flex-wrap gap-2">
        {[
          ...SERVICES,
          t.t(`FeatureVisuals.serviceFiles`),
          t.t(`FeatureVisuals.serviceBackups`),
        ].map((service) => (
          <li
            key={service}
            class="rounded-control border border-subtle bg-surface px-2 py-1 font-mono text-sm"
          >
            {service}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Under the deploy section: what the one server runs and who should skip Seed, then the diagram
 * of Seed's parts at the text's full width (768 px at most). Beside the text it was 433 px wide at
 * 1440 px, and its smallest label shrank to 9.5 px.
 */
export function OneServer(): JSX.Element {
  const { t } = useSite()
  return (
    <div class="flex flex-col gap-8" data-e2e="one-server">
      <div class="flex max-w-3xl flex-col gap-4">
        <p class="text-muted text-pretty">{t.t(`HomeServer.text`)}</p>
        <p class="text-sm text-muted text-pretty">{t.t(`HomeServer.skip`)}</p>
      </div>
      <div class="w-full max-w-3xl min-w-0">
        <ArchitectureDiagram />
      </div>
    </div>
  )
}

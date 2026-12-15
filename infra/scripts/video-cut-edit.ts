/**
 * Edit list validation, Claude's JSON reply parser and the edit brief for `deno task video:cut`.
 */
import {
  type Chapter,
  type Cut,
  CUT_REASONS,
  type CutReason,
  type EditList,
  EPSILON,
  keepRanges,
  MAX_CUTS,
  MAX_REPLY_CHARS,
  ms,
  type Range,
  type RetakeCandidate,
  type Segment,
  type Short,
  SHORT_COUNT,
  SHORT_MAX_SECONDS,
  SHORT_MIN_SECONDS,
  TITLE_COUNT,
  totalSeconds,
} from "./video-cut-types.ts"

const fmtRange = (r: Range) => `${r.start}–${r.end} s`

/**
 * Checks an edit list against the media. Every problem is reported with the range it concerns
 * (`cuts[2] 41–39.5 s: ends before it starts`), all at once, so one pass fixes the file.
 * `autoCuts` are the silence cuts the renderer adds, which count towards the Short's length.
 */
export function validateEditList(
  raw: unknown,
  mediaSeconds: number,
  autoCuts: Range[] = [],
): EditList {
  const problems: string[] = []
  const obj = (raw && typeof raw === `object` ? raw : {}) as Record<string, unknown>
  const list = (key: string): unknown[] => {
    if (!Array.isArray(obj[key])) {
      problems.push(`"${key}" must be a list.`)
      return []
    }
    return obj[key] as unknown[]
  }
  const checkRange = (label: string, r: Record<string, unknown>): boolean => {
    const { start, end } = r
    if (
      typeof start !== `number` || typeof end !== `number` || !isFinite(start) || !isFinite(end)
    ) {
      problems.push(`${label}: start and end must be numbers (seconds).`)
      return false
    }
    const where = `${label} ${fmtRange({ start, end })}`
    if (start < 0 || end > mediaSeconds + EPSILON) {
      problems.push(`${where}: outside the media (0–${ms(mediaSeconds)} s).`)
      return false
    }
    if (end <= start) {
      problems.push(`${where}: ends before it starts.`)
      return false
    }
    return true
  }
  const checkOrder = (label: string, previous: Range | undefined, r: Range) => {
    if (previous && r.start < previous.end - EPSILON) {
      const kind = r.start < previous.start ? `out of order` : `overlaps`
      problems.push(
        `${label} ${fmtRange(r)}: ${kind} with the range before it (${fmtRange(previous)}).`,
      )
    }
  }
  const nonEmpty = (value: unknown) => typeof value === `string` && value.trim() !== ``

  const cuts: Cut[] = []
  const cutsRaw = list(`cuts`)
  if (cutsRaw.length > MAX_CUTS) {
    problems.push(`"cuts" holds ${cutsRaw.length} ranges, more than ${MAX_CUTS}.`)
  } else {
    cutsRaw.forEach((c, i) => {
      const r = (c ?? {}) as Record<string, unknown>
      const label = `cuts[${i}]`
      if (!CUT_REASONS.includes(r.reason as CutReason)) {
        problems.push(`${label}: reason must be one of ${CUT_REASONS.join(`, `)}.`)
      }
      if (!checkRange(label, r)) return
      const cut = r as unknown as Cut
      checkOrder(label, cuts[cuts.length - 1], cut)
      cuts.push(cut)
    })
  }

  const chapters: Chapter[] = []
  list(`chapters`).slice(0, MAX_CUTS).forEach((c, i) => {
    const r = (c ?? {}) as Record<string, unknown>
    const label = `chapters[${i}]`
    if (!nonEmpty(r.title)) problems.push(`${label}: title must be a non-empty string.`)
    if (typeof r.start !== `number` || !(r.start >= 0) || r.start >= mediaSeconds) {
      problems.push(`${label} at ${r.start}: start must be a number inside the media.`)
      return
    }
    const prev = chapters[chapters.length - 1]
    if (prev && r.start <= prev.start) {
      problems.push(`${label} at ${r.start} s: not after the chapter before it (${prev.start} s).`)
    }
    chapters.push(r as unknown as Chapter)
  })
  if (chapters.length === 0) problems.push(`"chapters" needs at least one chapter.`)
  else if (chapters[0].start !== 0) {
    problems.push(`chapters[0] at ${chapters[0].start} s: the first chapter must start at 0.`)
  }

  const shorts: Short[] = []
  const shortsRaw = list(`shorts`)
  if (shortsRaw.length !== SHORT_COUNT) {
    problems.push(`"shorts" needs exactly ${SHORT_COUNT}, got ${shortsRaw.length}.`)
  }
  shortsRaw.slice(0, SHORT_COUNT).forEach((s, i) => {
    const r = (s ?? {}) as Record<string, unknown>
    const label = `shorts[${i}]`
    if (!nonEmpty(r.title)) problems.push(`${label}: title must be a non-empty string.`)
    if (!checkRange(label, r)) return
    const short = r as unknown as Short
    shorts.push(short)
    const length = totalSeconds(keepRanges([...autoCuts, ...cuts], short.start, short.end))
    if (length < SHORT_MIN_SECONDS || length > SHORT_MAX_SECONDS) {
      problems.push(
        `${label} ${
          fmtRange(short)
        }: ${length} s after the cuts, must be ${SHORT_MIN_SECONDS}–${SHORT_MAX_SECONDS} s.`,
      )
    }
  })

  const result: EditList = { cuts, chapters, shorts }
  if (obj.titles !== undefined) {
    if (
      !Array.isArray(obj.titles) || obj.titles.length !== TITLE_COUNT || !obj.titles.every(nonEmpty)
    ) {
      problems.push(`"titles", when given, must be ${TITLE_COUNT} non-empty strings.`)
    } else result.titles = obj.titles as string[]
  }
  if (obj.description !== undefined) {
    if (!nonEmpty(obj.description)) {
      problems.push(`"description", when given, must be a non-empty string.`)
    } else result.description = obj.description as string
  }

  if (problems.length > 0) {
    throw new Error(`The edit list is not valid:\n- ${problems.join(`\n- `)}`)
  }
  return result
}

/**
 * The JSON value in Claude's reply: the body of a fenced code block when there is one, else the
 * text from the first `{` to the last `}`. Throws when the reply is too long or holds no JSON.
 */
export function parseClaudeReply(reply: string): unknown {
  if (reply.length > MAX_REPLY_CHARS) {
    throw new Error(
      `Claude's reply is ${reply.length} characters, over the ${MAX_REPLY_CHARS} limit.`,
    )
  }
  const fenced = reply.match(/```(?:json)?[ \t]*\n([\s\S]*?)\n[ \t]*```/)
  const first = reply.indexOf(`{`)
  const last = reply.lastIndexOf(`}`)
  const text = fenced ? fenced[1] : first >= 0 && last > first ? reply.slice(first, last + 1) : ``
  if (!text.trim()) throw new Error(`Claude's reply holds no JSON object.`)
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`Claude's reply is not valid JSON: ${(error as Error).message}`)
  }
}

/**
 * The request Claude answers with the edit list: a short instruction, the JSON shape to return,
 * the retake candidates, and the transcript as numbered segments with their times.
 */
export function editBrief(
  segments: Segment[],
  silences: Cut[],
  mediaSeconds: number,
  retakes: RetakeCandidate[] = [],
): string {
  const at = (s: Segment) => `[${s.n}] ${s.start.toFixed(1)}–${s.end.toFixed(1)} s`
  const lines = segments.map((s) => `${at(s)}  ${s.text}`)
  const candidates = retakes.length === 0
    ? `None found: no neighbouring segments share most of their words.`
    : retakes.map((r) =>
      `- ${at(r.first)} and ${at(r.second)}: ${Math.round(r.similarity * 100)}% of the words match`
    ).join(`\n`)
  return `# Edit list request

You edit a talking-head video, ${ms(mediaSeconds)} s long. Below is its transcript as numbered
segments with source times in seconds. The ${silences.length} long silences are already cut
by a script; do not list them. Reply with one JSON object and nothing else.

- \`cuts\`: ranges to remove, in time order, never overlapping. \`reason\` is \`filler\` (um, uh,
  false starts), \`retake\` (an earlier try of a repeated sentence) or \`off-topic\`. Cut on word
  boundaries and keep the edit conservative.
- \`chapters\`: 3 to 8 marks, ordered; the first starts at 0; \`title\` is plain and specific.
- \`shorts\`: exactly ${SHORT_COUNT} self-contained moment for a vertical clip. It is
  ${SHORT_MIN_SECONDS}–${SHORT_MAX_SECONDS} s long after the cuts, starts on a hook and ends on a
  finished thought.
- \`titles\`: ${TITLE_COUNT} title options for the video, plain and specific, under 70 characters.
- \`description\`: two or three sentences for the video's description: what it shows and for whom.

All times are source seconds, inside 0–${ms(mediaSeconds)}.

\`\`\`json
{
  "cuts": [{ "start": 12.4, "end": 13.1, "reason": "filler", "note": "um" }],
  "chapters": [{ "start": 0, "title": "Why I built it" }],
  "shorts": [{ "start": 40.0, "end": 82.5, "title": "The mistake that cost a week" }],
  "titles": ["…", "…", "…"],
  "description": "…"
}
\`\`\`

## Retake candidates

The speaker records in one take and says a sentence again when it comes out wrong. Keep the last
complete try and cut every earlier one, reason \`retake\`. The script found these neighbouring
segments sharing most of their words; check each pair, since a repeat can also be on purpose, and
look for retakes it missed.

${candidates}

## Transcript

${lines.join(`\n`)}
`
}

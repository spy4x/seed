// 50 signed-in people writing at once: each creates a note, edits it, and deletes it again, with a
// second or two of typing between steps. Deleting keeps every group under the Free plan's cap of
// 10 notes, so the run measures writes and never the cap's 402. Run with `deno task load write`.
import { check, sleep } from "k6"
import {
  compactSummary,
  createNote,
  deleteUsers,
  markPhase,
  noteCommand,
  noteCreated,
  runPrefix,
  signUpUsers,
} from "./lib.js"

const USERS = 50

export const options = {
  setupTimeout: `5m`,
  teardownTimeout: `2m`,
  scenarios: {
    write: {
      executor: `ramping-vus`,
      stages: [
        { duration: `30s`, target: USERS },
        { duration: `2m`, target: USERS },
        { duration: `10s`, target: 0 },
      ],
    },
  },
  thresholds: {
    "http_req_duration{scenario:write}": [`p(95)<1000`],
    "http_req_failed{scenario:write}": [`rate<0.01`],
    "http_reqs{scenario:write}": [`count>0`],
  },
}

export function setup() {
  const users = signUpUsers(USERS, `write-${runPrefix()}`)
  markPhase(`measure`)
  return { users }
}

export default function ({ users }) {
  const user = users[(__VU - 1) % users.length]
  const created = createNote(user, `Draft`)
  if (!check(created, { "note created": noteCreated })) return sleep(1)
  const note = created.json(`result.note`)
  sleep(0.5 + Math.random())
  const updated = noteCommand(user, `note.update`, {
    groupId: user.groupId,
    id: note.id,
    title: `Edited`,
    body: `Edited by the load test. `.repeat(12),
    version: note.version,
  })
  if (!check(updated, { "update is 200": (r) => r.status === 200 })) return sleep(1)
  sleep(0.5 + Math.random())
  const version = updated.json(`result.note.version`)
  const deleted = noteCommand(user, `note.delete`, { groupId: user.groupId, id: note.id, version })
  check(deleted, { "delete is 200": (r) => r.status === 200 })
  sleep(0.5 + Math.random())
}

export function teardown({ users }) {
  markPhase(`teardown`)
  deleteUsers(users)
}

export function handleSummary(data) {
  return compactSummary(data, `write`)
}

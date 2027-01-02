# Capacity

How much load one Seed server carries, measured with the k6 scenarios in `tests/load/`.

**These are numbers from a developer laptop, not from a production server.**

## The scenarios

| Scenario  | What it does                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `browse`  | 100 signed-in people at once. Each lists the 8 notes of its group, opens one, and reads for 1 to 3 seconds.                                                              |
| `write`   | 50 signed-in people at once. Each creates a note, edits it and deletes it, with 0.5 to 1.5 seconds between steps.                                                        |
| `sockets` | 1,000 open WebSockets: 50 people with 20 tabs each, idle for about two minutes. Once a second one of them creates and deletes a note, which their 20 sockets hear about. |

Each scenario ramps up for 30 seconds, holds for 2 minutes and ramps down for 10 seconds. The socket
scenario opens its sockets over 30 seconds and holds them until 150 seconds have passed.

Before a scenario starts, it signs its people up the way a person does, with a mailed code. At the
end it deletes them. Neither part is in the numbers.

The scenarios read note lists and individual notes over REST, search and write notes through
`POST /api/call/note.<operation>`, and listen for changes on `/api/ws`.
[Run the load tests](load-tests.md) says how to run them.

## Results

### 2026-12-19, Postgres 18.6 and 19.0

Postgres 19 wakes only the connections that listen when a `NOTIFY` arrives, and Seed's realtime
runs on `pg_notify`, so this run asks whether `sockets` got cheaper. The two versions ran back to
back on one machine, each twice, with everything else the same: Postgres 18.6 from commit
`bd2d5bda`, the last one on 18, and Postgres 19.0 from commit `495098b6`. Both stacks needed
one change to build: Alpine 3.22 no longer has the `libheif-aom` package that `Dockerfile.base`
installs, so the runs dropped it (it writes AVIF, which the scenarios never do).

| Part     | What ran                                                                                 |
| -------- | ---------------------------------------------------------------------------------------- |
| Machine  | AMD Ryzen 9 8945HS (8 cores, 16 threads), 91 GB RAM, Docker 29.10.1. Other work ran too. |
| Postgres | 18.6 and 19.0, each held to 2 CPUs and 2 GB, `max_connections=30`, behind PgBouncer.     |
| API      | Held to 1 CPU and 512 MB, in development mode, without Traefik.                          |
| Worker   | Held to half a CPU.                                                                      |
| k6       | 2.3.0 in its container, on the same machine.                                             |

The machine is shared with CI agents and other stacks, so its load differed from run to run. The
1-minute load average, in 16 threads, when each run started: 17.2 and 8.7 for Postgres 19, and
55.8 (just after the images were built) and 6.9 for Postgres 18.

| Postgres | Scenario  | Requests | p95 latency | Error rate | Postgres CPU (mean / max) | API CPU (mean / max) | Postgres connections (max) |
| -------- | --------- | -------- | ----------- | ---------- | ------------------------- | -------------------- | -------------------------- |
| 18.6     | `browse`  | 13,426   | 86.7 ms     | 0.00 %     | 17.7 % / 29.7 %           | 24.6 % / 47.2 %      | 13                         |
| 18.6     | `browse`  | 13,858   | 23.1 ms     | 0.00 %     | 11.1 % / 22.3 %           | 19.4 % / 35.4 %      | 13                         |
| 19.0     | `browse`  | 13,732   | 54.3 ms     | 0.00 %     | 15.0 % / 41.9 %           | 20.7 % / 34.5 %      | 14                         |
| 19.0     | `browse`  | 13,824   | 29.3 ms     | 0.00 %     | 12.7 % / 22.0 %           | 18.0 % / 38.0 %      | 15                         |
| 18.6     | `write`   | 6,528    | 145.7 ms    | 0.00 %     | 22.3 % / 35.1 %           | 26.2 % / 39.5 %      | 14                         |
| 18.6     | `write`   | 6,747    | 93.7 ms     | 0.00 %     | 23.6 % / 40.0 %           | 29.0 % / 50.4 %      | 14                         |
| 19.0     | `write`   | 6,792    | 83.1 ms     | 0.00 %     | 19.6 % / 32.0 %           | 20.9 % / 42.0 %      | 15                         |
| 19.0     | `write`   | 6,795    | 88.5 ms     | 0.00 %     | 18.9 % / 36.3 %           | 18.5 % / 37.2 %      | 15                         |
| 18.6     | `sockets` | 222      | 65.2 ms     | 0.00 %     | 6.8 % / 19.9 %            | 7.9 % / 43.9 %       | 14                         |
| 18.6     | `sockets` | 222      | 38.3 ms     | 0.00 %     | 5.4 % / 14.4 %            | 5.3 % / 25.3 %       | 14                         |
| 18.6     | `sockets` | 220      | 41.3 ms     | 0.00 %     | 6.1 % / 21.4 %            | 7.2 % / 23.6 %       | 14                         |
| 19.0     | `sockets` | 222      | 41.1 ms     | 0.00 %     | 4.0 % / 16.2 %            | 6.3 % / 26.1 %       | 15                         |
| 19.0     | `sockets` | 220      | 28.5 ms     | 0.00 %     | 3.9 % / 14.7 %            | 4.4 % / 16.4 %       | 15                         |

The lines of one version and scenario are in the order the runs happened. The first Postgres 18.6
`sockets` run closed one of its 1,000 sockets, which fails the scenario, so it ran again once (the
second line); the third line is the next full round.

**There is no gain to claim for `browse` or `write`.** The same version's p95 moved from 23 to 87 ms
on `browse` between two runs, far more than the gap between versions. `write` was within 83 to
94 ms on three of four runs.

**`sockets` shows a small, unproven drop in database work.** Postgres's mean CPU was 3.9 % and
4.0 % on Postgres 19, and 5.4 %, 6.1 % and 6.8 % on 18.6, which is the direction the change
predicts. Five runs on a busy machine do not prove it, and the push latency is within the noise
(p95 of 28.5 and 41.1 ms against 38.3 to 65.2 ms). The server sent 4,400 to 4,447 push frames in
every run, and closed no other socket. A run with more listening connections than this one's single
listener per API process is what would show the change.

### 2026-10-21, a developer laptop

| Part     | What ran                                                                                    |
| -------- | ------------------------------------------------------------------------------------------- |
| Machine  | AMD Ryzen 9 8945HS (8 cores, 16 threads), 91 GB RAM, Fedora 44, Docker. Other work ran too. |
| Postgres | 18.6, held to 2 CPUs and 2 GB, `max_connections=30`.                                        |
| API      | Held to 1 CPU and 512 MB, a pool of 10 connections, in development mode, without Traefik.   |
| Worker   | Held to half a CPU.                                                                         |
| k6       | 2.3.0 in its container, on the same machine.                                                |

| Scenario  | Requests | p95 latency | Error rate | Postgres CPU (mean / max) | API CPU (mean / max) | Postgres connections (max) |
| --------- | -------- | ----------- | ---------- | ------------------------- | -------------------- | -------------------------- |
| `browse`  | 13,804   | 29.8 ms     | 0.00 %     | 11.0 % / 18.0 %           | 17.6 % / 35.3 %      | 14                         |
| `write`   | 6,828    | 57.5 ms     | 0.00 %     | 14.3 % / 24.7 %           | 15.8 % / 29.9 %      | 14                         |
| `sockets` | 220      | 26.4 ms     | 0.00 %     | 4.2 % / 12.7 %            | 5.1 % / 17.4 %       | 14                         |

CPU is in percent of one core, as `docker stats` gives it, from 38 to 40 samples two seconds apart.
The 14 connections are every client of Postgres: 11 from the API (its pool of 10 and the listener
for group changes), 2 from the worker and 1 from the sampling `psql`. The same 14 are open when the
stack is idle.

For `sockets`, the requests are the pushes' writes. All 1,000 sockets opened (p95 16.3 ms), none
was closed by the server, and they received 4,393 of the 4,400 push frames the 220 writes should
cause.

## What the numbers say

- **No load came near a limit.** The API never passed 36 % of its one CPU, and Postgres never
  passed 25 % of one core. 100 readers, 50 writers or 1,000 idle sockets fit with room to spare. A
  run with more people is what finds the limit.
- **The API's pool capped the connections** at 14 of 30. This run predates PgBouncer
  ([#226](https://github.com/spy4x/seed/issues/226)), which now holds the server connections at 20
  however many processes run.
- **A socket client must answer the server's pings.** The server closes a socket after 90 silent
  seconds, as `@spy4x/realtime` does on purpose. The app's client answers them, and so does the
  scenario.
- **One person may hold at most 20 sockets**, `@spy4x/realtime`'s default. That is why the scenario
  spreads its 1,000 over 50 people.

## One large group

A single group stays within budget up to 10,000 notes (tier M). At 100,000 notes (L), a person
joining it reads the whole group in about 2 seconds of server time (#595 fixed the 10 seconds), and
a search for a common word passes 100 ms. On a device, a 10,000-note list broke first, long before
the server did, while it drew every note. It now draws only the rows in view and
[meets its first-notes, scrolling and search budgets on a
desktop](large-group.md#browser-at-cpu-priority-2026-12-30) when the browser gets the CPU time it
asks for.
By default a device keeps the newest 10,000 notes (`SPA_OFFLINE_WINDOW`; `0` keeps every note,
`1` to `100000` sets the window). Online, the list loads older notes as you scroll and `/tags` shows
whole-group counts; offline, `/tags` shows counts for the notes saved on the device with a hint.
[One large group](large-group.md) holds the measurements and what to fix.

## Next

- [Run the load tests](load-tests.md)
- [One large group](large-group.md)

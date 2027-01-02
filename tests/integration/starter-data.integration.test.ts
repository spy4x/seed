/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { type JobDeps, JOBS } from "@server/jobs/registry.ts"
import { scheduleStarterData, STARTER_DATA_JOB, starterDataJob } from "@server/jobs/starter-data.ts"
import {
  BillingEventType,
  BillingPeriod,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { freePlanAllowsNothing, personalReference, type Plan } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { expectVersion7Ids } from "./ids.ts"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../libs/domain/billing/test-plans.ts"
import { AppDbBase } from "@server/db/db-base.ts"
import { NOTES_OFF, NOTES_ON } from "@server/notes/setup.ts"
import { translatorFor } from "@server/mail/mail.ts"
import { type Language, LANGUAGES } from "@domain/identity"
import { backdateAccounts } from "../../apps/worker/demo/history.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/** Runs `body` on a fresh database built from schema.sql. */
async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const connection = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...connection, max: 1 })
  const schema = `starter_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...connection,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema, "schema.sql")
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A person with a first group, as sign-up leaves them. */
async function signedUpPerson(sql: postgres.Sql, groupName = "Personal") {
  const [row] = await sql<{ userId: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id),
    u AS (INSERT INTO users (id) SELECT id FROM auth_user RETURNING id)
    SELECT id AS user_id FROM u
  `
  const groupId = uuidV7()
  await sql.begin((tx) =>
    new PostgresGroupRepository(tx).createFirst({ id: groupId, name: groupName }, row.userId)
  )
  return { userId: row.userId, groupId }
}

const notesOf = (sql: postgres.Sql, groupId: string) =>
  sql<{ title: string; body: string; createdByUserId: number }[]>`
    SELECT title, body, created_by_user_id FROM notes WHERE group_id = ${groupId}
  `

const mailOff = (sql: postgres.Sql) => ({
  store: createPostgresAuthStore(sql),
  sender: null,
  brand: { webAppUrl: "http://app.localhost" },
  log: () => {},
})

Deno.test("a new account gets one welcome note from the worker, however often the job runs", async (t) => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signedUpPerson(sql)
    await sql.begin((tx) => scheduleStarterData(tx, userId))
    const [request] = await sql<{ id: string; language: string | null }[]>`
      SELECT id, language FROM starter_data_requests`
    expect(request.language).toBeNull()

    await t.step(
      "the sign-up's transaction writes no note, only the request and the job",
      async () => {
        expect(await notesOf(sql, groupId)).toEqual([])
        expectVersion7Ids([request])
        const [job] = await sql<{ eventKind: string }[]>`SELECT event_kind FROM outbox_events
        WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${request.id}`
        expect(job.eventKind).toBe("onboarding.starter-data")
      },
    )

    await t.step("the worker creates the note in the first group, by the person", async () => {
      const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
      expect(result.failed).toBe(0)
      const notes = await notesOf(sql, groupId)
      expect(notes.map((note) => note.title)).toEqual(["Welcome"])
      expect(notes[0].createdByUserId).toBe(userId)
    })

    await t.step("a forced retry of the job adds no second note", async () => {
      const event = {
        aggregateType: JOB_AGGREGATE,
        aggregateId: request.id,
        eventKind: "onboarding.starter-data",
      } as OutboxEvent
      await starterDataJob(sql)(event)
      await starterDataJob(sql)(event)
      // The outbox row put back as unprocessed, as a crash after the commit would leave it.
      await sql`UPDATE outbox_events SET processed_at = NULL, available_at = now()
        WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${request.id}`
      await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
      expect(await notesOf(sql, groupId)).toHaveLength(1)
    })

    await t.step("a note the person deleted does not come back on a retry", async () => {
      await sql`UPDATE notes SET deleted_at = now() WHERE group_id = ${groupId}`
      await starterDataJob(sql)({
        aggregateType: JOB_AGGREGATE,
        aggregateId: request.id,
        eventKind: "onboarding.starter-data",
      } as OutboxEvent)
      expect(await sql`SELECT 1 FROM notes WHERE group_id = ${groupId} AND deleted_at IS NULL`)
        .toHaveLength(0)
    })
  })
})

Deno.test("the welcome note goes in the person's first group, and a request with no group is closed", async (t) => {
  await withSchema(async (sql) => {
    await t.step("with two groups, the older one gets it", async () => {
      const first = await signedUpPerson(sql, "Personal")
      const second = uuidV7()
      await new PostgresGroupRepository(sql).create({ id: second, name: "Team" }, first.userId)
      await sql.begin((tx) => scheduleStarterData(tx, first.userId))
      await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
      expect(await notesOf(sql, first.groupId)).toHaveLength(1)
      expect(await notesOf(sql, second)).toHaveLength(0)
    })

    /** Adds `userId` to `groupId` as an editor, as accepting an invitation does. */
    const joinAsEditor = (groupId: string, userId: number, addedBy: number) =>
      sql`INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
        VALUES (${groupId}, ${userId}, ${GroupRole.EDITOR}, ${addedBy})`

    await t.step(
      "a newcomer who joined an older team first gets the note in their own group",
      async () => {
        const team = await signedUpPerson(sql, "Team")
        const newcomer = await signedUpPerson(sql)
        await joinAsEditor(team.groupId, newcomer.userId, team.userId)
        await sql.begin((tx) => scheduleStarterData(tx, newcomer.userId))
        await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(await notesOf(sql, newcomer.groupId)).toHaveLength(1)
        expect(await notesOf(sql, team.groupId)).toHaveLength(0)
      },
    )

    await t.step(
      "a person who only belongs to a team gets no note there and the request is closed",
      async () => {
        const team = await signedUpPerson(sql, "Team")
        const member = await signedUpPerson(sql)
        await joinAsEditor(team.groupId, member.userId, team.userId)
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${member.groupId}`
        await sql.begin((tx) => scheduleStarterData(tx, member.userId))
        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result.failed).toBe(0)
        expect(await notesOf(sql, team.groupId)).toHaveLength(0)
        const [row] = await sql<{ doneAt: Date | null }[]>`
          SELECT done_at FROM starter_data_requests WHERE user_id = ${member.userId}`
        expect(row.doneAt).not.toBeNull()
      },
    )

    await t.step(
      "a person whose group is gone gets no note and the job still succeeds",
      async () => {
        const person = await signedUpPerson(sql)
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${person.groupId}`
        await sql.begin((tx) => scheduleStarterData(tx, person.userId))
        const result = await createOutboxProcessor({ sql, mail: mailOff(sql) }).drainOnce()
        expect(result.failed).toBe(0)
        expect(await notesOf(sql, person.groupId)).toHaveLength(0)
        const [row] = await sql<{ doneAt: Date | null }[]>`
        SELECT done_at FROM starter_data_requests WHERE user_id = ${person.userId}`
        expect(row.doneAt).not.toBeNull()
      },
    )
  })
})

/** The job's event for one request, as the outbox hands it over. */
/** The test catalog's free note cap, read from the plan, not copied. */
const FREE_NOTES = TEST_FREE_PLAN.entitlements.limits.maxNotes!

const eventOf = (requestId: string) =>
  ({
    aggregateType: JOB_AGGREGATE,
    aggregateId: requestId,
    eventKind: "onboarding.starter-data",
  }) as OutboxEvent

/** Queues a request for `userId` and returns its id. */
async function requestFor(sql: postgres.Sql, userId: number): Promise<string> {
  await sql.begin((tx) => scheduleStarterData(tx, userId))
  const [row] = await sql<{ id: string }[]>`
    SELECT id FROM starter_data_requests WHERE user_id = ${userId}`
  return row.id
}

Deno.test("the welcome note is made once after a crash between the note and its marker", async () => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signedUpPerson(sql)
    const requestId = await requestFor(sql, userId)
    await starterDataJob(sql)(eventOf(requestId))
    // The marker lost, as a crash after the note's commit and before `done_at` leaves it.
    await sql`UPDATE starter_data_requests SET done_at = NULL WHERE id = ${requestId}`

    await starterDataJob(sql)(eventOf(requestId))

    expect((await notesOf(sql, groupId)).map((note) => note.title)).toEqual(["Welcome"])
    const [row] = await sql<{ doneAt: Date | null }[]>`
      SELECT done_at FROM starter_data_requests WHERE id = ${requestId}`
    expect(row.doneAt).not.toBeNull()
  })
})

Deno.test("four workers running the same job at once make one welcome note", async () => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signedUpPerson(sql)
    const requestId = await requestFor(sql, userId)

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => starterDataJob(sql)(eventOf(requestId))),
    )

    expect(results.map((result) => result.status)).toEqual(Array(4).fill("fulfilled"))
    expect(await notesOf(sql, groupId)).toHaveLength(1)
  })
})

Deno.test("the welcome note is in the reader's language and names the group it is in", async (t) => {
  await withSchema(async (sql) => {
    /** A person whose first group has `group` as its name, with a queued request. */
    async function reader(
      { group, requested, saved, firstLocale }: {
        group: string
        requested?: Language
        saved?: Language
        firstLocale?: string
      },
    ) {
      const person = await signedUpPerson(sql, group)
      await sql.begin((tx) => scheduleStarterData(tx, person.userId, requested))
      if (saved) {
        await sql`INSERT INTO user_preferences (user_id, value, version)
          VALUES (${person.userId}, ${sql.json({ language: saved })}, 1)`
      }
      if (firstLocale) {
        await sql`INSERT INTO user_preferences (user_id, first_locale)
          VALUES (${person.userId}, ${firstLocale})`
      }
      const [{ id }] = await sql<{ id: string }[]>`
        SELECT id FROM starter_data_requests WHERE user_id = ${person.userId}`
      return { ...person, requestId: id }
    }
    const written = async (person: { requestId: string; groupId: string }) => {
      await starterDataJob(sql)(eventOf(person.requestId))
      const [{ title, body }] = await notesOf(sql, person.groupId)
      return { title, body }
    }
    const noteIn = (language: Language, group: string) => ({
      title: translatorFor(language).t("WelcomeNote.title"),
      body: translatorFor(language).t("WelcomeNote.body", { group }),
    })

    const cases: (Parameters<typeof reader>[0] & { name: string; in: Language; title: string })[] =
      [
        {
          name: "a German sign-up",
          group: "Persönlich",
          requested: "de",
          in: "de",
          title: "Willkommen",
        },
        {
          name: "saved English over a German sign-up",
          group: "Persönlich",
          requested: "de",
          saved: "en",
          in: "en",
          title: "Welcome",
        },
        {
          name: "saved German over an English sign-up",
          group: "Personal",
          requested: "en",
          saved: "de",
          in: "de",
          title: "Willkommen",
        },
        { name: "no known language", group: "Personal", in: "en", title: "Welcome" },
        {
          name: "a German first device and no sign-up language",
          group: "Persönlich",
          firstLocale: "de-DE",
          in: "de",
          title: "Willkommen",
        },
      ]
    for (const { name, in: language, title, ...account } of cases) {
      await t.step(name, async () => {
        const note = await written(await reader(account))
        expect(note.title).toBe(title)
        expect(note).toEqual(noteIn(language, account.group))
        expect(note.body).toContain(account.group)
      })
    }

    await t.step("an unknown stored language is written in English", async () => {
      const person = await reader({ group: "Personal" })
      await sql`UPDATE starter_data_requests SET language = 'xx' WHERE id = ${person.requestId}`
      expect(await written(person)).toEqual(noteIn("en", "Personal"))
    })

    await t.step("a group renamed before the job runs is named by its new name", async () => {
      const person = await reader({ group: "Personal" })
      await sql`UPDATE groups SET name = 'Home' WHERE id = ${person.groupId}`
      await new PostgresGroupRepository(sql).create({ id: uuidV7(), name: "Team" }, person.userId)
      const { body } = await written(person)
      expect(body).toContain("called Home;")
    })

    await t.step("a group name with replacement patterns is inserted as it is", async () => {
      const { body } = await written(await reader({ group: "$& {group} <value>" }))
      expect(body).toContain("called $& {group} <value>;")
    })

    await t.step("every other language has its own text with the group's name", async () => {
      const english = await written(await reader({ group: "Home" }))
      for (const language of LANGUAGES.filter((language) => language !== "en")) {
        const { title, body } = await written(await reader({ group: "Home", requested: language }))
        expect(title).not.toBe(english.title)
        expect(body).toContain("Home")
        expect(body).not.toBe(english.body)
      }
    })

    await t.step("a retry after the language changed leaves the one note as it was", async () => {
      const person = await reader({ group: "Personal", requested: "de" })
      const first = await written(person)
      await sql`INSERT INTO user_preferences (user_id, value, version)
        VALUES (${person.userId}, ${sql.json({ language: "fr" })}, 1)`
      await sql`UPDATE starter_data_requests SET done_at = NULL WHERE id = ${person.requestId}`
      await starterDataJob(sql)(eventOf(person.requestId))
      expect((await notesOf(sql, person.groupId)).map(({ title, body }) => ({ title, body })))
        .toEqual([first])
    })

    await t.step("the demo's seeded account gets English naming its group", async () => {
      const person = await reader({ group: "Home" })
      await backdateAccounts(
        sql,
        [{ userId: person.userId, joined: new Date(), device: null }],
        NOTES_ON,
      )
      // The demo's history, not the job, wrote this one.
      const [note] = await notesOf(sql, person.groupId)
      expect(note.title).toBe("Welcome")
      expect(note.body).toContain("called Home;")
    })
  })
})

Deno.test("the welcome note respects the group's plan cap", async (t) => {
  await withSchema(async (sql) => {
    const free = { billingEnabled: true, plans: TEST_PLANS }
    const fill = async (groupId: string, userId: number, count: number) => {
      for (let index = 0; index < count; index++) {
        await sql`
          INSERT INTO notes (id, group_id, title, body, change_sequence, created_by_user_id,
            updated_by_user_id)
          VALUES (${uuidV7()}, ${groupId}, ${`Note ${index}`}, '', 1, ${userId}, ${userId})`
      }
    }

    await t.step("takes the last free slot", async () => {
      const { userId, groupId } = await signedUpPerson(sql)
      await fill(groupId, userId, FREE_NOTES - 1)
      await starterDataJob(sql, free)(eventOf(await requestFor(sql, userId)))
      expect(await notesOf(sql, groupId)).toHaveLength(FREE_NOTES)
    })

    await t.step("a full group gets no note and the request is closed, not retried", async () => {
      const { userId, groupId } = await signedUpPerson(sql)
      await fill(groupId, userId, FREE_NOTES)
      const requestId = await requestFor(sql, userId)

      await starterDataJob(sql, free)(eventOf(requestId))

      expect(await notesOf(sql, groupId)).toHaveLength(FREE_NOTES)
      const [row] = await sql<{ doneAt: Date | null }[]>`
        SELECT done_at FROM starter_data_requests WHERE id = ${requestId}`
      expect(row.doneAt).not.toBeNull()
    })

    await t.step("a new group under a free plan that allows nothing starts empty", async () => {
      const [freePlan, ...paid] = TEST_PLANS
      const plans = [
        {
          ...freePlan,
          entitlements: {
            ...freePlan.entitlements,
            limits: testLimits(0, { maxMembers: 1 }),
          },
        },
        ...paid,
      ]
      expect(freePlanAllowsNothing(plans)).toBe(true)
      const { userId, groupId } = await signedUpPerson(sql)
      const requestId = await requestFor(sql, userId)

      await starterDataJob(sql, { ...free, plans })(eventOf(requestId))

      expect(await notesOf(sql, groupId)).toEqual([])
      const [row] = await sql<{ doneAt: Date | null }[]>`
        SELECT done_at FROM starter_data_requests WHERE id = ${requestId}`
      expect(row.doneAt).not.toBeNull()
    })

    await t.step("with billing off nothing caps it", async () => {
      const { userId, groupId } = await signedUpPerson(sql)
      await fill(groupId, userId, FREE_NOTES)
      await starterDataJob(sql)(eventOf(await requestFor(sql, userId)))
      expect(await notesOf(sql, groupId)).toHaveLength(FREE_NOTES + 1)
    })
  })
})

Deno.test("the welcome note is written after the sample data", async () => {
  // The public demo's sample data selects the busy sample group (docs/demo.md). The page reads the
  // selection again on the next group change it hears of, which is the welcome note.
  await withSchema(async (sql) => {
    const { userId, groupId } = await signedUpPerson(sql)
    const requestId = await requestFor(sql, userId)
    const notesWhenSampled: number[] = []
    await starterDataJob(sql, {
      sampleData: async () => {
        notesWhenSampled.push((await notesOf(sql, groupId)).length)
      },
    })(eventOf(requestId))
    expect(notesWhenSampled).toEqual([0])
    expect((await notesOf(sql, groupId)).map((note) => note.title)).toEqual(["Welcome"])
  })
})

Deno.test("with the notes off, sign-up still queues the starter data, and the job writes the sample data and no note", async () => {
  // A product without the notes example (NOTES=false) writes its own starter data in this job.
  await withSchema(async (sql) => {
    const { userId, groupId } = await signedUpPerson(sql)
    const sampled: number[] = []
    const sampleData = async (id: number) => {
      sampled.push(id)
    }

    await new AppDbBase({ sql, notes: NOTES_OFF }).begin((tx) => tx.starterData.queue(userId))
    expect(await sql`SELECT 1 FROM starter_data_requests WHERE user_id = ${userId}`)
      .toHaveLength(1)
    expect(await sql`SELECT 1 FROM outbox_events WHERE aggregate_type = ${JOB_AGGREGATE}`)
      .toHaveLength(1)

    const [request] = await sql<{ id: string }[]>`SELECT id FROM starter_data_requests`
    // The registry's handler, as the worker builds it, reads the notes switch from its deps.
    const job = JOBS.find((definition) => definition.kind === STARTER_DATA_JOB)!
    const deps = { sql, provider: null, graceDays: 0, notes: NOTES_OFF, sampleData }
    await job.handler(deps as unknown as JobDeps)(eventOf(request.id))

    expect(sampled).toEqual([userId])
    expect(await notesOf(sql, groupId)).toEqual([])
    expect(await sql`SELECT 1 FROM tags`).toHaveLength(0)
    expect(await sql`SELECT 1 FROM note_attachments`).toHaveLength(0)
    expect(await sql`SELECT 1 FROM starter_data_requests WHERE done_at IS NULL`).toHaveLength(0)
  })
})

Deno.test("with the notes off and no sample data, the job closes the request and writes nothing", async () => {
  await withSchema(async (sql) => {
    const { userId, groupId } = await signedUpPerson(sql)
    const requestId = await requestFor(sql, userId)

    await starterDataJob(sql, { notes: NOTES_OFF })(eventOf(requestId))

    expect(await notesOf(sql, groupId)).toEqual([])
    expect(await sql`SELECT 1 FROM starter_data_requests WHERE done_at IS NULL`).toHaveLength(0)
  })
})

Deno.test("with the notes on by default, sign-up's queue writes the request and its job", async () => {
  await withSchema(async (sql) => {
    const { userId } = await signedUpPerson(sql)

    await new AppDbBase({ sql }).begin((tx) => tx.starterData.queue(userId))

    expect(await sql`SELECT 1 FROM starter_data_requests WHERE user_id = ${userId}`)
      .toHaveLength(1)
    expect(await sql`SELECT 1 FROM outbox_events WHERE aggregate_type = ${JOB_AGGREGATE}`)
      .toHaveLength(1)
  })
})

Deno.test("the welcome note combines the group's plan and its current owner's personal plan", async (t) => {
  const DAY = 24 * 60 * 60 * 1000
  const catalog: readonly Plan[] = [
    {
      ...TEST_FREE_PLAN,
      entitlements: {
        ...TEST_FREE_PLAN.entitlements,
        limits: testLimits(0, { maxMembers: 1 }),
      },
    },
    {
      ...TEST_PRO_PLAN,
      entitlements: {
        ...TEST_PRO_PLAN.entitlements,
        limits: testLimits(null, { maxNotes: 2 }),
      },
    },
    {
      ...TEST_USER_PLAN,
      entitlements: {
        ...TEST_USER_PLAN.entitlements,
        limits: testLimits(null, { maxNotes: 1 }),
      },
    },
  ]
  const plan = { billingEnabled: true, plans: catalog }

  await withSchema(async (sql) => {
    const billing = new PostgresBillingRepository(sql, catalog)
    const groups = new PostgresGroupRepository(sql)
    let events = 0
    const base = Date.now() - 60_000
    const pay = (
      reference: string,
      planId: string,
      subscription: Partial<SubscriptionEvent["subscription"]> = {},
    ) =>
      billing.applyEvent({
        id: uuidV7(),
        type: BillingEventType.SubscriptionUpdated,
        occurredAt: new Date(base + events++ * 1000),
        subscription: {
          id: `sub_${reference}`,
          customerId: `cus_${reference}`,
          status: SubscriptionStatus.Active,
          planId,
          priceId: "price_1",
          period: BillingPeriod.Monthly,
          currentPeriodEnd: new Date(Date.now() + 30 * DAY),
          cancelAtPeriodEnd: false,
          trialEnd: null,
          quantity: 1,
          reference,
          ...subscription,
        },
      })
    const payPersonal = (
      userId: number,
      subscription: Partial<SubscriptionEvent["subscription"]> = {},
    ) => pay(personalReference(userId), TEST_USER_PLAN.id, subscription)
    const addAdmin = (groupId: string, userId: number, addedBy: number) =>
      sql`INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
        VALUES (${groupId}, ${userId}, ${GroupRole.ADMIN}, ${addedBy})`
    const fill = async (groupId: string, userId: number, count: number) => {
      for (let index = 0; index < count; index++) {
        await sql`
          INSERT INTO notes (id, group_id, title, body, change_sequence, created_by_user_id,
            updated_by_user_id)
          VALUES (${uuidV7()}, ${groupId}, ${`Note ${index}`}, '', 1, ${userId}, ${userId})`
      }
    }
    const closed = async (requestId: string) => {
      const [row] = await sql<{ doneAt: Date | null }[]>`
        SELECT done_at FROM starter_data_requests WHERE id = ${requestId}`
      return row.doneAt !== null
    }

    await t.step(
      "free plan allowing nothing plus owner live personal plan writes the welcome note",
      async () => {
        const { userId, groupId } = await signedUpPerson(sql)
        await payPersonal(userId)
        const requestId = await requestFor(sql, userId)
        await starterDataJob(sql, plan)(eventOf(requestId))
        expect((await notesOf(sql, groupId)).map((note) => note.title)).toEqual(["Welcome"])
        expect(await closed(requestId)).toBe(true)
      },
    )

    await t.step(
      "paid group plus lower owner personal plan keeps the higher group cap",
      async () => {
        const { userId, groupId } = await signedUpPerson(sql)
        await pay(groupId, TEST_PRO_PLAN.id)
        await payPersonal(userId)
        await fill(groupId, userId, 1)
        const requestId = await requestFor(sql, userId)
        await starterDataJob(sql, plan)(eventOf(requestId))
        expect(await notesOf(sql, groupId)).toHaveLength(2)
        expect(await closed(requestId)).toBe(true)
      },
    )

    await t.step("non-owner member personal plan is ignored", async () => {
      const owner = await signedUpPerson(sql)
      const member = await signedUpPerson(sql)
      await addAdmin(owner.groupId, member.userId, owner.userId)
      await payPersonal(member.userId)
      const requestId = await requestFor(sql, owner.userId)
      await starterDataJob(sql, plan)(eventOf(requestId))
      expect(await notesOf(sql, owner.groupId)).toEqual([])
      expect(await closed(requestId)).toBe(true)
    })

    await t.step("canceled and expired personal plans are ignored", async () => {
      const canceled = await signedUpPerson(sql)
      await payPersonal(canceled.userId, { status: SubscriptionStatus.Canceled })
      const canceledReq = await requestFor(sql, canceled.userId)
      await starterDataJob(sql, plan)(eventOf(canceledReq))
      expect(await notesOf(sql, canceled.groupId)).toEqual([])
      expect(await closed(canceledReq)).toBe(true)

      const expired = await signedUpPerson(sql)
      await payPersonal(expired.userId, {
        status: SubscriptionStatus.Active,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date(Date.now() - DAY),
      })
      const expiredReq = await requestFor(sql, expired.userId)
      await starterDataJob(sql, plan)(eventOf(expiredReq))
      expect(await notesOf(sql, expired.groupId)).toEqual([])
      expect(await closed(expiredReq)).toBe(true)
    })

    await t.step(
      "ownership transferred away before the job runs writes no note to the transferred group",
      async () => {
        const newcomer = await signedUpPerson(sql)
        const nextOwner = await signedUpPerson(sql)
        await addAdmin(newcomer.groupId, nextOwner.userId, newcomer.userId)
        await payPersonal(newcomer.userId)
        const requestId = await requestFor(sql, newcomer.userId)
        expect(await groups.transferOwnership(newcomer.groupId, nextOwner.userId, newcomer.userId))
          .toBe(true)
        await starterDataJob(sql, plan)(eventOf(requestId))
        expect(await notesOf(sql, newcomer.groupId)).toEqual([])
        expect(await closed(requestId)).toBe(true)
      },
    )

    await t.step(
      "ownership transferred to the new user uses the current owner's personal plan",
      async () => {
        const payingPrev = await signedUpPerson(sql)
        const unpaidNew = await signedUpPerson(sql)
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${unpaidNew.groupId}`
        await addAdmin(payingPrev.groupId, unpaidNew.userId, payingPrev.userId)
        await payPersonal(payingPrev.userId)
        expect(
          await groups.transferOwnership(payingPrev.groupId, unpaidNew.userId, payingPrev.userId),
        ).toBe(true)
        const unpaidReq = await requestFor(sql, unpaidNew.userId)
        await starterDataJob(sql, plan)(eventOf(unpaidReq))
        expect(await notesOf(sql, payingPrev.groupId)).toEqual([])
        expect(await closed(unpaidReq)).toBe(true)

        const unpaidPrev = await signedUpPerson(sql)
        const payingNew = await signedUpPerson(sql)
        await sql`UPDATE groups SET deleted_at = now() WHERE id = ${payingNew.groupId}`
        await addAdmin(unpaidPrev.groupId, payingNew.userId, unpaidPrev.userId)
        await payPersonal(payingNew.userId)
        expect(
          await groups.transferOwnership(unpaidPrev.groupId, payingNew.userId, unpaidPrev.userId),
        ).toBe(true)
        const payingReq = await requestFor(sql, payingNew.userId)
        await starterDataJob(sql, plan)(eventOf(payingReq))
        expect((await notesOf(sql, unpaidPrev.groupId)).map((note) => note.title)).toEqual([
          "Welcome",
        ])
        expect(await closed(payingReq)).toBe(true)
      },
    )

    await t.step("billing off writes the welcome note even when free allows nothing", async () => {
      const { userId, groupId } = await signedUpPerson(sql)
      const requestId = await requestFor(sql, userId)
      await starterDataJob(sql, { billingEnabled: false, plans: catalog })(eventOf(requestId))
      expect((await notesOf(sql, groupId)).map((note) => note.title)).toEqual(["Welcome"])
      expect(await closed(requestId)).toBe(true)
    })
  })
})

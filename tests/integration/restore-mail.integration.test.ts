/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { blogPublishJob, queueDueBlogJobs } from "@server/blog/blog-publish-job.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import { SUBSCRIBER_SEND_ISSUE_JOB, subscriberSendIssueJob } from "@server/jobs/subscriber-mail.ts"
import { queueDueWeeklyDigests, WEEKLY_DIGEST_MAIL_JOB } from "@server/jobs/weekly-digest-mail.ts"
import { createListCrypto } from "@server/subscribers/subscribers.ts"
import guide from "../../docs/restore.md" with { type: "text" }
import { insertUser, withSchema } from "./group-team.ts"

Deno.test("restore #2861: only confirmed deliveries stay out of the worker's next run", async () => {
  const section = guide.split("### Reconcile mail\n")[1]!.split("\n### ")[0]!
  const blocks = Array.from(section.matchAll(/```sql\n([\s\S]*?)```/g), (match) => match[1]!)
  expect(blocks.length).toBe(2)
  const [prepare, reconcile] = blocks
  await withSchema(async (sql) => {
    const sent = uuidV7()
    const unsent = uuidV7()
    const future = uuidV7()
    for (const id of [sent, unsent, future]) {
      await sql`INSERT INTO weekly_digests (user_id,id,weekday,hour,time_zone,next_at,window_from)
        VALUES (${await insertUser(sql)},${id},1,9,'UTC',
          ${id === future ? "2099-01-05 09:00Z" : "2020-01-06 09:00Z"},'2019-12-30')`
    }
    const queued = await enqueueJob(sql, WEEKLY_DIGEST_MAIL_JOB, sent, { inMs: 0 })
    const later = await enqueueJob(sql, WEEKLY_DIGEST_MAIL_JOB, sent, { inMs: 86400000 })
    const other = await enqueueJob(sql, "other", sent, { inMs: 0 })
    const live = uuidV7()
    const scheduled = uuidV7()
    const fresh = uuidV7()
    for (const id of [live, scheduled, fresh]) {
      await sql`INSERT INTO blog_posts
        (id,slug,title,description,language,status,publish_at,published_at,newsletter_list)
        VALUES (${id},${id},'Post','Intro','en',${id === scheduled ? "scheduled" : "published"},
          now(),${id === scheduled ? null : new Date()} ,'news')`
    }
    const setup = { secret: uuidV7(), previousSecrets: [], siteUrl: "https://www.example.com" }
    const crypto = await createListCrypto(setup, "news")
    // The sender excludes demo subscribers on example.com.
    const emails = ["one@seed.test", "two@seed.test"]
    for (const email of emails) {
      await sql`INSERT INTO subscribers (list_id,email,key,subscribed_at)
        VALUES ('news',${email},${await crypto.subscriberKey(email)},now())`
    }
    const partial = uuidV7()
    const jobs = new Map<string, string>()
    for (const issue of [live, partial]) {
      const content = uuidV7()
      await sql`INSERT INTO subscriber_issue_content (id,list_id,issue_id,subject,html,text)
        VALUES (${content},'news',${issue},'Post','Hi','Hi')`
      jobs.set(issue, await enqueueJob(sql, SUBSCRIBER_SEND_ISSUE_JOB, content, { inMs: 0 }))
    }
    await expect(sql.begin(async (tx) => {
      await tx.unsafe(prepare!)
      await tx.unsafe(reconcile!)
    })).rejects.toThrow("Review mail evidence")
    await expect(sql.begin(async (tx) => {
      await tx.unsafe(prepare!)
      await tx`INSERT INTO subscriber_sends (list_id, issue, subject, started_at, audience, recipients)
        VALUES ('news', ${partial}, 'Post', now(), '{a,b}', '{b}')`
      await tx`INSERT INTO issue_proof VALUES ('news', ${partial}, 'Post', now(), '{a,b}', '{a}')`
      await tx`INSERT INTO mail_review VALUES (true)`
      await tx.unsafe(reconcile!)
    })).rejects.toThrow("Check the original issue")
    for (let run = 0; run < 2; run++) {
      await sql.begin(async (tx) => {
        await tx.unsafe(prepare!)
        await tx`INSERT INTO digest_proof VALUES
          (${sent},'2020-01-06 09:00Z','2020-01-06 09:01Z')`
        for (const issue of [live, scheduled, partial]) {
          const marks = await Promise.all(
            emails.map(async (email) => (await crypto.sentMarks(email, issue))[0]!),
          )
          await tx`INSERT INTO issue_proof VALUES
            ('news',${issue},'Post','2020-01-06 09:00Z',${marks},${
            issue === partial ? marks.slice(0, 1) : marks
          })`
        }
        await tx`INSERT INTO job_proof VALUES (${queued}),(${jobs.get(live)!})`
        await tx`INSERT INTO mail_review VALUES (true)`
        await tx.unsafe(reconcile!)
      })
    }
    const [digest] =
      await sql`SELECT next_at,window_from,last_sent_at FROM weekly_digests WHERE id=${sent}`
    expect(digest!.nextAt).toEqual(new Date("2020-01-13T09:00Z"))
    expect(digest!.windowFrom).toEqual(new Date("2020-01-06T09:01Z"))
    expect(digest!.lastSentAt).toEqual(digest!.windowFrom)
    const settled = await sql`SELECT id FROM blog_posts WHERE newsletter_sent_at IS NOT NULL`
    expect(settled.map((row) => row.id).sort()).toEqual([live, scheduled].sort())
    const pending = await sql`SELECT id FROM outbox_events WHERE processed_at IS NULL`
    expect(pending.map((row) => row.id).sort()).toEqual([other, later, jobs.get(partial)!].sort())
    expect(await queueDueWeeklyDigests(sql, new Date("2020-01-07"))).toBe(1)
    expect((await sql`SELECT 1 FROM outbox_events WHERE aggregate_id=${unsent}`).length).toBe(1)
    expect((await sql`SELECT next_at FROM weekly_digests WHERE id=${future}`)[0]!.nextAt).toEqual(
      new Date("2099-01-05T09:00Z"),
    )
    const deps = { sql, setup, brand: { webAppUrl: "https://app.example.com" }, log: () => {} }
    await queueDueBlogJobs(sql)
    const publish = blogPublishJob({ ...deps, fetch: () => Promise.resolve(new Response("Post")) })
    for (
      const event of await sql<
        OutboxEvent[]
      >`SELECT * FROM outbox_events WHERE event_kind='blog.publish'`
    ) await publish(event)
    expect(
      (await sql`SELECT 1 FROM blog_posts WHERE status='published' AND newsletter_sent_at IS NOT NULL`)
        .length,
    ).toBe(3)
    const sentTo: string[] = []
    const send = subscriberSendIssueJob({
      ...deps,
      sender: {
        send(message) {
          sentTo.push(String(message.to))
          return Promise.resolve({ ok: true, accepted: [String(message.to)], duplicates: [] })
        },
      },
    })
    const issues = await sql<
      OutboxEvent[]
    >`SELECT o.* FROM outbox_events o JOIN subscriber_issue_content c ON c.id=o.aggregate_id
      WHERE o.processed_at IS NULL AND c.issue_id <> ${fresh}`
    expect(issues.map((row) => row.id)).toEqual([jobs.get(partial)])
    await send(issues[0]!)
    expect(sentTo).toEqual([emails[1]])
    const freshJobs = await sql`SELECT o.id FROM outbox_events o
      JOIN subscriber_issue_content c ON c.id = o.aggregate_id
      WHERE o.event_kind = ${SUBSCRIBER_SEND_ISSUE_JOB} AND o.processed_at IS NULL
        AND c.issue_id = ${fresh}`
    expect(freshJobs.length).toBe(1)
  })
})

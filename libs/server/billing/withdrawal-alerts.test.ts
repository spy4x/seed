import { expect } from "@std/expect"
import type postgres from "postgres"
import { withdrawalAlert, withdrawalAlertJob } from "./withdrawal-alerts.ts"

const RECORD = {
  id: "0199c3a0-0000-7000-8000-0000000000aa",
  groupId: "0199c3a0-0000-7000-8000-0000000000bb",
  contractKind: "subscription" as const,
}

const fakeSql = (rows: unknown[]) => (() => Promise.resolve(rows)) as unknown as postgres.Sql

Deno.test("withdrawalAlert names withdrawal id, group id and contract kind without PII", () => {
  const notice = withdrawalAlert(RECORD)
  expect(notice.title).toBe("Contract withdrawal submitted")
  expect(notice.body).toContain(RECORD.id)
  expect(notice.body).toContain(RECORD.groupId)
  expect(notice.body).toContain("subscription")
  expect(notice.body).not.toContain("ada@example.com")
  expect(notice.body).not.toContain("Ada Lovelace")
})

Deno.test("withdrawalAlertJob warns and returns when notifier is null", async () => {
  const logs: string[] = []
  const handler = withdrawalAlertJob({
    sql: fakeSql([RECORD]),
    notifier: null,
    log: (line) => logs.push(line),
  })
  await handler({ aggregateId: RECORD.id } as Parameters<typeof handler>[0])
  expect(logs).toHaveLength(1)
  expect(logs[0]).toContain("warn:")
  expect(logs[0]).toContain("SIGNALS_NOTIFY")
})

Deno.test("withdrawalAlertJob sends notice without customer PII and throws on send failure", async () => {
  const sent: { title: string; body: string }[] = []
  const logs: string[] = []
  const ok = withdrawalAlertJob({
    sql: fakeSql([{
      ...RECORD,
      buyerName: "Ada Lovelace",
      buyerEmail: "ada@example.com",
    }]),
    notifier: {
      send: (notice) => {
        sent.push(notice)
        return Promise.resolve({ success: true, error: `` })
      },
    },
    log: (line) => logs.push(line),
  })
  await ok({ aggregateId: RECORD.id } as Parameters<typeof ok>[0])
  expect(sent).toEqual([withdrawalAlert(RECORD)])
  expect(JSON.stringify(sent)).not.toContain("Ada Lovelace")
  expect(JSON.stringify(sent)).not.toContain("ada@example.com")

  const failing = withdrawalAlertJob({
    sql: fakeSql([RECORD]),
    notifier: { send: () => Promise.resolve({ success: false, error: "http_error" }) },
    log: (line) => logs.push(line),
  })
  await expect(failing({ aggregateId: RECORD.id } as Parameters<typeof failing>[0]))
    .rejects.toThrow("http_error")
  expect(logs.some((line) => line.includes("http_error"))).toBe(true)
})

Deno.test("withdrawalAlertJob returns quietly when withdrawal is missing", async () => {
  const logs: string[] = []
  const handler = withdrawalAlertJob({
    sql: fakeSql([]),
    notifier: { send: () => Promise.reject(new Error("must not send")) },
    log: (line) => logs.push(line),
  })
  await handler({ aggregateId: RECORD.id } as Parameters<typeof handler>[0])
  expect(logs).toEqual([])
})

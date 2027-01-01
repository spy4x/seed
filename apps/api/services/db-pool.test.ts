import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import postgres from "postgres"
import { apiPoolOptions } from "./db-pool.ts"

const ENV = {
  DB_HOST: "example-pgbouncer",
  DB_PORT: "6432",
  DB_USER: "app",
  DB_PASS: "app",
  DB_NAME: "app",
}

describe("the API's connection pool", () => {
  it("limits each query including lock waits to 30 seconds", () => {
    expect(apiPoolOptions(ENV)).toMatchObject({ query_timeout: 30 })
  })

  it("gives a query 10 seconds to get one of its 10 connections", () => {
    expect(apiPoolOptions(ENV)).toMatchObject({ queue_timeout: 10, max: 10 })
  })

  it("connects where DB_HOST and DB_PORT say, under its own name, with camelCase columns", () => {
    expect(apiPoolOptions(ENV)).toMatchObject({
      host: "example-pgbouncer",
      port: 6432,
      connection: { application_name: "app-backend" },
      transform: postgres.camel,
    })
  })

  it("names DB_HOST when it is missing", () => {
    expect(() => apiPoolOptions({ ...ENV, DB_HOST: undefined }))
      .toThrow("Missing environment variable: DB_HOST")
  })
})

/// <reference lib="deno.ns" />
import { expect } from "@std/expect"

/** Foreign keys allowed without a leading index, with a required reason for each entry. */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  "auth_keys.proven_email":
    `auth_keys is owned by @spy4x/server (AUTH_POSTGRES_SCHEMA), and auth.integration.test.ts requires exact index parity with the package schema.`,
}

/** Seed uses unquoted names and declares foreign keys inside CREATE TABLE. */
function missingIndexes(
  schema: string,
  exceptions: Readonly<Record<string, string>> = {},
): string[] {
  const sql = schema.replace(/--.*/g, ``).replace(/\/\*[\s\S]*?\*\//g, ``).replace(/\s+/g, ` `)
    .toLowerCase()
  const references = new Set<string>()
  const indexed = new Set<string>()
  const tables = /create table (?:if not exists )?(\w+) *\(([^;]+)\) *;/g
  for (const [, table, body] of sql.matchAll(tables)) {
    // Keep commas inside composite keys. A declaration starts with a name and type or constraint.
    for (const item of body.trim().split(/, *(?=\w+ \w+|unique *\()/)) {
      const column = item.split(` `)[0]
      if (/\breferences\b/.test(item)) {
        const first = item.match(/foreign key *\( *(\w+)/)?.[1] ?? column
        references.add(`${table}.${first}`)
      }
      const key = item.match(/\b(?:primary key|unique(?: nulls not distinct)?)\b(?: *\( *(\w+))?/)
      if (key) indexed.add(`${table}.${key[1] ?? column}`)
    }
  }
  if (!references.size) throw new Error(`No foreign keys found. Check the schema.sql parser.`)
  const indexes =
    /create (?:unique )?index (?:if not exists )?\w+ on (\w+) *\( *(\w+)(?=[ ,)])([^;]*);/g
  for (const [, table, column, rest] of sql.matchAll(indexes)) {
    const predicate = rest.split(` where `)[1]
    if (!predicate || predicate === `${column} is not null`) indexed.add(`${table}.${column}`)
  }
  return [...references.difference(indexed)].filter((key) => !exceptions[key]?.trim())
}

Deno.test(`every foreign key in schema.sql leads an index`, async () => {
  const schema = await Deno.readTextFile(new URL(`../libs/server/db/schema.sql`, import.meta.url))
  expect(
    missingIndexes(schema, EXCEPTIONS),
    `Add an index starting with each listed foreign key in libs/server/db/schema.sql and a concurrent index migration.`,
  ).toEqual([])
})

Deno.test(`inline and table keys and leading index columns cover foreign keys`, () => {
  expect(missingIndexes(`
    CREATE TABLE items (
      a INT PRIMARY KEY REFERENCES users(id),
      b INT UNIQUE REFERENCES users(id),
      c INT REFERENCES users(id),
      d INT REFERENCES users(id),
      e INT REFERENCES users(id),
      f INT REFERENCES users(id),
      g INT,
      CONSTRAINT pair FOREIGN KEY (g, a)
        REFERENCES pairs(id, owner),
      UNIQUE (c, d),
      UNIQUE (d, c)
    );
    CREATE TABLE other (id INT REFERENCES items(a), PRIMARY KEY (id));
    CREATE UNIQUE INDEX by_e ON items(e);
    CREATE INDEX by_f ON items (f) WHERE f IS NOT NULL;
    CREATE INDEX by_g ON items (g, a);
  `)).toEqual([])
})

Deno.test(`report table and column for absent, trailing, filtered or unrelated indexes`, () => {
  expect(missingIndexes(`
    CREATE TABLE items (
      id INT,
      owner INT REFERENCES users(id),
      parent INT REFERENCES items(id),
      source INT REFERENCES items(id),
      target INT,
      FOREIGN KEY (target) REFERENCES keys(id),
      PRIMARY KEY (id, owner)
    );
    -- CREATE INDEX missing ON items(owner);
    CREATE INDEX trailing ON items(id, owner);
    CREATE UNIQUE INDEX filtered ON items(parent) WHERE ended_at IS NULL;
    CREATE INDEX unrelated ON others(source);
  `)).toEqual([`items.owner`, `items.parent`, `items.source`, `items.target`])
})

Deno.test(`exceptions allow only keys with a non-empty reason`, () => {
  const schema = `
    CREATE TABLE items (
      allowed INT REFERENCES users(id),
      blank INT REFERENCES users(id),
      unlisted INT REFERENCES users(id)
    );
  `
  expect(missingIndexes(schema, { "items.allowed": `owned upstream`, "items.blank": `   ` }))
    .toEqual([`items.blank`, `items.unlisted`])
})

Deno.test(`empty or unrecognized schemas fail instead of skipping foreign keys`, () => {
  for (const sql of [``, `CREATE TABLE nothing (id INT);`]) {
    expect(() => missingIndexes(sql)).toThrow(`No foreign keys found`)
  }
})

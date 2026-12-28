import { it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { approvalCssModule } from "../../../infra/scripts/approval-css.tsx"
import committed from "./approval-page-css.ts" with { type: "text" }

it("the page at /authorize carries the styles its screen, the theme and the brand ask for", async () => {
  if (await approvalCssModule() !== committed) {
    throw new Error(
      "apps/api/services/approval-page-css.ts is out of date: run `deno task approval:css`",
    )
  }
  expect(committed).toContain("[data-theme-auto]")
})

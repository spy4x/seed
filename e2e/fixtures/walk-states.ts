import type { APIRequestContext, APIResponse, Browser } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

/**
 * The states `deno task screens --state <name>` can prepare before its shots: the registry
 * {@link WALK_STATES}. A product adds its own state as one more entry here.
 *
 * `infra/scripts/screen-walk.ts` reads the names through `parseWalkArgs` with Deno's narrow
 * permissions, which cannot load Playwright, so this file imports Playwright's types only and each
 * setup imports the e2e helpers it needs when it runs.
 */

/** What a state's setup gets, once per language of the walk. */
export interface WalkStateContext {
  /** The spec's API client, signed in as the walk's account until the setup returns. */
  request: APIRequestContext
  browser: Browser
  /** The walk's account, which the browser signs in as after the setup. */
  email: string
  /** The password of the walk's account; give it to any account the setup signs up too. */
  password: string
  appBase: string
  adminBase: string
}

/** What a state's setup answers. */
export interface WalkStateResult {
  /** The values of the route's `:name` placeholders, such as `{ group: "<id>" }`. */
  params?: Record<string, string>
  /** Other logins the setup made, which the walk deletes with its own account. */
  cleanup?: string[]
}

/** One state of the registry. */
export interface WalkState {
  /** One line for the usage text and the docs. */
  description: string
  setup(ctx: WalkStateContext): Promise<WalkStateResult>
}

/** A supervisor: the least operator role that gives a plan. */
const SUPERVISOR = 3
const EDITOR = 2

export const WALK_STATES: Record<string, WalkState> = {
  gift: {
    description: `the account owns a new group an operator gave the paid plan; :group is its id`,
    async setup(ctx) {
      const group = await newGroup(ctx.request, ctx.appBase, `Family`)
      const operator = await signUp(ctx, `operator`)
      await ok(
        ctx.request.post(`${ctx.appBase}/api/test/set-role`, {
          data: { login: operator, role: SUPERVISOR },
        }),
        `promote ${operator}`,
      )
      // The operator's request goes from the admin page: the browser resolves `admin.localhost`.
      const admin = await ctx.browser.newContext({ baseURL: ctx.adminBase })
      try {
        const ops = await admin.newPage()
        await ops.goto(`/sign-in`)
        await ops.locator(`[data-e2e=auth-form-login]`).fill(operator)
        await ops.locator(`[data-e2e=auth-form-password]`).fill(ctx.password)
        await ops.locator(`[data-e2e=auth-form-submit]`).click()
        await ops.locator(`[data-e2e=admin-dashboard-title]`).waitFor()
        const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        const answer = await ops.evaluate(
          async ([url, data]) => {
            const response = await fetch(url, {
              method: `POST`,
              headers: { "content-type": `application/json` },
              body: JSON.stringify(data),
            })
            return `${response.status} ${await response.text()}`
          },
          [
            `/api/admin/billing/${group}/gift`,
            { idempotencyKey: uuidV7(), planId: `pro`, reason: `Family`, endsAt },
          ] as const,
        )
        if (!answer.startsWith(`200 `)) throw new Error(`gift to ${group}: ${answer}`)
      } finally {
        await admin.close()
      }
      return { params: { group }, cleanup: [operator] }
    },
  },
  comments: {
    description:
      `a live post with three waiting comments, long names and bodies, by the account; :slug is its address`,
    async setup(ctx) {
      const { liveWithWaitingComments } = await import(`./blog-comments.ts`)
      const operator = await signUp(ctx, `operator`)
      await ok(
        ctx.request.post(`${ctx.appBase}/api/test/set-role`, {
          data: { login: operator, role: SUPERVISOR },
        }),
        `promote ${operator}`,
      )
      // The walk's account writes the comments, with a name as long as the profile allows.
      await ok(
        ctx.request.patch(`${ctx.appBase}/api/users/me`, {
          headers: sameOrigin(ctx.appBase),
          data: {
            firstName: `Bartholomew-Alexander-Maximilian-Featherstonehaugh`,
            lastName: `Montgomery-Cholmondeley-Wolfeschlegelstein`,
          },
        }),
        `name ${ctx.email}`,
      )
      let slug = ``
      const admin = await ctx.browser.newContext({ baseURL: ctx.adminBase })
      try {
        const ops = await admin.newPage()
        await ops.goto(`/sign-in`)
        await ops.locator(`[data-e2e=auth-form-login]`).fill(operator)
        await ops.locator(`[data-e2e=auth-form-password]`).fill(ctx.password)
        await ops.locator(`[data-e2e=auth-form-submit]`).click()
        await ops.locator(`[data-e2e=admin-dashboard-title]`).waitFor()
        const unbroken = `x`.repeat(80)
        slug = await liveWithWaitingComments(
          ops,
          ctx.request,
          ctx.appBase,
          {
            title:
              `What we learned running a self-hosted product for two years: backups, upgrades and the incident nobody saw coming`,
          },
          [
            `${`A long, honest comment that keeps going. `.repeat(46)}${unbroken}`,
            `First line of a reply.\nSecond line, after a break.\n\nA third, after a blank one.`,
            `Looks fine: <b>bold</b> and [a link](https://example.com) stay as typed.`,
          ],
        )
      } finally {
        await admin.close()
      }
      return { params: { slug }, cleanup: [operator] }
    },
  },
  review: {
    description:
      `a post with a long cut, its review and thumbnail candidates, for an admin route; :post is its id`,
    async setup(ctx) {
      const { callAdmin, longReview, sendCandidates, sendCut, sendReview } = await import(
        `./blog-video.ts`
      )
      const operator = await signUp(ctx, `operator`)
      await ok(
        ctx.request.post(`${ctx.appBase}/api/test/set-role`, {
          data: { login: operator, role: SUPERVISOR },
        }),
        `promote ${operator}`,
      )
      const post = uuidV7()
      const admin = await ctx.browser.newContext({ baseURL: ctx.adminBase })
      try {
        const ops = await admin.newPage()
        await ops.goto(`/sign-in`)
        await ops.locator(`[data-e2e=auth-form-login]`).fill(operator)
        await ops.locator(`[data-e2e=auth-form-password]`).fill(ctx.password)
        await ops.locator(`[data-e2e=auth-form-submit]`).click()
        await ops.locator(`[data-e2e=admin-dashboard-title]`).waitFor()
        const created = await callAdmin(ops, `POST`, `/api/admin/blog/posts`, {
          id: post,
          title: `A form that never loses what you typed`,
          slug: `review-${post.slice(-12)}`,
          description: `A post with a video.`,
          bodyMd: `A post with a video.`,
        })
        if (created.status !== 201) {
          throw new Error(`create post: ${created.status} ${JSON.stringify(created.json)}`)
        }
        const secret = await sendCut(ops, ctx.request, post, ctx.password)
        await sendReview(ops, post, secret, longReview())
        const names = [1, 2, 3].flatMap((n) => [`thumb-${n}`, `thumb-${n}-text`])
        await sendCandidates(ops, post, secret, names)
        const chosen = await callAdmin(
          ops,
          `POST`,
          `/api/admin/blog/posts/${post}/videos/video/thumbnail-candidates/thumb-2/choose`,
          { cutVersion: 1 },
        )
        if (chosen.status !== 200) {
          throw new Error(`choose: ${chosen.status} ${JSON.stringify(chosen.json)}`)
        }
      } finally {
        await admin.close()
      }
      return { params: { post }, cleanup: [operator] }
    },
  },
  purchases: {
    description: `the account owns a long-named Pro group with several purchases; :group is its id`,
    async setup(ctx) {
      const { BILLING_WEBHOOK_PATH, purchaseEvent, stripeSignature, subscriptionWebhook } =
        await import(`./billing.ts`)
      const group = await newGroup(
        ctx.request,
        ctx.appBase,
        `Grandma Featherstonehaugh's Sunday Allotment and Beekeeping Society`,
      )
      // On a paid plan, so the admin app has a billing page for it.
      await ok(
        ctx.request.post(
          `${ctx.appBase}${BILLING_WEBHOOK_PATH}`,
          await subscriptionWebhook(group, `active`),
        ),
        `paid plan for ${group}`,
      )
      const day = 24 * 60 * 60
      const now = Math.floor(Date.now() / 1000)
      for (
        const purchase of [
          // A product no longer in the catalog shows its id.
          { productId: `founding-member-credits-${`x`.repeat(40)}`, createdAt: now - 90 * day },
          { quantity: 100, createdAt: now - 30 * day },
          { quantity: 3, createdAt: now - day },
          { createdAt: now },
        ]
      ) {
        const data = purchaseEvent({ reference: group, ...purchase })
        await ok(
          ctx.request.post(`${ctx.appBase}${BILLING_WEBHOOK_PATH}`, {
            headers: {
              "content-type": `application/json`,
              "stripe-signature": await stripeSignature(data),
            },
            data,
          }),
          `purchase for ${group}`,
        )
      }
      return { params: { group } }
    },
  },
  unpaid: {
    description: `the account owns a group whose first charge failed; :group is its id`,
    async setup(ctx) {
      const { BILLING_WEBHOOK_PATH, subscriptionWebhook } = await import(`./billing.ts`)
      const group = await newGroup(ctx.request, ctx.appBase, `Studio Nord`)
      await ok(
        ctx.request.post(
          `${ctx.appBase}${BILLING_WEBHOOK_PATH}`,
          await subscriptionWebhook(group, `past_due`),
        ),
        `failed first charge for ${group}`,
      )
      return { params: { group } }
    },
  },
  member: {
    description: `the account is an editor of another new account's group; :group is its id`,
    async setup(ctx) {
      const { payForGroup } = await import(`./sign-up.ts`)
      const owner = await ctx.browser.newContext()
      try {
        const login = await signUp({ ...ctx, request: owner.request }, `owner`)
        const group = await newGroup(owner.request, ctx.appBase, `Team`)
        await payForGroup(owner.request, ctx.appBase, group)
        await ok(
          ctx.request.post(`${ctx.appBase}/api/test/add-member`, {
            data: { login: ctx.email, groupId: group, role: EDITOR },
          }),
          `add ${ctx.email} to ${group}`,
        )
        return { params: { group }, cleanup: [login] }
      } finally {
        await owner.close()
      }
    },
  },
  marks: {
    description: `the account also owns three groups: colour and emoji, colour only, and neither`,
    async setup(ctx) {
      const { pay } = await import(`./sign-up.ts`)
      const styled = { color: `#7e22ce`, emoji: `📚` }
      const first = await newGroup(ctx.request, ctx.appBase, `Book club`, styled)
      // Paid, so the account stays within the Free plan's cap on owned groups.
      await pay(ctx.request, ctx.appBase, first)
      await newGroup(ctx.request, ctx.appBase, `Garden`, { color: `#15803d` })
      await newGroup(ctx.request, ctx.appBase, `Neighbourhood association of the old town quarter`)
      return {}
    },
  },
  referral: {
    description:
      `another new account's group has a pending referral of a third one, for an admin route; :group is its id`,
    async setup(ctx) {
      const owner = await ctx.browser.newContext()
      const friend = await ctx.browser.newContext()
      try {
        const referrer = await signUp({ ...ctx, request: owner.request }, `referrer`)
        const group = await newGroup(owner.request, ctx.appBase, `Club`)
        const response = await owner.request.get(`${ctx.appBase}/api/groups/${group}/billing`)
        const answer = await response.text()
        const code = response.ok() ? JSON.parse(answer).billing.referralCode : null
        if (!code) throw new Error(`referral code of ${group}: ${response.status()} ${answer}`)
        const referred = await signUp({ ...ctx, request: friend.request }, `referred`, code)
        return { params: { group }, cleanup: [referrer, referred] }
      } finally {
        await owner.close()
        await friend.close()
      }
    },
  },
}

/**
 * Signs a new account up on `ctx.request`, which it leaves signed in, and answers its login; with
 * `referral`, through the link of that code.
 */
async function signUp(ctx: WalkStateContext, who: string, referral?: string): Promise<string> {
  const { signUpWithCode } = await import(`./sign-up.ts`)
  const email = `e2e-walk-${who}-${uuidV7().slice(-8)}@example.com`
  await ok(
    signUpWithCode(
      ctx.request,
      `${ctx.appBase}/api/auth/password/sign-up`,
      {
        headers: sameOrigin(ctx.appBase),
        data: { email, password: ctx.password },
      },
      {},
      referral,
    ),
    `sign up ${email}`,
  )
  return email
}

/** Creates a group, on the free plan, as the account signed in on `request`; answers its id. */
async function newGroup(
  request: APIRequestContext,
  appBase: string,
  name: string,
  look: { color?: string; emoji?: string } = {},
) {
  const id = uuidV7()
  const data = { id, name, ...look }
  await ok(
    request.post(`${appBase}/api/groups`, { headers: sameOrigin(appBase), data }),
    `create group ${name}`,
  )
  return id
}

function sameOrigin(appBase: string) {
  return { origin: appBase, "sec-fetch-site": `same-origin` }
}

/** Throws with the answer's status and body unless it is a success. */
async function ok(pending: Promise<APIResponse>, what: string): Promise<void> {
  const response = await pending
  if (!response.ok()) throw new Error(`${what}: ${response.status()} ${await response.text()}`)
}

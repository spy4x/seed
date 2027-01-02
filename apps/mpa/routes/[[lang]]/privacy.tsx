// Seed's own site: see docs/start-a-product.md
// deno-lint-ignore-file ui-text/no-literal
// This page is English at every language's address: a translated policy could say something the
// English does not, so it is not translated. The frame around it is.
import { AUTHOR_URL, LegalPage, REPOSITORY_URL } from "../../site.tsx"
import { define } from "../../utils.ts"

const PRIVACY_SECTIONS = [
  { label: `This website`, href: `#website` },
  { label: `Visitor statistics`, href: `#statistics` },
  { label: `What the demo stores`, href: `#stores` },
  { label: `Cookies and your browser`, href: `#cookies` },
  { label: `What it does not do`, href: `#does-not` },
  { label: `A copy of your data`, href: `#copy` },
  { label: `Deleting your data`, href: `#deleting` },
  { label: `Questions`, href: `#questions` },
] as const

/** The privacy page's title, summary and the date its text last changed. */
export const PRIVACY_HEAD = {
  title: `Privacy: what Seed's demo and site keep`,
  description: `What seedsaas.com and the Seed demo store about you, why, for how long, and ` +
    `how to delete it. No ads, no tracking cookies, no data sold.`,
  updated: `2027-01-01`,
} as const

/**
 * What this website and the live demo store and why, in plain words. A product built on Seed adapts
 * it.
 */
export default define.page(function Privacy({ state }) {
  return (
    <LegalPage
      state={state}
      path="/privacy"
      title="Privacy"
      headTitle={PRIVACY_HEAD.title}
      description={PRIVACY_HEAD.description}
      updated={PRIVACY_HEAD.updated}
      sections={PRIVACY_SECTIONS}
    >
      <p>
        I'm Anton Shubin, and I run this website and the demo of Seed at{" "}
        <a href={state.spaOrigin}>{new URL(state.spaOrigin).host}</a>{" "}
        so you can try it. This page says what each keeps about you and why.
      </p>
      <h2 id="website">This website</h2>
      <p>
        {new URL(state.webAppOrigin).host}{" "}
        sets no cookies. The server keeps request logs, with your IP address, to run and fix the
        site. If you subscribe, it keeps your email address and when you confirmed it.
      </p>
      <p>
        The blog and its RSS feed work the same way and keep nothing more. A post's pictures may
        load from another site, which then sees your IP address, as any site you visit does.
      </p>
      <p>
        The SaaS launch checklist keeps your ticks in your own browser's storage. They are never
        sent to the server, and clearing your browser's site data removes them.
      </p>
      <h2 id="statistics">Visitor statistics</h2>
      {state.analytics
        ? (
          <>
            <p>
              This website counts visits with Umami, which I host myself, so the numbers reach no
              other company. It sets no cookies and stores nothing that names you: no IP address, no
              email address, and nothing that follows you to other sites.
            </p>
            <p>
              For each page it records the address of the page, the site you came from, your
              browser, operating system, device type, screen size and language, your country, region
              and city, worked out from your IP address, and how fast the page loaded. It also
              counts clicks on the main buttons and links, newsletter sign-ups, plans chosen on the
              pricing page and how much of the video was watched.
            </p>
            <p>
              It counts the searches made on this website too: the words searched for and how many
              results they found, with nothing that identifies you.
            </p>
            <p>
              If your browser sends Do Not Track, nothing is counted. Known bots are not counted.
              The page a newsletter link opens is not counted, so the link's code never reaches the
              statistics. Umami runs on this website only, not in the demo; the app's own daily
              search counts are listed below under <a href="#stores">What the demo stores</a>.
            </p>
          </>
        )
        : (
          <p>
            Neither this website nor the demo keeps visitor statistics. The app's own daily search
            counts are listed below under <a href="#stores">What the demo stores</a>.
          </p>
        )}
      <h2 id="stores">What the demo stores</h2>
      <p>
        Anyone can open the demo’s admin panel and see your name, email address, IP address,
        devices, sessions and group names. Uploaded profile pictures and files attached to notes
        stay hidden from the public demo admin. Use made-up details. We delete demo accounts and
        their data every day.
      </p>
      <p>
        The longer time limits below apply when the app runs without the daily reset. The reset
        leaves newsletter subscriptions in place.
      </p>
      <ul>
        <li>
          Your account: the username, the password as a salted hash only (never the password
          itself), the email address and the name if you add them, the profile picture if you upload
          one, and the second-factor secret if you turn it on. A replaced or removed picture is
          deleted from the app's file store, at once or within a day.
        </li>
        <li>
          If you try the app without an account: a guest account, with no address and no password.
          Its sign-ins are recorded like any other account's. To keep one network from making more
          than five an hour, the server counts new guest accounts per network address for an hour. A
          guest account that stays empty is deleted after 7 days, and one unused for a year is
          deleted with everything in it.
        </li>
        <li>
          What you create: groups, who is in them, invitations, notes, their tags and the images and
          PDFs attached to them. Attached files are kept in the app's own file store. A removed file
          is deleted from it, at once or within a day.
        </li>
        <li>
          A record of each sign-in, with the time, your IP address and your browser's user agent,
          and a record of changes with the time, so problems and break-ins can be traced.
        </li>
        <li>
          Each device you are signed in on: a device name taken from your browser's user agent, your
          IP address with its last part hidden, and when it was last used. Your profile lists them
          and lets you sign the others out. Ended sessions (signed out or expired) are deleted 90
          days after their last use.
        </li>
        <li>
          Your display preferences: the theme, the region format, the time zone, the clock and the
          first day of the week you pick on your profile, so every device you sign in on shows dates
          the same way, and which widgets of a group's overview you hid and in what order you put
          them. The time zone and region format of the device you first signed in on are kept too,
          as the ones you signed up with. The operators of the demo see your preferences and that
          first time zone on your account; deleting the account deletes them.
        </li>
        <li>
          What the people in your groups see of you: everyone in a group sees your name, your
          profile picture, your role there and the group's notes. The group's owner and its admins
          also see the address you sign in with and when you were last active.
        </li>
        <li>
          What an operator of the demo can open: to help you, an operator can open a read-only view
          of the app as you see it, your notes included. A view lasts at most 30 minutes, and
          nothing can be changed in it. Your account's audit log records when it starts and ends.
          The demo's public admin account cannot open one.
        </li>
        <li>
          A group's activity log: who did what in the group and when. The group's owner and its
          admins can read it.
        </li>
        <li>
          Your notifications inside the app. One you have read is deleted 90 days later.
        </li>
        <li>
          API tokens, if you create any: the name, the group, what the token may do, when it expires
          and when it was last used. The token itself is kept only as a keyed hash, and an expired
          token is deleted 30 days after it expired.
        </li>
        <li>
          Apps you approve, such as an AI assistant: the app's name and address, the group, what it
          may do, when access ends and when it was last used.
        </li>
        <li>
          Credentials you create for an app: the name you give them, the app's redirect address, the
          Client ID and when you created them. The Client secret is kept only as a hash. They are
          kept until you delete them or your account.
        </li>
        <li>
          Your browser's push address, only if you allow notifications. Turning them off removes it.
        </li>
        <li>
          Your Telegram user ID (a number, not your phone number), only if you link Telegram.
          Unlinking removes it.
        </li>
        <li>
          Your weekly digest setting, only if you turn it on: the weekday, the hour and your time
          zone. It is kept until you turn it off or delete your account.
        </li>
        <li>Your email address, if you subscribe to the newsletter.</li>
        <li>
          Feedback you send from the app: the message, the rating if you give one, and the page you
          sent it from, stored with your account. Ticking "You may quote me on the website" is
          optional. If you do, we also store the name you want shown, if any, and whether your
          profile picture may appear. Nothing you send is shown publicly unless the demo's operator
          approves it. An approved quote can appear on this website's home page with your message,
          the name you chose (if any) and your profile picture, if you allowed it and it is still
          the same picture. Your e-mail address, rating and page are never shown. To have a quote
          withdrawn, ask through the contact in{" "}
          <a href="#questions">Questions</a>. Changing or removing your profile picture removes it
          from the quote.
        </li>
        <li>
          If billing is on and you choose a paid plan, Stripe takes the payment. The demo keeps only
          Stripe's customer and subscription numbers, never your card.
        </li>
        <li>
          Daily counts of searches in the app's search palette: the folded query (lower case,
          without accents, whitespace collapsed, cut to 64 characters), how many sessions searched
          it, how many found no results, and how many picked a result (and at position 1, 2, 3, or 4
          and beyond). Queries shorter than 3 characters, or that look like an e-mail address, a
          phone number, or hold 6 digits in a row, are dropped and not counted. No user ID, group
          ID, IP address or other person identifier is stored in the counts, so a count cannot be
          linked back to the person who searched, and the counts are not part of a data export or
          account deletion. Because the query is free text, it can still hold a word or name someone
          typed. Counts are kept for 90 days (deleted nightly after 90 days when the app runs
          without the daily demo reset; wiped every day in the public demo). They are stored in the
          app's own database, separate from website visitor statistics, and are off when{" "}
          <code>SEARCH_INSIGHTS=false</code>.
        </li>
      </ul>
      <p>
        Mail, such as sign-in and reset codes, invitations, replies to feedback and the newsletter,
        goes out through an email provider. The servers keep request logs to run and fix the
        service. If an error tracker is set up, the app and the server send it a report when they
        crash; the app's report carries the page's address without anything after the <code>?</code>
        {" "}
        and without an invitation's token.
      </p>
      <h2 id="cookies">Cookies and your browser</h2>
      <p>
        The demo sets two cookies when you sign in. Signing out removes them; otherwise they last as
        long as the session: two months, or for a guest account one year, counted again from each
        day you use it.
      </p>
      <ul>
        <li>
          A signed session cookie that scripts cannot read. It keeps you signed in.
        </li>
        <li>
          <code>user_id</code>, which holds your account number and which the app's scripts can
          read, so the app knows who is signed in before it asks the server.
        </li>
      </ul>
      <p>
        The demo has no advertising cookies, no visitor analytics and no tracking. So that the app
        opens without a network, it also keeps in your browser's own storage: who is signed in, a
        copy of your notes and groups, the group you last selected, the position the realtime
        connection reached, so it picks up where it left off, whether you dismissed the offer to
        install the app, and the device's time zone if you chose to keep yours instead. Signing out
        forgets that zone.
      </p>
      <h2 id="does-not">What it does not do</h2>
      <p>
        It does not sell your data and shows no ads. Outside the app, your data goes only to the
        providers named above. Inside it, the people in your groups and the demo's operators see
        what is listed above.
      </p>
      <p>
        The exception is an app you approve. It can read the group you chose, and what it reads goes
        to the company behind it, which handles it under its own terms. Nothing is sent before you
        approve, and only what the app asks for is sent. Revoking access stops new reading; it does
        not delete what that company already has.
      </p>
      <h2 id="copy">A copy of your data</h2>
      <p>
        To get a copy of your data, choose Download my data in your profile. The app prepares a ZIP
        of JSON and CSV files with your profile, settings, sign-in methods, sessions, the groups you
        belong to, the notes and tags you wrote in them, the list of files you attached and the
        feedback you sent, with any reply to it, and tells you by e-mail and in the app when it is
        ready. You can ask for one file a day, and each file is deleted after 7 days. Apart from
        those replies, it holds nothing other people wrote. The owner of a group can also export the
        whole group to a file from the group's page.
      </p>
      <p>
        Do not keep anything important in the demo. It resets every day.
      </p>
      <h2 id="deleting">Deleting your data</h2>
      <p>
        You can delete your account from your profile in the app. It asks for your password, and for
        your authenticator code if 2FA is on. The account is hidden at once and deleted for good 7
        days later; signing in during those 7 days brings it back. A group you own that other people
        still use, or a paid plan that is not cancelled, stops the deletion until you hand the group
        over or cancel the plan.
      </p>
      <p>
        If a group you own is still in the bin when your account is deleted for good, ownership
        passes to the group’s longest-standing admin with an active account. The new owner can
        restore the group within 30 days of the group’s deletion. If no admin has an active account,
        the group is deleted with your account.
      </p>
      <p>
        Deleting your account removes the other groups you own with their notes and attached files,
        your sessions, your profile and settings, your feedback with its replies, and your push
        addresses. What you wrote in a group someone else owns stays there, shown as written by
        "Deleted user". It also removes your quote from the home page at once. Restoring the account
        within the 7 days brings the quote back. To leave the newsletter, use the unsubscribe link
        in any of its mails.
      </p>
      <h2 id="questions">Questions</h2>
      <p>
        Ask through <a href={AUTHOR_URL}>antonshubin.com</a> or{" "}
        <a href={`${REPOSITORY_URL}/issues`}>an issue on GitHub</a>.
      </p>
    </LegalPage>
  )
})

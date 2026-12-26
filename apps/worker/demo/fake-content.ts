import type { Theme, ThemeNote } from "./fake-themes.ts"

export { type Theme, type ThemeNote, THEMES } from "./fake-themes.ts"

/**
 * The words and names the demo's fake data is built from (docs/demo.md): people's names by
 * culture, the browsers people sign in with, the newsletter's sent issues, small group themes and
 * personal notes (the larger group themes live in `fake-themes.ts`). Data only; `fake-data.ts`
 * picks from it.
 */

/** First and last names that belong together, one pool per Western culture. */
export const NAME_POOLS: readonly { first: readonly string[]; last: readonly string[] }[] = [
  {
    first: [`James`, `Olivia`, `William`, `Emma`, `Benjamin`, `Charlotte`, `Henry`, `Amelia`],
    last: [`Smith`, `Johnson`, `Taylor`, `Walker`, `Wright`, `Carter`, `Hughes`, `Bennett`],
  },
  {
    first: [`Siobhan`, `Liam`, `Aoife`, `Conor`, `Niamh`, `Cian`, `Ciara`, `Seán`],
    last: [`Murphy`, `Walsh`, `O'Brien`, `Byrne`, `Kelly`, `Ryan`, `Doyle`, `Gallagher`],
  },
  {
    first: [`Élodie`, `Julien`, `Camille`, `Hugo`, `Léa`, `Mathis`, `Chloé`, `Antoine`],
    last: [`Dubois`, `Moreau`, `Laurent`, `Lefèvre`, `Girard`, `Bonnet`, `Fontaine`, `Rousseau`],
  },
  {
    first: [`Lukas`, `Hannah`, `Felix`, `Lena`, `Jonas`, `Mia`, `Paul`, `Clara`],
    last: [`Müller`, `Schmidt`, `Becker`, `Wagner`, `Hoffmann`, `Schulz`, `Fischer`, `Weber`],
  },
  {
    first: [`Daan`, `Sanne`, `Bram`, `Fleur`, `Joris`, `Lotte`, `Thijs`, `Femke`],
    last: [`de Vries`, `Jansen`, `Visser`, `Bakker`, `Smit`, `Meijer`, `de Boer`, `Mulder`],
  },
  {
    first: [`Astrid`, `Lars`, `Ingrid`, `Erik`, `Sigrid`, `Nils`, `Freya`, `Magnus`],
    last: [`Lindqvist`, `Andersen`, `Johansson`, `Berg`, `Nilsen`, `Holm`, `Larsen`, `Eriksson`],
  },
  {
    first: [`Giulia`, `Marco`, `Chiara`, `Luca`, `Francesca`, `Matteo`, `Alessia`, `Lorenzo`],
    last: [`Rossi`, `Ricci`, `Esposito`, `Romano`, `Conti`, `Bruno`, `Gallo`, `Marino`],
  },
  {
    first: [`Mateo`, `Valentina`, `Diego`, `Lucía`, `Santiago`, `Carmen`, `Pablo`, `Elena`],
    last: [`García`, `Hernández`, `López`, `Martínez`, `Ramírez`, `Torres`, `Navarro`, `Ruiz`],
  },
  {
    first: [`João`, `Ana`, `Lucas`, `Beatriz`, `Rafael`, `Inês`, `Tiago`, `Marta`],
    last: [`Silva`, `Santos`, `Oliveira`, `Costa`, `Pereira`, `Almeida`, `Ferreira`, `Carvalho`],
  },
]

/**
 * The person the admin panel's video follows (`docs/screenshots/admin-video.ts`): always there.
 * No pool has the surname, so the video's search for it finds her and her {@link VIDEO_NAMESAKES}.
 */
export const VIDEO_PERSON = { firstName: `Claire`, lastName: `Hartley` } as const

/** The first names of the two other people who share {@link VIDEO_PERSON}'s surname. */
export const VIDEO_NAMESAKES = [`Daniel`, `Rose`] as const

/** A browser people sign in with: its user agent, from which the API names the device. */
export const DEVICES: readonly string[] = [
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0`,
  `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1`,
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36`,
  `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36`,
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0`,
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`,
  `Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0`,
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36`,
  `Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1`,
  `Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36`,
]

/** The video person's two browsers: Firefox on Windows and Safari on an iPhone. */
export const VIDEO_PERSON_DEVICES = [0, 1] as const

/** The newsletter's sent issues, newest first: the issue's id, its subject, days since it went. */
export const SENT_ISSUES: readonly { issue: string; subject: string; daysAgo: number }[] = [
  { issue: `search-first-time`, subject: `Search that finds it the first time`, daysAgo: 5 },
  {
    issue: `hand-a-group-over`,
    subject: `Hand a group over without losing a thing`,
    daysAgo: 34,
  },
  { issue: `tags-and-colours`, subject: `Tags, colours and a calmer list`, daysAgo: 63 },
]

/** What people rename their first group, "Personal", to. */
export const FIRST_GROUP_NAMES = [
  `Ideas`,
  `Work`,
  `Reading list`,
  `Side project`,
  `Recipes`,
  `Thesis`,
  `Freelance`,
  `Journal`,
  `Inbox`,
  `Learning Spanish`,
  `Garden`,
  `Gift ideas`,
] as const

/** Small groups a few recent sign-ups start together: two to four people, a couple of notes. */
export const SMALL_THEMES: readonly Theme[] = [
  {
    name: `Flat 4B`,
    members: [1, 2],
    tags: [{ name: `bills`, color: `#c2410c` }],
    notes: [
      {
        title: `Cleaning rota`,
        body: `Kitchen: Mon/Thu. Bathroom: Sat. Swap in the chat if needed.`,
      },
      {
        title: `Internet contract`,
        body: `Ends in March. The fibre offer downstairs is €5 cheaper.`,
      },
    ],
  },
  {
    name: `Climbing crew`,
    members: [2, 3],
    tags: [{ name: `trip`, color: `#15803d` }],
    notes: [
      { title: `Gym times`, body: `Tuesday 7 pm works for everyone but Sam. Friday as a backup.` },
      { title: `Gear to borrow`, body: `Two harnesses spare, no size 42 shoes. Chalk is shared.` },
      { title: `Outdoor day`, body: `Weather looks dry on the 2nd. Meet at the car park at 9.` },
    ],
  },
  {
    name: `Thesis group`,
    members: [2, 3],
    tags: [{ name: `deadline`, color: `#b91c1c` }, { name: `reading`, color: `#1d4ed8` }],
    notes: [
      {
        title: `Draft deadlines`,
        body: `Chapter 2 to the supervisor by the 15th, feedback round after.`,
      },
      {
        title: `Shared sources`,
        body: `The survey paper from 2023 cites all three datasets we use.`,
      },
    ],
  },
  {
    name: `Side project`,
    members: [1, 2],
    tags: [{ name: `idea`, color: `#7e22ce` }],
    notes: [
      {
        title: `Name ideas`,
        body: `Shortlist: Tidy, Ledgerly, Plainbook. Check the domains first.`,
      },
      { title: `First week`, body: `Landing page, a waitlist form and ten people to talk to.` },
    ],
  },
  {
    name: `Wedding guests`,
    members: [1, 2],
    tags: [{ name: `rsvp`, color: `#b91c1c` }],
    notes: [
      {
        title: `Who still has to answer`,
        body: `Aunt Rosa, the Lindqvists and two from the office.`,
      },
      { title: `Seating`, body: `Keep the cousins away from the speakers this time.` },
    ],
  },
  {
    name: `Study group`,
    members: [2, 3],
    tags: [{ name: `exam`, color: `#b91c1c` }],
    notes: [
      {
        title: `Topics we split`,
        body: `Graphs to me, dynamic programming to Lea, the rest together.`,
      },
      { title: `Mock exam`, body: `Saturday 10:00 in the library, room 3. Timed, no phones.` },
      { title: `Formulas`, body: `Write them out by hand once; it sticks better than reading.` },
    ],
  },
  {
    name: `Band practice`,
    members: [2, 3],
    tags: [{ name: `setlist`, color: `#c2410c` }],
    notes: [
      { title: `Setlist for the 14th`, body: `Open fast, the slow one third, the cover last.` },
      { title: `Rehearsal room`, body: `Booked Wednesdays 8–10 pm until the end of the month.` },
    ],
  },
  {
    name: `Volunteers`,
    members: [2, 3],
    tags: [{ name: `shift`, color: `#1d4ed8` }],
    notes: [
      { title: `Food bank shifts`, body: `Saturday mornings need two more people from next week.` },
      { title: `Van keys`, body: `With the front desk. Sign the sheet when you take them.` },
    ],
  },
  {
    name: `Supper club`,
    members: [2, 3],
    tags: [{ name: `menu`, color: `#c2410c` }],
    notes: [
      { title: `Next host`, body: `Pieter, then Ingrid. Theme for March: one pot only.` },
      {
        title: `Allergies`,
        body: `No nuts for Emma, no pork for Marco. Everything else is fair game.`,
      },
    ],
  },
  {
    name: `Garden plot 12`,
    members: [1, 2],
    tags: [{ name: `sowing`, color: `#15803d` }],
    notes: [
      { title: `What we planted`, body: `Garlic in the back row, broad beans along the fence.` },
      { title: `Watering`, body: `Every other evening in a dry week. The tap is by the shed.` },
    ],
  },
  {
    name: `Board games night`,
    members: [2, 3],
    tags: [{ name: `to-buy`, color: `#7e22ce` }],
    notes: [
      { title: `Games we own`, body: `Catan, Azul, Codenames, and the long one nobody finishes.` },
      { title: `Next host`, body: `Second Friday at Liam's. Snacks rotate, the host makes tea.` },
    ],
  },
  {
    name: `Kids' school`,
    members: [1, 2],
    tags: [{ name: `forms`, color: `#c2410c` }],
    notes: [
      {
        title: `Forms to sign`,
        body: `Museum trip permission by Thursday, photo consent by Monday.`,
      },
      { title: `Pick-up rota`, body: `Mon/Wed me, Tue/Thu you, Fridays whoever finishes first.` },
    ],
  },
  {
    name: `Hiking Patagonia`,
    members: [2, 3],
    tags: [{ name: `booking`, color: `#1d4ed8` }],
    notes: [
      { title: `Refugios`, body: `Two nights booked, one waitlisted. Pay the rest by the 1st.` },
      {
        title: `Kit list`,
        body: `Rain shell, gaiters, two warm layers, a spare headlamp battery.`,
      },
      { title: `Flights`, body: `Cheapest via Santiago on a Tuesday. Hold off a week.` },
    ],
  },
  {
    name: `Freelance clients`,
    members: [1, 2],
    tags: [{ name: `invoice`, color: `#15803d` }],
    notes: [
      { title: `Invoices due`, body: `Two sent, one overdue by a week. Send a friendly reminder.` },
      { title: `Rates`, body: `Day rate up 10% from January; tell existing clients in December.` },
    ],
  },
  {
    name: `Language exchange`,
    members: [2, 3],
    tags: [{ name: `topic`, color: `#7e22ce` }],
    notes: [
      { title: `This week's topic`, body: `Food from home. Half in English, half in Portuguese.` },
      { title: `Where we meet`, body: `The café by the station, Thursday 6:30 pm, upstairs.` },
    ],
  },
  {
    name: `Home studio`,
    members: [1, 2],
    tags: [{ name: `gear`, color: `#4b5563` }],
    notes: [
      {
        title: `Acoustic panels`,
        body: `Six for the back wall, two for the corners. Measure first.`,
      },
      { title: `Mic choice`, body: `The dynamic one: the room is too live for a condenser.` },
    ],
  },
]

/** The cities of the retention groups' names, such as "Lisbon climbing crew". */
export const COHORT_CITIES = [
  `Lisbon`,
  `Porto`,
  `Berlin`,
  `Leeds`,
  `Ghent`,
  `Oslo`,
  `Lyon`,
  `Bristol`,
  `Kraków`,
  `Valencia`,
  `Denver`,
  `Austin`,
] as const

/** The notes a retention group writes week after week. */
export const COHORT_WEEKLY_NOTES: readonly ThemeNote[] = [
  { title: `What we agreed on`, body: `Same day next week. Reply here if you cannot make it.` },
  { title: `Plan for next week`, body: `Keep it short: two things to finish, one to try.` },
  { title: `Who brings what`, body: `Add your name next to one item so nothing is doubled.` },
  { title: `Open questions`, body: `Write them down here and we go through them together.` },
  { title: `Quick recap`, body: `Good turnout. The second half ran long, so start earlier.` },
  {
    title: `Costs so far`,
    body: `Small amounts, split evenly. Settle up at the end of the month.`,
  },
  { title: `New time`, body: `Moving half an hour later works for most of us.` },
  { title: `Links to keep`, body: `Put the useful ones here so nobody has to search the chat.` },
  { title: `To do`, body: `Confirm the booking and send the reminder two days before.` },
  { title: `Ideas for later`, body: `Nothing urgent. Add to the list and we pick one next month.` },
  { title: `Running late`, body: `Start without me and I will catch up from the notes.` },
  { title: `Thanks all`, body: `That went well. Same setup again unless someone objects.` },
]

/** Notes people keep in their own first group, picked a few at a time. */
export const PERSONAL_NOTES: readonly ThemeNote[] = [
  { title: `Groceries`, body: `Oat milk, lemons, rice, coffee beans, dish soap.` },
  { title: `Books to read`, body: `"Piranesi", "The Dispossessed", "Educated".` },
  { title: `Gift ideas`, body: `Mum: a good scarf. Leo: the Lego set he keeps looking at.` },
  { title: `Passwords to change`, body: `Old email, the bank app, the router. Use the manager.` },
  { title: `Running plan`, body: `3 runs a week: one long, one easy, one with hills.` },
  {
    title: `Recipe: dal`,
    body: `Red lentils, onion, garlic, ginger, cumin, a tin of tomatoes. 25 minutes.`,
  },
  { title: `Call the dentist`, body: `Ask about the cleaning and the cracked filling, top left.` },
  { title: `Holiday packing`, body: `Charger, adapter, swim things, the good sunglasses.` },
  { title: `Podcast list`, body: `The one about city planning, and the cooking one Ana liked.` },
  {
    title: `Ideas for the weekend`,
    body: `Flea market Saturday morning, the new exhibition on Sunday.`,
  },
  { title: `Car service`, body: `Due in 1,000 km. Ask them to look at the left rear tyre.` },
  { title: `Meeting notes`, body: `Agreed: ship the draft Friday, review on Monday.` },
  { title: `Words to look up`, body: `Sonder, hygge, saudade, mamihlapinatapai.` },
  { title: `Budget for the month`, body: `Rent first, then savings, then everything else.` },
  { title: `Plants`, body: `Water the fern twice a week. The cactus is fine on its own.` },
  { title: `Films to watch`, body: `"Perfect Days", "Past Lives", the new Miyazaki.` },
  { title: `Learning Spanish`, body: `Ten minutes a day. This week: the past tense, again.` },
  { title: `Things to fix at home`, body: `Dripping tap, the wobbly chair, the hallway light.` },
  { title: `Birthday list`, body: `Freya on the 3rd, Matteo on the 19th, Dad on the 28th.` },
  { title: `Work ideas`, body: `A checklist for new hires; a shorter weekly report.` },
  { title: `Bike route`, body: `Along the canal to the bridge, back through the park: 18 km.` },
  { title: `Reading notes`, body: `Chapter 4: habits stick when they are easy and obvious.` },
  { title: `Moving checklist`, body: `Change the address with the bank, the doctor and the post.` },
  {
    title: `Questions for the landlord`,
    body: `Heating schedule, bike storage, when the deposit comes back.`,
  },
]

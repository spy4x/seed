/// <reference lib="deno.ns" />
import { importCatalog, NAMESPACES } from "./stamp.ts"

const app = {
  auth: `AppSignInScreen ApprovalPage AuthScreen CodeStep ConfirmSignUpScreen EmailScreen
    Honeypot OAuthNotice PasswordResetScreen ProviderProof SignInCodeScreen SignInMethods
    SignInReview SignUpCodeScreen SignedInDevices`,
  account: `AccountDelete DigestUnsubscribe NotificationsScreen Preferences ProfileAccount
    ProfileExport ProfileNotifications ProfilePicture ProfileScreen ProfileSecurity ProfileTelegram
    ProfileView ProfileWeeklyDigest TelegramBot TelegramNotification`,
  developer: `ApiDocsLink ApiTokenNewScreen ApiTokenNewView ApiTokens AppCredentials AppNewScreen
    AppNewView`,
  groups: `FirstGroup GroupActivity GroupEditor GroupInvitations GroupMembers GroupMoveAll
    GroupPicker GroupSpreadsheets GroupTransfer Groups InvitationNew NoGroup`,
  import: `GroupImport Import ImportNotes WaitingImport`,
  guests: `GuestProfile GuestScreens`,
  billing: `FoundingPrice GroupBillingPanel GroupBillingView GroupPurchases OwnedPlan PlanOffer
    PlanRefusalNotice PurchaseList ReferralLink SeatPriceConfirm`,
  notes: `AttachmentMessages EditorSave MoveNote NewNote NoteAttachments NoteEditor NoteEditorView
    NoteMessages NotePeople NoteSpreadsheet NoteSync NoteToasts NoteWidgets Notes NotesFilter
    NotesView TagEditor TagEditorView TagMessages TagParts TagSync TagToasts Tags WelcomeNote`,
  shell:
    `AppShell Benchmark BlogComment Feedback Frame HomeView NotFound OfflineStatus OnboardingCard
    OverviewScreen OverviewView Search Shortcuts SupportView UndoToast`,
}
const admin = {
  blog:
    `AdminBlog AdminBlogComments AdminBlogDialogs AdminBlogEditor AdminBlogHistory AdminBlogImage`,
  "blog-sharing": `AdminBlogChannels AdminBlogSharing AdminBlogUploadTokens AdminBlogVideo`,
  catalog: `AdminCatalog AdminCatalogCategories AdminCatalogCategory AdminCatalogItem
    AdminCatalogSource AdminCatalogSources`,
  billing:
    `AdminBilling AdminBillingCustomer AdminNeverPaid AdminPurchases AdminReferrals PurchaseList`,
  people: `AdminDataExports AdminPersonDigest AdminPersonTab AdminPersonTabs AdminUser AdminUsers`,
  groups: `AdminGroup AdminGroupGift AdminGroupOverview AdminGroups AdminImports`,
  audit: `AdminAudit AdminAuditEvent`,
  access: `AdminApiTokens AdminAppCredentials AdminOperatorTokens`,
  newsletter: `AdminContactLinks AdminFeedback AdminNewsletter`,
  system: `AdminJobs AdminStats AdminSystem`,
  shell: `AdminApp AdminDashboard AdminFrame AdminNav AdminNotFound AdminPreferences AdminSearch
    AdminShortcuts`,
}
const site = {
  home: `Architecture CtaBand Home HomeStatus Testimonials HomeFaq HomeHero HomeFeatures
    HomeServer HomeQuickStart HomeWho BuiltOnSeed BuiltWith TwoPaths FeatureTierSettled
    FeatureTierReady FeatureTierRuntime FeatureTierOperations Loops Hire FeatureVisuals TryEntry`,
  features: `FeatureSignIn FeatureTeams FeatureOverview FeatureBilling FeaturePrivacy
    FeatureExport FeatureLanguages FeatureRealtime FeatureFast FeatureOffline FeatureShortcuts
    FeaturePush FeatureWorker FeatureCatalog FeatureYourFeature FeatureAdmin FeatureDeploy
    FeatureWebsite FeatureQuality FeaturesFaq Features FeaturesHero FeatureSection`,
  "feature-pages": `FeaturePage FeaturePageMissing FeaturePageSignIn FeaturePageGroups
    FeaturePageBilling FeaturePageRealtime FeaturePageOffline FeaturePageShortcuts
    FeaturePageDeploy`,
  compare: `Compare CompareRow CompareAlt CompareFaq ComparePage`,
  launch: `LaunchChecklist LaunchChecklistSource LaunchChecklistSection LaunchChecklistItem`,
  "admin-tour": `AdminTour AdminVideo`,
  pricing: `Founding Pricing PricingFaq PricingHero PricingWays DemoPlans DemoPlan Catalog
    CatalogItem`,
  blog: `Blog PostFigure Outbox`,
  newsletter: `FooterNewsletter NewsletterForm SubscribeFailure SubscribeForm SubscriptionConfirm
    Unsubscribe NewsletterPage NewsletterOff`,
  pages: `LegalPage ErrorPage ForFounders SearchPage GetApp OnThisPage`,
  shell: `SiteNav SiteFrame SiteFooter SiteIndex SiteSearchCommand`,
}
const groups: Partial<Record<(typeof NAMESPACES)[number], Record<string, string>>> = {
  app,
  admin,
  site,
}

const header = `import type { Catalog } from "@spy4x/platform/universal/i18n"\n`
const moduleStart = `${header}\nexport default {`
const end = `} satisfies Catalog\n`

/** Split trusted, formatted catalog modules and stamps in memory before replacing any files. */
export async function splitCatalogs(
  files: Record<string, string>,
  namespace: (typeof NAMESPACES)[number],
): Promise<Record<string, string>> {
  const features = new Map<string, string>()
  for (const [feature, names] of Object.entries(groups[namespace] ?? app)) {
    for (const name of names.split(/\s+/)) features.set(name, feature)
  }
  const folders = new Set<string>()
  const parts = new Map<string, string>()
  for (const [file, text] of Object.entries(files)) {
    if (!/^[\w-]+\.(ts|lock)$/.test(file)) throw new Error(`Expected flat catalogs, got ${file}.`)
    const seen = new Set<string>()
    const add = (key: string, entry: string) => {
      if (seen.has(key)) throw new Error(`Duplicate key ${key} in ${file}.`)
      seen.add(key)
      const folder = features.get(key.split(`.`)[0]!) ?? `product`
      folders.add(folder)
      const path = `${folder}/${file}`
      parts.set(path, (parts.get(path) ?? ``) + entry)
    }
    if (file.endsWith(`.lock`)) {
      for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
        const key = line.match(/^([^\s]+)\t[\da-f]{16}\n?$/)?.[1]
        if (!key) throw new Error(`Invalid lock line in ${file}.`)
        add(key, line)
      }
      continue
    }
    const catalog = await importCatalog(
      `data:application/typescript,${encodeURIComponent(text)}`,
      file,
    )
    if (!text.startsWith(moduleStart) || !text.endsWith(end)) {
      throw new Error(`Expected a flat catalog in ${file}. Run deno fmt first.`)
    }
    const body = text.slice(moduleStart.length, -end.length).replace(/^\n/, ``)
    let comment = ``
    for (const entry of body.split(/(?=^ {2}(?:"|\/\/|\/\*))/m)) {
      if (entry.startsWith(`  //`) || entry.startsWith(`  /*`) || !entry.trim()) {
        comment += entry
        continue
      }
      const key = entry.match(/^ {2}"([^"]+)":/)?.[1]
      if (!key || !Object.hasOwn(catalog, key)) throw new Error(`Invalid entry in ${file}.`)
      add(key, comment + entry)
      comment = ``
    }
    if (comment || seen.size !== Object.keys(catalog).length) {
      throw new Error(`Cannot split ${file} without losing entries or comments.`)
    }
  }
  if (!files[`en.ts`] || !folders.size) throw new Error(`Expected English and messages.`)
  const output: Record<string, string> = {}
  const names = [...folders].sort()
  for (const file of Object.keys(files)) {
    const imports = []
    const spreads = []
    for (const folder of names) {
      const path = `${folder}/${file}`
      const part = parts.get(path) ?? ``
      if (file.endsWith(`.lock`)) {
        output[path] = part
        continue
      }
      output[path] = moduleStart + (part ? `\n${part}` : ``) + end
      const binding = folder.replace(/-(\w)/g, (_, letter) => letter.toUpperCase()) + `Texts`
      imports.push(`import ${binding} from "./${path}"`)
      spreads.push(`  ...${binding},`)
    }
    if (imports.length) {
      output[file] = `${header}${imports.join(`\n`)}\n\nexport default {\n${
        spreads.join(`\n`)
      }\n${end}`
    }
  }
  return output
}

if (import.meta.main) {
  const namespace = NAMESPACES.find((name) => name === Deno.args[0])
  if (!namespace || Deno.args.length !== 1) {
    throw new Error(`Usage: deno task i18n:split <namespace>`)
  }
  const dir = `i18n/${namespace}`
  const files: Record<string, string> = {}
  for await (const entry of Deno.readDir(dir)) {
    if (!entry.isFile) throw new Error(`Expected flat catalogs in ${dir}.`)
    files[entry.name] = await Deno.readTextFile(`${dir}/${entry.name}`)
  }
  const output = await splitCatalogs(files, namespace)
  const stage = await Deno.makeTempDir({ dir: `i18n` })
  try {
    for (const [path, text] of Object.entries(output)) {
      if (path.includes(`/`)) {
        await Deno.mkdir(`${stage}/${path.split(`/`)[0]}`, { recursive: true })
      }
      await Deno.writeTextFile(`${stage}/${path}`, text)
    }
    for (const file of Object.keys(files)) {
      if (!file.endsWith(`.ts`)) continue
      const before = await importCatalog(`./${namespace}/${file}`, file)
      const after = await importCatalog(`../${stage}/${file}`, file)
      if (
        Object.keys(before).length !== Object.keys(after).length ||
        Object.keys(before).some((key) =>
          JSON.stringify(before[key]) !== JSON.stringify(after[key])
        )
      ) {
        throw new Error(`Split changed ${file}.`)
      }
    }
    await Deno.rename(dir, `${stage}.original`)
    try {
      await Deno.rename(stage, dir)
    } catch (error) {
      await Deno.rename(`${stage}.original`, dir)
      throw error
    }
    await Deno.remove(`${stage}.original`, { recursive: true })
  } finally {
    await Deno.remove(stage, { recursive: true }).catch((error) => {
      if (!(error instanceof Deno.errors.NotFound)) throw error
    })
  }
}

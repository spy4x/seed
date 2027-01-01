import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { BLOG_INTRO_MAX_LENGTH } from "@domain/blog"
import {
  loadsBlogPostFiles,
  parseSeedPost,
  readSeedPosts,
  SEED_COVERS_DIR,
  SEED_DESCRIPTION_MAX,
  SEED_TLDR_MAX,
  SEED_TLDR_MIN,
  type SeedPost,
  SeedPostError,
} from "./seed-posts.ts"

/**
 * A valid post file named `<slug>.md`, with `extra` front matter lines and no `omit` keys. A
 * translation (an `extra` line `translationOf:`) gets no cover, as it shares its original's.
 */
function file(slug = `hello`, extra: string[] = [], omit: string[] = []): [string, string] {
  const translation = extra.some((line) => line.startsWith(`translationOf:`))
  const lines = [
    `slug: ${slug}`,
    `language: en`,
    `title: Hello`,
    `description: A short description.`,
    `tldr:`,
    `  - One.`,
    `  - Two.`,
    `intro: The sentences that open the newsletter.`,
    ...(translation ? [] : [`cover: covers/${slug}.svg`]),
    `coverAlt: A seedling in a pot.`,
    `author: Anton Shubin`,
    `publishAt: 2026-11-01T09:00:00Z`,
  ].filter((line) => !omit.includes(line.split(`:`)[0].trim()))
    .filter((line) => !(omit.includes(`tldr`) && line.startsWith(`  - `)))
    .concat(extra)
  return [`${slug}.md`, `---\n${lines.join(`\n`)}\n---\n\nThe body.\n`]
}

/** A folder holding `files`, as the loader reads one. */
function folder(files: [string, string][]) {
  const byName = new Map(files)
  return {
    readDir: () =>
      Promise.resolve(
        [...byName.keys()].map((name) => ({ name, isFile: true, isDirectory: false })),
      ),
    readText: (path: string) => Promise.resolve(byName.get(path.split(`/`).pop()!) ?? null),
  }
}

/**
 * Phrases that open a paragraph about the post itself ("This post is for…"), in every language
 * the posts use. A post opens with its point instead: `owner-voice`, "Every text".
 */
const SELF_DESCRIPTIONS = Object.values({
  en: [
    `This post is`,
    `In this post`,
    `I'll show`,
    `What is it about?`,
    `Who is it for?`,
    `It is for`,
  ],
  ru: [`Этот текст для`, `Статья для`, `Пост для`, `В этом посте`],
  es: [`Este artículo es para`, `Esto es para`, `Este post sirve`, `Es para`],
  de: [
    `Dieser Beitrag ist für`,
    `Dieser Artikel ist für`,
    `Dieser Text ist für`,
    `Der Beitrag richtet sich`,
    `Sie richtet sich an`,
  ],
  "pt-BR": [`Este texto é para`, `Este post é para`, `É para quem`],
  ar: [`هذا المقال ل`, `المقال للمطوّرين`],
  fr: [`Cet article s'adresse`, `Ce billet s'adresse`, `Elle s'adresse`],
  ja: [`この記事は`, `この記事の読者は`, `この記事では`, `対象は`],
  "zh-CN": [`这篇文章写给`],
}).flat()

/**
 * Each paragraph of the post's intro and opening (its body before the first `## ` heading) that
 * starts with a phrase about the post itself, as `<file>: <paragraph>`.
 */
function selfDescriptions(post: SeedPost): string[] {
  const opening = post.fields.bodyMd.split(/^## /m)[0]
  return [post.fields.intro ?? ``, ...opening.split(/\n\s*\n/)]
    .map((paragraph) => paragraph.trim().replaceAll(`’`, `'`))
    .filter((paragraph) => SELF_DESCRIPTIONS.some((phrase) => paragraph.startsWith(phrase)))
    .map((paragraph) => `${post.file}: ${paragraph}`)
}

/** A post whose body is `body`, and whose intro is `intro` when given. */
function postWith(body: string, intro?: string): SeedPost {
  const [name, text] = intro ? file(`hello`, [`intro: ${intro}`], [`intro`]) : file()
  return parseSeedPost(name, text.replace(`The body.\n`, body))
}

describe(`Seed's post files`, () => {
  it(`load with BLOG_POST_FILES or DEMO_MODE set to exactly "true", and otherwise not`, () => {
    expect(loadsBlogPostFiles({ BLOG_POST_FILES: `true`, DEMO_MODE: `` })).toBe(true)
    expect(loadsBlogPostFiles({ BLOG_POST_FILES: ``, DEMO_MODE: `true` })).toBe(true)
    for (const off of [undefined, ``, `false`, `1`, `TRUE`, `yes`]) {
      expect(loadsBlogPostFiles({ BLOG_POST_FILES: off, DEMO_MODE: off }), String(off)).toBe(false)
    }
  })

  it(`every post file in seed-posts/ is valid`, async () => {
    // Throws, naming the file, on the first one that is not; a product that deleted them has none.
    await expect(readSeedPosts(denoFileSystem)).resolves.toBeInstanceOf(Array)
  })

  it(`reads the front matter into the blog's fields, with newsletter off by default`, () => {
    const post = parseSeedPost(...file())

    expect(post).toMatchObject({
      fields: {
        slug: `hello`,
        language: `en`,
        title: `Hello`,
        tldr: [`One.`, `Two.`],
        intro: `The sentences that open the newsletter.`,
        coverAlt: `A seedling in a pot.`,
        coverUrl: null,
        relatedFeature: null,
      },
      coverFile: `hello.svg`,
      author: `Anton Shubin`,
      publishAt: new Date(`2026-11-01T09:00:00Z`),
      newsletter: false,
      translationOf: null,
    })
    expect(post.fields.bodyMd).toBe(`The body.\n`)
  })

  it(`reads an author link, and none when the file has no authorUrl`, () => {
    const linked = parseSeedPost(...file(`hello`, [`authorUrl: https://example.com/about`]))
    expect(linked.fields.authorUrl).toBe(`https://example.com/about`)
    expect(parseSeedPost(...file()).fields.authorUrl).toBeNull()
  })

  it(`fails on an author link that is not https, naming the file`, () => {
    expect(() => parseSeedPost(...file(`hello`, [`authorUrl: http://example.com/about`])))
      .toThrow(`hello.md: authorUrl: Enter a full https:// link`)
  })

  it(`links every post by Anton Shubin to his About page`, async () => {
    const posts = (await readSeedPosts(denoFileSystem))
      .filter((post) => post.author === `Anton Shubin`)
    expect(posts.length).toBeGreaterThan(0)
    expect(posts.filter((post) => post.fields.authorUrl !== `https://antonshubin.com/about`))
      .toEqual([])
  })

  it(`reads a quoted date as well as an unquoted one`, () => {
    const post = parseSeedPost(
      ...file(`hello`, [`publishAt: "2026-12-01T09:00:00Z"`], [`publishAt`]),
    )

    expect(post.publishAt).toEqual(new Date(`2026-12-01T09:00:00Z`))
  })

  it(`fails on a file without front matter`, () => {
    expect(() => parseSeedPost(`hello.md`, `# Hello\n`)).toThrow(SeedPostError)
  })

  it(`fails on a missing required field, naming the file`, () => {
    expect(() => parseSeedPost(...file(`hello`, [], [`author`]))).toThrow(`hello.md: author`)
  })

  it(`fails on an unknown field, such as a misspelt one`, () => {
    expect(() => parseSeedPost(...file(`hello`, [`newsleter: true`]))).toThrow(`newsleter`)
  })

  it(`fails on a language the apps do not ship`, () => {
    expect(() => parseSeedPost(...file(`hello`, [`language: it`], [`language`]))).toThrow(
      SeedPostError,
    )
  })

  it(`fails on a field past the blog's own limit`, () => {
    const intro = [`intro: ${`a`.repeat(BLOG_INTRO_MAX_LENGTH + 1)}`]

    expect(() => parseSeedPost(...file(`hello`, intro, [`intro`]))).toThrow(
      `hello.md: intro: Keep the intro to`,
    )
  })

  it(`refuses a description over 155 characters, which search results cut off (#2374)`, () => {
    const described = (description: string) =>
      file(`hello`, [`description: "${description}"`], [`description`])

    expect(SEED_DESCRIPTION_MAX).toBe(155)
    expect(() => parseSeedPost(...described(`a`.repeat(156)))).toThrow(
      `hello.md: description: up to 155 characters, not 156`,
    )
    // Spaces around it do not count, and a character outside the basic plane counts once.
    for (const fits of [`a`.repeat(155), `🌱`.repeat(155)]) {
      expect(parseSeedPost(...described(`  ${fits}  `)).fields.description).toBe(fits)
    }
  })

  it(`requires ${SEED_TLDR_MIN} to ${SEED_TLDR_MAX} "In short" points (#733)`, () => {
    const points = (n: number) => [
      `tldr:`,
      ...Array.from({ length: n }, (_, i) => `  - Point ${i}.`),
    ]
    for (const n of [SEED_TLDR_MIN - 1, SEED_TLDR_MAX + 1]) {
      expect(() => parseSeedPost(...file(`hello`, points(n), [`tldr`]))).toThrow(
        `hello.md: tldr: ${SEED_TLDR_MIN} to ${SEED_TLDR_MAX} points`,
      )
    }
    for (const n of [SEED_TLDR_MIN, SEED_TLDR_MAX]) {
      expect(parseSeedPost(...file(`hello`, points(n), [`tldr`])).fields.tldr).toHaveLength(n)
    }
  })

  it(`requires an intro and a cover description (#733)`, () => {
    expect(() => parseSeedPost(...file(`hello`, [], [`intro`]))).toThrow(`hello.md: intro`)
    expect(() => parseSeedPost(...file(`hello`, [`intro: " "`], [`intro`]))).toThrow(
      `hello.md: intro: two or three sentences`,
    )
    expect(() => parseSeedPost(...file(`hello`, [], [`coverAlt`]))).toThrow(`hello.md: coverAlt`)
    expect(() => parseSeedPost(...file(`hello`, [`coverAlt: " "`], [`coverAlt`]))).toThrow(
      `hello.md: coverAlt: what the cover shows`,
    )
  })

  it(`requires an SVG or WebP cover in covers/ of an original, and refuses one on a translation (#733)`, () => {
    expect(() => parseSeedPost(...file(`hello`, [], [`cover`]))).toThrow(
      `hello.md: cover: every post has one`,
    )
    // A product keeps its WebP covers until it redraws them.
    expect(parseSeedPost(...file(`hello`, [`cover: covers/hello.webp`], [`cover`])).coverFile)
      .toBe(`hello.webp`)
    for (
      const cover of [`covers/hello.png`, `hello.svg`, `covers/../hello.svg`, `/covers/a.svg`]
    ) {
      expect(() => parseSeedPost(...file(`hello`, [`cover: ${cover}`], [`cover`]))).toThrow(
        `hello.md: cover: an SVG or WebP file in covers/`,
      )
    }
    const translated = file(`hallo`, [
      `language: de`,
      `translationOf: hello`,
      `cover: covers/x.webp`,
    ], [
      `language`,
    ])
    expect(() => parseSeedPost(...translated)).toThrow(`hallo.md: cover: a translation shares`)
  })

  it(`gives a translation its original's cover, and a Dev.to cross-post only to an original (#733)`, async () => {
    const files = [
      file(`hello`, [`devto: true`]),
      file(`hallo`, [`language: de`, `translationOf: hello`, `devto: true`], [`language`]),
    ]
    const posts = await readSeedPosts(folder(files), `/posts`)
    expect(posts.map(({ file, coverFile, devto }) => ({ file, coverFile, devto }))).toEqual([
      { file: `hallo.md`, coverFile: `hello.svg`, devto: false },
      { file: `hello.md`, coverFile: `hello.svg`, devto: true },
    ])
    expect(parseSeedPost(...file()).devto).toBe(false)
  })

  it(`has every post's cover in covers/, and all three widths of a WebP one (#733)`, async () => {
    const posts = await readSeedPosts(denoFileSystem)
    const files = new Set((await denoFileSystem.readDir(SEED_COVERS_DIR)).map(({ name }) => name))
    const missing = posts.filter((post) => post.translationOf === null)
      .flatMap(({ coverFile }) =>
        coverFile!.endsWith(`.webp`)
          ? [``, `-960`, `-640`].map((width) => coverFile!.replace(/\.webp$/, `${width}.webp`))
          : [coverFile!]
      )
      .filter((name) => !files.has(name))
    expect(posts.length).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })

  it(`fails on a slug that is no slug`, () => {
    expect(() =>
      parseSeedPost(`Hello World.md`, file(`Hello World`, [`cover: covers/x.webp`], [`cover`])[1])
    ).toThrow(
      `Hello World.md: slug: Use lowercase`,
    )
  })

  it(`fails on a file named other than its slug`, () => {
    expect(() => parseSeedPost(`other.md`, file(`hello`)[1])).toThrow(`hello.md`)
  })

  it(`fails on a post with no body`, () => {
    const [name, text] = file()

    expect(() => parseSeedPost(name, text.replace(`The body.\n`, ``))).toThrow(`no body`)
  })

  it(`fails on a translation of a post no file holds`, async () => {
    const files = [file(`hallo`, [`language: de`, `translationOf: hello`], [`language`])]

    await expect(readSeedPosts(folder(files), `/posts`)).rejects.toThrow(`no post file hello.md`)
  })

  it(`fails on a translation in the original's language`, async () => {
    const files = [file(`hello`), file(`hello-again`, [`translationOf: hello`])]

    await expect(readSeedPosts(folder(files), `/posts`)).rejects.toThrow(`same language`)
  })

  it(`fails on a translation of a translation`, async () => {
    const files = [
      file(`hello`),
      file(`hallo`, [`language: de`, `translationOf: hello`], [`language`]),
      file(`hola`, [`language: es`, `translationOf: hallo`], [`language`]),
    ]

    await expect(readSeedPosts(folder(files), `/posts`)).rejects.toThrow(`is a translation itself`)
  })

  it(`fails on two translations of one post into the same language`, async () => {
    const files = [
      file(`hello`),
      file(`hallo`, [`language: de`, `translationOf: hello`], [`language`]),
      file(`guten-tag`, [`language: de`, `translationOf: hello`], [`language`]),
    ]

    await expect(readSeedPosts(folder(files), `/posts`)).rejects.toThrow(`another de translation`)
  })

  it(`skips the folder's README and files that are not Markdown`, async () => {
    const files: [string, string][] = [file(`hello`), [`README.md`, `# Posts\n`], [`x.txt`, `x`]]

    expect((await readSeedPosts(folder(files), `/posts`)).map((post) => post.file)).toEqual([
      `hello.md`,
    ])
  })
})

describe(`A post's opening (#1155)`, () => {
  it(`no post file opens with a paragraph about the post itself`, async () => {
    const posts = await readSeedPosts(denoFileSystem)
    expect(posts.length).toBeGreaterThan(0)
    expect(posts.flatMap(selfDescriptions)).toEqual([])
  })

  const examples = {
    en: `This post is for founders who fixed an account with raw SQL.`,
    ru: `Этот текст для основателей и разработчиков.`,
    es: `Este artículo es para quien construye un producto para equipos.`,
    de: `Dieser Beitrag ist für Entwickler, die Ctrl+K einbauen.`,
    "pt-BR": `Este texto é para quem está colocando Ctrl+K no próprio app.`,
    ar: `هذا المقال للمطوّرين الذين يضيفون Ctrl+K إلى تطبيقهم.`,
    fr: `Cet article s’adresse aux développeurs qui ajoutent Ctrl+K.`,
    ja: `この記事は、Ctrl+Kを付けようとしている開発者のためのものです。`,
    "zh-CN": `这篇文章写给正在加 Ctrl+K 的开发者。`,
  }
  for (const [language, paragraph] of Object.entries(examples)) {
    it(`flags an opening paragraph about the post in ${language}, naming the file`, () => {
      const post = postWith(`Seed ships a palette.\n\n${paragraph}\n\n## How\n\nText.\n`)
      expect(selfDescriptions(post)).toEqual([`hello.md: ${paragraph.replaceAll(`’`, `'`)}`])
    })
  }

  // A second paragraph can name its readers without the word "post".
  const readers = {
    en: `It is for developers weighing a SaaS starter.`,
    es: `Es para desarrolladores que están eligiendo un SaaS starter.`,
    de: `Sie richtet sich an alle, die einen SaaS-Starter auswählen.`,
    "pt-BR": `É para quem desenvolve e está escolhendo um SaaS starter.`,
    ar: `المقال للمطوّرين الذين يختارون قالب SaaS.`,
    fr: `Elle s'adresse aux développeurs qui choisissent un SaaS starter.`,
    ja: `対象は、SaaSスターターを選んでいる開発者です。`,
  }
  for (const [language, paragraph] of Object.entries(readers)) {
    it(`flags an opening paragraph about its readers in ${language}`, () => {
      const post = postWith(`You can build on a starter.\n\n${paragraph}\n\n## Why?\n\nText.\n`)
      expect(selfDescriptions(post)).toEqual([`hello.md: ${paragraph}`])
    })
  }

  it(`flags an intro that starts with a phrase about the post`, () => {
    const post = postWith(`Seed ships a palette.\n`, `In this post I'll show the palette.`)
    expect(selfDescriptions(post)).toEqual([`hello.md: In this post I'll show the palette.`])
  })

  it(`passes an opening that names the phrase only inside a paragraph`, () => {
    const post = postWith(`Seed ships a palette. This post is about it.\n\n## How\n\nText.\n`)
    expect(selfDescriptions(post)).toEqual([])
  })

  it(`passes a paragraph about the post after the first heading`, () => {
    const post = postWith(`Seed ships a palette.\n\n## Who is it for?\n\nThis post is for you.\n`)
    expect(selfDescriptions(post)).toEqual([])
  })
})

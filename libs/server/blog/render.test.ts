import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { adminBlogImageAddresses } from "@domain/blog"
import { blogBodyLength, renderBlogBody, renderBlogPreview } from "./render.ts"

/** The HTML chunks of a body, joined. */
const htmlOf = (segments: { kind: string; html?: string }[]) =>
  segments.map((segment) => segment.html ?? ``).join(``)

describe(`renderBlogBody`, () => {
  it(`lets no HTML from the Markdown through as markup`, () => {
    const { segments } = renderBlogBody(
      `<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[x](javascript:alert(1))`,
    )

    expect(htmlOf(segments)).not.toMatch(/<script|<img|href="javascript:/i)
  })

  it(`keeps escaping the HTML on both sides of a component tag`, () => {
    const { segments } = renderBlogBody(
      `<img src=x onerror="alert(1)">\n\n<CostCalculator members={4} />\n\n<script>alert(1)</script>`,
    )

    expect(segments.map((segment) => segment.kind)).toEqual([`html`, `component`, `html`])
    expect(htmlOf(segments)).not.toMatch(/<script|<img/i)
  })

  it(`renders Markdown and lists its headings with the ids they carry`, () => {
    const { segments, headings } = renderBlogBody(`## Why it matters\n\nSome **bold** text.`)

    expect(htmlOf(segments)).toContain(`<h2 id="why-it-matters">`)
    expect(htmlOf(segments)).toContain(`<strong>bold</strong>`)
    expect(headings).toEqual([{ depth: 2, id: `why-it-matters`, text: `Why it matters` }])
  })

  it(`joins a Chinese or Japanese paragraph's source lines and keeps English words apart`, () => {
    const html = (body: string) => htmlOf(renderBlogBody(body).segments)

    expect(html(`这是一段中\n文内容。`)).toBe(`<p>这是一段中文内容。</p>\n`)
    expect(html(`日本語の\n文章です。`)).toBe(`<p>日本語の文章です。</p>\n`)
    expect(html(`This is one\nparagraph.`)).toBe(`<p>This is one\nparagraph.</p>\n`)
  })

  it(`splits the body around a component tag and keeps its props and line`, () => {
    const { segments, problems } = renderBlogBody(`Intro.\n\n<CostCalculator members={4} />\n`)

    expect(segments).toEqual([
      { kind: `html`, html: `<p>Intro.</p>\n` },
      { kind: `component`, tag: `CostCalculator`, props: { members: 4 }, line: 3 },
    ])
    expect(problems).toEqual([])
  })

  it(`lists a tag in a list and an unreadable tag with their lines and the parser's detail`, () => {
    const { problems } = renderBlogBody(`- <Chart />\n\n<Chart year=2026 />\n`)

    expect(problems).toEqual([
      {
        line: 1,
        code: `nested`,
        tag: `Chart`,
        detail: `a component tag must sit at the top level, not in a list or a quote`,
      },
      {
        line: 3,
        code: `syntax`,
        tag: `Chart`,
        detail: `prop "year" needs a value: {json} or "text"`,
      },
    ])
  })

  it(`answers the body's words and a reading time of at least one minute`, () => {
    expect(renderBlogBody(``)).toMatchObject({ words: 0, readingMinutes: 1 })
    expect(blogBodyLength(`word `.repeat(690))).toEqual({ words: 690, readingMinutes: 3 })
  })

  it(`links a picture with alt text to its own file (#2322)`, () => {
    const { segments } = renderBlogBody(`![Alt](/shots/palette-dark-800.webp)`)

    expect(htmlOf(segments)).toMatch(
      /<a href="\/shots\/palette-dark-800\.webp"[^>]*><img [^>]*src="\/shots\/palette-dark-800\.webp"[^>]*><\/a>/,
    )
  })

  it(`keeps a picture inside the author's link as that one link`, () => {
    const html = htmlOf(renderBlogBody(`[![Alt](/shots/a.webp)](/docs)`).segments)

    expect(html.match(/<a [^>]*>/g)).toEqual([expect.stringContaining(`href="/docs"`)])
    expect(html).toContain(`<img `)
  })

  it(`leaves a picture without alt text unlinked, as its link would have no name`, () => {
    const html = htmlOf(renderBlogBody(`![](/shots/a.webp)`).segments)

    expect(html).toContain(`<img `)
    expect(html).not.toContain(`<a `)
  })

  it(`counts an English body's words and a Chinese body's characters`, () => {
    expect(blogBodyLength(`one two three`).words).toBe(3)
    expect(blogBodyLength(`中文的句子在词语之间不加空格。`).words).toBe(15)
  })

  it(`counts a mixed body's words and its Chinese and Japanese characters together`, () => {
    expect(blogBodyLength(`Deno 2 は速い。`).words).toBe(6)
  })

  it(`gives a Chinese or Japanese body about the reading time of its English original (#806)`, () => {
    // One paragraph in three languages; Chinese and Japanese put no spaces between words.
    const en = `A backup you have never restored is only a hope. Once a month, restore last ` +
      `night's copy to a spare server, start the app on it and sign in. Write down how long it ` +
      `took, so you know what an outage would cost. `
    const zh = `一个从未恢复过的备份只是一种希望。每个月把昨晚的备份恢复到一台备用服务器上，` +
      `在上面启动应用并登录。记下花了多长时间，这样你就知道一次故障会造成多大损失。`
    const ja = `一度も復元したことのないバックアップは、ただの願いにすぎません。月に一度、` +
      `昨夜のコピーを予備のサーバーに復元し、アプリを起動してサインインしてください。` +
      `かかった時間を書き留めておけば、障害がどれだけの損失になるかがわかります。`
    const minutes = (text: string) => blogBodyLength(text.repeat(30)).readingMinutes
    const english = minutes(en)

    expect(english).toBe(6)
    expect(Math.abs(minutes(zh) - english)).toBeLessThanOrEqual(1)
    expect(Math.abs(minutes(ja) - english)).toBeLessThanOrEqual(1)
  })
})

describe(`renderBlogPreview`, () => {
  it(`keeps an authored BlogProblem and later figures on their original lines (#3361)`, () => {
    const { segments } = renderBlogPreview(
      [
        `<BlogProblem at={3} />`,
        `<Chart year=2026 />`,
        `> <Chart />`,
        `<CostCalculator members={4} />`,
      ].join(`\r\n\r\n`),
    )

    expect(segments).toEqual([
      { kind: `component`, tag: `BlogProblem`, props: { at: 3 }, line: 1 },
      { kind: `problem`, line: 3 },
      { kind: `problem`, line: 5 },
      { kind: `component`, tag: `CostCalculator`, props: { members: 4 }, line: 7 },
    ])
  })

  it(`matches the public render for empty and problem-free bodies`, () => {
    for (const markdown of [``, `Intro.\n\n<BlogProblem at={3} />`]) {
      expect(renderBlogPreview(markdown)).toEqual(renderBlogBody(markdown))
    }
  })

  it(`links a picture in a body that also holds an unusable tag line (#2322)`, () => {
    const { segments, problems } = renderBlogPreview(`<Chart year=2026 />\n\n![Alt](/shots/a.webp)`)

    expect(problems).toHaveLength(1)
    expect(htmlOf(segments)).toMatch(/<a href="\/shots\/a\.webp"[^>]*><img [^>]*><\/a>/)
  })

  it(`leaves an uploaded picture no link to the website, and keeps the link an author wrote`, () => {
    const id = `019a2f6c-0c00-7000-8000-00000000b001`
    const picture = `![A > B](/blog/images/${id}/widest.webp)`
    const { segments } = renderBlogPreview(`${picture}\n\n[${picture}](https://example.com/)`)

    const html = adminBlogImageAddresses(htmlOf(segments))
    const image = `<img src="/api/admin/blog/images/${id}" alt="A &gt; B" [^>]*>`
    expect(html).toMatch(
      new RegExp(
        `^<p>${image}</p>\\s*<p><a href="https://example.com/"[^>]*>${image}</a></p>\\s*$`,
      ),
    )
  })

  it(`puts a marker where each unusable tag sits and keeps every other tag's true line`, () => {
    const { segments, problems } = renderBlogPreview(
      `One.\n\n<Chart year=2026 />\n\nTwo.\n\n<CostCalculator />\n\n> <Chart />\n\nThree.\n`,
    )

    expect(segments.map((segment) => segment.kind === `html` ? segment.html.trim() : segment))
      .toEqual([
        `<p>One.</p>`,
        { kind: `problem`, line: 3 },
        `<p>Two.</p>`,
        { kind: `component`, tag: `CostCalculator`, props: {}, line: 7 },
        { kind: `problem`, line: 9 },
        `<p>Three.</p>`,
      ])
    expect(problems.map((problem) => problem.line)).toEqual([3, 9])
  })
})

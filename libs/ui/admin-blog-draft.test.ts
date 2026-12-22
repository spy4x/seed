import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { blogDraftErrors, blogWordCount, emptyBlogDraft } from "./admin-blog-draft.ts"

describe(`blogDraftErrors`, () => {
  const errorsOf = (link: string) =>
    blogDraftErrors({ ...emptyBlogDraft(), coverUrl: link, authorUrl: link })

  it(`says a link with a user name or password must lose it, not that it must start with https (#739)`, () => {
    for (const link of [`https://user:pass@example.com/`, `https://user@example.com/`]) {
      expect(errorsOf(link)).toMatchObject({
        coverUrl: `AdminBlogEditor.linkCredentials`,
        authorUrl: `AdminBlogEditor.linkCredentials`,
      })
    }
  })

  it(`still asks for https when the link is not one (#739)`, () => {
    expect(errorsOf(`http://user:pass@example.com/`)).toMatchObject({
      coverUrl: `AdminBlogEditor.httpsCover`,
      authorUrl: `AdminBlogEditor.httpsCover`,
    })
  })
})

describe(`blogWordCount`, () => {
  it(`counts nothing for an empty body`, () => {
    expect(blogWordCount(``)).toEqual({ count: 0, unit: `words` })
  })

  it(`counts the words of an English body`, () => {
    expect(blogWordCount(`one two three`)).toEqual({ count: 3, unit: `words` })
  })

  it(`counts each Chinese character as one and calls them characters`, () => {
    expect(blogWordCount(`中文的句子在词语之间不加空格。`)).toEqual({
      count: 15,
      unit: `characters`,
    })
  })

  it(`counts each Japanese character as one and calls them characters`, () => {
    expect(blogWordCount(`日本語の文章は単語の間に空白を入れない。`)).toEqual({
      count: 20,
      unit: `characters`,
    })
  })

  it(`adds the words and the characters of a mixed body, and calls them characters when they lead`, () => {
    expect(blogWordCount(`Deno 2 は速い。`)).toEqual({ count: 6, unit: `characters` })
  })

  it(`calls a mostly English body with a few Chinese or Japanese characters words`, () => {
    expect(blogWordCount(`I like 寿司 very much`)).toEqual({ count: 6, unit: `words` })
  })

  it(`calls the count words when characters and words tie`, () => {
    expect(blogWordCount(`one two 寿司`)).toEqual({ count: 4, unit: `words` })
  })
})

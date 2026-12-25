import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { pushMessage } from "./push-notification.ts"

describe(`the web push of a notification`, () => {
  it(`is the sentence as its title, with no body, when the sentence fits the title`, () => {
    const sentence = `x`.repeat(120)
    expect(pushMessage(sentence, `/groups`)).toEqual({
      title: sentence,
      body: null,
      url: `/groups`,
    })
  })

  it(`cuts a longer sentence in the title with an ellipsis and carries it whole in the body`, () => {
    const sentence = `${`a`.repeat(119)}${`b`.repeat(10)}`
    expect(pushMessage(sentence, `/groups`)).toEqual({
      title: `${`a`.repeat(119)}…`,
      body: sentence,
      url: `/groups`,
    })
  })

  it(`cuts the body at the 500 characters a push body may hold`, () => {
    const message = pushMessage(`y`.repeat(600), `/groups`)
    expect(message.title).toHaveLength(120)
    expect(message.body).toBe(`y`.repeat(500))
  })
})

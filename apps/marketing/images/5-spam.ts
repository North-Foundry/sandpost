import { brand, flatSand, framedScreen, paragraph, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'
import { asSource } from '../src/studio.ts'

const SUBJECT = 'LAST CHANCE: 90% OFF EVERYTHING!!!'

export default await defineImage(import.meta.filename, async (studio) => {
  const message = await asSource(studio.inbox({ subject: SUBJECT }))
  const result = await asSource(studio.spamResult(SUBJECT))
  // The frame of the result ends below the last rule that changes the score.
  return studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('Is it spam?<b style="display:block;margin-top:16px">Ask first.</b>', { top: 150, size: 92 })}
    ${paragraph('See the score of every email, and the rules behind it.', { top: 408, width: 500 })}
    ${framedScreen(message, { left: 660, top: 56, width: 620, height: 560 }, { width: 1160, left: -541, top: -78 })}
    ${framedScreen(result, { left: 926, top: 346, width: 610, height: 458 })}
  `)
})

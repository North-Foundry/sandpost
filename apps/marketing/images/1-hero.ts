import { brand, flatSand, framedScreen, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'
import { asSource } from '../src/studio.ts'

export default await defineImage(import.meta.filename, async (studio) => {
  const inbox = await asSource(studio.inbox())
  return studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('Send emails. <b>Deliver none.</b>', { top: 128, size: 118 })}
    ${framedScreen(inbox, { left: 130, top: 290, width: 1340 })}
  `)
})

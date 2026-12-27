import { brand, flatSand, framedScreen, paragraph, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'
import { asSource } from '../src/studio.ts'

export default await defineImage(import.meta.filename, async (studio) => {
  const compatibility = await asSource(studio.compatibility())
  return studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('It looks fine<br><b>on your<br>machine.</b>', { top: 150, size: 96 })}
    ${paragraph('See what breaks in Gmail, Outlook and the rest.', { top: 480, width: 480 })}
    ${framedScreen(compatibility, { left: 640, top: 90, width: 896, height: 720 }, { width: 1660, left: -777, top: -222 })}
  `)
})

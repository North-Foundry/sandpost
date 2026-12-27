import { brand, flatSand, framedScreen, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'
import { asSource } from '../src/studio.ts'

export default await defineImage(import.meta.filename, async (studio) => {
  const scopes = await asSource(studio.scopes())
  const users = await asSource(studio.users())
  return studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('One server. <b>The whole team.</b>', { top: 128, size: 92 })}
    ${framedScreen(scopes, { left: 64, top: 270, width: 1060, height: 596 })}
    ${framedScreen(users, { left: 916, top: 450, width: 620, height: 216 }, { width: 940, left: -188, top: -95 })}
  `)
})

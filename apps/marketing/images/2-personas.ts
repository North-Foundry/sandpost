import { brand, flatSand, framedScreen, paragraph, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'
import { asSource } from '../src/studio.ts'

export default await defineImage(import.meta.filename, async (studio) => {
  const script = await asSource(studio.personaScript('Careful Carl'))
  const activity = await asSource(studio.personaActivity('Careful Carl', 'Your order #4815'))
  return studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('Fake people.<br><b>Real clicks.</b>', { top: 150, size: 92 })}
    ${paragraph('Script how your recipients behave. Sandpost plays them out.', { top: 392, width: 520 })}
    ${framedScreen(script, { left: 680, top: 56, width: 560 })}
    ${framedScreen(activity, { left: 1090, top: 250, width: 440, height: 592 })}
  `)
})

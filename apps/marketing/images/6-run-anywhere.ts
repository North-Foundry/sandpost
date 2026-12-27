import { brand, definitionRows, mailboxScene, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'

export default await defineImage(import.meta.filename, (studio) =>
  studio.card(`
    ${mailboxScene()}
    ${brand()}
    ${title('Your server.<br><b>Your laptop.</b>', { top: 140 })}
    ${definitionRows(
      [
        ['Docker', 'one container on your server'],
        ['CLI', 'macOS and Linux, one binary'],
        ['Desktop app', 'macOS and Windows']
      ],
      { left: 68, top: 404, width: 830 }
    )}
  `)
)

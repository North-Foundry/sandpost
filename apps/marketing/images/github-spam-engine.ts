import { brand, envelopePose, flatSand, paragraph, REPOSITORY_SIZE, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'

export default await defineImage(import.meta.filename, (studio) =>
  studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('Spam engines<br><b>for Sandpost.</b>', { top: 180, size: 118 })}
    ${paragraph('SpamAssassin and Rspamd, packaged and ready to run.', { top: 450, width: 600 })}
    ${envelopePose('spam', { left: 850, top: 122, width: 728 })}
  `, REPOSITORY_SIZE))

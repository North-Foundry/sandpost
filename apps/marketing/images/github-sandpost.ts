import { brand, flatSand, logoEnvelope, paragraph, REPOSITORY_SIZE, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'

export default await defineImage(import.meta.filename, (studio) =>
  studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('Send emails.<br><b>Deliver none.</b>', { top: 180, size: 118 })}
    ${paragraph('A self-hosted home for the emails your apps send while you build them.', { top: 450, width: 600 })}
    ${logoEnvelope({ left: 856, top: 214, width: 696 })}
  `, REPOSITORY_SIZE))

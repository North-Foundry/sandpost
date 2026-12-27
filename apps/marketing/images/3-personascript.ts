import { brand, flatSand, letterSheet, paragraph, title } from '../src/design.ts'
import { defineImage } from '../src/image.ts'
import { codeLines } from '../src/personaScript.ts'

const SCRIPT = `
// Careful Carl reads his mail
wait 3s;
open;

if (subject contains "Verify") {
  click link(text: "Verify*");
} else if (from.domain == "news.acme.test") {
  click link(text: "Unsubscribe");
} else {
  wait 1m;
  click link(href: "*/track/*");
}
`

export default await defineImage(import.meta.filename, (studio) =>
  studio.card(`
    ${flatSand()}
    ${brand()}
    ${title('Teach<br>Carl<br><b>to click.</b>', { top: 170, size: 88 })}
    ${paragraph('PersonaScript: wait, open, click, if, else.', { top: 470, width: 420 })}
    ${letterSheet('Careful Carl', codeLines(SCRIPT), { left: 560, top: 64, width: 976 })}
  `)
)

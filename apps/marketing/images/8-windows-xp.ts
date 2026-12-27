import { defineImage } from '../src/image.ts'

export default await defineImage(import.meta.filename, (studio) =>
  studio.inbox({ theme: 'windows-xp', width: 1280, height: 720 })
)

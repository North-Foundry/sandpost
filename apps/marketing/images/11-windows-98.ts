import { defineImage } from '../src/image.ts'

export default await defineImage(import.meta.filename, (studio) =>
  studio.inbox({ theme: 'windows-98', width: 1280, height: 720 })
)

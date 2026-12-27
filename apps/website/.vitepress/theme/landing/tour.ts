import { chapterAt, chapters, type TourCut } from '../../data/tour'

/**
 * Play the recording of the application while it is on screen, and let the visitor jump between its
 * chapters. Under reduced motion nothing plays unless asked: a chapter shows one still moment.
 * Aborting the signal, when the visitor leaves the page, stops the video and frees the recording.
 */
export function mountTour(signal: AbortSignal): void {
  const root = document.querySelector<HTMLElement>('[data-tour]')
  const video = root?.querySelector('video')
  const controls = root?.querySelector<HTMLElement>('[role="group"]')
  const playback = root?.querySelector<HTMLButtonElement>('[data-playback]')
  if (!root || !video || !controls || !playback) return

  const buttons = [...controls.querySelectorAll<HTMLButtonElement>('[data-chapter]')]
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const phone = matchMedia('(max-width: 52rem)')
  let cut: TourCut = 'wide'
  let loading: Promise<void> | null = null
  let visible = false
  let wanted = !reducedMotion.matches

  /**
   * Fetch the recording whole, so jumping works also where the server cannot send parts of a file.
   */
  async function fetchRecording(address: string): Promise<void> {
    const response = await fetch(address, { signal })
    if (!response.ok) throw new Error(`The tour answered with status ${response.status}.`)
    const source = URL.createObjectURL(await response.blob())
    await new Promise<void>((resolve, reject) => {
      video!.addEventListener('loadeddata', () => resolve(), { once: true, signal })
      video!.addEventListener('error', () => reject(new Error('The tour cannot be decoded.')), { once: true, signal })
      video!.preload = 'auto'
      video!.src = source
    })
    root!.dataset.ready = ''
  }

  /**
   * Load the recording that fits the screen, once.
   */
  function load(): Promise<void> {
    if (loading) return loading
    cut = phone.matches ? 'narrow' : 'wide'
    loading = fetchRecording(root!.dataset[cut]!)
    return loading
  }

  /**
   * Mark the chapter on screen.
   */
  function showChapter(): void {
    const current = chapterAt(video!.currentTime, cut)
    buttons.forEach((button, index) => {
      if (index === current) button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
    })
  }

  /**
   * Bring the video in line with what is wanted and visible. Without the recording the picture stays.
   */
  async function update(): Promise<void> {
    playback!.setAttribute('aria-label', wanted ? 'Pause the tour' : 'Play the tour')
    root!.toggleAttribute('data-playing', wanted)
    if (!wanted || !visible) {
      video!.pause()
      return
    }
    try {
      await load()
      if (wanted && visible) await video!.play()
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('The product tour could not play.', error)
      wanted = false
      root!.removeAttribute('data-playing')
      playback!.setAttribute('aria-label', 'Play the tour')
    }
  }

  buttons.forEach((button, index) => button.addEventListener('click', async () => {
    const chapter = chapters[index]!
    if (!reducedMotion.matches) wanted = true
    try {
      await load()
    } catch (error) {
      if (signal.aborted) return
      console.error('The product tour could not load.', error)
      return
    }
    video.currentTime = wanted ? chapter.start[cut] : chapter.still[cut]
    showChapter()
    void update()
  }, { signal }))
  playback.addEventListener('click', () => {
    wanted = !wanted
    void update()
  }, { signal })
  video.addEventListener('timeupdate', showChapter, { signal })
  reducedMotion.addEventListener('change', () => {
    wanted = !reducedMotion.matches
    void update()
  }, { signal })
  phone.addEventListener('change', () => {
    // The other recording has other times: start it over.
    if (video.src) URL.revokeObjectURL(video.src)
    video.removeAttribute('src')
    delete root.dataset.ready
    loading = null
    void update()
  }, { signal })
  const screen = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false
    void update()
  }, { threshold: 0.25 })
  screen.observe(root)
  signal.addEventListener('abort', () => {
    screen.disconnect()
    video.pause()
    if (video.src) URL.revokeObjectURL(video.src)
  }, { once: true })

  controls.hidden = false
  showChapter()
}

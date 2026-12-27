import { onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue'
import { chapterAt, chapters, type TourCut } from '../data/tour'

/**
 * Play the recording of the application while it is on screen, and let the visitor jump between its
 * chapters. Under reduced motion nothing plays unless asked: a chapter shows one still moment. Leaving
 * the page stops the video and frees the recording.
 */
export function useTour(
  root: Readonly<Ref<HTMLElement | null>>,
  video: Readonly<Ref<HTMLVideoElement | null>>,
  recordings: Record<TourCut, string>,
): {
  /** Whether the controls work, which takes scripts. */
  available: Readonly<Ref<boolean>>
  /** Whether the recording can cover the picture. */
  ready: Readonly<Ref<boolean>>
  /** Whether the visitor wants the tour to play. */
  playing: Readonly<Ref<boolean>>
  /** The index of the chapter on screen. */
  current: Readonly<Ref<number>>
  choose: (index: number) => Promise<void>
  toggle: () => void
} {
  const available = ref(false)
  const ready = ref(false)
  const playing = ref(false)
  const current = ref(0)
  const leaving = new AbortController()
  const { signal } = leaving
  let cut: TourCut = 'wide'
  let loading: Promise<void> | null = null
  let visible = false
  let phone: MediaQueryList
  let reducedMotion: MediaQueryList

  /**
   * Fetch the recording whole, so jumping works also where the server cannot send parts of a file.
   * Its length is enough to play and jump: Safari on iPhone decodes no frame before one of the two, so
   * waiting here for the first frame would wait forever.
   */
  async function fetchRecording(address: string): Promise<void> {
    const response = await fetch(address, { signal })
    if (!response.ok) throw new Error(`The tour answered with status ${response.status}.`)
    const source = URL.createObjectURL(await response.blob())
    const player = video.value!
    await new Promise<void>((resolve, reject) => {
      player.addEventListener('loadedmetadata', () => resolve(), { once: true, signal })
      player.addEventListener('error', () => reject(new Error('The tour cannot be decoded.')), { once: true, signal })
      player.preload = 'auto'
      player.src = source
    })
  }

  /**
   * Load the recording that fits the screen, once.
   */
  function load(): Promise<void> {
    if (loading) return loading
    cut = phone.matches ? 'narrow' : 'wide'
    loading = fetchRecording(recordings[cut])
    return loading
  }

  /**
   * Mark the chapter on screen.
   */
  function showChapter(): void {
    current.value = chapterAt(video.value!.currentTime, cut)
  }

  /**
   * Bring the video in line with what is wanted and visible. Without the recording the picture stays.
   */
  async function update(): Promise<void> {
    if (!playing.value || !visible) {
      video.value?.pause()
      return
    }
    try {
      await load()
      if (playing.value && visible) await video.value?.play()
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('The product tour could not play.', error)
      playing.value = false
    }
  }

  /**
   * Go to a chapter and play from there, or show its still moment.
   */
  async function choose(index: number): Promise<void> {
    if (!reducedMotion.matches) playing.value = true
    try {
      await load()
    } catch (error) {
      if (!signal.aborted) console.error('The product tour could not load.', error)
      return
    }
    const chapter = chapters[index]!
    video.value!.currentTime = playing.value ? chapter.start[cut] : chapter.still[cut]
    showChapter()
    void update()
  }

  /**
   * Play or pause.
   */
  function toggle(): void {
    playing.value = !playing.value
    void update()
  }

  onMounted(() => {
    const player = video.value!
    reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    phone = matchMedia('(width < 52rem)')
    playing.value = !reducedMotion.matches

    player.addEventListener('timeupdate', showChapter, { signal })
    player.addEventListener('loadeddata', () => { ready.value = true }, { signal })
    reducedMotion.addEventListener('change', () => {
      playing.value = !reducedMotion.matches
      void update()
    }, { signal })
    phone.addEventListener('change', () => {
      // The other recording has other times: start it over.
      if (player.src) URL.revokeObjectURL(player.src)
      player.removeAttribute('src')
      ready.value = false
      loading = null
      void update()
    }, { signal })
    const screen = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false
      void update()
    }, { threshold: 0.25 })
    screen.observe(root.value!)
    signal.addEventListener('abort', () => {
      screen.disconnect()
      player.pause()
      if (player.src) URL.revokeObjectURL(player.src)
    }, { once: true })
    available.value = true
  })
  onBeforeUnmount(() => leaving.abort())

  return {
    available: readonly(available),
    ready: readonly(ready),
    playing: readonly(playing),
    current: readonly(current),
    choose,
    toggle,
  }
}

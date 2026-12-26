import { app, BaseWindow, BrowserWindow, Menu, screen, WebContentsView } from 'electron'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readBootstrapSecret, sendSmtpMessage } from './smoke'

/**
 * Await an observable condition without relying on a fixed rendering delay.
 */
async function waitFor<T>(read: () => T | Promise<T>, message: string): Promise<NonNullable<T>> {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value as NonNullable<T>
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error(message)
}

/**
 * Find a native child by its document URL, excluding the privileged application renderer.
 */
function nativeView(window: BrowserWindow, protocol: string): WebContentsView | undefined {
  return window.contentView.children.find((view): view is WebContentsView => view instanceof WebContentsView
    && view.webContents !== window.webContents && !view.webContents.isDestroyed()
    && view.webContents.getURL().startsWith(protocol))
}

/**
 * Find the inspector's own window: the only one that is not the app's.
 */
function inspectorWindow(): BaseWindow | undefined {
  return BaseWindow.getAllWindows().find((candidate) => !candidate.isDestroyed() && !(candidate instanceof BrowserWindow))
}

/**
 * Read the DevTools frontend shown by the inspector's window.
 */
function windowContents(inspector: BaseWindow): Electron.WebContents {
  return (inspector.contentView.children[0] as WebContentsView).webContents
}

/**
 * Use DevTools' protocol to inspect a document whose sandbox deliberately blocks renderer scripts.
 */
async function inspectDocument(contents: Electron.WebContents, expression: string): Promise<any> {
  const evaluation = await contents.debugger.sendCommand('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (evaluation.exceptionDetails) throw new Error(evaluation.exceptionDetails.exception?.description ?? evaluation.exceptionDetails.text)
  return evaluation.result.value
}

/**
 * Read the email DOM through the actual Chromium DevTools frontend's protocol target.
 */
async function inspectedDocument(contents: Electron.WebContents): Promise<string> {
  return contents.executeJavaScript(`(async () => {
    const SDK = await import('./core/sdk/sdk.js');
    const target = SDK.TargetManager.TargetManager.instance().primaryPageTarget();
    if (!target) return '';
    const document = await target.model(SDK.DOMModel.DOMModel).requestDocument();
    if (!document) return '';
    const result = await target.domAgent().invoke_getOuterHTML({ nodeId: document.id });
    return result.outerHTML ?? '';
  })()`)
}

/**
 * Change appearance through the same user-menu action used by desktop users.
 */
async function setAppTheme(window: BrowserWindow, theme: 'light' | 'dark'): Promise<void> {
  const current = await window.webContents.executeJavaScript(`document.documentElement.classList.contains('dark') ? 'dark' : 'light'`)
  if (current === theme) return
  await window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Account and appearance"]').click()`)
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find(item => item.textContent.trim() === 'Appearance');
    if (!item) return false; item.click(); return true;
  })()`), 'User menu did not offer the appearance')
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const item = [...document.querySelectorAll('[role="menuitemradio"]')].find(item => item.textContent.trim() === ${JSON.stringify(theme === 'dark' ? 'Dark' : 'Light')});
    if (!item) return false; item.click(); return true;
  })()`), 'Appearance menu did not expose the theme action')
  await waitFor(() => window.webContents.executeJavaScript(`document.documentElement.classList.contains(${JSON.stringify(theme === 'dark' ? 'dark' : 'paper')})`), 'App appearance did not change')
  await waitFor(() => window.webContents.executeJavaScript(`getComputedStyle(document.body).pointerEvents !== 'none' && ![...document.querySelectorAll('[role="menu"]')].some(menu => menu.getClientRects().length > 0)`), 'Appearance menu did not finish closing')
}

/**
 * Choose one of the message's tabs by its accessible name, once it can be chosen.
 */
async function chooseTab(window: BrowserWindow, name: string): Promise<void> {
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((tab) => (tab.getAttribute('aria-label') ?? tab.textContent.trim()) === ${JSON.stringify(name)});
    if (!tab || tab.disabled) return false;
    tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 })); tab.click(); return true;
  })()`), `The ${name} tab did not become available`)
}

/**
 * Press a button of the open message by its name, once it is available.
 */
async function pressButton(window: BrowserWindow, name: string): Promise<void> {
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const button = document.querySelector('button[aria-label=${JSON.stringify(name)}]');
    if (!button || button.disabled) return false;
    button.click(); return true;
  })()`), `The ${name} button is missing`)
}

/**
 * Pick an option of a select by its label, with the keyboard focus a user would give it.
 */
async function chooseOption(contents: Electron.WebContents, select: string, option: string): Promise<void> {
  await waitFor(() => contents.executeJavaScript(`(() => {
    const trigger = document.querySelector('[role="combobox"][aria-label=${JSON.stringify(select)}]');
    if (!trigger || getComputedStyle(document.body).pointerEvents === 'none') return false;
    trigger.focus(); return true;
  })()`), `The ${select} select was not available`)
  contents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' })
  contents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' })
  await waitFor(() => contents.executeJavaScript(`(() => {
    const item = [...document.querySelectorAll('[role="option"]')].find(item => item.textContent.trim().endsWith(${JSON.stringify(option)}));
    if (!item) return false;
    item.focus(); item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true;
  })()`), `${option} was not offered by the ${select} select`)
}

/**
 * Open the settings from the native menu and check that a theme applies and survives a reload.
 */
async function verifySettings(window: BrowserWindow): Promise<void> {
  const contents = window.webContents
  // Synthetic key presses never reach the native menu, so its item is chosen directly.
  await waitFor(async () => Boolean(Menu.getApplicationMenu()?.getMenuItemById('settings')?.enabled), 'The menu did not offer the settings')
  Menu.getApplicationMenu()?.getMenuItemById('settings')?.click()
  await waitFor(() => contents.executeJavaScript(`location.pathname === '/settings' && Boolean(document.querySelector('[role="combobox"][aria-label="Theme"]'))`), 'The menu did not open the settings')
  await chooseOption(contents, 'Theme', 'Windows XP')
  await waitFor(() => contents.executeJavaScript(`document.documentElement.dataset.theme === 'windows-xp' && !document.querySelector('[aria-label="Accent"]')`), 'A theme without accents did not apply')
  await chooseOption(contents, 'Theme', 'New York')
  await waitFor(() => contents.executeJavaScript(`document.documentElement.dataset.theme === 'new-york' && getComputedStyle(document.body).fontFamily.includes('Geist')`), 'The New York theme did not apply')
  await chooseOption(contents, 'Accent', 'Mist')
  await waitFor(() => contents.executeJavaScript(`document.documentElement.dataset.accent === 'mist'`), 'The New York accent did not apply')
  const reloaded = new Promise<void>((resolve) => contents.once('did-finish-load', () => resolve()))
  contents.reload()
  await reloaded
  await waitFor(() => contents.executeJavaScript(`document.documentElement.dataset.theme === 'new-york' && document.documentElement.dataset.accent === 'mist'`), 'The saved theme was lost after a reload')
  console.log('[preview-smoke] settings opened from the menu; theme and accent survived a reload')
}

/**
 * Verify native Chromium appearance is painted in the app's resolved theme.
 */
async function verifyDevtoolsTheme(contents: Electron.WebContents, theme: 'light' | 'dark'): Promise<void> {
  await waitFor(() => contents.executeJavaScript(`(async () => {
    const Common = await import('./core/common/common.js');
    return Common.Settings.Settings.instance().moduleSetting('ui-theme').get() === ${JSON.stringify(theme === 'dark' ? 'dark' : 'default')}
      && document.documentElement.classList.contains('theme-with-dark-background') === ${theme === 'dark'};
  })()`), `DevTools did not paint the ${theme} app theme`)
}

/**
 * Watch the next inspector window: it must stay hidden until its theme is applied.
 */
function observeInspectorStartup(): { revealedBeforeTheme: boolean; firstFrame?: Promise<Electron.NativeImage> } {
  const startup: { revealedBeforeTheme: boolean; firstFrame?: Promise<Electron.NativeImage> } = { revealedBeforeTheme: false }
  app.once('web-contents-created', (_event, contents) => {
    const executeJavaScript = contents.executeJavaScript.bind(contents)
    let themeApplied = false
    contents.executeJavaScript = async (script, userGesture) => {
      const result = await executeJavaScript(script, userGesture)
      if (script.includes("moduleSetting('ui-theme')")) themeApplied = true
      return result
    }
    // Its window follows at once, and is shown only later.
    setImmediate(() => inspectorWindow()?.once('show', () => {
      if (!themeApplied) startup.revealedBeforeTheme = true
      startup.firstFrame = waitFor(() => contents.capturePage().catch(() => undefined), 'First inspector frame was not available')
    }))
  })
  return startup
}

/**
 * Deliver and select a fixture through the existing SMTP capture and Vue message list.
 */
async function selectFixture(window: BrowserWindow, address: string, subject: string, contentType: string, body: string): Promise<void> {
  await sendSmtpMessage(address, Buffer.from([
    'From: Preview <preview@example.test>', 'To: inbox@example.test', `Subject: ${subject}`,
    'MIME-Version: 1.0', `Content-Type: ${contentType}; charset=utf-8`, '', body, '',
  ].join('\r\n')))
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const row = [...document.querySelectorAll('button[data-message-id]')].find((button) => button.textContent.includes(${JSON.stringify(subject)}));
    if (!row) return false; row.click(); return true;
  })()`), 'Captured fixture did not appear in the Vue list')
}

/**
 * Drag the line beside the message list across the native email and back: the email must leave the
 * pointer to the line while it moves, then return at its new place.
 */
async function verifyListResize(window: BrowserWindow, preview: WebContentsView): Promise<void> {
  const contents = window.webContents
  const distance = 80
  app.focus({ steal: true })
  window.focus()
  contents.focus()
  await waitFor(() => window.isFocused() && contents.isFocused(), 'App renderer did not focus for the list resize')
  await waitFor(() => preview.getVisible(), 'Native email was not visible before the list resize')
  for (const offset of [distance, -distance]) {
    const before = preview.getBounds()
    const line = await contents.executeJavaScript(`(() => {
      const bounds = document.querySelector('[aria-label="Resize message list"]').getBoundingClientRect();
      return { x: Math.round(bounds.x), y: Math.round(bounds.y + bounds.height / 2) };
    })()`)
    contents.sendInputEvent({ type: 'mouseMove', ...line })
    contents.sendInputEvent({ type: 'mouseDown', ...line, button: 'left', clickCount: 1 })
    await waitFor(() => !preview.getVisible(), 'Native email stayed over the line being dragged')
    // A single move can be lost to the real pointer: keep moving, as a hand does.
    await waitFor(() => {
      contents.sendInputEvent({ type: 'mouseMove', x: line.x + offset, y: line.y, button: 'left', modifiers: ['leftbuttondown'] })
      return contents.executeJavaScript(`Math.abs(document.querySelector('[aria-label="Resize message list"]').getBoundingClientRect().x - ${line.x + offset}) < 4`)
    }, 'The line did not follow the pointer')
    if (preview.getVisible()) throw new Error('Native email returned during the drag')
    contents.sendInputEvent({ type: 'mouseUp', x: line.x + offset, y: line.y, button: 'left', clickCount: 1 })
    await waitFor(() => preview.getVisible() && Math.abs(preview.getBounds().x - before.x - offset) < 4, 'Native email did not return beside the resized list')
    console.log('[preview-smoke] list resized', { before, after: preview.getBounds() })
  }
}

/**
 * Resize the window in small steps on every screen, as dragging its edge does: the native email must
 * follow without ever leaving the screen, since hiding it even for a frame shows as a flash. A large
 * window matters: in a short one the email does not fit and the page draws it instead.
 */
async function verifyWindowResize(window: BrowserWindow, preview: WebContentsView): Promise<void> {
  const original = window.getBounds()
  const setVisible = preview.setVisible.bind(preview)
  let hidden = 0
  try {
    for (const display of screen.getAllDisplays()) {
      const area = display.workArea
      const large = { x: area.x + 20, y: area.y + 20, width: area.width - 40, height: area.height - 40 }
      window.setBounds(large)
      await waitFor(() => window.getBounds().width === large.width && preview.getVisible(), 'Native email was not visible in the large window')
      await new Promise((resolve) => setTimeout(resolve, 500))
      const before = preview.getBounds()
      hidden = 0
      preview.setVisible = (visible) => {
        if (!visible && preview.getVisible()) hidden++
        setVisible(visible)
      }
      for (let step = 1; step <= 60; step++) {
        const distance = step <= 30 ? step : 60 - step
        window.setBounds({ ...large, width: large.width - distance * 12, height: large.height - distance * 4 })
        await new Promise((resolve) => setTimeout(resolve, 16))
      }
      await waitFor(() => preview.getVisible() && preview.getBounds().width === before.width && preview.getBounds().height === before.height, 'Native email did not follow the window size')
      preview.setVisible = setVisible
      console.log(`[preview-smoke] window resized on ${large.width}x${large.height} at ${display.scaleFactor}x; native email hidden ${hidden} times`)
      if (hidden) throw new Error(`Native email flashed ${hidden} times while the window was resized`)
    }
  } finally {
    preview.setVisible = setVisible
    window.setBounds(original)
  }
  await waitFor(() => preview.getVisible(), 'Native email did not return to the original window')
}

/**
 * Find what stops the header from dragging the window: the system ignores clipping, so an element
 * scrolled out of sight under the header counts too. Only the header's own controls may.
 */
async function headerObstacles(window: BrowserWindow): Promise<string[]> {
  return window.webContents.executeJavaScript(`(() => {
    const header = document.querySelector('.window-drag');
    const area = header.getBoundingClientRect();
    if (document.documentElement.dataset.titleBar === 'inset' && getComputedStyle(header).getPropertyValue('-webkit-app-region') !== 'drag') return ['the header itself'];
    return [...document.querySelectorAll('#app *')].filter((element) => {
      const bounds = element.getBoundingClientRect();
      return !header.contains(element) && getComputedStyle(element).getPropertyValue('-webkit-app-region') === 'no-drag'
        && bounds.width > 0 && bounds.top < area.bottom && bounds.bottom > area.top;
    }).map((element) => element.dataset.slot ?? element.tagName);
  })()`)
}

/**
 * Check that a long email is as tall as its content, so the panel scrolls and the email does not,
 * and that a link followed in it leaves the email in place.
 */
async function verifyEmailHeight(window: BrowserWindow, preview: WebContentsView): Promise<void> {
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const panel = document.querySelector('section[aria-label="Message detail"] article');
    const email = document.querySelector('iframe').contentDocument.documentElement;
    return email.clientHeight > 2000 && email.scrollHeight <= email.clientHeight && panel.scrollHeight > panel.clientHeight;
  })()`), 'The email scrolled inside its frame instead of with the panel')
  if (preview.getVisible()) throw new Error('Native email covered the panel without the inspector')
  const point = await window.webContents.executeJavaScript(`(() => {
    const frame = document.querySelector('iframe').getBoundingClientRect();
    const panel = document.querySelector('section[aria-label="Message detail"] article').getBoundingClientRect();
    return { x: Math.round(frame.x + 150), y: Math.round((Math.max(frame.y, panel.y) + panel.bottom) / 2) };
  })()`)
  app.focus({ steal: true })
  window.focus()
  window.webContents.focus()
  window.webContents.sendInputEvent({ type: 'mouseMove', ...point })
  await waitFor(async () => {
    window.webContents.sendInputEvent({ type: 'mouseWheel', ...point, deltaX: 0, deltaY: -120, wheelTicksY: -1, canScroll: true })
    return await window.webContents.executeJavaScript(`document.querySelector('section[aria-label="Message detail"] article').scrollTop > 200`)
  }, 'The wheel over the email did not scroll the panel').catch(async (error) => {
    console.log('[preview-smoke] wheel', point, window.isFocused(), await window.webContents.executeJavaScript(`[document.querySelector('section[aria-label="Message detail"] article').scrollTop, document.elementFromPoint(${point.x}, ${point.y})?.tagName]`))
    throw error
  })
  await window.webContents.executeJavaScript(`document.querySelector('section[aria-label="Message detail"] article').scrollTop = 1e6`)
  const obstacles = await headerObstacles(window)
  if (obstacles.length) throw new Error(`The scrolled message stopped the header from dragging the window: ${obstacles.join(', ')}`)
  await window.webContents.executeJavaScript(`document.querySelector('section[aria-label="Message detail"] article').scrollTop = 0; document.querySelector('iframe').contentDocument.querySelector('a').click()`)
  await new Promise((resolve) => setTimeout(resolve, 500))
  if (!await window.webContents.executeJavaScript(`Boolean(document.querySelector('iframe').contentDocument?.querySelector('#end'))`)) throw new Error('A link replaced the email')
}

/**
 * Check that the inspected email is still whole: it opens where the panel was, stays inside the panel
 * at every position and scrolls with it, up to its end.
 */
async function verifyInspectedScroll(window: BrowserWindow, preview: WebContentsView): Promise<void> {
  const article = `document.querySelector('section[aria-label="Message detail"] article')`
  const world = 1001
  /**
   * Compare the native email with the place its iframe has in the panel.
   */
  const isAligned = async (): Promise<boolean> => {
    const page = await window.webContents.executeJavaScript(`(() => {
      const frame = document.querySelector('iframe').getBoundingClientRect();
      const panel = ${article}.getBoundingClientRect();
      return { frame: frame.y, top: Math.max(frame.y, panel.y), bottom: Math.min(frame.bottom, panel.bottom) };
    })()`)
    const scrolled: number = await preview.webContents.executeJavaScriptInIsolatedWorld(world, [{ code: 'scrollY' }])
    const bounds = preview.getBounds()
    return preview.getVisible() && Math.abs(bounds.y - page.top) <= 2 && Math.abs(bounds.y + bounds.height - page.bottom) <= 2
      && Math.abs(bounds.y - scrolled - page.frame) <= 2
  }
  /**
   * Read how far the panel is scrolled.
   */
  const position = (): Promise<number> => window.webContents.executeJavaScript(`${article}.scrollTop`)
  const opened = await position()
  await waitFor(isAligned, 'The inspected email did not open where the panel was')
  preview.webContents.sendInputEvent({ type: 'mouseWheel', x: 150, y: 100, deltaX: 0, deltaY: -120, wheelTicksY: -1, canScroll: true })
  await waitFor(async () => await position() > opened, 'The wheel over the inspected email did not scroll the panel')
  await waitFor(isAligned, 'The inspected email did not follow the wheel')
  await preview.webContents.executeJavaScriptInIsolatedWorld(world, [{ code: `document.querySelector('#end').scrollIntoView()` }])
  await waitFor(async () => await isAligned() && await window.webContents.executeJavaScript(`${article}.scrollTop + ${article}.clientHeight >= ${article}.scrollHeight - 200`), 'Revealing the end of the inspected email did not scroll the panel')
  await window.webContents.executeJavaScript(`${article}.scrollTop = 1e6`)
  await waitFor(isAligned, 'The inspected email did not reach its end with the panel')
  const obstacles = await headerObstacles(window)
  if (obstacles.length) throw new Error(`The inspected message stopped the header from dragging the window: ${obstacles.join(', ')}`)
  await window.webContents.executeJavaScript(`${article}.scrollTop = 0`)
  await waitFor(isAligned, 'The inspected email did not return to its start')
  console.log('[preview-smoke] inspected email scrolled with the panel')
}

/**
 * Check that Inspect recalls a minimized inspector window, and that the open inspector moves below
 * the email, follows its room there and returns to a window, always the same one inside.
 */
async function verifyPlacement(window: BrowserWindow, preview: WebContentsView): Promise<void> {
  const tools = inspectorWindow()!
  const contents = windowContents(tools)
  tools.minimize()
  await waitFor(() => tools.isMinimized(), 'The inspector window did not minimize')
  await pressButton(window, 'Inspect email')
  await waitFor(() => !tools.isMinimized() && tools.isVisible() && tools.isFocused(), 'Inspect did not bring the inspector window to the front')
  await contents.executeJavaScript('window.placementMarker = true')
  await pressButton(window, 'Dock inspector below the email')
  const docked = await waitFor(() => {
    const view = nativeView(window, 'devtools:')
    return view?.getVisible() && view.getBounds().height > 100 ? view : undefined
  }, 'The inspector did not dock')
  if (inspectorWindow() || docked.webContents !== contents) throw new Error('Docking restarted the inspector or left its window open')
  /**
   * Compare the docked inspector with the room kept for it, below the email.
   */
  const fits = async (): Promise<boolean> => {
    const room = await window.webContents.executeJavaScript(`(() => {
      const { x, y, width, height } = document.querySelector('#message-inspector > div').getBoundingClientRect(); return { x, y, width, height };
    })()`)
    const bounds = docked.getBounds()
    const email = preview.getBounds()
    return docked.getVisible() && preview.getVisible() && email.y + email.height <= bounds.y
      && Math.abs(bounds.x - room.x) <= 2 && Math.abs(bounds.y - room.y) <= 2 && Math.abs(bounds.width - room.width) <= 2 && Math.abs(bounds.height - room.height) <= 2
  }
  await waitFor(fits, 'The docked inspector did not fill its room below the email')
  const height = docked.getBounds().height
  await window.webContents.executeJavaScript(`document.querySelector('[aria-label="Resize inspector"]').focus()`)
  window.focus()
  window.webContents.focus()
  await waitFor(async () => {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Up' })
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Up' })
    return docked.getBounds().height > height && await fits()
  }, 'The docked inspector did not follow its resized room')
  // A zoomed interface has fractional sizes, which must not pass for a room cut at a side.
  const original = window.getBounds()
  for (const zoom of [0.9, 1.2, 1.5]) {
    window.webContents.setZoomFactor(zoom)
    for (let step = 0; step < 12; step++) {
      window.setBounds({ ...original, width: 1300 + step * 7 })
      await new Promise((resolve) => setTimeout(resolve, 120))
      await waitFor(() => docked.getVisible(), `The docked inspector disappeared at ${zoom * 100}% in a window ${1300 + step * 7} pixels wide`)
    }
  }
  window.webContents.setZoomFactor(1)
  window.setBounds(original)
  await waitFor(fits, 'The docked inspector did not return to the original window')
  for (const offset of [60, -60]) {
    const before = docked.getBounds().height
    const line = await window.webContents.executeJavaScript(`(() => {
      const bounds = document.querySelector('[aria-label="Resize inspector"]').getBoundingClientRect();
      return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y) };
    })()`)
    window.webContents.sendInputEvent({ type: 'mouseMove', ...line })
    window.webContents.sendInputEvent({ type: 'mouseDown', ...line, button: 'left', clickCount: 1 })
    await waitFor(() => !docked.getVisible() && !preview.getVisible(), 'The inspector stayed over the line being dragged')
    await waitFor(() => {
      window.webContents.sendInputEvent({ type: 'mouseMove', x: line.x, y: line.y + offset, button: 'left', modifiers: ['leftbuttondown'] })
      return window.webContents.executeJavaScript(`Math.abs(document.querySelector('[aria-label="Resize inspector"]').getBoundingClientRect().y - ${line.y + offset}) < 4`)
    }, 'The line above the inspector did not follow the pointer')
    window.webContents.sendInputEvent({ type: 'mouseUp', x: line.x, y: line.y + offset, button: 'left', clickCount: 1 })
    await waitFor(async () => Math.abs(before - offset - docked.getBounds().height) < 5 && await fits(), 'The inspector did not return below its dragged line')
  }
  if (process.env.SANDPOST_PREVIEW_CAPTURE === '1') await writeFile(join(tmpdir(), 'sandpost-message-docked.png'), (await window.webContents.capturePage()).toPNG())
  await verifyInspectedScroll(window, preview)
  await pressButton(window, 'Open inspector in a window')
  const floating = await waitFor(() => inspectorWindow()?.isVisible() ? inspectorWindow() : undefined, 'The inspector did not return to a window')
  if (windowContents(floating) !== contents || !await contents.executeJavaScript('window.placementMarker')) throw new Error('Undocking restarted the inspector')
  await pressButton(window, 'Dock inspector below the email')
  await waitFor(() => !inspectorWindow() && nativeView(window, 'devtools:')?.getVisible(), 'The inspector did not dock again')
  const reloaded = new Promise<void>((resolve) => window.webContents.once('did-finish-load', () => resolve()))
  window.webContents.reload()
  await reloaded
  await waitFor(() => window.webContents.executeJavaScript(`(() => { const row = document.querySelector('button[data-message-id]'); row?.click(); return Boolean(row) })()`), 'The message list did not return after the reload')
  await pressButton(window, 'Inspect email')
  await waitFor(() => !inspectorWindow() && nativeView(window, 'devtools:')?.getVisible(), 'The docked inspector was forgotten after a reload')
  await chooseTab(window, 'Headers')
  await waitFor(() => !nativeView(window, 'devtools:'), 'Another tab kept the docked inspector')
  await pressButton(window, 'Inspect email')
  await waitFor(() => nativeView(window, 'devtools:')?.getVisible(), 'The docked inspector did not return with its tab')
  // The same button closes a docked inspector.
  await pressButton(window, 'Inspect email')
  await waitFor(() => !nativeView(window, 'devtools:'), 'Inspect did not close the docked inspector')
  await pressButton(window, 'Inspect email')
  await waitFor(() => nativeView(window, 'devtools:')?.getVisible(), 'Inspect did not open the docked inspector again')
  for (const position of [2, 0]) {
    await window.webContents.executeJavaScript(`document.querySelectorAll('button[data-message-id]')[${position}].click()`)
    await new Promise((resolve) => setTimeout(resolve, 700))
    await waitFor(() => nativeView(window, 'devtools:')?.getVisible() && nativeView(window, 'sandpost-email:')?.getVisible(), 'The docked inspector did not stay for another message')
  }
  await pressButton(window, 'Open inspector in a window')
  await waitFor(() => inspectorWindow()?.isVisible(), 'The inspector did not return to a window after the reload')
  console.log('[preview-smoke] inspector recalled, docked, resized, undocked and remembered')
}

/**
 * Verify the feature through the real SMTP runtime, preload and production Vue viewer.
 */
export async function runEmailPreviewSmoke(window: BrowserWindow, runtime: { smtpAddress: string | null }, developmentUrl?: string): Promise<void> {
  if (!runtime.smtpAddress) throw new Error('SMTP is not bound')
  window.show()
  const bootstrapSecret = await readBootstrapSecret()
  await window.webContents.executeJavaScript(`(async () => {
    await window.sandpost.setup({ bootstrapSecret: ${JSON.stringify(bootstrapSecret)}, name: 'Preview Owner', email: 'preview@example.test', password: 'preview-smoke-password' });
    await window.sandpost.login({ email: 'preview@example.test', password: 'preview-smoke-password' });
  })()`)
  await window.loadURL(new URL('/mail', developmentUrl ?? 'sandpost://app/').href)
  await waitFor(() => window.webContents.executeJavaScript(`Boolean(document.querySelector('button[aria-label="Account and appearance"]'))`), 'User appearance menu did not mount')
  await setAppTheme(window, 'light')
  const fixtureSubject = `Inline inspector ${Date.now()}`
  await sendSmtpMessage(runtime.smtpAddress, Buffer.from([
    'From: Preview <preview@example.test>', 'To: inbox@example.test', `Subject: ${fixtureSubject}`,
    'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', '',
    '<table style="width:300px"><tr><td id="fixture" style="color:rgb(12,34,56);padding:12px">Inline inspector email</td></tr></table>',
    '<script>window.previewCompromised=true;parent.document.body.dataset.previewCompromised="yes"</script>',
    '<img src="https://example.invalid/pixel.png"><iframe src="sandpost://app/"></iframe>',
    '<p><a href="https://example.invalid/page">Followed link</a></p><div style="height:2000px"></div><p id="end">End of the email</p>', '',
  ].join('\r\n')))
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    const row = [...document.querySelectorAll('button[data-message-id]')].find((button) => button.textContent.includes(${JSON.stringify(fixtureSubject)}));
    if (!row) return false; row.click(); return true;
  })()`), 'Captured fixture did not appear in the Vue list')
  const preview = await waitFor(() => nativeView(window, 'sandpost-email:'), 'Native email did not render')
  const previewContents = preview.webContents
  preview.webContents.on('devtools-opened', () => console.log('[preview-smoke] native devtools-opened'))
  preview.webContents.on('devtools-closed', () => console.log('[preview-smoke] native devtools-closed'))
  console.log('[preview-smoke] native email target loaded')
  preview.webContents.debugger.attach('1.3')
  await waitFor(() => inspectDocument(preview.webContents, `document.querySelector('#fixture')?.textContent === 'Inline inspector email'`), 'Rendered fixture is missing')
  const secure = await inspectDocument(preview.webContents, `(() => ({
    process: typeof process, require: typeof require, bridge: typeof window.sandpost,
    compromised: Boolean(window.previewCompromised), parentIsSelf: parent === window,
    color: document.querySelector('#fixture') ? getComputedStyle(document.querySelector('#fixture')).color : 'missing',
    storageBlocked: (() => { try { localStorage.getItem('auth'); return false; } catch { return true; } })()
  }))()`)
  console.log('[preview-smoke] isolation checks', secure)
  preview.webContents.debugger.detach()
  if (secure.process !== 'undefined' || secure.require !== 'undefined' || secure.bridge !== 'undefined' || secure.compromised || !secure.parentIsSelf || !secure.storageBlocked || secure.color !== 'rgb(12, 34, 56)') throw new Error(`Preview isolation failed: ${JSON.stringify(secure)}`)
  const startup = observeInspectorStartup()
  app.focus({ steal: true })
  window.focus()
  await waitFor(() => window.isFocused(), 'App did not focus for inspector startup capture')
  await verifyEmailHeight(window, preview)
  if (process.env.SANDPOST_PREVIEW_CAPTURE === '1') await writeFile(join(tmpdir(), 'sandpost-message-panel.png'), (await window.webContents.capturePage()).toPNG())
  await window.webContents.executeJavaScript(`document.querySelector('section[aria-label="Message detail"] article').scrollTop = 600`)
  await pressButton(window, 'Inspect email')
  console.log('[preview-smoke] clicked inspector')
  const tools = await waitFor(() => inspectorWindow(), 'DevTools did not open in a window').catch(async (error) => {
    console.log('[preview-smoke] children', window.contentView.children.filter((view) => view instanceof WebContentsView).map((view) => ({ url: view.webContents.getURL(), bounds: view.getBounds() })))
    console.log('[preview-smoke] inspector UI', await window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Inspect email"]')?.outerHTML`))
    throw error
  })
  const toolsContents = windowContents(tools)
  await waitFor(() => preview.webContents.devToolsWebContents === toolsContents, 'DevTools frontend did not attach to the email')
  if (BaseWindow.getAllWindows().length !== 2 || window.webContents.isDevToolsOpened() || preview.webContents.devToolsWebContents !== toolsContents) throw new Error('DevTools was not confined to the email and one window')
  await waitFor(async () => (await inspectedDocument(toolsContents)).includes('Inline inspector email'), 'DevTools did not inspect the rendered email DOM')
  await verifyDevtoolsTheme(toolsContents, 'light')
  await waitFor(() => startup.firstFrame, 'Inspector did not become visible')
  const firstFrame = await startup.firstFrame!
  const firstPixel = firstFrame.toBitmap().subarray(0, 3)
  if (startup.revealedBeforeTheme || firstFrame.isEmpty() || firstPixel.some(channel => channel < 190)) throw new Error(`Inspector exposed an unthemed startup frame: ${JSON.stringify([...firstPixel])}`)
  console.log('[preview-smoke] inspector stayed hidden until themed; first visible frame is light')
  await setAppTheme(window, 'dark')
  await verifyDevtoolsTheme(toolsContents, 'dark')
  await setAppTheme(window, 'light')
  await verifyDevtoolsTheme(toolsContents, 'light')
  if (nativeView(window, 'sandpost-email:')?.webContents !== previewContents || inspectorWindow() !== tools) throw new Error('Changing theme recreated the native preview or inspector')
  console.log('[preview-smoke] live light/dark appearance followed the app')
  await toolsContents.executeJavaScript(`import('./ui/legacy/legacy.js').then((UI) => UI.ViewManager.ViewManager.instance().showView('elements'))`)
  await waitFor(() => toolsContents.executeJavaScript(`(() => {
    function findTree(root) {
      for (const element of root.querySelectorAll('*')) {
        if (element.classList.contains('elements-tree-outline')) return element;
        if (element.shadowRoot) { const tree = findTree(element.shadowRoot); if (tree) return tree; }
      }
    }
    const tree = findTree(document);
    const bounds = tree?.getBoundingClientRect();
    return bounds && bounds.width > 50 && bounds.width < innerWidth - 50 && bounds.y < innerHeight - 20;
  })()`), 'Native Elements tree and Styles did not fit side by side')
  if (await window.webContents.executeJavaScript(`document.querySelector('section[aria-label="Message detail"] article').scrollTop`) !== 600) throw new Error('Inspecting moved the panel')
  await verifyInspectedScroll(window, preview)
  await waitFor(() => preview.getVisible() && preview.getBounds().height > 0, 'Inspected email is not in the panel')
  const inspectedPoint = await toolsContents.executeJavaScript(`(async () => {
    const SDK = await import('./core/sdk/sdk.js');
    const target = SDK.TargetManager.TargetManager.instance().primaryPageTarget();
    const result = await target.runtimeAgent().invoke_evaluate({expression: "(() => {const bounds=document.querySelector('#fixture').getBoundingClientRect();return {x:Math.round(bounds.x+ bounds.width/2),y:Math.round(bounds.y+bounds.height/2)};})()", returnByValue:true});
    return result.result.value;
  })()`)
  preview.webContents.inspectElement(inspectedPoint.x, inspectedPoint.y)
  await waitFor(() => toolsContents.executeJavaScript(`(async () => {
    const SDK = await import('./core/sdk/sdk.js'); const UI = await import('./ui/legacy/legacy.js');
    const node = UI.Context.Context.instance().flavor(SDK.DOMModel.DOMNode);
    if (!node || node.getAttribute('id') !== 'fixture') return false;
    const target = node.domModel().target();
    const computed = await target.cssAgent().invoke_getComputedStyleForNode({nodeId: node.id});
    const box = await target.domAgent().invoke_getBoxModel({nodeId: node.id});
    const matches = computed.computedStyle?.some(style => style.name === 'color' && style.value === 'rgb(12, 34, 56)') && Boolean(box.model);
    if (matches) node.highlight();
    return matches;
  })()`), 'Native Elements selection, computed style or box model failed').catch(async (error) => {
    console.log('[preview-smoke] selected node', await toolsContents.executeJavaScript(`(async () => {const SDK=await import('./core/sdk/sdk.js');const UI=await import('./ui/legacy/legacy.js');const node=UI.Context.Context.instance().flavor(SDK.DOMModel.DOMNode);return node ? {name:node.nodeName(),id:node.id,attributes:node.attributes(),parent:node.parentNode?.nodeName()} : null;})()`))
    throw error
  })
  if (process.env.SANDPOST_PREVIEW_CAPTURE === '1') {
    await toolsContents.executeJavaScript(`new Promise(resolve => setTimeout(resolve, 100))`)
    const toolsCapture = await waitFor(() => toolsContents.capturePage().catch(() => undefined), 'DevTools capture failed')
    const previewCapture = await waitFor(() => previewContents.capturePage().catch(() => undefined), 'Email capture failed')
    await writeFile(join(tmpdir(), 'sandpost-email-devtools.png'), toolsCapture.toPNG())
    await writeFile(join(tmpdir(), 'sandpost-email-preview.png'), previewCapture.toPNG())
  }
  await verifyListResize(window, preview)
  await verifyWindowResize(window, preview)
  window.minimize()
  await waitFor(() => window.isMinimized() && !preview.getVisible(), 'Minimized native email remained visible')
  window.restore()
  await waitFor(() => !window.isMinimized() && preview.getVisible(), 'Restored native email did not follow the renderer layout')
  if (process.env.SANDPOST_PREVIEW_CAPTURE === '1') await writeFile(join(tmpdir(), 'sandpost-message-inspect.png'), (await window.webContents.capturePage()).toPNG())
  tools.close()
  await waitFor(() => tools.isDestroyed() && toolsContents.isDestroyed(), 'Closed DevTools leaked')
  await waitFor(() => window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Inspect email"]')?.getAttribute('aria-pressed') === 'false'`), 'Native close did not synchronize Vue')
  await setAppTheme(window, 'dark')
  await pressButton(window, 'Inspect email')
  const reopened = await waitFor(() => inspectorWindow(), 'Inspector did not reopen')
  const reopenedContents = windowContents(reopened)
  await waitFor(() => preview.webContents.devToolsWebContents === reopenedContents, 'Reopened DevTools did not attach to the email')
  await verifyDevtoolsTheme(reopenedContents, 'dark')
  await selectFixture(window, runtime.smtpAddress, `${fixtureSubject} normal`, 'text/html', '<p id="normal">Normal HTML fixture</p>')
  await waitFor(async () => (await inspectedDocument(reopenedContents)).includes('Normal HTML fixture'), 'Open inspector did not follow the next HTML message')
  if (nativeView(window, 'sandpost-email:')?.webContents !== previewContents || previewContents.devToolsWebContents !== reopenedContents) throw new Error('Message switch recreated or changed the inspection target')
  await selectFixture(window, runtime.smtpAddress, `${fixtureSubject} malformed`, 'text/html', '<table style="width:280px"><tr><td>Malformed HTML fixture')
  await waitFor(async () => (await inspectedDocument(reopenedContents)).includes('Malformed HTML fixture'), 'Malformed HTML did not render in the inspection target')
  const originalSize = window.getSize()
  window.setSize(760, 560)
  await window.webContents.executeJavaScript(`document.querySelector('iframe')?.parentElement?.scrollIntoView({block:'nearest'})`)
  await waitFor(() => preview.getVisible() && preview.getBounds().height > 0, 'Inspected email did not fit the minimum window size')
  window.setSize(originalSize[0]!, originalSize[1]!)
  await window.webContents.executeJavaScript(`document.querySelector('iframe')?.parentElement?.scrollIntoView({block:'nearest'})`)
  await chooseTab(window, 'Headers')
  await waitFor(() => previewContents.isDestroyed() && reopened.isDestroyed(), 'Leaving the HTML tab did not close the inspector')
  await selectFixture(window, runtime.smtpAddress, `${fixtureSubject} plain`, 'text/plain', 'Plain text fixture')
  // MIME normalization also supplies HTML for text/plain; exercise the existing text mode.
  await waitFor(() => window.webContents.executeJavaScript(`(() => {
    if (!document.querySelector('section[aria-label="Message detail"] h2')?.textContent.includes(${JSON.stringify(`${fixtureSubject} plain`)})) return false;
    const text = [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent.trim() === 'Plain text');
    if (!text) return false;
    text.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    text.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 })); text.click(); return true;
  })()`), 'Plain text mode did not become available')
  await waitFor(() => window.webContents.executeJavaScript(`document.querySelector('section[aria-label="Message detail"] pre')?.textContent.includes('Plain text fixture')`), 'Plain text fixture did not render')
  await waitFor(() => !nativeView(window, 'sandpost-email:') && !inspectorWindow(), 'Plain text retained the native email or its inspector')
  if (window.webContents.isDestroyed() || BaseWindow.getAllWindows().length !== 1) throw new Error('Viewer teardown affected the app window')
  await verifySettings(window)
  // Leave an inspector open, so the shutdown that follows has its window to close too.
  await window.loadURL(new URL('/mail', developmentUrl ?? 'sandpost://app/').href)
  await selectFixture(window, runtime.smtpAddress, `${fixtureSubject} last`, 'text/html', '<p>Last HTML fixture</p><div style="height:2000px"></div><p id="end">End of the email</p>')
  await pressButton(window, 'Inspect email')
  await waitFor(() => inspectorWindow()?.isVisible(), 'Inspector did not open before the shutdown')
  await verifyPlacement(window, await waitFor(() => nativeView(window, 'sandpost-email:'), 'The last native email is missing'))
  console.log('PASS: Electron SMTP/native IPC/Vue inline email inspector smoke')
}

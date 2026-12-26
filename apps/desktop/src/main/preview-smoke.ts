import { app, BrowserWindow, Menu, screen, WebContentsView } from 'electron'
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
 * Observe actual native visibility so a startup regression cannot expose unthemed DevTools.
 */
function observeInspectorStartup(window: BrowserWindow): { revealedBeforeTheme: boolean; firstFrame?: Promise<Electron.NativeImage>; loaderFrame?: Promise<Electron.NativeImage> } {
  const startup: { revealedBeforeTheme: boolean; firstFrame?: Promise<Electron.NativeImage>; loaderFrame?: Promise<Electron.NativeImage> } = { revealedBeforeTheme: false }
  const addChildView = window.contentView.addChildView.bind(window.contentView)
  window.contentView.addChildView = (view, index) => {
    addChildView(view, index)
    window.contentView.addChildView = addChildView
    if (!(view instanceof WebContentsView)) throw new Error('Inspector did not create a native view')
    const contents = view.webContents
    const executeJavaScript = contents.executeJavaScript.bind(contents)
    let themeApplied = false
    contents.executeJavaScript = async (script, userGesture) => {
      if (script.includes("moduleSetting('sidebar-position')")) {
        const bounds = await waitFor(() => window.webContents.executeJavaScript(`(() => {
          const loader = document.querySelector('[role="status"][aria-label="Opening inspector"]');
          const region = document.querySelector('[aria-label="Native email DevTools"]');
          if (!loader || region?.getAttribute('aria-busy') !== 'true') return null;
          const rectangle = region.getBoundingClientRect();
          return { x: Math.round(rectangle.x), y: Math.round(rectangle.y), width: Math.round(rectangle.width), height: Math.round(rectangle.height) };
        })()`), 'Inspector did not show the loading animation before native readiness')
        startup.loaderFrame = window.webContents.capturePage(bounds)
        await startup.loaderFrame
      }
      const result = await executeJavaScript(script, userGesture)
      if (script.includes("moduleSetting('ui-theme').set")) themeApplied = true
      return result
    }
    const setVisible = view.setVisible.bind(view)
    view.setVisible = (visible) => {
      if (visible && !themeApplied) startup.revealedBeforeTheme = true
      setVisible(visible)
      if (visible && !startup.firstFrame) {
        startup.firstFrame = waitFor(() => contents.capturePage().catch(() => undefined), 'First native inspector frame was not available')
      }
    }
  }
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
    contents.sendInputEvent({ type: 'mouseMove', x: line.x + offset, y: line.y, button: 'left', modifiers: ['leftbuttondown'] })
    await waitFor(() => contents.executeJavaScript(`Math.abs(document.querySelector('[aria-label="Resize message list"]').getBoundingClientRect().x - ${line.x + offset}) < 4`), 'The line did not follow the pointer')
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
    '<img src="https://example.invalid/pixel.png"><iframe src="sandpost://app/"></iframe>', '',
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
  await verifyListResize(window, preview)
  await verifyWindowResize(window, preview)
  const startup = observeInspectorStartup(window)
  app.focus({ steal: true })
  window.focus()
  await waitFor(() => window.isFocused(), 'App did not focus for inspector startup capture')
  await waitFor(() => window.webContents.executeJavaScript(`(() => { const button = document.querySelector('button[aria-label="Inspect email"]'); if (!button || button.disabled) return false; button.click(); return true; })()`), 'Inspector control did not become available')
  console.log('[preview-smoke] clicked inspector')
  await waitFor(() => nativeView(window, 'devtools:'), 'Inline DevTools did not open').catch(async (error) => {
    console.log('[preview-smoke] children', window.contentView.children.filter((view) => view instanceof WebContentsView).map((view) => ({ url: view.webContents.getURL(), bounds: view.getBounds() })))
    console.log('[preview-smoke] inspector UI', await window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Inspect email"]')?.outerHTML`))
    throw error
  })
  const tools = nativeView(window, 'devtools:')!
  const toolsContents = tools.webContents
  await waitFor(() => preview.webContents.devToolsWebContents === tools.webContents, 'DevTools frontend did not attach to the email')
  if (BrowserWindow.getAllWindows().length !== 1 || window.webContents.isDevToolsOpened() || preview.webContents.devToolsWebContents !== tools.webContents) throw new Error('DevTools was not confined to the email view')
  await waitFor(async () => (await inspectedDocument(toolsContents)).includes('Inline inspector email'), 'DevTools did not inspect the rendered email DOM')
  await verifyDevtoolsTheme(toolsContents, 'light')
  await waitFor(() => window.webContents.executeJavaScript(`!document.querySelector('[role="status"][aria-label="Opening inspector"]') && document.querySelector('[aria-label="Native email DevTools"]')?.getAttribute('aria-busy') === 'false'`), 'Inspector readiness did not remove the loading animation')
  if (process.env.SANDPOST_PREVIEW_CAPTURE === '1' && startup.loaderFrame) await writeFile(join(tmpdir(), 'sandpost-inspector-loading.png'), (await startup.loaderFrame).toPNG())
  await waitFor(() => startup.firstFrame, 'Inspector did not become visible')
  const firstFrame = await startup.firstFrame!
  const firstPixel = firstFrame.toBitmap().subarray(0, 3)
  if (startup.revealedBeforeTheme || firstFrame.isEmpty() || firstPixel.some(channel => channel < 190)) throw new Error(`Inspector exposed an unthemed startup frame: ${JSON.stringify([...firstPixel])}`)
  console.log('[preview-smoke] inspector stayed hidden until themed; first visible frame is light')
  await setAppTheme(window, 'dark')
  await verifyDevtoolsTheme(toolsContents, 'dark')
  await setAppTheme(window, 'light')
  await verifyDevtoolsTheme(toolsContents, 'light')
  if (nativeView(window, 'sandpost-email:')?.webContents !== previewContents || nativeView(window, 'devtools:')?.webContents !== toolsContents) throw new Error('Changing theme recreated the native preview or inspector')
  console.log('[preview-smoke] live light/dark appearance followed the app')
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
  await waitFor(() => tools.getBounds().height > 0 && preview.getBounds().height > 0, 'Native panels have no inline bounds').catch(async (error) => {
    console.log('[preview-smoke] geometry', await window.webContents.executeJavaScript(`(() => {
      const frame = document.querySelector('iframe'); const ancestors=[];
      for(let element=frame?.parentElement;element;element=element.parentElement) {const style=getComputedStyle(element);ancestors.push({tag:element.tagName,class:element.className,rect:element.getBoundingClientRect().toJSON(),client:[element.clientWidth,element.clientHeight],overflow:style.overflow,visibility:style.visibility});}
      return {hidden:document.hidden,viewport:[innerWidth,innerHeight],ancestors,overlays:[...document.querySelectorAll('[role="dialog"], [role="menu"], [role="listbox"], [data-slot="popover-content"]')].map(element=>element.outerHTML.slice(0,200))};
    })()`))
    throw error
  })
  const beforeResize = tools.getBounds().height
  await window.webContents.executeJavaScript(`document.querySelector('[aria-label="Resize email inspector"]').dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowUp', bubbles:true}))`)
  await waitFor(() => tools.getBounds().height > beforeResize, 'Inspector divider did not resize native bounds')
  const beforeDrag = tools.getBounds().height
  const divider = await window.webContents.executeJavaScript(`(() => {
    const bounds = document.querySelector('[aria-label="Resize email inspector"]').getBoundingClientRect();
    return {x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2)};
  })()`)
  app.focus({ steal: true })
  window.focus()
  window.webContents.focus()
  await waitFor(() => window.isFocused() && window.webContents.isFocused(), 'App renderer did not focus for the pointer resize')
  window.webContents.sendInputEvent({ type: 'mouseDown', ...divider, button: 'left', clickCount: 1 })
  await waitFor(() => window.webContents.executeJavaScript(`document.querySelector('iframe')?.style.pointerEvents === 'none'`), 'Divider did not capture the pointer before moving')
  window.webContents.sendInputEvent({ type: 'mouseMove', x: divider.x, y: divider.y - 25, button: 'left' })
  await waitFor(() => window.webContents.executeJavaScript(`Number(document.querySelector('[aria-label="Resize email inspector"]').getAttribute('aria-valuenow')) > ${beforeDrag + 10}`), 'Pointer divider did not resize the split')
  window.webContents.sendInputEvent({ type: 'mouseUp', x: divider.x, y: divider.y - 25, button: 'left', clickCount: 1 })
  await waitFor(() => tools.getBounds().height > beforeDrag, 'Pointer resize did not restore native bounds').catch(async (error) => {
    console.log('[preview-smoke] pointer bounds', beforeDrag, tools.getBounds(), preview.getBounds(), await window.webContents.executeJavaScript(`(() => { const separator=document.querySelector('[aria-label="Resize email inspector"]'); const ancestors=[];for(let element=separator;element;element=element.parentElement)ancestors.push({tag:element.tagName,rect:element.getBoundingClientRect().toJSON(),height:element.clientHeight,overflow:getComputedStyle(element).overflow});return {hidden:document.hidden,viewport:[innerWidth,innerHeight],ancestors,separator:separator.getBoundingClientRect().toJSON(),height:separator.getAttribute('aria-valuenow'),captured:separator.hasPointerCapture(1),frame:document.querySelector('iframe').getBoundingClientRect().toJSON()}; })()`))
    throw error
  })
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
  window.minimize()
  await waitFor(() => window.isMinimized() && !preview.getVisible() && !tools.getVisible(), 'Minimized native views remained visible')
  window.restore()
  await waitFor(() => !window.isMinimized() && preview.getVisible() && tools.getVisible(), 'Restored native views did not follow the renderer layout')
  // Detached custom frontends use the viewer toolbar for their close control.
  await window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Inspect email"]').click()`)
  await waitFor(() => toolsContents.isDestroyed(), 'Closed DevTools WebContents leaked')
  await waitFor(() => window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Inspect email"]')?.getAttribute('aria-pressed') === 'false'`), 'Native close did not synchronize Vue')
  await setAppTheme(window, 'dark')
  await window.webContents.executeJavaScript(`document.querySelector('button[aria-label="Inspect email"]').click()`)
  await waitFor(() => nativeView(window, 'devtools:') && preview.webContents.devToolsWebContents === nativeView(window, 'devtools:')?.webContents, 'Inspector did not reopen')
  const reopenedContents = nativeView(window, 'devtools:')!.webContents
  await verifyDevtoolsTheme(reopenedContents, 'dark')
  await selectFixture(window, runtime.smtpAddress, `${fixtureSubject} normal`, 'text/html', '<p id="normal">Normal HTML fixture</p>')
  await waitFor(async () => (await inspectedDocument(reopenedContents)).includes('Normal HTML fixture'), 'Open inspector did not follow the next HTML message')
  if (nativeView(window, 'sandpost-email:')?.webContents !== previewContents || previewContents.devToolsWebContents !== reopenedContents) throw new Error('Message switch recreated or changed the inspection target')
  await selectFixture(window, runtime.smtpAddress, `${fixtureSubject} malformed`, 'text/html', '<table style="width:280px"><tr><td>Malformed HTML fixture')
  await waitFor(async () => (await inspectedDocument(reopenedContents)).includes('Malformed HTML fixture'), 'Malformed HTML did not render in the inspection target')
  const originalSize = window.getSize()
  window.setSize(760, 560)
  await window.webContents.executeJavaScript(`document.querySelector('iframe')?.parentElement?.parentElement?.scrollIntoView({block:'nearest'})`)
  await waitFor(() => nativeView(window, 'devtools:')!.getBounds().height > 0 && preview.getBounds().height > 0, 'Inspector did not fit the minimum window size')
  window.setSize(originalSize[0]!, originalSize[1]!)
  await window.webContents.executeJavaScript(`document.querySelector('iframe')?.parentElement?.parentElement?.scrollIntoView({block:'nearest'})`)
  await window.webContents.executeJavaScript(`(() => {
    const headers = [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent.trim() === 'Headers');
    if (!headers) throw Error('Headers tab missing');
    headers.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    headers.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 })); headers.click();
  })()`)
  await waitFor(() => previewContents.isDestroyed(), 'Leaving the HTML tab did not release native views')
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
  await waitFor(() => !nativeView(window, 'sandpost-email:') && !nativeView(window, 'devtools:'), 'Plain text retained native views')
  if (window.webContents.isDestroyed() || BrowserWindow.getAllWindows().length !== 1) throw new Error('Viewer teardown affected the app window')
  await verifySettings(window)
  console.log('PASS: Electron SMTP/native IPC/Vue inline email inspector smoke')
}

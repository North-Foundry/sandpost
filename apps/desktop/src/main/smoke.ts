import { createConnection } from 'node:net'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { app, session, type BrowserWindow } from 'electron'
import type { WireDesktopEvent } from '../../../frontend/src/api/desktop'

/**
 * The smoke run explicitly configures the SMTP listener, so it must be bound.
 */
interface SmokeRuntime {
  smtpAddress: string | null
  httpAddress: string
  rememberedSessionToken(): Promise<string | null>
}

const subject = 'Electron capture smoke'
const textBody = 'electron smoke body'
const attachmentBytes = Buffer.from([0, 1, 2, 10, 13, 127, 128, 255, 65, 66, 67, 10])

export async function sendSmtpMessage(address: string, source: Buffer, recipient = 'inbox@example.test'): Promise<void> {
  const smtpUrl = new URL(`smtp://${address}`)
  const host = smtpUrl.hostname.replace(/^\[|\]$/g, '')
  const socket = createConnection({ host, port: Number(smtpUrl.port) })
  socket.setTimeout(10000, () => socket.destroy(new Error('SMTP smoke timed out')))
  const lines = createInterface({ input: socket })[Symbol.asyncIterator]()
  const reply = async (): Promise<number> => {
    const replyLines: string[] = []
    while (true) {
      const next = await lines.next()
      if (next.done) throw new Error(`SMTP closed unexpectedly: ${replyLines.join('\n')}`)
      replyLines.push(next.value)
      const match = /^(\d{3})([ -])/.exec(next.value)
      if (match?.[2] === ' ') return Number(match[1])
    }
  }
  const command = async (line: string, expected: number): Promise<void> => {
    socket.write(`${line}\r\n`)
    const actual = await reply()
    if (actual !== expected) throw new Error(`SMTP ${line.split(' ')[0]} returned ${actual}, expected ${expected}`)
  }

  try {
    if (await reply() !== 220) throw new Error('SMTP server did not greet the smoke client')
    await command('EHLO sandpost-smoke.local', 250)
    await command('MAIL FROM:<smoke@example.test>', 250)
    await command(`RCPT TO:<${recipient}>`, 250)
    await command('DATA', 354)
    socket.write(Buffer.concat([source, Buffer.from('.\r\n')]))
    const accepted = await reply()
    if (accepted !== 250) throw new Error(`SMTP DATA returned ${accepted}, expected 250`)
    await command('QUIT', 221)
  } finally {
    lines.return?.()
    socket.end()
  }
}

/**
 * Wait for the bootstrap secret that the smoke script reads from the startup output and leaves in the
 * temporary user data folder. A packaged Windows app has no usable standard input to receive it from.
 */
export async function readBootstrapSecret(): Promise<string> {
  const file = join(app.getPath('userData'), 'bootstrap-secret')
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    const secret = await readFile(file, 'utf8').catch(() => '')
    if (secret.trim()) return secret.trim()
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error('Bootstrap secret was not captured from startup stdout')
}

/**
 * Exercise the real SMTP, preload IPC, notifications and mailbox UI in a loaded Electron window.
 */
export async function runDesktopSmoke(
  window: BrowserWindow,
  runtime: SmokeRuntime,
  developmentUrl?: string,
): Promise<void> {
  const smtpAddress = runtime.smtpAddress
  if (!smtpAddress) throw new Error('The primary SMTP listener is not bound')
  console.log('[desktop-smoke] installing HTTP guard and preparing owner setup')
  const blockedHttpRequests: string[] = []
  window.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    const url = new URL(details.url)
    if (developmentUrl && url.origin === new URL(developmentUrl).origin && !url.pathname.startsWith('/api')) {
      callback({ cancel: false })
      return
    }
    blockedHttpRequests.push(details.url)
    callback({ cancel: true })
  })
  const bootstrapSecret = await readBootstrapSecret()
  await window.webContents.executeJavaScript(`(async () => {
    const api = window.sandpost;
    if (api?.runtime !== 'electron' || typeof process !== 'undefined') throw Error('isolated desktop bridge unavailable');
    const status = await api.instanceStatus();
    if (status.initialized || status.setupKeyRequired !== false) throw Error('smoke database status was unexpected');
    const deadline = Date.now() + 10000;
    const waitFor = async (predicate, message) => {
      while (Date.now() < deadline) { const value = predicate(); if (value) return value; await new Promise((resolve) => setTimeout(resolve, 40)); }
      throw Error(message);
    };
    const form = await waitFor(() => document.querySelector('#owner-name')?.closest('form.setup-owner-form'), 'Owner setup form did not render');
    /**
     * Enters successive characters and checks they survive renderer updates.
     */
    const setInput = async (selector, value) => {
      const input = document.querySelector(selector);
      if (!(input instanceof HTMLInputElement)) throw Error('Authentication input is missing: ' + selector);
      input.focus();
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      let enteredValue = '';
      for (const character of value) {
        enteredValue += character;
        input.value += character;
        input.dispatchEvent(new InputEvent('input', { bubbles: true, data: character, inputType: 'insertText' }));
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (input.value !== enteredValue) throw Error('Authentication input lost typed characters: ' + selector);
      }
    };
    await setInput('[name="name"]', 'Smoke Owner');
    await setInput('[name="email"]', 'smoke-owner@example.test');
    await setInput('[name="password"]', 'smoke-owner-password');
    await setInput('[name="confirmation"]', 'smoke-owner-password');
    form.requestSubmit();
    await waitFor(() => document.querySelector('#login-email'), 'Setup did not advance to login');
    const loginForm = document.querySelector('#login-email')?.closest('form');
    const rememberMe = document.querySelector('#login-remember-me');
    if (rememberMe?.getAttribute('aria-checked') !== 'true') throw Error('Electron must remember sessions by default');
    rememberMe.click();
    await waitFor(() => rememberMe.getAttribute('aria-checked') === 'false', 'Remember me did not turn off');
    rememberMe.click();
    await waitFor(() => rememberMe.getAttribute('aria-checked') === 'true', 'Remember me did not turn on');
    await setInput('[name="email"]', 'smoke-owner@example.test');
    await setInput('[name="password"]', 'smoke-owner-password');
    loginForm.requestSubmit();
    await waitFor(() => {
      const messages = document.querySelector('[aria-label="Messages"]');
      if (messages) return messages;
      const loginError = document.querySelector('#login-email')?.closest('form')?.querySelector('[role="alert"]')?.textContent?.trim();
      if (loginError) throw Error('Desktop login failed: ' + loginError);
      return null;
    }, 'Login did not render the message list');
    const user = await api.session();
    if (user?.email !== 'smoke-owner@example.test' || user?.role !== 'owner') throw Error('Native session returned an unexpected owner');
    window.__sandpostSmokeReady = new Promise((resolve) => {
      window.__sandpostSmokeEvent = new Promise((gotMessage) => { window.__sandpostSmokeResolveMessage = gotMessage; });
      api.events.subscribe((value) => {
        if (value.type === 'ready') resolve(true);
        if (value.type === 'message') window.__sandpostSmokeResolveMessage(value);
      }).then((stop) => { window.__sandpostSmokeStop = stop; });
    });
  })()`)
  const bridgeReady = await window.webContents.executeJavaScript(`Promise.race([
    window.__sandpostSmokeReady,
    new Promise((_, reject) => setTimeout(() => reject(Error('desktop preload ready timed out')), 10000))
  ])`)
  if (!bridgeReady) throw new Error('Desktop preload bridge did not become ready after login')
  const rememberedToken = await runtime.rememberedSessionToken()
  const rememberedCookies = await session.defaultSession.cookies.get({
    url: `http://${runtime.httpAddress}`, name: 'sandpost-session',
  })
  if (!rememberedToken || rememberedCookies[0]?.value !== rememberedToken || !rememberedCookies[0]?.httpOnly || rememberedCookies[0]?.session) {
    throw new Error('Electron login did not persist its host-only remembered session cookie')
  }
  const page = await fetch(`http://${runtime.httpAddress}/mail`)
  if (!page.ok || !(await page.text()).includes('<div id="app"')) throw new Error('Browsers do not get the frontend from the desktop app')
  console.log('[desktop-smoke] setup and remembered login completed through the renderer UI')
  if (process.env.SANDPOST_DESKTOP_AUTH_SMOKE === '1') {
    await window.webContents.executeJavaScript('window.sandpost.logout()')
    if (await runtime.rememberedSessionToken() !== null || (await session.defaultSession.cookies.get({
      url: `http://${runtime.httpAddress}`, name: 'sandpost-session',
    })).length) throw new Error('Logout retained a remembered cookie or token')
    await window.webContents.executeJavaScript(`window.sandpost.login({
      email: 'smoke-owner@example.test', password: 'smoke-owner-password', rememberMe: false,
    })`)
    if (await runtime.rememberedSessionToken() !== null || (await session.defaultSession.cookies.get({
      url: `http://${runtime.httpAddress}`, name: 'sandpost-session',
    })).length) throw new Error('Explicit temporary login persisted its token')
    await window.webContents.executeJavaScript(`window.sandpost.login({
      email: 'smoke-owner@example.test', password: 'smoke-owner-password',
    })`)
    if (!await runtime.rememberedSessionToken() || !(await session.defaultSession.cookies.get({
      url: `http://${runtime.httpAddress}`, name: 'sandpost-session',
    })).length) throw new Error('Electron login did not remember the session by default')
    await window.webContents.executeJavaScript('window.sandpost.logout()')
    window.close()
    console.log('PASS: Electron SMTP/native IPC/Vue smoke (remembered and temporary login, cookie persistence, logout)')
    return
  }


  const expectedRaw = Buffer.from([
    `From: Smoke <smoke@example.test>\r\nTo: Inbox <inbox@example.test>\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\n`,
    'Content-Type: multipart/alternative; boundary="sandpost-smoke-boundary"\r\n\r\n',
    '--sandpost-smoke-boundary\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n',
    `${textBody}\r\n`,
    '--sandpost-smoke-boundary\r\nContent-Type: text/html; charset=utf-8\r\n\r\n',
    '<html><body><p>electron smoke body</p><script>parent.document.body.dataset.sandpostPwned="yes"</script><img src="https://example.invalid/pixel.png"></body></html>\r\n',
    '--sandpost-smoke-boundary--\r\n',
  ].join(''))

  console.log('[desktop-smoke] sending first SMTP fixture')
  await sendSmtpMessage(smtpAddress, expectedRaw)
  console.log('[desktop-smoke] first SMTP fixture accepted; waiting for event')
  const event = await window.webContents.executeJavaScript(`Promise.race([
    window.__sandpostSmokeEvent,
    new Promise((_, reject) => setTimeout(() => reject(Error('native message event timed out')), 20000))
  ])`) as Extract<WireDesktopEvent, { type: 'message' }>
  const messageEvent = await event
  console.log('[desktop-smoke] first message event received; checking existing message IPC')
  const apiResult = await window.webContents.executeJavaScript(`(async (id, expectedSeq) => {
    const api = window.sandpost;
    const rows = await api.messages.list({ limit: 100 });
    const summary = rows.find((row) => row.id === id);
    if (!summary || summary.seq !== expectedSeq || summary.subject !== ${JSON.stringify(subject)}) throw Error('preload list IPC did not return the committed SMTP message');
    const detail = await api.messages.get(id);
    const raw = await api.messages.getRaw(id);
    const text = new TextDecoder().decode(raw);
    if (!(raw instanceof Uint8Array) || !text.includes(${JSON.stringify(textBody)}) || detail.facts.subject !== ${JSON.stringify(subject)} || !detail.facts.text.includes(${JSON.stringify(textBody)})) throw Error('preload detail/raw IPC mismatch');
    return { id, seq: summary.seq, raw: Array.from(raw) };
  })(${JSON.stringify(messageEvent.id)}, ${messageEvent.seq})`)
  const capturedRaw = Buffer.from(apiResult.raw)
  if (!capturedRaw.subarray(-expectedRaw.length).equals(expectedRaw)) throw new Error('Raw-message IPC changed the submitted SMTP content')
  if (!capturedRaw.toString('latin1').startsWith('Return-Path: <smoke@example.test>\r\nReceived: ')) throw new Error('Raw-message IPC omitted the SMTP trace fields')
  console.log('[desktop-smoke] existing list/detail/raw IPC passed')

  await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const deadline = Date.now() + 10000;
    const poll = () => {
    const row = [...document.querySelectorAll('[data-message-id]')].find((item) => item.textContent?.includes(${JSON.stringify(subject)}));
      if (row) { row.click(); return resolve(true); }
      if (Date.now() >= deadline) return reject(Error('Committed message event did not update the Vue mailbox'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const deadline = Date.now() + 10000;
    const poll = () => {
      const title = document.querySelector('[aria-label="Message detail"] h2')?.textContent?.trim();
      if (title === ${JSON.stringify(subject)}) return resolve(true);
      if (Date.now() >= deadline) return reject(Error('Vue detail pane did not render the captured message'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const frame = document.querySelector('iframe[title="Isolated HTML message preview"]');
    // Same origin lets the application read link hover state; scripts must stay disabled.
    if (!frame || frame.getAttribute('sandbox') !== 'allow-same-origin' || !frame.srcdoc.includes(${JSON.stringify(textBody)})) return reject(Error('Captured HTML preview is not sandboxed without scripts or is missing the message body'));
    setTimeout(() => {
      if (document.body.dataset.sandpostPwned) return reject(Error('Captured HTML executed in the parent document'));
      let bridgeLeaked = false;
      try { bridgeLeaked = frame.contentWindow?.sandpost !== undefined; } catch {}
      if (bridgeLeaked) return reject(Error('Preload bridge leaked into captured HTML iframe'));
      resolve(true);
    }, 100);
  })`)
  const visibleBody = await window.webContents.executeJavaScript(`(() => {
    const plainTab = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Plain text');
    if (!plainTab) throw Error('Plain text message tab is missing');
    plainTab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    plainTab.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    plainTab.click();
  })(); new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const poll = () => {
      const text = document.querySelector('[aria-label="Message detail"] pre')?.textContent ?? '';
      if (text.includes(${JSON.stringify(textBody)})) return resolve(text);
      if (Date.now() >= deadline) return reject(Error('Captured body did not render in the Vue detail pane'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  if (!String(visibleBody).includes(textBody)) throw new Error('Vue body text check failed')
  console.log('[desktop-smoke] existing Vue detail and sandbox checks passed')

  const smokeSuffix = String(Date.now())
  const inboxName = `IPC Inspector ${smokeSuffix}`
  const inboxAddress = `ipc-inspector+${smokeSuffix}@smoke.sandpost.dev`
  const inbox = await window.webContents.executeJavaScript(`(async () => {
    const deadline = Date.now() + 10000;
    const waitFor = async (predicate, message) => {
      while (Date.now() < deadline) {
        const value = predicate();
        if (value) return value;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      throw Error(message);
    };
    const trigger = document.querySelector('[aria-label="New folder"]');
    if (!trigger) {
      const snapshot = [...document.querySelectorAll('[aria-label], [data-slot="sidebar-group-action"], [data-sidebar="group-action"]')]
        .map((item) => ({ tag: item.tagName, label: item.getAttribute('aria-label'), title: item.getAttribute('title'), slot: item.getAttribute('data-slot'), sidebar: item.getAttribute('data-sidebar'), text: item.textContent?.trim().slice(0, 50), html: item.outerHTML.slice(0, 180) }))
        .slice(0, 50);
      throw Error('New folder menu action is missing; sidebar snapshot: ' + JSON.stringify(snapshot));
    }
    trigger.click();
    const action = await waitFor(() => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent?.includes('Address inbox')), 'Address inbox action did not open');
    action.click();
    const form = await waitFor(() => document.querySelector('#inbox-name')?.closest('form'), 'Inbox creation dialog did not open');
    const setInput = async (selector, value) => {
      const input = document.querySelector(selector);
      if (!(input instanceof HTMLInputElement)) throw Error('Inbox form input is missing: ' + selector);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (input.value !== value) throw Error('Inbox input lost its value: ' + selector);
    };
    await setInput('#inbox-name', ${JSON.stringify(inboxName)});
    await setInput('#inbox-address', ${JSON.stringify(inboxAddress)});
    await waitFor(() => !form.querySelector('button[type="submit"]')?.disabled, 'Inbox form input updates did not reach the submit action');
    form.requestSubmit();
    await waitFor(() => document.querySelector('[aria-label="Messages"] h1')?.textContent?.trim() === ${JSON.stringify(inboxName)}, 'Created inbox was not selected in the Vue message list');
    const created = (await window.sandpost.inboxes.list()).find((item) => item.name === ${JSON.stringify(inboxName)});
    if (!created) throw Error('Created inbox was missing from inbox list IPC');
    return { id: created.id, name: created.name, address: created.address };
  })()`)
  if (inbox.name !== inboxName || inbox.address !== inboxAddress) throw new Error('Inbox UI returned unexpected details')
  console.log('[desktop-smoke] inbox created through Vue dialog')

  console.log('[desktop-smoke] checking inbox list and empty filtered list IPC')
  await window.webContents.executeJavaScript(`(async (expectedId, expectedName, expectedAddress) => {
    const api = window.sandpost;
    const inboxes = await api.inboxes.list();
    const created = inboxes.find((item) => item.id === expectedId);
    if (!inboxes.some((item) => item.system) || !created || created.name !== expectedName || created.address !== expectedAddress) throw Error('Inbox list IPC did not return the created inbox');
    if ((await api.messages.list({ inboxId: expectedId, limit: 100 })).length) throw Error('New inbox unexpectedly contains messages before its SMTP fixture');
  })(${JSON.stringify(inbox.id)}, ${JSON.stringify(inboxName)}, ${JSON.stringify(inboxAddress)})`)
  console.log('[desktop-smoke] inbox list and filtered list IPC passed')

  const attachmentSubject = `Electron attachment smoke ${smokeSuffix}`
  const attachmentBody = `global body search marker ${smokeSuffix}`
  const attachmentRaw = Buffer.from([
    `From: Smoke <smoke@example.test>\r\nTo: Inspector <${inboxAddress}>\r\nSubject: ${attachmentSubject}\r\nMIME-Version: 1.0\r\n`,
    'Content-Type: multipart/mixed; boundary="sandpost-attachment-boundary"\r\n\r\n',
    '--sandpost-attachment-boundary\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n',
    `${attachmentBody}\r\n`,
    '--sandpost-attachment-boundary\r\nContent-Type: application/octet-stream; name="fixture.bin"\r\n',
    'Content-Disposition: attachment; filename="fixture.bin"\r\nContent-Transfer-Encoding: base64\r\n\r\n',
    `${attachmentBytes.toString('base64')}\r\n`,
    '--sandpost-attachment-boundary--\r\n',
  ].join(''))
  await window.webContents.executeJavaScript(`void (window.__sandpostSmokeEvent = new Promise((resolve) => { window.__sandpostSmokeResolveMessage = resolve; }))`)
  console.log('[desktop-smoke] sending second SMTP fixture to the created inbox')
  await sendSmtpMessage(smtpAddress, attachmentRaw, inboxAddress)
  console.log('[desktop-smoke] second SMTP fixture accepted; waiting for event')
  const attachmentEvent = await window.webContents.executeJavaScript(`Promise.race([
    window.__sandpostSmokeEvent,
    new Promise((_, reject) => setTimeout(() => reject(Error('attachment message event timed out')), 20000))
  ])`) as Extract<WireDesktopEvent, { type: 'message' }>
  console.log('[desktop-smoke] second message event received; checking new IPC operations')
  const attachmentResult = await window.webContents.executeJavaScript(`(async (id, expectedSeq, expectedInbox, expectedSubject, expectedBody, expectedBytes) => {
    const api = window.sandpost;
    const all = await api.messages.list({ limit: 100 });
    const summary = all.find((row) => row.id === id);
    const filtered = await api.messages.list({ inboxId: expectedInbox, limit: 100 });
    const searched = await api.messages.search(expectedBody);
    const detail = await api.messages.get(id);
    if (!summary || summary.seq !== expectedSeq || summary.subject !== expectedSubject) throw Error('Message list IPC missed the second SMTP fixture');
    if (filtered.length !== 1 || filtered[0]?.id !== id) throw Error('Inbox-filtered list IPC returned unexpected messages');
    if (!searched.some((row) => row.id === id)) throw Error('Global body search IPC missed the second SMTP fixture');
    if (detail.attachments.length !== 1 || detail.attachments[0]?.filename !== 'fixture.bin') throw Error('Attachment metadata IPC did not return the MIME attachment');
    const decoded = await api.messages.getAttachment(id, 0);
    const bytes = Array.from(decoded);
    if (JSON.stringify(bytes) !== JSON.stringify(expectedBytes)) throw Error('Attachment IPC changed the decoded MIME bytes');
    let invalidOrdinalRejected = false;
    try { await api.messages.getAttachment(id, 1); } catch { invalidOrdinalRejected = true; }
    if (!invalidOrdinalRejected) throw Error('Attachment IPC accepted an invalid ordinal');
    return { id, bytes };
  })(${JSON.stringify(attachmentEvent.id)}, ${attachmentEvent.seq}, ${JSON.stringify(inbox.id)}, ${JSON.stringify(attachmentSubject)}, ${JSON.stringify(attachmentBody)}, ${JSON.stringify([...attachmentBytes])})`) as { id: string; bytes: number[] }
  if (!Buffer.from(attachmentResult.bytes).equals(attachmentBytes)) throw new Error('Decoded attachment IPC bytes differ from the MIME fixture')
  console.log('[desktop-smoke] filtered list, global search, decoded bytes, and invalid ordinal checks passed')

  console.log('[desktop-smoke] switching to Inbox for cross-inbox UI search')
  await window.webContents.executeJavaScript(`(() => {
    const link = [...document.querySelectorAll('a')].find((item) => item.textContent?.trim() === 'Inbox');
    if (!link) throw Error('Inbox navigation item is missing');
    link.click();
  })(); new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const poll = () => {
      if (document.querySelector('[aria-label="Messages"] h1')?.textContent?.trim() === 'Inbox') return resolve(true);
      if (Date.now() >= deadline) return reject(Error('Inbox did not open'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const deadline = Date.now() + 10000;
    const poll = () => {
      if (document.querySelector('[aria-label="Messages"] h1')?.textContent?.trim() === 'Inbox') return resolve(true);
      if (Date.now() >= deadline) return reject(Error('Inbox message heading did not load'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  console.log('[desktop-smoke] Inbox selected; searching globally for the attachment body')
  await window.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('input[aria-label="Search mail"]');
    if (!(input instanceof HTMLInputElement)) throw Error('Global search input is missing');
    input.value = ${JSON.stringify(attachmentBody)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })(); new Promise((resolve, reject) => {
    const deadline = Date.now() + 10000;
    const poll = () => {
      const result = [...document.querySelectorAll('[role="option"]')].find((item) => item.textContent?.includes(${JSON.stringify(attachmentSubject)}));
      if (result) { result.click(); return resolve(true); }
      if (Date.now() >= deadline) return reject(Error('Global search UI did not find the attachment body across inboxes'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const deadline = Date.now() + 10000;
    const poll = () => {
      const heading = document.querySelector('[aria-label="Messages"] h1')?.textContent?.trim();
      const title = document.querySelector('[aria-label="Message detail"] h2')?.textContent?.trim();
      if (heading === ${JSON.stringify(inboxName)} && title === ${JSON.stringify(attachmentSubject)}) return resolve(true);
      if (Date.now() >= deadline) return reject(Error('Global search result did not open in its matching inbox and inspector'));
      setTimeout(poll, 40);
    };
    poll();
  })`)
  console.log('[desktop-smoke] global UI search opened the fixture in its matching inbox; moving it to Trash')
  await window.webContents.executeJavaScript(`(() => {
    const button = document.querySelector('[aria-label="Message detail"] button[aria-label="Move email to Trash"]');
    if (!button) throw Error('Move email to Trash control is missing');
    button.click();
  })()`)
  await window.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const deadline = Date.now() + 10000;
    const poll = async () => {
      try {
        const rows = await window.sandpost.messages.list({ inboxId: ${JSON.stringify(inbox.id)}, limit: 100 });
        const exists = rows.some((item) => item.id === ${JSON.stringify(attachmentResult.id)});
        if (!exists && ![...document.querySelectorAll('[data-message-id]')].some((item) => item.textContent?.includes(${JSON.stringify(attachmentSubject)}))) return resolve(true);
      } catch {}
      if (Date.now() >= deadline) return reject(Error('Moving to Trash did not remove the message from IPC and Vue list'));
      setTimeout(() => { void poll(); }, 40);
    };
    void poll();
  })`)
  const trashed = await window.webContents.executeJavaScript('window.sandpost.trash.listMessages({ limit: 100 })') as { id: string }[]
  if (!trashed.some((message) => message.id === attachmentResult.id)) throw new Error('The trashed message is not in Trash')
  console.log('[desktop-smoke] the trashed message left the IPC and Vue list')

  console.log('[desktop-smoke] checking renderer HTTP guard')
  if (blockedHttpRequests.length) throw new Error(`Renderer attempted HTTP: ${blockedHttpRequests.join(', ')}`)
  await window.webContents.executeJavaScript('window.__sandpostSmokeStop?.()')
  await window.webContents.executeJavaScript('window.sandpost.logout()')
  const clearedCookies = await session.defaultSession.cookies.get({
    url: `http://${runtime.httpAddress}`, name: 'sandpost-session',
  })
  if (clearedCookies.length || await runtime.rememberedSessionToken() !== null) {
    throw new Error('Electron logout did not clear the remembered session')
  }
  console.log('[desktop-smoke] closing window and checking destroyed-content cleanup')
  const webContents = window.webContents
  const closed = new Promise<void>((resolve) => window.once('closed', resolve))
  const destroyed = new Promise<void>((resolve) => webContents.once('destroyed', resolve))
  window.close()
  await Promise.all([closed, destroyed])
  if (!window.isDestroyed() || !webContents.isDestroyed()) throw new Error('Desktop window did not finish closing')
  console.log('PASS: Electron SMTP/native IPC/Vue smoke (including window close)')
}

/**
 * Everything the captured screens show. All names, companies and addresses are invented.
 */

export const OWNER = { name: 'Alex Morgan', email: 'alex@acme.test' }

export const USERS = [
  { name: 'Priya Shah', email: 'priya@acme.test', role: 'member', mail_access: 'scoped' },
  { name: 'Tom Becker', email: 'tom@acme.test', role: 'member', mail_access: 'scoped' },
  { name: 'Sofia Marin', email: 'sofia@acme.test', role: 'member', mail_access: 'all' },
  { name: 'Noah Kim', email: 'noah@acme.test', role: 'viewer', mail_access: 'scoped' },
  { name: 'QA Bot', email: 'qa@acme.test', role: 'viewer', mail_access: 'all' }
]

/**
 * A scope, the name of the scope that contains it and the users who can see its mail.
 */
export interface SampleScope {
  name: string
  parent?: string
  description: string
  filter: string
  users: string[]
}

export const SCOPES: SampleScope[] = [
  {
    name: 'Acme Shop',
    description: 'Everything the storefront sends',
    filter: 'from.domain == "shop.acme.test"',
    users: ['Priya Shah']
  },
  {
    name: 'Orders',
    parent: 'Acme Shop',
    description: 'Receipts and shipping',
    filter: 'subject contains "order"',
    users: ['Noah Kim']
  },
  {
    name: 'Billing',
    parent: 'Acme Shop',
    description: 'Invoices and failed payments',
    filter: 'from.address matches "billing@*"',
    users: []
  },
  {
    name: 'Acme App',
    description: 'Accounts, sign-in and invites',
    filter: 'from.domain == "app.acme.test"',
    users: ['Tom Becker']
  },
  {
    name: 'Newsletter',
    description: 'Campaigns',
    filter: 'from.domain == "news.acme.test"',
    users: ['Priya Shah']
  }
]

export const SMART_FOLDERS = [
  { name: 'Failed payments', icon: 'credit-card', filter: 'subject contains "failed"' },
  { name: 'With attachments', icon: 'paperclip', filter: 'has_attachments == true' },
  { name: 'Sign-in emails', icon: 'key-round', filter: 'subject contains "code" or subject contains "Verify"' }
]

export const PERSONAS = [
  {
    name: 'Impatient Ivy',
    address: 'ivy@personas.test',
    icon: 'zap',
    script: '// Opens everything, clicks at once\nopen;\nclick link(text: "*");'
  },
  {
    name: 'Careful Carl',
    address: 'carl@personas.test',
    icon: 'glasses',
    script: `// Reads first, then decides
wait 3s;
open;

if (subject contains "Verify") {
  wait 2s;
  click link(text: "Verify*");
} else if (subject contains "order") {
  click link(text: "Track*");
} else {
  // Not interested
  click link(text: "Unsubscribe");
}`
  },
  {
    name: 'Ghost Gary',
    address: 'gary@personas.test',
    icon: 'ghost',
    script: '// Never opens anything\nwait 5s;'
  }
]

/**
 * An email the sample application sends. `link` is the label of its button.
 */
export interface SampleMessage {
  from: string
  to: string
  subject: string
  color: string
  company: string
  heading: string
  body: string
  link: string
  receipt?: boolean
}

const SHOP = { company: 'Acme Shop', color: '#1f6f54' }
const APP = { company: 'Acme App', color: '#1d4fa8' }
const NEWS = { company: 'Acme News', color: '#c2571a', from: 'Acme News <hello@news.acme.test>' }
const ORDERS = 'Acme Shop <orders@shop.acme.test>'
const BILLING = 'Acme Shop <billing@shop.acme.test>'
const TEAM = 'Acme App <team@app.acme.test>'

/**
 * The messages in sending order: the last one is the first in the inbox.
 */
export const MESSAGES: SampleMessage[] = [
  // Written to go just over the threshold of SpamAssassin: "Dear friend" alone counts for half of it.
  {
    ...NEWS,
    to: 'lena@customer.test',
    subject: 'LAST CHANCE: 90% OFF EVERYTHING!!!',
    heading: 'Act now! Offer expires today',
    body: '<p>Dear friend, buy now and save big money. 100% satisfaction guaranteed, money back guarantee. No credit card required!</p>',
    link: 'Click here'
  },
  {
    ...NEWS,
    to: 'carl@personas.test',
    subject: 'The winter sale starts now',
    heading: 'Up to 40% off, until Sunday',
    body: '<p>Jackets, boots and everything for the snow.</p>',
    link: 'Shop the sale'
  },
  {
    ...APP,
    from: TEAM,
    to: 'noah@customer.test',
    subject: 'Sofia invited you to the Design workspace',
    heading: 'You have a new workspace',
    body: '<p>Sofia Marin invited you to <b>Design</b>.</p>',
    link: 'Join workspace'
  },
  {
    ...SHOP,
    from: ORDERS,
    to: 'carl@personas.test',
    subject: 'Your order #4815 has shipped',
    heading: 'It is on its way',
    body: '<p>Your parcel left the warehouse this morning.</p>',
    link: 'Track parcel'
  },
  {
    ...SHOP,
    from: BILLING,
    to: 'lena@customer.test',
    subject: 'Invoice 2026-0342',
    heading: 'Invoice 2026-0342',
    body: '<p>Thanks for your purchase. The PDF is attached.</p>',
    link: 'View invoice',
    receipt: true
  },
  {
    ...APP,
    from: 'Acme App <security@app.acme.test>',
    to: 'tom@customer.test',
    subject: 'Your sign-in code is 402 815',
    heading: '402 815',
    body: '<p>Enter this code to sign in. It expires in ten minutes.</p>',
    link: 'Open Acme'
  },
  {
    ...SHOP,
    color: '#b3372b',
    from: BILLING,
    to: 'lena@customer.test',
    subject: 'Payment failed for invoice 2026-0339',
    heading: 'Your card was declined',
    body: '<p>We could not charge the card ending in 0000.</p>',
    link: 'Update card'
  },
  {
    ...NEWS,
    to: 'ivy@personas.test',
    subject: 'Five trails for a long weekend',
    heading: 'Five trails for a long weekend',
    body: '<p>Short drives, big views, no crowds.</p>',
    link: 'Read the guide'
  },
  {
    ...NEWS,
    to: 'gary@personas.test',
    subject: 'We miss you, Gary',
    heading: 'It has been a while',
    body: '<p>Here is 10% off to say hello again.</p>',
    link: 'Come back'
  },
  {
    ...APP,
    from: TEAM,
    to: 'ivy@personas.test',
    subject: 'Welcome to Acme, Ivy',
    heading: 'Welcome aboard',
    body: '<p>Three small steps and you are ready.</p>',
    link: 'Get started'
  },
  {
    ...APP,
    from: TEAM,
    to: 'carl@personas.test',
    subject: 'Verify your email address',
    heading: 'One click and you are in',
    body: '<p>Confirm this address to activate your account.</p>',
    link: 'Verify email'
  },
  {
    ...SHOP,
    from: ORDERS,
    to: 'carl@personas.test',
    subject: 'Thanks for your order #4821',
    heading: 'Thanks, Carl. We are packing it now.',
    body: '<p>Order <b>#4821</b>, placed today.</p>',
    link: 'Track order',
    receipt: true
  }
]

/**
 * The message that arrives for Careful Carl during the tour.
 */
export const ARRIVING_MESSAGE: SampleMessage = {
  ...APP,
  from: TEAM,
  to: 'carl@personas.test',
  subject: 'Verify your new address',
  heading: 'Confirm your new address',
  body: '<p>You changed the email of your Acme account. Confirm it to keep signing in.</p>',
  link: 'Verify email'
}

const RECEIPT_LINES = [
  ['Trail backpack 28L', '$89.00'],
  ['Steel bottle', '$24.00'],
  ['Shipping', 'Free'],
  ['<b>Total</b>', '<b>$113.00</b>']
]

/**
 * Build the HTML body of a sample message, with its links and tracking pixel on `siteUrl`.
 */
export function messageHtml(message: SampleMessage, siteUrl: string): string {
  const receiptRows = RECEIPT_LINES.map(
    ([item, price]) =>
      `<tr><td style="padding:10px 0;border-bottom:1px solid #eee">${item}</td><td align="right" style="border-bottom:1px solid #eee">${price}</td></tr>`
  ).join('')
  const receipt = message.receipt
    ? `<table width="100%" style="font-size:15px;border-collapse:collapse">${receiptRows}</table>`
    : ''
  return `<html><body style="margin:0;background:#f3f1ec;font-family:Helvetica,Arial,sans-serif;color:#1c1c1c"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px"><table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border-radius:14px;overflow:hidden"><tr><td style="background:${message.color};padding:38px 36px;color:#fff"><div style="font-size:14px;font-weight:bold;opacity:.85">${message.company}</div><div style="font-size:34px;line-height:1.12;font-weight:bold;margin-top:14px">${message.heading}</div></td></tr><tr><td style="padding:30px 36px;font-size:16px;line-height:1.6">${message.body}${receipt}<p style="margin:28px 0 8px"><a href="${siteUrl}/go" style="background:${message.color};color:#fff;text-decoration:none;padding:14px 24px;border-radius:9px;font-weight:bold;display:inline-block">${message.link}</a></p></td></tr><tr><td style="padding:18px 36px 28px;font-size:12px;color:#777">Acme Inc. · <a href="${siteUrl}/unsubscribe" style="color:#777">Unsubscribe</a><img src="${siteUrl}/pixel.svg" width="1" height="1" alt=""></td></tr></table></td></tr></table></body></html>`
}

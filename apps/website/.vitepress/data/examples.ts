/**
 * One way to point an application at Sandpost's default address.
 */
export interface Example {
  id: string
  label: string
  code: string
}

export const examples: readonly Example[] = [
  {
    id: 'node',
    label: 'Node.js',
    code: `import nodemailer from 'nodemailer'

const mail = nodemailer.createTransport({
  host: '127.0.0.1',
  port: 1025,
})

await mail.sendMail({
  from: 'shop@example.com',
  to: 'ada@example.com',
  subject: 'Your order is on its way',
  text: 'It will not get far.',
})`,
  },
  {
    id: 'laravel',
    label: 'Laravel',
    code: `# .env
MAIL_MAILER=smtp
MAIL_HOST=127.0.0.1
MAIL_PORT=1025`,
  },
  {
    id: 'python',
    label: 'Python',
    code: `import smtplib
from email.message import EmailMessage

mail = EmailMessage()
mail['From'] = 'shop@example.com'
mail['To'] = 'ada@example.com'
mail['Subject'] = 'Your order is on its way'
mail.set_content('It will not get far.')

with smtplib.SMTP('127.0.0.1', 1025) as server:
    server.send_message(mail)`,
  },
]

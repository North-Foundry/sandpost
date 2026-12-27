/**
 * One way to point an application at Sandpost on a server of the team. A server that others can reach
 * asks for a name and a password, so every example has them.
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
  host: 'my-sandpost.example.com',
  port: 1025,
  auth: {
    user: 'my-app',
    pass: 'my-password',
  },
})

await mail.sendMail(message)`,
  },
  {
    id: 'laravel',
    label: 'Laravel',
    code: `# .env
MAIL_MAILER=smtp
MAIL_HOST=my-sandpost.example.com
MAIL_PORT=1025
MAIL_USERNAME=my-app
MAIL_PASSWORD=my-password`,
  },
  {
    id: 'python',
    label: 'Python',
    code: `import smtplib

with smtplib.SMTP('my-sandpost.example.com', 1025) as mail:
    mail.login('my-app', 'my-password')
    mail.send_message(message)`,
  },
  {
    id: 'rails',
    label: 'Rails',
    code: `# config/environments/staging.rb
config.action_mailer.delivery_method = :smtp
config.action_mailer.smtp_settings = {
  address: 'my-sandpost.example.com',
  port: 1025,
  user_name: 'my-app',
  password: 'my-password',
  authentication: :plain
}`,
  },
  {
    id: 'django',
    label: 'Django',
    code: `# settings.py
EMAIL_HOST = 'my-sandpost.example.com'
EMAIL_PORT = 1025
EMAIL_HOST_USER = 'my-app'
EMAIL_HOST_PASSWORD = 'my-password'`,
  },
  {
    id: 'spring',
    label: 'Spring Boot',
    code: `# application.properties
spring.mail.host=my-sandpost.example.com
spring.mail.port=1025
spring.mail.username=my-app
spring.mail.password=my-password
spring.mail.properties.mail.smtp.auth=true`,
  },
  {
    id: 'symfony',
    label: 'Symfony',
    code: `# .env
MAILER_DSN=smtp://my-app:my-password@my-sandpost.example.com:1025`,
  },
  {
    id: 'dotnet',
    label: '.NET',
    code: `using System.Net;
using System.Net.Mail;

var mail = new SmtpClient("my-sandpost.example.com", 1025)
{
    Credentials = new NetworkCredential("my-app", "my-password"),
};`,
  },
  {
    id: 'wordpress',
    label: 'WordPress',
    code: `add_action('phpmailer_init', function ($mail) {
    $mail->isSMTP();
    $mail->Host = 'my-sandpost.example.com';
    $mail->Port = 1025;
    $mail->SMTPAuth = true;
    $mail->Username = 'my-app';
    $mail->Password = 'my-password';
});`,
  },
  {
    id: 'php',
    label: 'PHP',
    code: `use PHPMailer\\PHPMailer\\PHPMailer;

$mail = new PHPMailer(true);
$mail->isSMTP();
$mail->Host = 'my-sandpost.example.com';
$mail->Port = 1025;
$mail->SMTPAuth = true;
$mail->Username = 'my-app';
$mail->Password = 'my-password';`,
  },
]

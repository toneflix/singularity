import type { SentMessageInfo, Transport } from 'nodemailer'
import type Mail from 'nodemailer/lib/mailer/index.js'
import type MailMessage from 'nodemailer/lib/mailer/mail-message.js'

const ADDRESS = 'https://api.resend.com/emails'

const written = ({ name, address }: Mail.Address) => (name ? `"${name.replace(/["\\]/g, '')}" <${address}>` : address)

/** Sends Nodemailer messages through Resend over HTTPS, which works where SMTP is blocked. */
export class ResendTransport implements Transport<SentMessageInfo> {
  readonly name = 'resend'
  readonly version = '1.0.0'
  private readonly key: string

  constructor(key: string) {
    this.key = key
  }

  send(mail: MailMessage, done: (e: Error | null, info: SentMessageInfo) => void) {
    this.post(mail).then(
      (messageId) => done(null, { messageId } as SentMessageInfo),
      (e: Error) => done(e, {} as SentMessageInfo),
    )
  }

  private async post({ data, message }: MailMessage): Promise<string> {
    const { from, to } = message.getAddresses() as { from?: Mail.Address[]; to?: Mail.Address[] }

    const response = await fetch(ADDRESS, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: from?.map(written)[0],
        to: to?.map(written),
        subject: data.subject,
        text: data.text,
        html: data.html,
      }),
      signal: AbortSignal.timeout(15_000),
    })

    const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string }

    if (!response.ok || !body.id) throw new Error(`Resend said no (${response.status}): ${body.message ?? 'no reason'}`)

    return body.id
  }
}

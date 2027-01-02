import { createTransport, type Transporter } from 'nodemailer'
import { SendPulseTransport } from 'nodemailer-sendpulse-transport'
import type { MailConfig } from '../../config.ts'
import type { Letter } from './letters.ts'
import { ResendTransport } from './resend.ts'
import { Sorry } from '../../sorry.ts'

const PATIENCE = 15_000

export interface Mailer {
  send(to: string, letter: Letter): Promise<void>
}

function transportFor(cfg: MailConfig): Transporter {
  switch (cfg.provider) {
    case 'resend':
      return createTransport(new ResendTransport(cfg.key))
    case 'sendpulse':
      return createTransport(
        new SendPulseTransport(
          cfg.key ? { apiKey: cfg.key } : { clientId: cfg.clientId, clientSecret: cfg.clientSecret },
        ),
      )
    case 'smtp':
      return createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.port === 465,
        requireTLS: !!cfg.user,
        ...(cfg.user ? { auth: { user: cfg.user, pass: cfg.password } } : {}),
        connectionTimeout: PATIENCE,
        greetingTimeout: PATIENCE,
        socketTimeout: PATIENCE,
      })
  }
}

class Post implements Mailer {
  private readonly from: string
  private readonly transport: Transporter

  constructor(cfg: MailConfig) {
    this.from = cfg.from
    this.transport = transportFor(cfg)
  }

  async send(address: string, { subject, text, html }: Letter) {
    try {
      await this.transport.sendMail({ from: this.from, to: { name: '', address }, subject, text, html })
    } catch (e) {
      console.error('Could not send an email:', (e as Error).message)
      throw new Sorry('We couldn’t send you an email just now. Check the address, or try again in a few minutes.')
    }
  }
}

export const openMailer = (cfg: MailConfig | null): Mailer | null => (cfg ? new Post(cfg) : null)

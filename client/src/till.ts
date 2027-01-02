import type { Checkout } from '@singularity/shared'

const SCRIPT = 'https://checkout.flutterwave.com/v3.js'

interface FlutterwaveOptions {
  public_key: string
  tx_ref: string
  amount: number
  currency: string
  payment_options: string
  /** Renews it by itself, and only takes cards. */
  payment_plan?: number
  customer: { email: string }
  customizations: { title: string; description: string; logo: string }
  meta: Record<string, string>
  /** Runs once it's paid, with the checkout still open. */
  callback: () => void
  /** Runs when they close the checkout, but not when we do. */
  onclose: () => void
}

type OpenCheckout = (options: FlutterwaveOptions) => { close: () => void }

declare global {
  interface Window {
    FlutterwaveCheckout?: OpenCheckout
  }
}

/** Opens Flutterwave's checkout over the game. Its script only loads when someone looks at plans or the shop. */
class Till {
  private opening: Promise<OpenCheckout> | null = null

  /** Loads the checkout ahead of time, so it opens right away. */
  async ready() {
    await (this.opening ??= this.load())
  }

  /** Resolves to whether they paid once the checkout closes. Fails when it can't open. Only takes cards. */
  async open({ key, reference, amount, currency, email, about, app, paymentPlan }: Checkout): Promise<boolean> {
    const flutterwave = await (this.opening ??= this.load())

    return new Promise((done) => {
      const checkout = flutterwave({
        public_key: key,
        tx_ref: reference,
        amount,
        currency,
        payment_options: 'card',
        ...(paymentPlan ? { payment_plan: paymentPlan } : {}),
        customer: { email },
        customizations: { title: 'Kin Singularity', description: about, logo: `${location.origin}/apple-touch-icon.png` },
        meta: { app },
        callback: () => {
          checkout.close()
          done(true)
        },
        onclose: () => done(false),
      })
    })
  }

  private load() {
    return new Promise<OpenCheckout>((done, failed) => {
      const script = document.createElement('script')
      const fail = () => {
        this.opening = null
        script.remove()
        failed(new Error('Flutterwave didn’t load.'))
      }

      script.src = SCRIPT
      script.onload = () => (window.FlutterwaveCheckout ? done(window.FlutterwaveCheckout) : fail())
      script.onerror = fail
      document.head.append(script)
    })
  }
}

export const till = new Till()

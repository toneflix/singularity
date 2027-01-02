export interface Letter {
  subject: string
  text: string
  html: string
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** "12345678" as "1234 5678". */
const spaced = (digits: string) => `${digits.slice(0, 4)} ${digits.slice(4)}`

function letter(subject: string, before: string[], digits: string | null, after: string[]): Letter {
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5">${escape(s)}</p>`
  const big = digits
    ? `<p style="margin:0 0 16px;padding:14px;border-radius:14px;background:#ffcd1f;color:#4a2c00;text-align:center;font:700 28px monospace;letter-spacing:2px">${spaced(digits)}</p>`
    : ''

  return {
    subject,
    text: [...before, ...(digits ? [spaced(digits)] : []), ...after, 'Kin Singularity'].join('\n\n'),
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#8fd6ff;font-family:Nunito,Arial,sans-serif"><div style="max-width:440px;margin:auto;padding:24px;border-radius:20px;background:#1270d6;color:#fff"><h1 style="margin:0 0 16px;font-size:22px">Kin Singularity</h1>${before.map(p).join('')}${big}${after.map(p).join('')}</div></body></html>`,
  }
}

const IGNORE = 'If this wasn’t you, you can ignore this email. Nothing happens without the code.'

export const welcomeLetter = (name: string, digits: string) =>
  letter(
    'Your code for Kin Singularity',
    [`Hi ${name}. Type this code into the game to finish creating your account.`],
    digits,
    ['It works for 15 minutes.', IGNORE],
  )

export const alreadyHereLetter = (name: string) =>
  letter(
    'You already have an account',
    [
      `Hi ${name}. Someone just tried to sign up with this email address, but you already have an account.`,
      'If it was you, sign in instead. If you’ve forgotten your password, choose “I’ve forgotten my password”.',
    ],
    null,
    ['If it wasn’t you, you don’t need to do anything.'],
  )

export const connectedLetter = (name: string, service: string) =>
  letter(
    `You can now sign in with ${service}`,
    [`Hi ${name}. Someone just signed in with ${service} using this email address, so we’ve added it to your account.`],
    null,
    ['If it wasn’t you, remove it in Settings, then set a new password from the sign-in screen.'],
  )

export const resetLetter = (name: string, digits: string) =>
  letter(
    'Your code to set a new password',
    [`Hi ${name}. Type this code into the game to set a new password.`],
    digits,
    ['It works for 15 minutes.', IGNORE],
  )

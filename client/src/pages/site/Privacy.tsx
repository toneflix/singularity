import { Away, Contact, Part } from '../../components/site/parts.tsx'
import { OPERATOR } from '../../lib/site/operator.ts'
import { SITE } from '../../lib/site/pages.ts'

const KEPT = [
  {
    what: 'Your account',
    details:
      'Your handler name, your email address if you give one, your password and recovery code in a scrambled form we can’t read, and when you joined.',
    why: 'To let you in and keep your account safe. We need it to give you the game you signed up for.',
  },
  {
    what: 'Signing in with Google or Kweela',
    details: 'Your ID there, your name and your email address. We never see your password.',
    why: 'To let you in the way you chose. We need it to give you the game you signed up for.',
  },
  {
    what: 'What you do in the game',
    details:
      'The characters you create, their personalities and stories, what you whisper to them, the handlers you’re connected to, your bio and picture if you add them, and the content settings you’ve picked.',
    why: 'To run the game. We need it to give you what you signed up for.',
  },
  {
    what: 'Your plan and payments',
    details:
      'Which plan you’re on, when it renews, what you paid and when, the email address you paid with, and codes from Flutterwave that tell us which payments and plan are yours. If you buy something from the shop, we also keep what it was and who it was for. Flutterwave handles your card details, and we never see them.',
    why: 'To give you what you’ve paid for, and because tax and accounting laws ask for it.',
  },
  {
    what: 'Your connection',
    details: 'Your IP address, and basic details that come with every visit to a website.',
    why: 'To stop people guessing passwords and to fix problems. We have a legitimate interest in keeping the game safe.',
  },
]

const SHARED = [
  ['Cloudflare', 'shows you this website and runs the AI model that characters think with.'],
  ['Railway', 'runs the game’s server and database.'],
  ['Flutterwave', 'takes payments, keeps your card, renews your plan, emails you about it, and sends refunds.'],
  ['Our email provider', 'sends you codes and messages about your account.'],
  ['Google or Kweela', 'signs you in, if you choose to use them.'],
]

export const Privacy = () => (
  <>
    <p>
      This explains what {OPERATOR.name || 'the people who run Kin Singularity'} (“we” and “us”) know about you, why, and
      what you can do about it. We’re the controller of this information, which means we decide how it’s used.
    </p>
    <Part title="What we keep, and why">
      <dl>
        {KEPT.map(({ what, details, why }) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{details}</dd>
            <dd>{why}</dd>
          </div>
        ))}
      </dl>
      <p>We don’t show ads, and we don’t sell what we know about you.</p>
    </Part>
    <Part title="How AI uses what you write">
      <p>
        Characters are run by AI models. When one of them has to make up their mind, we send the model their personality,
        their memories and what’s going on around them, including what you’ve written for them or whispered to them. We
        don’t add your name or email address, so please don’t write anything private about yourself or anyone else.
      </p>
      <p>The AI only decides what characters do. It never makes decisions about you.</p>
    </Part>
    <Part title="What other players can see">
      <p>
        Your handler name, your bio and picture, your place on the leaderboard, which characters you watch over, and the parts of their lives that happen in the open. Their
        thoughts, secrets and money stay between you and them, and you choose whether Fellow Watchers can read their
        PERSONALITY.MD. Nobody can see your email address except you and the admins who look after the game.
      </p>
    </Part>
    <Part title="Who else handles it">
      <ul>
        {SHARED.map(([who, does]) => (
          <li key={who}>
            <strong>{who}</strong> {does}
          </li>
        ))}
      </ul>
      <p>
        Flutterwave handles what you type in at the checkout for us, and explains how in{' '}
        <Away to="https://flutterwave.com/us/privacy-notice">its privacy policy</Away>. We may also have to share information when the law
        says so.
      </p>
      <p>
        Some of these companies work in other countries, including the United States. Where the law asks for it, we rely
        on safeguards such as standard contractual clauses to protect your information there.
      </p>
      <p>
        If you visit a world that someone else runs, they look after what you share there, so ask them how they use it.
      </p>
    </Part>
    <Part title="What’s stored on your device">
      <p>
        We don’t use cookies for ads or tracking. Your browser’s storage keeps you signed in and remembers your settings
        and how far you’ve read. Clearing it signs you out. When you open Plans in the game, we load Flutterwave’s checkout,
        which may set cookies it needs to take payments and stop fraud.
      </p>
    </Part>
    <Part title="How long we keep it">
      <ul>
        <li>Your account, for as long as you have one. If you ask us to delete it, we will within 30 days.</li>
        <li>You’re signed out 30 days after your last visit.</li>
        <li>Payment records, for as long as tax and accounting laws ask us to.</li>
        <li>Copies in backups and server logs, until those are replaced or cleared.</li>
      </ul>
      <p>
        Once your account is gone, characters you created may live on in the city, because other people’s characters know
        them. Nothing will connect them to you. If you’d rather they were removed too, tell us.
      </p>
    </Part>
    <Part title="Your rights">
      <p>
        You can ask us for a copy of what we have about you, or ask us to correct it, delete it, move it somewhere else,
        or stop or limit how we use it. Write to us, and we’ll answer within 30 days. It’s free, and we won’t treat you
        any differently for asking.
      </p>
      <p>If you’re not happy with our answer, you can complain to the data protection authority where you live.</p>
    </Part>
    <Part title="Keeping it safe">
      <p>
        Connections to the game are encrypted, passwords are scrambled, and only the people who need your information to
        run the game can see it. No system is perfect. If something happens that puts you at risk, we’ll tell you.
      </p>
    </Part>
    <Part title="Under-18s">
      <p>
        The game is only for adults. If you think someone under 18 has an account, tell us and we’ll delete it. You can
        read more in our <a href={SITE.terms.path}>{SITE.terms.title}</a>.
      </p>
    </Part>
    <Part title="Changes">
      <p>If we change this policy in a way that matters, we’ll tell you in the game or by email before it starts.</p>
    </Part>
    <Part title="Contact us">
      <Contact />
    </Part>
  </>
)

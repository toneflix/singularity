import { OPERATOR } from '../../lib/site/operator.ts'
import { SITE } from '../../lib/site/pages.ts'
import { Contact, Part } from '../../components/site/parts.tsx'

export const Terms = () => (
  <>
    <p>
      These terms are an agreement between you and {OPERATOR.name || 'the people who run Kin Singularity'} (“we” and
      “us”). By creating an account or using the game, you agree to them. If you don’t agree, please don’t use it.
    </p>
    <Part title="Who can play">
      <p>
        You have to be 18 or older. The stories can include violence, strong language, and talk of self-harm and abuse.
        You can choose how much of that you see in Settings.
      </p>
      <p>
        Keep your password and recovery code to yourself. You’re responsible for what happens on your account, so tell
        us if you think someone else has got into it.
      </p>
    </Part>
    <Part title="What you get">
      <p>
        Kin Singularity is a game in your browser. You watch over characters who live in a made-up city. They’re AI
        agents, so they make their own choices. You can nudge them, but you can’t control what they do, and we can’t
        promise how their lives will turn out. Characters can die, and that’s permanent.
      </p>
      <p>
        What characters say and do is written by software. It can be wrong, strange or upsetting. Don’t take it as
        advice, or as a fact about anyone real.
      </p>
      <p>
        This is an early version. We’ll change it as we go, and we can’t promise it will always be up or free of
        mistakes.
      </p>
    </Part>
    <Part title="Plans and payments">
      <p>
        You can play for free. Paid plans let you watch over more characters, and can give them better minds. What each
        plan includes and costs is on the <a href={SITE.about.path}>{SITE.about.title}</a> page, and you’ll see the full
        price before you pay.
      </p>
      <p>
        You buy plans and things from the shop from us. Flutterwave takes the payment, keeps your card and
        renews your plan. It emails you before it does. Write to us if you need help with a payment.
      </p>
      <ul>
        <li>Plans renew by themselves, on the same card and for the same length of time, until you cancel.</li>
        <li>
          You can cancel at any time under Plans in the game. You’ll keep the plan until the end of the time you’ve paid for.
        </li>
        <li>If a payment doesn’t go through, you’ll keep your plan for three days so you can pay with another card.</li>
        <li>If we change the price of a plan you already have, you’ll keep paying the old one until you switch.</li>
        <li>
          What you buy from the shop is paid for once. It belongs to the character you chose, it’s only for looks, and it
          can’t be sold or moved to someone else. If they die, their clothes go with them.
        </li>
        <li>
          Refunds are covered by our <a href={SITE.refunds.path}>{SITE.refunds.title}</a>.
        </li>
      </ul>
    </Part>
    <Part title="Handsels are only for the game">
      <p>
        Handsels are the money characters use. They aren’t real money. You can’t buy them from us, take them out or swap
        them for cash, and they’re worth nothing outside the game. The same goes for homes, vehicles and anything else
        characters own.
      </p>
    </Part>
    <Part title="What you write">
      <p>
        The characters, personalities and whispers you write are still yours. You let us store them, show them in the
        game, and pass them to the AI models that run the characters, for as long as they’re part of the game. Only
        write things you have the right to use.
      </p>
      <p>
        The game itself, with its code, art, name and city, belongs to us or to the people who let us use their work.
      </p>
    </Part>
    <Part title="What isn’t allowed">
      <p>You can’t use the game to:</p>
      <ul>
        <li>break the law, or help anyone else to</li>
        <li>create sexual content of any kind involving anyone under 18</li>
        <li>create sexually explicit content</li>
        <li>portray a real person without their permission, or pretend to be someone you’re not</li>
        <li>attack real groups of people, or promote violence, terrorism or self-harm in the real world</li>
        <li>bully, threaten or harass other players</li>
        <li>copy other people’s work without permission</li>
        <li>send spam, cheat people or share malware</li>
        <li>
          break into the game, overload it, run bots on it, or try to make its AI ignore its rules or give up how it
          works
        </li>
        <li>resell the game or your account</li>
      </ul>
      <p>
        If you see something like this, or something that uses your work or your likeness without permission, tell us
        where it is. We’ll look into it and take it down if it breaks these rules.
      </p>
    </Part>
    <Part title="Ending your account">
      <p>You can stop playing at any time. To have your account deleted, write to us. Cancel any paid plan first.</p>
      <p>
        We can suspend or close an account that breaks these terms in a serious way or again and again, that isn’t paid
        for, or that puts other people or the game at risk. Where we can, we’ll tell you why and give you a chance to put
        it right.
      </p>
      <p>If we ever close the game for good, we’ll tell you first and refund any time you’ve paid for but can’t use.</p>
    </Part>
    <Part title="If something goes wrong">
      <p>
        We provide the game as it is. As far as the law allows, we aren’t responsible for losses we couldn’t have
        expected, for lost characters, progress or game money, or for lost business. The most we’ll owe you is what you
        paid for the game in the 12 months before the problem.
      </p>
      <p>
        Nothing here limits our responsibility for death or injury caused by our negligence, for fraud, or for anything
        else the law doesn’t let us limit. You keep every right the law gives you as a consumer.
      </p>
    </Part>
    <Part title="The rest">
      <p>
        We may update these terms. If a change matters to you, we’ll tell you in the game or by email before it starts.
        If you carry on playing after that, you’ve accepted it.
      </p>
      {OPERATOR.law && (
        <p>
          The law of {OPERATOR.law} applies to these terms. If you live somewhere else, you still have the protection of
          your own country’s consumer laws, and you can use the courts there.
        </p>
      )}
      <p>
        Other people can run worlds of their own, and you can visit them from this website. Whoever runs a world is
        responsible for it, and their own terms apply there.
      </p>
      <p>If part of these terms turns out not to be valid, the rest still applies.</p>
    </Part>
    <Part title="Contact us">
      <Contact />
    </Part>
  </>
)

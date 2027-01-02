import { Contact, Part } from '../../components/site/parts.tsx'

/** How many days people have to change their mind about a payment. */
const DAYS = 14

export const Refunds = () => (
  <>
    <p>
      If you change your mind about something you’ve paid for, you can have your money back within {DAYS} days of paying. That goes for your
      first payment for a plan, for switching plans, for renewals and for things from the shop, and you don’t have to give a reason.
    </p>
    <Part title="How to ask">
      <p>
        Write to us with your handler name and the day you paid. If you can, send the reference on your receipt too.
      </p>
      <p>
        We’ll send the money back through Flutterwave to the card you paid with. Your bank can take up to 15 working days
        to show it.
      </p>
    </Part>
    <Part title="What happens to your plan">
      <p>
        The plan you were refunded for ends, and you’ll go back to the free one. Everyone you watch over stays with you,
        but you can’t add more than the free plan allows.
      </p>
    </Part>
    <Part title="What happens to things from the shop">
      <p>Whatever you were refunded for is taken back from your character’s wardrobe or home.</p>
    </Part>
    <Part title={`After ${DAYS} days`}>
      <p>
        You can still cancel whenever you like, so you won’t be charged again. You’ll keep your plan until the end of the
        time you’ve paid for. We don’t normally refund part of a month or year, but if the game was broken or you were
        charged by mistake, tell us and we’ll put it right.
      </p>
    </Part>
    <Part title="Your legal rights">
      <p>
        This is on top of the rights you have where you live, and it doesn’t take any of them away. We may turn
        down a request if there are clear signs of fraud or abuse.
      </p>
    </Part>
    <Part title="Contact us">
      <Contact />
    </Part>
  </>
)

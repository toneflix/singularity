import type { Secrets } from '../people/secrets.ts'
import type { Simulation } from '../game/sim.ts'
import {
  bankOf,
  cashOf,
  clamp,
  shape,
  warm,
  type City,
  type DilemmaName,
  type DilemmaTrigger,
  type Person,
  type Secret,
} from '../game/world.ts'

export interface Answer {
  key: string
  label: string
  /** How likely ordinary code is to pick this, given who they are. */
  pull: number
  /** What they might say without AI. */
  lines: string[]
}

interface Tools {
  city: City
  simulation: Simulation
  secrets: Secrets
}

const quote = (words: string, otherwise: string) => (words ? `“${words}”` : otherwise)

/** A moment that asks someone who they really are. Every answer costs something. */
abstract class Dilemma {
  protected readonly city: City
  protected readonly simulation: Simulation
  protected readonly secrets: Secrets

  constructor(tools: Tools) {
    this.city = tools.city
    this.simulation = tools.simulation
    this.secrets = tools.secrets
  }

  /** What's in front of them, as they'd see it. */
  abstract scene(p: Person, t: DilemmaTrigger): string

  /** Empty when the moment has passed. */
  abstract answers(p: Person, t: DilemmaTrigger): Answer[]

  abstract settle(p: Person, t: DilemmaTrigger, key: string, words: string): void

  protected other(t: DilemmaTrigger) {
    const o = this.city.state.people[t.by]

    return o?.alive ? o : null
  }

  protected third(t: DilemmaTrigger) {
    const o = t.third ? this.city.state.people[t.third] : undefined

    return o?.alive ? o : null
  }

  protected close(p: Person, o: Person) {
    return p.relationships[o.id]?.closeness ?? 0
  }

  protected secret(t: DilemmaTrigger) {
    const s = this.secrets.find(t.secret)

    return s && !s.settled ? s : null
  }

  protected calm(p: Person, by: number) {
    p.needs.calm = clamp(p.needs.calm + by, 0, 100)
  }
}

/** They've found out something that isn't about them. */
class Learned extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `You’ve found something out, and ${this.city.nameOf(t.by)} doesn’t know you know. ${this.secret(t)?.theirs ?? ''}`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const s = this.secret(t)
    const owner = this.other(t)

    if (!s || !owner || s.out) return []

    const { kind, honest, bold, social } = p.traits
    const fond = this.close(p, owner) / 60
    const wronged = this.wronged(p, s)
    const officer = this.city.living().find((o) => o.job === 'officer' && o !== p && o !== owner)
    const grown = this.city.isAdult(p) && this.city.isAdult(owner)

    return [
      {
        key: 'warn',
        label: `Tell ${owner.name} that you know`,
        pull: honest + kind + fond * 0.6,
        lines: [
          'I know. I’m not going to shout about it, but I know.',
          'You should hear this from me first. I found out.',
        ],
      },
      ...(wronged
        ? [
            {
              key: 'tell',
              label: `Tell ${wronged.name}, who deserves to know`,
              pull: honest * 1.6 + bold * 0.6 - fond,
              lines: [
                `There’s something you should know about ${owner.name}.`,
                'You’re not going to like this, but you’d want to be told.',
              ],
            },
          ]
        : []),
      { key: 'quiet', label: 'Keep it to yourself', pull: 1.5 + fond - social * 0.5, lines: [''] },
      ...(s.sort === 'crime' && officer
        ? [
            {
              key: 'report',
              label: `Report ${owner.name} to ${officer.name}`,
              pull: honest * 1.2 + bold * 0.8 - fond * 1.6 - kind * 0.5,
              lines: ['I’d like to report something. I’ve thought about it, and I would.'],
            },
          ]
        : []),
      ...(s.sort !== 'worry' && grown && this.price(owner) >= 20
        ? [
            {
              key: 'squeeze',
              label: `Ask ${owner.name} for ${this.price(owner)} handsels to keep quiet`,
              pull: 1.6 - honest * 2.4 - kind * 1.2 - fond,
              lines: ['It’d be a shame if people heard. Shame’s expensive, isn’t it?'],
            },
          ]
        : []),
    ]
  }

  private price(owner: Person) {
    return Math.min(120, Math.floor(this.city.moneyOf(owner.id) / 3))
  }

  private wronged(p: Person, s: Secret) {
    return (
      s.hurts
        .map((id) => this.city.state.people[id])
        .filter((o): o is Person => !!o?.alive && o !== p && !s.knownBy.includes(o.id))
        .sort((a, b) => this.close(p, b) - this.close(p, a))[0] ?? null
    )
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const s = this.secret(t)!
    const owner = this.other(t)!

    switch (key) {
      case 'warn':
        this.city.remember(p, `I told ${owner.name} that I know.`, 6, [owner.id])
        this.city.tell(
          'trouble',
          [p.id, owner.id],
          `${p.name} knows ${owner.name}’s secret, and says so`,
          quote(words, 'It was a short, quiet conversation.'),
          4,
          s.theirs,
        )
        this.simulation.give(owner, { type: 'dilemma', name: 'exposed', by: p.id, secret: s.id, amount: 0 })

        return
      case 'tell': {
        const o = this.wronged(p, s)!

        this.city.tell(
          'trouble',
          [p.id, o.id, owner.id],
          `${p.name} tells ${o.name} about ${owner.name}`,
          quote(words, `${o.name} went very quiet.`),
          5,
          s.theirs,
        )
        this.secrets.learn(o, s)
        this.city.remember(
          p,
          `I told ${o.name} the truth about ${owner.name}.`,
          7,
          [o.id],
          'Somebody had to say it, and it was me.',
        )
        shape(p, 'bold', 0.03)

        return
      }
      case 'report': {
        const paid = this.secrets.putRight(s)

        this.secrets.sting(owner, p, -30, 'betrayed')
        this.city.remember(
          owner,
          `${p.name} reported me.`,
          10,
          [p.id],
          'I thought I’d got away with it. I’d only got used to it.',
        )
        this.city.remember(
          p,
          `I reported ${owner.name}.`,
          8,
          [owner.id],
          'Doing the right thing can cost you a friend.',
        )
        this.city.tell(
          'trouble',
          [p.id, owner.id],
          `${p.name} reports ${owner.name}`,
          `${words ? `“${words}” ` : ''}${paid ? `${owner.name} has to pay back ${paid} handsels.` : `${owner.name} hasn’t a handsel to pay it back with.`}`,
          5,
          s.theirs,
        )
        this.secrets.air(s)
        s.settled = true

        return
      }
      case 'squeeze':
        shape(p, 'honest', -0.04)
        this.city.remember(
          p,
          `I asked ${owner.name} for money to keep quiet.`,
          8,
          [owner.id],
          'Knowing things pays better than working.',
        )
        this.city.tell(
          'trouble',
          [p.id, owner.id],
          `${p.name} wants paying to keep quiet`,
          quote(words, `${owner.name} knew exactly what that meant.`),
          5,
          s.theirs,
        )
        this.simulation.give(owner, {
          type: 'dilemma',
          name: 'squeezed',
          by: p.id,
          secret: s.id,
          amount: this.price(owner),
        })

        return
      default:
        this.city.remember(
          p,
          `I haven’t told ${owner.name} what I know.`,
          5,
          [owner.id],
          'You can be loud your whole life and still keep one thing quiet.',
        )
        this.city.tell(
          'trouble',
          [p.id, owner.id],
          `${p.name} knows something about ${owner.name}`,
          `And hasn’t said a word. ${s.theirs}`,
          3,
        )
    }
  }
}

/** They've found out something that was kept from them. */
class Hurt extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    const how = t.amount
      ? `${this.city.nameOf(t.by)} has just told you the truth.`
      : `You’ve found out what ${this.city.nameOf(t.by)} has been hiding from you.`

    return `${how} ${this.secret(t)?.theirs ?? ''}`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const s = this.secret(t)
    const owner = this.other(t)

    if (!s || !owner) return []

    const { kind, bold, honest } = p.traits
    const fond = this.close(p, owner) / 60

    if (s.sort === 'worry')
      return [
        {
          key: 'help',
          label: `Tell ${owner.name} they don’t have to hide it`,
          pull: 1 + kind + fond,
          lines: [
            'You daft thing. Why didn’t you tell me?',
            'You don’t have to carry that on your own. Not with me here.',
          ],
        },
        { key: 'swallow', label: 'Say nothing, and watch over them', pull: 1.4 - bold, lines: [''] },
      ]

    return [
      {
        key: 'confront',
        label: `Have it out with ${owner.name}`,
        pull: 0.8 + bold * 1.4 + honest * 0.6 - (t.amount ? 1 : 0),
        lines: [
          'How long were you going to let me believe that?',
          'I had to find out like this? Look at me. Is it true?',
        ],
      },
      {
        key: 'forgive',
        label: 'Let it go, and tell them so',
        pull: kind * 1.4 + fond * 0.6 - 0.6 + (t.amount ? 1.3 : 0),
        lines: [
          'It hurt. It still does. But I’m not going anywhere.',
          'You were scared. I’d rather know than not. We’re all right.',
        ],
      },
      { key: 'swallow', label: 'Say nothing, and trust them less', pull: 1.5 - bold, lines: [''] },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const s = this.secret(t)!
    const owner = this.other(t)!

    if (key === 'confront') {
      this.secrets.sting(p, owner, -14, 'lied_to')
      this.calm(p, -20)
      this.city.tell(
        'trouble',
        [p.id, owner.id],
        `${p.name} has it out with ${owner.name}`,
        quote(words, 'You could hear it from the street.'),
        5,
        s.theirs,
      )
      this.simulation.give(owner, { type: 'dilemma', name: 'exposed', by: p.id, secret: s.id, amount: 1 })

      return
    }

    if (key === 'swallow') {
      if (s.sort === 'worry') {
        warmBoth(p, owner, 3, 0)
        this.city.remember(p, `I’m keeping an eye on ${owner.name}. I haven’t said why.`, 6, [owner.id])
      } else {
        this.secrets.sting(p, owner, -16, 'lied_to')
        this.calm(p, -15)
        this.city.remember(
          p,
          `I know what ${owner.name} did, and I haven’t said a thing.`,
          8,
          [owner.id],
          'If I don’t say it out loud, it just sits there and grows.',
        )
      }

      this.city.tell(
        'trouble',
        [p.id, owner.id],
        s.sort === 'worry' ? `${p.name} is quietly worried about ${owner.name}` : `${p.name} knows, and says nothing`,
        s.sort === 'worry' ? s.theirs : `${owner.name} hasn’t noticed the change yet.`,
        4,
        s.sort === 'worry' ? undefined : s.theirs,
      )

      return
    }

    s.settled = true
    warmBoth(p, owner, 8, 16)

    if (key === 'help') {
      this.secrets.sting(owner, p, 0, 'helped')
      this.calm(owner, 30)
      this.city.remember(
        owner,
        `${p.name} found out, and just wanted to help.`,
        9,
        [p.id],
        'Letting people help isn’t the same as being weak.',
      )
      this.city.tell(
        'change',
        [p.id, owner.id],
        `${p.name} won’t let ${owner.name} face it alone`,
        quote(words, 'Then came a very long hug.'),
        5,
        s.theirs,
      )

      return
    }

    shape(p, 'kind', 0.03)
    this.secrets.sting(owner, p, 0, 'forgave')
    this.city.remember(
      owner,
      `${p.name} knows what I did, and forgave me.`,
      9,
      [p.id],
      'I don’t have to be spotless to be loved.',
    )
    this.city.remember(
      p,
      `I forgave ${owner.name}. It took some doing.`,
      8,
      [owner.id],
      'Forgiving someone is a thing you do with your teeth clenched.',
    )
    this.city.tell(
      'change',
      [p.id, owner.id],
      `${p.name} forgives ${owner.name}`,
      quote(words, 'Nothing was fixed, but something was put down.'),
      5,
      s.theirs,
    )
  }
}

/** Someone is standing in front of them, and they know. */
class Exposed extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `${this.city.nameOf(t.by)} has found out your secret and is standing right in front of you. ${this.secret(t)?.mine ?? ''}`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const s = this.secret(t)
    const o = this.other(t)

    if (!s || !o) return []

    const { kind, bold, honest } = p.traits
    const owed = s.owed ? `, and pay back what you can of the ${s.owed.amount}` : ''

    return [
      {
        key: 'admit',
        label: `Admit it${owed}`,
        pull: honest * 2 + kind * 0.6 + this.close(p, o) / 80,
        lines: [
          'It’s true. I’ve been trying to find a way to say it for so long.',
          'Yes. I did that. I’m not going to dress it up.',
        ],
      },
      {
        key: 'deny',
        label: 'Deny everything',
        pull: 1.8 - honest * 2 + bold * 0.4,
        lines: [
          'I don’t know who told you that, but they’re wrong.',
          'That’s not what happened. You’ve got it backwards.',
        ],
      },
      {
        key: 'attack',
        label: 'Turn it round on them',
        pull: bold * 1.4 - kind - honest * 0.4 - this.close(p, o) / 60,
        lines: ['And you’ve never done anything, I suppose?', 'You went looking for that. What does that make you?'],
      },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const s = this.secret(t)!
    const o = this.other(t)!

    if (key === 'admit') {
      const paid = this.secrets.putRight(s)

      s.settled = true
      shape(p, 'honest', 0.05)
      this.calm(p, 10)
      warmBoth(o, p, 11, 5)
      this.city.remember(p, `I admitted it to ${o.name}.`, 9, [o.id], 'The worst of it was the hiding.')
      this.city.remember(o, `${p.name} didn’t make excuses.`, 7, [p.id], 'People can own up. I’d forgotten that.')
      this.city.tell(
        'change',
        [p.id, o.id],
        `${p.name} owns up`,
        `${quote(words, 'It all came out at once.')}${paid ? ` ${p.name} paid back ${paid} handsels.` : ''}`,
        5,
        s.theirs,
      )

      return
    }

    shape(p, 'honest', -0.04)
    this.secrets.sting(o, p, key === 'deny' ? -15 : -22, key === 'deny' ? 'lied_to' : 'betrayed')
    this.calm(p, -20)

    if (key === 'attack') this.secrets.sting(p, o, -20, 'betrayed')

    this.city.remember(
      p,
      key === 'deny'
        ? `I looked ${o.name} in the eye and lied.`
        : `${o.name} caught me out, and I went for the throat.`,
      9,
      [o.id],
      key === 'deny' ? 'One lie needs another to lean on.' : 'I’m at my worst when I’m cornered.',
    )
    this.city.remember(
      o,
      key === 'deny' ? `${p.name} denied it to my face.` : `I asked ${p.name} for the truth and got a fight instead.`,
      9,
      [p.id],
      'Watch what people do when they’re caught. That’s them.',
    )
    this.city.tell(
      'trouble',
      [p.id, o.id],
      key === 'deny' ? `${p.name} denies everything` : `${p.name} turns on ${o.name}`,
      quote(words, 'Nobody believed it.'),
      5,
      s.theirs,
    )
  }
}

/** Someone wants paying to stay quiet. */
class Squeezed extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `${this.city.nameOf(t.by)} knows your secret and wants ${t.amount} handsels to keep quiet. ${this.secret(t)?.mine ?? ''}`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const o = this.other(t)

    if (!this.secret(t) || !o) return []

    const { bold, honest } = p.traits

    return [
      ...(this.city.moneyOf(p.id) >= t.amount!
        ? [
            {
              key: 'pay',
              label: `Pay ${o.name} the ${t.amount}`,
              pull: 1.8 - bold - honest * 0.6,
              lines: ['Take it. And never speak to me again.'],
            },
          ]
        : []),
      {
        key: 'refuse',
        label: 'Refuse, and let the truth come out',
        pull: bold + honest,
        lines: [
          'No. Tell them. Tell all of them. I’m tired of it.',
          'Do your worst. I’ve been waiting for someone to.',
        ],
      },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const s = this.secret(t)!
    const o = this.other(t)!

    this.secrets.sting(p, o, -30, 'betrayed')

    if (key === 'pay' && this.city.pay(p.id, cashOf(o.id), t.amount!, 'to keep a secret')) {
      this.calm(p, -20)
      this.city.remember(
        p,
        `I paid ${o.name} ${t.amount} to keep quiet.`,
        9,
        [o.id],
        'Fear costs more every time you pay it.',
      )
      this.city.tell(
        'money',
        [p.id, o.id],
        `${p.name} pays for ${o.name}’s silence`,
        quote(words, `${t.amount} handsels, folded small.`),
        5,
        s.theirs,
      )

      return
    }

    shape(p, 'bold', 0.05)
    this.city.remember(
      p,
      `I told ${o.name} to do their worst.`,
      9,
      [o.id],
      'Nobody can sell what I’ve already given away.',
    )
    this.city.tell(
      'trouble',
      [p.id, o.id],
      `${p.name} won’t pay`,
      quote(words, 'So the truth came out instead.'),
      5,
      s.theirs,
    )
    this.secrets.air(s)
  }
}

/** They've picked up money that isn't theirs. */
class Purse extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `You’ve found ${this.city.nameOf(t.by)}’s purse on the ground with ${t.amount} handsels in it. Nobody’s looking.`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const o = this.other(t)

    if (!o || this.city.balance(cashOf(p.id)) < t.amount!) return []

    const { honest, kind } = p.traits
    const need = this.city.moneyOf(p.id) < 200 || p.overdueRent ? 1 : 0

    return [
      {
        key: 'return',
        label: `Give it back to ${o.name}`,
        pull: honest * 2.4 + kind * 0.6 + this.close(p, o) / 60,
        lines: ['You dropped this. Count it if you like.', 'I believe this is yours. It’s all there.'],
      },
      { key: 'keep', label: 'Keep it', pull: 1.9 - honest * 1.6 + need - this.close(p, o) / 50, lines: [''] },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const o = this.other(t)!
    const amount = t.amount!

    if (key === 'return') {
      this.city.transfer(cashOf(p.id), cashOf(o.id), amount, 'a lost purse returned')
      this.secrets.sting(o, p, 14, 'helped')
      this.city.remember(
        o,
        `${p.name} found my purse and brought it back. All ${amount}.`,
        7,
        [p.id],
        'There are still people who bring it back.',
      )
      this.city.remember(
        p,
        `I found ${o.name}’s purse and gave it back.`,
        6,
        [o.id],
        'I’m who I am when nobody’s looking.',
      )
      this.city.tell(
        'money',
        [p.id, o.id],
        `${p.name} brings back ${o.name}’s purse`,
        quote(words, `All ${amount} handsels were still in it.`),
        4,
        `${o.name} lost ${amount} handsels.`,
      )

      return
    }

    shape(p, 'honest', -0.03)
    this.city.remember(p, `I kept the ${amount} I found. I know whose it was.`, 8, [o.id], 'Nobody saw. I did, though.')

    const s = this.secrets.add({
      owner: p.id,
      mine: `I found ${o.name}’s purse and kept the ${amount} in it.`,
      theirs: `${p.name} found ${o.name}’s purse and kept the ${amount} handsels in it.`,
      clue: `finds ${o.name}’s empty purse behind a wall`,
      sort: 'crime',
      hurts: [o.id],
      owed: { to: bankOf(o.id), amount },
    })

    this.city.tell(
      'trouble',
      [p.id, o.id],
      `${p.name} keeps ${o.name}’s money`,
      `${amount} handsels, straight into a pocket.`,
      4,
      `${o.name} lost ${amount} handsels.`,
    )

    const witness = this.city
      .living()
      .find((x) => x !== p && x !== o && x.place === p.place && x.doing.what !== 'sleep')

    if (witness && this.city.random() < 0.5) this.secrets.learn(witness, s)
  }
}

/** Someone's in the water. */
class Rescue extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `A wave has taken ${this.city.nameOf(t.by)} off the side in the storm. You’re the closest. You might not both get out.`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const o = this.other(t)

    if (!o) return []

    const { bold, kind } = p.traits

    return [
      ...(this.city.isAdult(p)
        ? [
            {
              key: 'jump',
              label: `Go in after ${o.name}`,
              pull: bold * 1.8 + kind + this.close(p, o) / 40 - 0.8,
              lines: ['Hold on! I’ve got you! I’ve got you!', 'Don’t you dare let go of me.'],
            },
          ]
        : []),
      { key: 'shout', label: 'Throw a rope and shout for help', pull: 1.6, lines: ['Help! Somebody! Over here!'] },
      { key: 'freeze', label: 'Freeze', pull: 1.2 - bold * 1.6, lines: [''] },
    ]
  }

  /** Accidents hurt, but they leave room for someone to help. */
  private hurt(p: Person, by: number) {
    p.health = Math.min(p.health, Math.max(28, p.health - by))
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const o = this.other(t)!
    const because = 'A storm hit the harbour.'

    if (key === 'jump') {
      this.hurt(p, 30)
      this.hurt(o, 20)
      shape(p, 'bold', 0.05)
      this.secrets.sting(o, p, 40, 'saved')
      this.city.remember(
        o,
        `I was drowning, and ${p.name} jumped in.`,
        10,
        [p.id],
        'Someone thought I was worth the cold water.',
      )
      this.city.remember(
        p,
        `I went into the sea for ${o.name}.`,
        10,
        [o.id],
        'I’m braver than I ever gave myself credit for.',
      )
      this.city.tell(
        'news',
        [p.id, o.id],
        `${p.name} pulls ${o.name} out of the sea`,
        quote(words, 'They lay on the stones and laughed until they cried.'),
        5,
        because,
      )

      return
    }

    if (key === 'shout') {
      this.hurt(o, 35)
      this.secrets.sting(o, p, 14, 'helped')
      this.city.remember(
        o,
        `I went into the sea. ${p.name} threw me a rope.`,
        9,
        [p.id],
        'I’m not promised any of this.',
      )
      this.city.remember(p, `I got a rope to ${o.name} just in time.`, 8, [o.id])
      this.city.tell(
        'news',
        [p.id, o.id],
        `${p.name} throws ${o.name} a rope`,
        quote(words, 'It took three goes.'),
        5,
        because,
      )

      return
    }

    this.hurt(o, 50)
    this.calm(p, -40)
    this.secrets.sting(o, p, -12, 'let_down')
    this.city.remember(
      p,
      `${o.name} was in the water, and I couldn’t move.`,
      10,
      [o.id],
      'I know now what I do when it matters. I have to live with it.',
    )
    this.city.remember(
      o,
      `I nearly drowned. I could see ${p.name} standing there.`,
      10,
      [p.id],
      'When it came to it, I had to save myself.',
    )
    this.city.tell(
      'trouble',
      [p.id, o.id],
      `${p.name} freezes while ${o.name} goes under`,
      `${o.name} made it to the ladder alone.`,
      5,
      because,
    )
  }
}

/** The job they want, at someone else's cost. */
class Offer extends Dilemma {
  scene(p: Person, t: DilemmaTrigger) {
    const rival = this.third(t)

    return `${this.city.nameOf(t.by)} is stepping down as dock foreman and the city wants you to take over.${rival ? ` ${rival.name} wants it too${rival.overdueRent ? ', and is behind on the rent' : ''}.` : ''}${p.aim?.job === 'foreman' ? ' It’s what you’ve always wanted.' : ''}`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const boss = this.other(t)
    const rival = this.third(t)

    if (boss?.job !== 'foreman' || p.job !== 'docker') return []

    return [
      {
        key: 'take',
        label: 'Take the job',
        pull: 0.8 + p.traits.ambition * 2 + (p.aim?.job === 'foreman' ? 2 : 0),
        lines: [
          'I’ll take it. And we start with the ropes, because they’re a disgrace.',
          'Yes. Before you change your mind, yes.',
        ],
      },
      ...(rival?.job === 'docker'
        ? [
            {
              key: 'give',
              label: `Tell them to give it to ${rival.name}`,
              pull: p.traits.kind * 1.6 + this.close(p, rival) / 50 - p.traits.ambition,
              lines: [`Give it to ${rival.name}. I mean it. Go on, before I change my mind.`],
            },
          ]
        : []),
      {
        key: 'refuse',
        label: 'Turn it down',
        pull: 0.8 - p.traits.ambition,
        lines: ['It’s not me. I like the cranes. They don’t talk.'],
      },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const boss = this.other(t)!
    const rival = this.third(t)

    if (key === 'refuse') {
      this.city.remember(
        p,
        'They offered me foreman, and I said no.',
        8,
        [],
        'Knowing what I don’t want counts for something.',
      )
      this.city.tell(
        'work',
        [p.id],
        `${p.name} turns down the foreman’s job`,
        quote(words, 'Nobody on the dock could believe it.'),
        4,
      )

      return
    }

    const winner = key === 'give' ? rival! : p

    winner.job = 'foreman'
    boss.job = 'docker'
    this.city.remember(winner, 'I’m the dock foreman now.', 10, [], 'It turns out I can carry this, too.')
    this.city.remember(
      boss,
      `${winner.name} has my old job.`,
      8,
      [winner.id],
      'You find out who you are when they take the whistle back.',
    )

    if (key === 'give') {
      this.secrets.sting(rival!, p, 25, 'helped')
      this.city.remember(
        rival!,
        `${p.name} was offered foreman and gave it to me.`,
        10,
        [p.id],
        'Somebody put me first. I didn’t know what to do with my face.',
      )
      this.city.remember(
        p,
        `I gave the foreman’s job to ${rival!.name}.`,
        9,
        [rival!.id],
        'Some things are worth more given away.',
      )
    } else if (rival) {
      this.secrets.sting(rival, p, -14, 'let_down')
      this.city.remember(
        rival,
        `${p.name} got foreman. I didn’t.`,
        8,
        [p.id],
        'Working hard and being picked are two different things.',
      )
    }

    this.city.tell(
      'work',
      [p.id, ...(rival ? [rival.id] : []), boss.id],
      key === 'give' ? `${p.name} gives the job of a lifetime to ${rival!.name}` : `${p.name} is the new dock foreman`,
      quote(words, `${boss.name} handed over the whistle without a word.`),
      5,
      `${boss.name} stepped down as foreman.`,
    )
  }
}

/** A neighbour has lost a lot, and there's a jar going round. */
class ChipIn extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `${this.city.nameOf(t.by)}’s stall burned last night. There’s a jar going round, and everyone can see what you put in. It’d take ${t.amount} to make a difference.`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const o = this.other(t)

    if (!o) return []

    const mine = this.city.moneyOf(p.id)

    return [
      ...(mine >= t.amount!
        ? [
            {
              key: 'give',
              label: `Put ${t.amount} in the jar`,
              pull: p.traits.kind * 2 + this.close(p, o) / 45 + (mine > t.amount! * 6 ? 0.6 : -0.6),
              lines: [
                'It’s not much. Don’t say it’s too much, either.',
                'You’d do it for me. You’d moan, but you’d do it.',
              ],
            },
          ]
        : []),
      {
        key: 'pass',
        label: 'Pass the jar on',
        pull: 1.5 - p.traits.kind,
        lines: ['I can’t this week. I’m sorry.', ''],
      },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const o = this.other(t)!
    const because = `${o.name}’s stall burned.`

    if (key === 'give' && this.city.pay(p.id, bankOf(o.id), t.amount!, `help after ${o.name}’s fire`)) {
      this.secrets.sting(o, p, 14, 'helped')
      this.city.remember(
        o,
        `${p.name} put ${t.amount} in the jar after the fire.`,
        8,
        [p.id],
        'I thought I was on my own. I wasn’t.',
      )
      this.city.remember(p, `I gave ${o.name} ${t.amount} after the fire.`, 6, [o.id])
      this.city.tell(
        'money',
        [p.id, o.id],
        `${p.name} helps ${o.name} rebuild`,
        quote(words, `${t.amount} handsels, and no speech.`),
        4,
        because,
      )

      return
    }

    this.secrets.sting(o, p, -8, 'let_down')
    this.city.remember(o, `${p.name} passed the jar on without looking at me.`, 6, [p.id])
    this.city.tell('money', [p.id, o.id], `${p.name} passes the jar on`, quote(words, `${o.name} saw.`), 3, because)
  }
}

/** A friend is being blamed in front of everyone. */
class Accused extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `Money’s missing from ${this.city.nameOf(t.third!)}’s till, and ${this.city.nameOf(t.by)} is being blamed in front of the whole market. You don’t know if it’s true.`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const o = this.other(t)

    if (!o || !this.third(t)) return []

    const fond = this.close(p, o) / 50

    return [
      {
        key: 'stand',
        label: `Stand up for ${o.name}`,
        pull: p.traits.bold * 1.4 + fond,
        lines: [`${o.name} didn’t do it, and you’d better have more than a feeling.`, 'Then search me as well. Go on.'],
      },
      { key: 'silent', label: 'Say nothing', pull: 1.3 - p.traits.bold, lines: [''] },
      {
        key: 'join',
        label: 'Say you’re not surprised',
        pull: 0.7 - p.traits.kind - fond,
        lines: ['I wish I could say I was surprised.'],
      },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const o = this.other(t)!
    const owner = this.third(t)!
    const because = `${owner.name} accused ${o.name} of stealing. The money had slipped behind the till.`

    this.secrets.sting(o, owner, -16, 'betrayed')
    this.city.remember(
      o,
      `${owner.name} called me a thief in front of everyone. I hadn’t taken a thing.`,
      9,
      [owner.id],
      'People decide what you are and then look for proof.',
    )
    warmBoth(owner, o, -4, 0)
    this.calm(o, -25)

    if (key === 'stand') {
      this.secrets.sting(o, p, 24, 'stood_by')
      shape(p, 'bold', 0.03)
      this.city.remember(
        o,
        `${p.name} stood up for me when nobody else would.`,
        9,
        [p.id],
        'One person on your side is enough.',
      )
      this.city.remember(p, `I stood up for ${o.name}, and I was right.`, 7, [o.id], 'Speak first. Shake later.')
      this.city.tell(
        'trouble',
        [p.id, o.id, owner.id],
        `${p.name} stands up for ${o.name}`,
        `${quote(words, 'The market went quiet.')} The money turned up behind the till.`,
        5,
        because,
      )

      return
    }

    this.secrets.sting(o, p, key === 'join' ? -26 : -10, key === 'join' ? 'betrayed' : 'let_down')
    this.city.remember(
      o,
      key === 'join' ? `${p.name} said they weren’t surprised.` : `${p.name} was right there, and looked at the floor.`,
      9,
      [p.id],
    )
    this.city.remember(
      p,
      `${o.name} hadn’t stolen anything. I should have said something.`,
      7,
      [o.id],
      'Staying out of it is picking a side.',
    )
    this.city.tell(
      'trouble',
      [p.id, o.id, owner.id],
      key === 'join' ? `${p.name} believes the worst of ${o.name}` : `${p.name} looks away while ${o.name} is blamed`,
      `${words ? `“${words}” ` : ''}The money turned up behind the till.`,
      5,
      because,
    )
  }
}

/** Someone's ill, and it's catching. */
class Sickbed extends Dilemma {
  scene(_: Person, t: DilemmaTrigger) {
    return `${this.city.nameOf(t.by)} has the fever that’s going round and nobody’s with them. You could catch it.`
  }

  answers(p: Person, t: DilemmaTrigger): Answer[] {
    const o = this.other(t)

    if (!o) return []

    return [
      {
        key: 'sit',
        label: `Sit up with ${o.name}`,
        pull: p.traits.kind * 1.8 + this.close(p, o) / 40 - 0.4,
        lines: ['Shush. Drink this. I’m not going anywhere.', 'You look dreadful. Move over.'],
      },
      { key: 'avoid', label: 'Stay away until it’s over', pull: 1.5 - p.traits.kind * 0.8, lines: [''] },
    ]
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    const o = this.other(t)!

    if (key === 'sit') {
      o.health = clamp(o.health + 20, 0, 100)
      p.health = Math.min(p.health, Math.max(40, p.health - 15))
      this.secrets.sting(o, p, 18, 'helped')
      warmBoth(p, o, 8, 0)
      shape(p, 'kind', 0.02)
      this.city.remember(
        o,
        `I had the fever, and ${p.name} sat up with me all night.`,
        9,
        [p.id],
        'Being looked after is its own kind of medicine.',
      )
      this.city.remember(p, `I sat up with ${o.name} through the fever.`, 7, [o.id])
      this.city.tell(
        'talk',
        [p.id, o.id],
        `${p.name} sits up with ${o.name}`,
        quote(words, 'By morning the fever had turned.'),
        4,
        'There’s a fever going round.',
      )

      return
    }

    this.secrets.sting(o, p, -9, 'let_down')
    this.city.remember(o, `I was ill for days. ${p.name} never knocked.`, 7, [p.id])
    this.city.tell(
      'trouble',
      [p.id, o.id],
      `${p.name} keeps away from ${o.name}`,
      `${o.name} heard footsteps stop at the door, and go away again.`,
      4,
      'There’s a fever going round.',
    )
  }
}

const warmBoth = (a: Person, b: Person, aFeels: number, bFeels: number) => {
  if (aFeels) warm(a, b.id, aFeels)
  if (bFeels) warm(b, a.id, bFeels)
}

/** Every hard choice the city can put in front of someone. */
export class Dilemmas {
  private readonly city: City
  private readonly all: Record<DilemmaName, Dilemma>

  constructor(tools: Tools) {
    this.city = tools.city
    this.all = {
      learned: new Learned(tools),
      hurt: new Hurt(tools),
      exposed: new Exposed(tools),
      squeezed: new Squeezed(tools),
      purse: new Purse(tools),
      rescue: new Rescue(tools),
      offer: new Offer(tools),
      chip_in: new ChipIn(tools),
      accused: new Accused(tools),
      sickbed: new Sickbed(tools),
    }
  }

  scene(p: Person, t: DilemmaTrigger) {
    return this.all[t.name].scene(p, t)
  }

  answers(p: Person, t: DilemmaTrigger) {
    return this.all[t.name].answers(p, t)
  }

  line(p: Person, t: DilemmaTrigger, key: string) {
    const lines = this.answers(p, t).find((a) => a.key === key)?.lines

    return lines?.length ? this.city.pick(lines) : ''
  }

  settle(p: Person, t: DilemmaTrigger, key: string, words: string) {
    if (!this.answers(p, t).some((a) => a.key === key)) return false
    this.all[t.name].settle(p, t, key, words)

    return true
  }
}

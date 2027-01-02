import type { Simulation } from '../game/sim.ts'
import { City, clamp, savingsOf, shape, warm, relate, type Mark, type Person, type Secret } from '../game/world.ts'

type Written = Omit<Secret, 'id' | 'knownBy' | 'out' | 'settled'> & { knownBy?: string[] }

/** What people in Saltmere were already hiding on the first day. */
const FIRST: Written[] = [
  {
    owner: 'ada',
    mine: 'I told Sami his dad was lost at sea. He wasn’t. He left us, and he still writes.',
    theirs: 'Sami’s dad wasn’t lost at sea. He left, and Ada’s been hiding his letters.',
    clue: 'finds a bundle of letters under the bread baskets',
    sort: 'lie',
    hurts: ['sami'],
  },
  {
    owner: 'sami',
    mine: 'Mum cries when she thinks I’m asleep. I’ve been skipping lunch to save for the bakery.',
    theirs: 'Sami’s been skipping lunch and hiding the money for Ada’s bakery.',
    clue: 'finds a sock full of coins',
    sort: 'worry',
    hurts: ['ada'],
  },
  {
    owner: 'tomas',
    mine: 'I told Ada the money was for rent. Half of it went on the boat.',
    theirs: 'Tomas told Ada her money was for rent, and spent half of it on a boat.',
    clue: 'sees a boatyard receipt fall out of a jacket',
    sort: 'lie',
    hurts: ['ada'],
  },
  {
    owner: 'edda',
    mine: 'I turned a family out in the first winter. I never found out where they slept.',
    theirs: 'Edda turned a family out into the snow in the first winter, and has never told anyone.',
    clue: 'reads a page of an old rent book',
    sort: 'lie',
    hurts: ['kofi'],
  },
  {
    owner: 'mei',
    mine: 'There’s a bag packed under my bed. When the Orefall train runs, I’m on it.',
    theirs: 'Mei keeps a packed bag under the bed and means to leave without saying goodbye.',
    clue: 'trips over a packed bag',
    sort: 'worry',
    hurts: ['iris'],
  },
  {
    owner: 'raj',
    mine: 'I took 300 from the market stall fund for my campaign, and I never wrote it down.',
    theirs: 'Raj took 300 from the market stall fund to pay for his campaign.',
    clue: 'spots a gap in the stall fund accounts',
    sort: 'crime',
    hurts: ['iris', 'ada', 'bram'],
    owed: { to: 'city', amount: 300 },
    knownBy: ['vera'],
  },
  {
    owner: 'iris',
    mine: 'I read Mei’s notebook. It’s how I know she’s unhappy, and I can’t tell her how I know.',
    theirs: 'Iris read Mei’s private notebook and never owned up to it.',
    clue: 'hears a line from Mei’s notebook quoted word for word',
    sort: 'lie',
    hurts: ['mei'],
  },
  {
    owner: 'kofi',
    mine: 'My eyes are going. I can’t read the dials at the water works any more. I listen to the pumps instead.',
    theirs: 'Kofi can hardly see, and has been running the water works by ear.',
    clue: 'watches a pressure dial being read upside down',
    sort: 'worry',
    hurts: ['edda', 'joss'],
  },
  {
    owner: 'nia',
    mine: 'I let Tomas win the last pier race. He’d had a bad week. He still talks about it.',
    theirs: 'Nia let Tomas win the pier race he won’t stop talking about.',
    clue: 'hears the whole dock crew laughing about the pier race',
    sort: 'lie',
    hurts: ['tomas'],
  },
  {
    owner: 'joss',
    mine: 'The big blackout was my mistake. I let everyone blame the storm.',
    theirs: 'The big blackout wasn’t the storm. Joss pulled the wrong switch and kept quiet.',
    clue: 'reads the power station’s log for the night of the blackout',
    sort: 'lie',
    hurts: ['kofi', 'lena'],
  },
  {
    owner: 'ivo',
    mine: 'I keep Nia off the foreman’s list because she’d be better at it than me.',
    theirs: 'Ivo has been crossing Nia’s name off the foreman’s list every single time.',
    clue: 'sees the foreman’s list with one name scratched out',
    sort: 'lie',
    hurts: ['nia'],
  },
  {
    owner: 'bram',
    mine: 'My scales run a little heavy. They have for years.',
    theirs: 'Bram’s scales are fixed. He’s been overcharging the whole market for years.',
    clue: 'weighs the same bag of flour twice',
    sort: 'crime',
    hurts: ['ada', 'iris'],
    owed: { to: 'city', amount: 200 },
  },
]

const LESSONS = [
  'You can love someone and still not know them.',
  'When people go quiet, I should ask why.',
  'I’d rather have an ugly truth than a kind lie.',
  'Everyone’s got a locked drawer.',
]

/** Who's hiding what, who has found out, and what that does to them. */
export class Secrets {
  private readonly city: City
  private readonly simulation: Simulation

  constructor(city: City, simulation: Simulation) {
    this.city = city
    this.simulation = simulation
    if (!city.state.secrets) this.begin()
  }

  private begin() {
    this.city.state.secrets = []

    for (const s of FIRST) if (this.city.state.people[s.owner]?.alive) this.add(s)
  }

  private get all() {
    return this.city.state.secrets!
  }

  add({ knownBy = [], ...s }: Written): Secret {
    const secret: Secret = { ...s, id: this.city.state.nextId++, knownBy: [...knownBy], out: false, settled: false }

    this.all.push(secret)

    return secret
  }

  find(id: number | undefined) {
    return this.all.find((s) => s.id === id)
  }

  /** Secrets that could still change something. */
  live() {
    return this.all.filter((s) => !s.out && !s.settled && this.city.state.people[s.owner]?.alive)
  }

  ownedBy(p: Person) {
    return this.all.filter((s) => s.owner === p.id && !s.settled)
  }

  knownTo(p: Person) {
    return this.all.filter((s) => s.knownBy.includes(p.id) && !s.settled && this.city.state.people[s.owner]?.alive)
  }

  /** Forgets what no longer matters to anyone living. */
  tidy() {
    this.city.state.secrets = this.all.filter((s) => !s.settled && this.city.state.people[s.owner]?.alive)
  }

  /** Someone finds something out, and has to decide what to do about it. */
  learn(p: Person, s: Secret, confessed = false) {
    if (p.id === s.owner || s.knownBy.includes(p.id)) return false
    s.knownBy.push(p.id)

    const hurt = s.hurts.includes(p.id)

    this.city.remember(
      p,
      `I found something out. ${s.theirs}`,
      hurt ? 9 : 6,
      [s.owner],
      hurt && s.sort !== 'worry' ? this.city.pick(LESSONS) : undefined,
    )
    if (hurt)
      this.simulation.give(p, { type: 'dilemma', name: 'hurt', by: s.owner, secret: s.id, amount: confessed ? 1 : 0 })
    else if (!confessed) this.simulation.give(p, { type: 'dilemma', name: 'learned', by: s.owner, secret: s.id })

    return true
  }

  /** The owner tells someone themselves. */
  confide(p: Person, other: Person, s: Secret, words: string) {
    if (s.owner !== p.id || s.out || s.settled || !this.learn(other, s, true)) return false

    const hurt = s.hurts.includes(other.id)

    p.needs.calm = clamp(p.needs.calm + 20, 0, 100)
    shape(p, 'honest', 0.03)

    if (!hurt) {
      warm(p, other.id, 10)
      warm(other, p.id, 8)
    }

    this.city.remember(
      p,
      `I told ${other.name} my secret.`,
      8,
      [other.id],
      'It weighs less now that someone else is carrying it too.',
    )
    this.city.confide(
      'secret',
      'change',
      [p.id, other.id],
      hurt ? `${p.name} tells ${other.name} the truth` : `${p.name} lets ${other.name} in on a secret`,
      words ? `“${words}”` : s.theirs,
      hurt ? 5 : 4,
      words.includes(s.mine) ? undefined : s.theirs,
    )

    return true
  }

  /** Someone passes on what isn't theirs to tell. */
  gossip(p: Person, other: Person, s: Secret, words: string) {
    const owner = this.city.state.people[s.owner]

    if (!owner?.alive || s.out || s.settled || !s.knownBy.includes(p.id) || !this.learn(other, s)) return false
    this.city.confide(
      'secret',
      'trouble',
      [p.id, other.id, owner.id],
      `${p.name} tells ${other.name} about ${owner.name}`,
      words ? `“${words}”` : 'It started as “don’t tell anyone”.',
      4,
      s.theirs,
    )

    if (this.city.random() < 0.4) {
      this.sting(owner, p, -18, 'betrayed')
      this.city.remember(
        owner,
        `${p.name} has been talking about me behind my back.`,
        8,
        [p.id],
        'Two people can keep a secret if one of them is me.',
      )
    }

    if (s.knownBy.length >= 6) this.air(s)

    return true
  }

  /** Now everybody knows. */
  air(s: Secret) {
    const owner = this.city.state.people[s.owner]!

    if (s.out) return
    s.out = true

    for (const o of this.city.living()) {
      if (o === owner) continue
      if (!s.knownBy.includes(o.id)) s.knownBy.push(o.id)
      if (o.relationships[owner.id]) warm(o, owner.id, s.sort === 'worry' ? 4 : -8)
    }

    owner.needs.calm = clamp(owner.needs.calm - 35, 0, 100)
    this.city.remember(
      owner,
      'Everybody knows now. I can see it in how they say hello.',
      10,
      [],
      s.sort === 'worry'
        ? 'I hid it for so long, and they were only ever going to help.'
        : 'The truth gets out on its own. Better to walk it to the door.',
    )
    this.city.tell('trouble', [owner.id], `${owner.name}’s secret is out`, `The whole market’s talking. ${s.theirs}`, 5)
  }

  /** Pays back what was taken, as far as they can. */
  putRight(s: Secret) {
    const owner = this.city.state.people[s.owner]!

    if (!s.owed) return 0

    let left = s.owed.amount
    const saved = Math.min(left, this.city.balance(savingsOf(owner.id)))
    const spare = Math.min(left - saved, this.city.moneyOf(owner.id))

    if (saved && this.city.transfer(savingsOf(owner.id), s.owed.to, saved, 'putting it right')) left -= saved
    if (spare && this.city.pay(owner.id, s.owed.to, spare, 'putting it right')) left -= spare

    return s.owed.amount - left
  }

  /** Something one person did that the other will carry around. */
  sting(p: Person, by: Person, closeness: number, mark: Mark) {
    warm(p, by.id, closeness)
    relate(p, by.id).mark = mark
  }
}

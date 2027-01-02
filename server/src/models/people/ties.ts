import { GUARDIANS, YOUNGER, agesFit, familySide, type GuardianKind, type Pronoun, type TieAs } from '@singularity/shared'
import { FAMILY, type Decisions } from '../story/moments.ts'
import { Sorry } from '../../sorry.ts'
import { relate, type City, type Person } from '../game/world.ts'

/** How close two people are when a tie begins. */
const CLOSENESS: Record<TieAs, number> = {
  friend: 55,
  sibling: 65,
  partner: 80,
  parent: 85,
  child: 85,
  aunt: 85,
  niece: 85,
  grandparent: 85,
  grandchild: 85,
  guardian: 85,
  ward: 85,
}

/** How close family are when they've only just found out. */
const JUST_FOUND = 45

const WORDS: Record<TieAs, Record<Pronoun, string>> = {
  friend: { she: 'friend', he: 'friend', they: 'friend' },
  partner: { she: 'partner', he: 'partner', they: 'partner' },
  sibling: { she: 'sister', he: 'brother', they: 'sibling' },
  parent: { she: 'mum', he: 'dad', they: 'parent' },
  child: { she: 'daughter', he: 'son', they: 'child' },
  aunt: { she: 'aunt', he: 'uncle', they: 'aunt or uncle' },
  niece: { she: 'niece', he: 'nephew', they: 'niece or nephew' },
  grandparent: { she: 'grandmother', he: 'grandfather', they: 'grandparent' },
  grandchild: { she: 'granddaughter', he: 'grandson', they: 'grandchild' },
  guardian: { she: 'guardian', he: 'guardian', they: 'guardian' },
  ward: { she: 'ward', he: 'ward', they: 'ward' },
}

const PARENTS: string[] = Object.values(WORDS.parent)

/** What someone is called when they're this to somebody. */
export const wordFor = (as: TieAs, pronoun: Pronoun) => WORDS[as][pronoun]

/** The same tie from the other side. */
export function otherSide(as: TieAs): TieAs {
  const side = familySide(as)

  return !side ? as : side.elder ? YOUNGER[side.kind] : side.kind
}

/** Decides who can be family, friends or partners, and makes them so. */
export class Ties {
  private readonly city: City
  private readonly decisions: Decisions

  constructor(city: City, decisions: Decisions) {
    this.city = city
    this.decisions = decisions
  }

  /** Makes sure someone who's just arriving could be this to somebody. */
  checkNew(p: Person, other: Person, as: TieAs) {
    const side = familySide(as)

    if (side) return side.elder ? this.checkElder(p, other, side.kind) : this.checkElder(other, p, side.kind)

    if (as === 'partner' && !this.decisions.mayDate(p, other))
      throw new Sorry(
        `${p.name} and ${other.name} can’t be partners. They both have to be single adults of a similar age.`,
      )
  }

  /** Makes sure two people who may already know each other could be this to one another. */
  check(p: Person, other: Person, as: TieAs) {
    const labels = [p.relationships[other.id], other.relationships[p.id]]
    const are = (...words: string[]) => labels.some((r) => words.includes(r?.label ?? ''))
    const both = `${p.name} and ${other.name}`

    if (are(...FAMILY)) throw new Sorry(`${both} are already family.`)
    if (are('partner')) throw new Sorry(`${both} are already together.`)

    if (as === 'friend') {
      if (labels.every((r) => r?.label === 'friend')) throw new Sorry(`${both} are already friends.`)
      if (labels.some((r) => (r?.closeness ?? 0) < 0))
        throw new Sorry(`${both} have fallen out. They’ll have to sort that out themselves.`)
      if (!agesFit(as, this.city.ageOf(p), this.city.ageOf(other))) throw new Sorry('Babies haven’t made friends yet.')
    } else if (as !== 'partner' && are('ex')) throw new Sorry(`${both} used to be a couple, so they can’t be family.`)

    this.checkNew(p, other, as)
    this.checkParents(p, other, as)
  }

  /** Ties someone who's just arriving to somebody, without any fuss. */
  begin(p: Person, other: Person, as: TieAs) {
    this.link(p, other, as, CLOSENESS[as])
  }

  /** Brings two people together in the middle of their lives. */
  meet(p: Person, other: Person, as: TieAs) {
    const family = as !== 'friend' && as !== 'partner'

    this.link(p, other, as, family ? JUST_FOUND : CLOSENESS[as])

    const ids = [p.id, other.id]
    const both = `${p.name} and ${other.name}`

    for (const [a, b, label] of [
      [p, other, wordFor(otherSide(as), other.pronoun)],
      [other, p, wordFor(as, p.pronoun)],
    ] as const)
      if (family) this.city.remember(a, `I found out ${b.name} is my ${label}.`, 9, [b.id], 'Family can turn up late.')
      else if (as === 'partner') this.city.remember(a, `${b.name} and I are together now.`, 9, [b.id])
      else this.city.remember(a, `${b.name} and I got talking, and neither of us wanted to leave.`, 6, [b.id])

    if (family)
      this.city.tell(
        'change',
        ids,
        `${both} find out they’re family`,
        `It was in an old letter, with a photo folded inside. ${p.name} is ${other.name}’s ${wordFor(as, p.pronoun)}.`,
        5,
      )
    else if (as === 'partner')
      this.city.tell('love', ids, `${both} are together`, 'Neither of them can say exactly when it started.', 5)
    else
      this.city.tell(
        'talk',
        ids,
        `${both} get talking`,
        'It starts with the weather. Two hours later they’re making plans for the weekend.',
        3,
      )
  }

  private checkElder(elder: Person, younger: Person, as: GuardianKind) {
    if (!this.city.isAdult(elder))
      throw new Sorry(
        as === 'parent'
          ? `${elder.name} is too young to be anyone’s parent.`
          : `${elder.name} is too young to look after anyone.`,
      )
    if (this.city.ageOf(elder) - this.city.ageOf(younger) < GUARDIANS[as].gap)
      throw new Sorry(`${elder.name} is too young to be ${younger.name}’s ${wordFor(as, elder.pronoun)}.`)
  }

  /** Nobody gets a third parent. */
  private checkParents(p: Person, other: Person, as: TieAs) {
    const child = as === 'child' ? p : as === 'parent' ? other : null

    if (child && Object.values(child.relationships).filter((r) => PARENTS.includes(r.label)).length >= 2)
      throw new Sorry(`${child.name} already has two parents.`)
  }

  /** Gives both of them the right word for each other. Anyone who's already closer than this stays that close. */
  private link(p: Person, other: Person, as: TieAs, closeness: number) {
    for (const [a, b, label] of [
      [p, other, wordFor(otherSide(as), other.pronoun)],
      [other, p, wordFor(as, p.pronoun)],
    ] as const) {
      const bond = relate(a, b.id)

      bond.label = label
      bond.closeness = bond.closeness < 0 ? Math.min(0, bond.closeness + 30) : Math.max(bond.closeness, closeness)
    }
  }
}

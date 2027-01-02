import type { Mark, Person, Tone } from '../game/world.ts'

interface Voice {
  /** How they talk, for the AI model. */
  how: string
  lines: Record<Tone, string[]>
}

const VOICES: Record<string, Voice> = {
  ada: {
    how: 'Brisk and warm. Feeds people instead of comforting them. Does sums out loud.',
    lines: {
      kind: ['Sit. Eat this. Then tell me.', 'I kept the end loaf back for you. Don’t argue.'],
      honest: [
        'I’ve done the sums three times and I still don’t like them.',
        'I’ll say it once, then I’ll put the kettle on.',
      ],
      joke: ['I’ve been up since four. If I’m rude, it’s the flour.', 'That loaf’s got more go in it than you have.'],
      argue: ['Don’t you dare tell me I’m overreacting.', 'I’ve got dough that listens better than you.'],
      sorry: ['I was sharp. I’m tired, and that’s not your fault.', 'I brought you a bun. It’s an apology bun.'],
    },
  },
  sami: {
    how: 'Nine years old. Questions inside questions. Says true things by accident.',
    lines: {
      kind: ['You can have half my sandwich. The good half.', 'Are you sad or is that just your face?'],
      honest: ['Grown-ups always say “we’ll see”, and then we don’t.', 'I heard you. I hear everything.'],
      joke: ['Do fish know they’re wet?', 'If I was mayor there’d be two lunches.'],
      argue: ['That’s not fair and you know it’s not!', 'You said. You SAID.'],
      sorry: ['Sorry. I did mean it, but I’m sorry.', 'Can we be normal again now?'],
    },
  },
  tomas: {
    how: 'Loud and tender. Everything reminds him of the sea or of lunch. Promises too fast.',
    lines: {
      kind: ['Come here, you. Who upset you? I’ll have a word.', 'Whatever I’ve got, half’s yours. It isn’t much.'],
      honest: ['I’m not good with money. You know it, the gulls know it.', 'I said Friday. I didn’t say which.'],
      joke: [
        'I’d race you, but I’ve just eaten. I’ve always just eaten.',
        'My boat’s coming in. I’ve just got to buy it first.',
      ],
      argue: ['You think I don’t lie awake over it?', 'Oh, bugger off. Say it where everyone can hear.'],
      sorry: ['I let you down. I’d rather lose a finger.', 'I talk big. I know I do. I’m sorry.'],
    },
  },
  edda: {
    how: 'Dry and exact. Full sentences. Affection comes disguised as a complaint.',
    lines: {
      kind: [
        'You look thin. That is an observation, not a compliment.',
        'I made too much soup. On purpose, if you must know.',
      ],
      honest: ['I wrote it down at the time. Shall I fetch the book?', 'I am old, not deaf.'],
      joke: ['In the first winter we would have eaten that hat.', 'I have outlived three trams and most excuses.'],
      argue: ['I will not be hurried, and I will not be handled.', 'You have mistaken my manners for agreement.'],
      sorry: [
        'I was unkind. It was also five past nine, but I was unkind.',
        'I have been thinking, and you were right. Do not get used to it.',
      ],
    },
  },
  mei: {
    how: 'Sixteen, deadpan, precise. Jokes when cornered. Hates being managed.',
    lines: {
      kind: ['I’m not being nice. I just noticed, that’s all.', 'You can sit here. You don’t have to talk.'],
      honest: ['You left a bit out. You always leave a bit out.', 'I don’t believe that, and I don’t think you do.'],
      joke: ['Great. Another adult with a plan.', 'I’d write that down, but nobody would believe me.'],
      argue: ['You don’t get to decide what I noticed.', 'Wow. Okay. So we’re doing this.'],
      sorry: ['That came out meaner than it was in my head.', 'I was wrong. Enjoy it, it’s rare.'],
    },
  },
  raj: {
    how: 'Smooth and quick. Uses your name. Every favour has a little hook in it.',
    lines: {
      kind: [
        'You’re the first person I’d call. I mean that this time.',
        'Leave it with me. I know a man, and the man owes me.',
      ],
      honest: [
        'I grew up counting coins in the dark. I’m not going back.',
        'All right, no speech. The truth is, I need this.',
      ],
      joke: ['I never lie. I campaign.', 'This jacket’s done more for the city than the council has.'],
      argue: ['Careful. I remember who said what.', 'You want a saint? Try the chapel.'],
      sorry: ['That was beneath me, and I’ve been quite low.', 'No spin. I got it wrong.'],
    },
  },
  iris: {
    how: 'Fast, teasing, fierce for the underdog. Always halfway out of the door.',
    lines: {
      kind: [
        'Tell me on the way. I’m listening, I just can’t stand still.',
        'Who said that to you? Give me a name and an address.',
      ],
      honest: ['Somebody has to say it, and I’ve got ten minutes.', 'I’m scared, all right? I’m just quick about it.'],
      joke: ['I’ve delivered worse news to nicer people.', 'I ran here. Pretend I didn’t.'],
      argue: ['No. You talked over them, and now you’re doing it to me.', 'Don’t smile at me like I’m a voter.'],
      sorry: ['I went too fast and I ran you over. Sorry.', 'I had a whole speech. It was only ever “sorry”.'],
    },
  },
  kofi: {
    how: 'Slow and kind. Starts stories in the middle. Pipes and water explain most things.',
    lines: {
      kind: ['Water finds its way. So will you.', 'Sit by me a while. I’ll do the talking, or neither of us will.'],
      honest: [
        'A pipe always tells you before it bursts. So do people.',
        'I’m not as sharp as I was. There, I’ve said it.',
      ],
      joke: [
        'I lost my glasses again. If you find them, look through them for me.',
        'That reminds me of the winter of the frozen goose. No? Another time.',
      ],
      argue: ['I’m a patient man. You’ve found the end of it.', 'No, child. That was a cruel thing to say.'],
      sorry: ['I spoke in anger. That’s two of us it hurt.', 'Forgive an old man who should know better.'],
    },
  },
  nia: {
    how: 'Blunt and short. Laughs when she’s uncomfortable. Shows care by carrying things.',
    lines: {
      kind: ['Give me that. You take the light end.', 'You all right? Don’t say fine.'],
      honest: ['I’m better than he is, and everyone on that dock knows it.', 'I don’t do hints. What do you want?'],
      joke: ['Race you. Loser buys, and you’re the loser.', 'I’d hug you, but I’d break something.'],
      argue: ['Say it to my face or don’t say it.', 'That’s bullshit, and you know it.'],
      sorry: ['I laughed. I shouldn’t have. I do that.', 'I was out of line. That’s it. That’s the sorry.'],
    },
  },
  joss: {
    how: 'Careful and shy. Explains too much, then apologises for explaining.',
    lines: {
      kind: [
        'I fixed your light. It was the fuse. It’s usually the fuse.',
        'You don’t have to say anything. I never know what to say either.',
      ],
      honest: [
        'I haven’t slept. If I sleep, I dream about the switchboard.',
        'I practised this, and now it’s all gone.',
      ],
      joke: ['That was nearly a joke. I’ll work on it.', 'I’ve got a graph about that. Sorry. I really do.'],
      argue: ['I did explain. You just didn’t listen.', 'Do you know what happens if I stop? Do you?'],
      sorry: ['Sorry. I went on. I always go on.', 'I should have asked for help. I’m sorry I didn’t.'],
    },
  },
}

/** What people say to someone who did something they won't forget. */
const REMEMBERED: Record<Mark, Partial<Record<Tone, string[]>>> = {
  helped: {
    kind: [
      'You turned up when I needed someone. I haven’t forgotten.',
      'I still owe you for that day. Not money. You know.',
    ],
    joke: ['Look out, it’s my hero. Don’t let it go to your head.'],
    argue: ['You helped me once. It doesn’t mean you own me.'],
  },
  let_down: {
    honest: ['When I asked you, you said no. I’m trying not to mind.'],
    argue: ['You weren’t there when it counted. I was. I noticed.'],
    kind: ['I was angry with you for a while. I’m nearly done.'],
  },
  lied_to: {
    honest: ['Is that true? I have to ask now. That’s what you did.'],
    argue: ['You looked me in the eye and lied. I keep seeing it.'],
    kind: ['I want to trust you again. I’m only halfway there.'],
  },
  forgave: {
    kind: ['You could have made me pay for it, and you didn’t. Thank you.'],
    honest: ['I’m trying to deserve it. What you let go.'],
  },
  saved: {
    kind: ['I’m still here because of you. I think about it every morning.'],
    joke: ['You pulled me out once. You’re stuck with me now.'],
  },
  betrayed: {
    argue: ['I trusted you, and you sold it.', 'You’ve got a nerve talking to me.'],
    honest: ['I know what you did. I just want you to know I know.'],
  },
  stood_by: {
    kind: ['Everyone else looked at the floor, and you stood up.', 'You believed me first. I won’t forget that.'],
    joke: ['My one-person army. How are the troops?'],
  },
}

/** How someone talks, whether they were written by hand or not. */
export function howTheyTalk(p: Person): string {
  const known = VOICES[p.id]?.how

  if (known) return known

  const { social, bold, kind, honest } = p.traits

  return [
    social > 0.6 ? 'Chatty.' : social < 0.35 ? 'Few words.' : 'Easy to talk to.',
    bold > 0.6 ? 'Says it straight out.' : 'Thinks before speaking.',
    kind > 0.6 ? 'Gentle, even when cross.' : 'A bit rough.',
    honest < 0.4 ? 'Dodges awkward questions.' : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export const ownLines = (p: Person, tone: Tone): string[] => VOICES[p.id]?.lines[tone] ?? []

export function rememberedLines(p: Person, other: string, tone: Tone): string[] {
  const mark = p.relationships[other]?.mark

  return (mark && REMEMBERED[mark][tone]) ?? []
}

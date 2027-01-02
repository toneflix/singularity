import { isCold, isHot, type Exposure, type Sky, type Weather } from '@singularity/shared'

/** Something to say, then the ways it might be answered. */
type Chat = [string, string, string]

const SKY: Record<Sky, Chat[]> = {
  clear: [
    ['Look at that sky. Not a cloud.', 'Don’t say it out loud. It’ll hear you.', 'I might even sit down for a minute.'],
    ['It’s almost nice out.', 'Almost. Let’s not get carried away.', 'Saltmere, showing off for once.'],
  ],
  cloudy: [
    ['It can’t decide what it’s doing, can it?', 'That makes two of us.', 'It’ll rain the second I leave without a coat.'],
    ['Grey again.', 'It suits the place.', 'I’ve stopped looking up.'],
  ],
  windy: [
    ['That wind nearly had me off the pier.', 'Hold on to something heavier than your lunch.', 'The gulls are flying backwards.'],
    ['My hair was fine when I left the house.', 'It still is. In a way.', 'I wasn’t going to mention it.'],
  ],
  rain: [
    ['Lovely weather, if you’re a fish.', 'Half this town is.', 'I’d trade you for some gills.'],
    ['Is it ever going to stop?', 'It stopped last week. You missed it.', 'Give it a month.'],
    ['Stand in here a minute, it’s pouring.', 'You’re a life saver. Budge up.', 'I’m already wet. But go on.'],
  ],
  storm: [
    ['Did you hear that thunder?', 'Hear it? I felt it in my teeth.', 'I’m pretending I didn’t.'],
    ['Nobody should be out in this.', 'And yet here we both are.', 'I’m going as soon as it lets me.'],
  ],
  snow: [
    ['It’s actually settling.', 'I love it until about Thursday.', 'Quick, before somebody treads in it.'],
    ['Race you to the first snowball.', 'I’ve already got one behind my back.', 'Aim for somebody else.'],
  ],
}

const HEAT: Chat[] = [
  ['It’s too hot to be nice to anyone.', 'You’re doing your best.', 'Find me some shade and I’ll forgive you.'],
  ['I’d jump in the harbour if I knew what was in it.', 'You don’t want to know.', 'I’ll hold your shoes.'],
]

const CHILL: Chat[] = [
  ['Cold enough for you?', 'I can’t feel my face, so you tell me.', 'I’ve put on everything I own.'],
  ['Get in by the stove if you can today.', 'I’m going straight there.', 'You too. I mean it.'],
]

const STATE: Record<Exposure, Chat[]> = {
  cold: [
    ['You’re shaking. Where’s your coat?', 'I thought it’d be warmer. I was wrong.', 'I’m fine. That’s just my teeth.'],
    ['Did you get dressed in the dark? It’s freezing.', 'I make bad choices. It’s my whole thing.', 'I’m regretting it, thanks.'],
  ],
  soaked: [
    ['You’re dripping. Come and stand in the dry.', 'I think my socks have drowned.', 'Thanks. I’ve given up on looking nice.'],
    ['Did you swim here?', 'It felt like it.', 'Next time I’m buying an umbrella.'],
  ],
  hot: [
    ['You must be boiling in all that.', 'I’ve committed to it now.', 'I’m melting. Keep talking, I’m distracted.'],
    ['Drink some water before you fall over.', 'Yes, all right. Thank you.', 'I was just about to. Honestly.'],
  ],
}

const ALL = [...Object.values(SKY).flat(), ...HEAT, ...CHILL, ...Object.values(STATE).flat()]

/** Ways to open a conversation about the weather, or about what it's done to the other person. */
export function skyTalk(weather: Weather, state: Exposure | null): string[] {
  const chats = state
    ? STATE[state]
    : [...SKY[weather.sky], ...(isHot(weather) ? HEAT : []), ...(isCold(weather) ? CHILL : [])]

  return chats.map(([opening]) => opening)
}

export const answersTo = (opening: string) => ALL.find(([said]) => said === opening)?.slice(1)

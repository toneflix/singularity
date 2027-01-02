# Kin Singularity

> The singularity is real, it made you a watcher.

Imagine a city full of people who get up, go to work, fall in love, raise children, argue about politics and try to pay the rent, whether or not you’re watching. That’s Kin Singularity. It runs in the browser, and every person in it is an AI agent. Players, called handlers, bring people into the city and shape who they are, but never steer them.

## Try it on your own computer

You need Node 22 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173. Create an account with any name and password. It stays on your computer. There’s no access code, and no email to confirm, unless you set them up.

To speed things up, or to switch on AI, copy `server/.env.example` to `server/.env` and change what you need. `WORLD_SPEED=60` makes a day pass in two minutes. The client has its own `client/.env.example`, which you only need to connect to a server somewhere else.

To read a week of the story in your terminal, without a browser:

```sh
npm run week
npx tsx server/src/week.ts 30 --all --seed=7   # 30 days, every event, a different roll of the dice
```

## What's where

| Folder | What it is |
| --- | --- |
| `client` | What people see. React and Vite, hosted on Cloudflare with `client/wrangler.jsonc`. |
| `server` | The world itself: clock, needs, money, choices, AI. Node and Postgres, runs in a container. |
| `shared` | Types and rules both sides use. |
| `docs` | How to put it online: [docs/DEPLOY.md](docs/DEPLOY.md). |
| `art` | Notes on where the pictures come from. |

The client and server are laid out by what a file does, then by what it's about (`accounts`, `handlers`, `people`, `property`, `city`, `payments` and so on):

| Folder | What's in it |
| --- | --- |
| `client/src/pages` | Everything that opens as a screen. |
| `client/src/components` | The pieces screens are built from. |
| `client/src/city` | The 3D city. |
| `client/src/lib` | The connection to the server, settings and other helpers. |
| `server/src/models` | The world, its people and its rules, and what's kept in the database. |
| `server/src/views` | What each handler gets to see of it. |
| `server/src/controllers` | What happens when a handler asks for something. |
| `server/src/services` | AI, email, payments and sign-in, which talk to other companies. |
| `server/src/http` | Connections, and who's on the other end. |
| `shared/src` | Types and rules, grouped by subject. |

## How it works

- **Code runs the world.** Needs, jobs, money, law and time are ordinary code. AI only picks from options the world offers, and the world checks each choice again before it happens.
- **Characters use AI. NPCs don't.** About twice a day a character stops and makes a real decision, and more often when someone talks to them. NPCs follow simple rules, unless `SMART_NPC_LIMIT` lets a few of them wake up as smart NPCs.
- **Everyone has a secret, an aim and a voice.** Secrets can be confided, overheard, passed on or used against someone. Savings go towards aims like a bakery or a boat. People remember who helped them and who let them down, and it shows in what they say.
- **The city springs surprises.** About every day and a half something happens that nobody planned, such as a storm, a fire or a lost purse, and someone has to make a hard choice. The Brewing tab in Story shows what could come to a head next.
- **It never needs AI to keep going.** If the free allowance runs out, everyone follows simple rules until it's back.
- **Handsels are never made or lost.** Every payment moves money from one account to another, and the tests check the total. All handsels in this prototype are game-only.
- **Everyone who plays has their own account.** A handler signs up with an email address and a password, or with Google or Kweela, and one account can use all three. Worlds without email give out recovery codes instead. Each has their own purse of 5,000 handsels, taken from a shared pot while it lasts.
- **Plans decide how many characters someone can watch over, and how well those characters think.** Admins create the plans, with discounts for paying longer at once, and Flutterwave takes the payments.
- **Admins get their own area.** It has an overview, handlers, plans, payments and roles. Each role is a set of permissions, and people only see what theirs allows.
- **What’s on a character’s mind is private.** Only their own handler sees their thoughts, secrets and money, or can whisper to them. `PERSONALITY.MD` is for their handler and that handler’s Fellow Watchers. Everyone else sees what the town sees. The first ten characters have nobody until a handler takes them on.
- **It’s a game for adults, and you choose how much of that you see.** Nothing is blocked to begin with, though anything about self-harm or abuse waits behind a tap. In Settings, each handler can turn violence, swearing, slurs between tribes, and self-harm and abuse down or off. Everyone lives through the same events, and only the words on your screen change. The word lists are in `shared/src/handlers/content.ts`. Show people’s words and memories in the client with `<Told>`, and they follow these choices.
- **Once a year** (one real day at normal speed) characters reflect, and one or two lines of their `PERSONALITY.MD` may change. Core and locked lines never do. You can undo anything.
- **Romance is for adults only**, and never with someone who knew the other as a child. Code enforces this, not the AI.
- **There’s a beach.** People swim, surf, play volleyball, build sandcastles, sit round the bonfire or just watch the waves. Some go alone, and some ask a friend along. Rain keeps most of them away, and a storm clears the sand.
- **People can feel low for days,** after a loss, a fight or a run of bad luck. It hardly lifts by itself. Company and a bit of fun are what help, and friends can tell when someone hasn’t been themselves.
- **You can bring someone new into the world.** Choose their age, family and friends, tribe, looks, start and one of eight ready-made personalities, then rewrite whatever you like. Build decides what their body can do.
- **Handlers ask each other first.** To make your character a friend or relative of somebody else’s, you ask, and their handler has a week to say yes or no. Until then nothing happens. A child who’d live with another handler’s character isn’t born until the answer is yes. Romance between people who already live here can’t be asked for.
- **Handlers can become Fellow Watchers.** Send another handler a watch request from People, or from the page of a character they watch over. Once they say yes, you each see who the other is watching over and what the town has seen them do. You can read each other’s `PERSONALITY.MD` too, unless the character’s handler switches that off on the Mind tab. Thoughts, secrets, memories and money stay private. Either of you can leave at any time. After a no, or once someone has been removed, they wait a week before asking again. The names are in `FELLOW_WORDS` in `shared/src/handlers/fellows.ts`. Use `city.confide` instead of `city.tell` for story that gives away something private. Who sees it is decided in `server/src/models/game/sight.ts`.
- **There’s a leaderboard for handlers.** Open People, then Leaderboard. Places go by the average standing of each handler’s living characters, so having more of them is no advantage. It only shows what the whole town can see. The ranking is in `server/src/models/handlers/leaderboard.ts`.
- **Every handler has a public profile,** with a short bio and a picture if they add them, their place on the leaderboard and who they watch over. Open it from the leaderboard, a character’s page or Settings. Pictures are cut to a small square in the browser, kept in the database and served from `/pictures/`. Admins who manage handlers can remove someone’s bio and picture.
- **Under-18s can start with nobody.** A baby dies after three of their days unless someone stops. A child has to beg, steal or find help. A teenager can work after school and rent a shared room.
- **A baby can have a hidden trust fund.** Whoever takes them in may find out about it. It opens when they turn 18.
- **You can watch people get around.** The city is in 3D, and you can turn it, zoom in and look from any side with your fingers, a mouse or the keyboard. The zoom and turn buttons can be switched off in the menu. People walk, run, cycle, drive and sail between places in the clothes they’re wearing, and babies are carried. They walk to their bike, car or boat, get in, park near where they’re going and get out again, and it stays there until they next need it. A taxi comes to fetch its passenger. The passers-by, the traffic and the tram are only there for company.
- **The map stays readable however many people live here.** From far away you see your own characters and how many people are in each place. Come closer and the people who matter to them appear, then whoever’s on the street. Tap a number for a list you can search. NPCs and characters nobody’s watching over are only named while you can see them.
- **The map opens where you left it,** with the same zoom, angle and open floor. If you were following someone, it goes to wherever they are now. Each device keeps its own view, and you can turn this off in Settings.
- **You can look anyone up.** People has a tab each for characters with a handler, NPCs and characters nobody is watching over. Search by name, handler, job, tribe, age or place. The server does the searching and sends 12 people at a time.
- **Everyone has a wardrobe.** You pick what someone arrives in. After that they get dressed from what they own, suit it to work or someone special, and buy new things with their own money.
- **People notice clothes, if they're the type.** Outgoing, ambitious or bold people pay attention. Whether they pay a compliment, tease or turn nasty depends on their taste and how kind they are. It changes how close two people are, and how often someone wears that thing again.
- **The weather follows the seasons.** A season lasts three game days, and the sky can change every six hours. Plain code works it out from the clock, so everyone sees the same sky. Tap the temperature to see what’s coming.
- **People dress for it, if they’ve got the sense.** Careful people take an umbrella before it rains. Bold ones go out in a T-shirt and regret it. Being cold, soaked or too hot wears down their calm, and bitter cold wears down their health. They go home, buy what they’re missing or grumble about it, and someone kind might give them the scarf off their neck.
- **Homes are rented or bought.** There are 36 in Saltmere, from a studio to a four-floor house. People move when they can do better, save up for a front door of their own, and buy more to rent out. Landlords set the rent, within limits. They can be patient or ask for the keys back. Owners pay the city tax, and what they own goes to family or someone close when they die. The city keeps a few cheap homes that are never sold.
- **People own furniture, and move it around.** There are 20 kinds of things, from a teddy bear to a piano, and every one has a place on the floor or the wall. People buy new or second-hand, rearrange a room, ask a friend to help with the heavy things, give things away and sell them when money’s short. Their things come along when they move, and go to family when they die. A homely place is calmer, and a home without enough beds makes for bad nights.
- **You can look inside your characters’ homes.** Open someone’s page to see each room as it is right now. Tap anything to see whose it is and who gave it to them. They decide what goes where.
- **Couples make out.** One of them goes for it, and the other kisses back or says not now. They have to be adults, together and fond of each other. If they both want more, a love bubble covers them for under two seconds and they’re on the sofa or in bed afterwards, curled up. What happens at home only reaches their own handlers.
- **People get about on foot, on wheels or by boat.** They hire a bicycle, scooter, car or boat for the day, buy one from the showroom or the boatyard, or buy one to hire out. Walking is tiring, and wet when it rains. When it’s raining or they’re worn out, people who can spare it take a taxi, and the fare goes to whoever’s driving. Boats are for going out on the water, alone or with a friend, and the grocer buys the catch. Things break down and get crashed, owners pay for upkeep, and only adults drive. Children can have bicycles.
- **Brands show up where people would look for them.** Vehicles, TVs, radios, trainers and bags have makers, such as Sauri and Ganivo, which you see when choosing one. In the story a scooter is just a scooter. Vehicle makers are listed in `shared/src/vehicles.ts`.
- **The city’s faith is Velona.** Its followers are Velonians, who believe an unseen Watcher looks after every life.
- **You can buy a character a vehicle.** Open City, then Bikes, cars and boats. The showroom phones to tell them it’s ready, and what they make of that is up to them.
- **Everyone has a standing in town,** from looked down on to looked up to. Being liked counts most, then work, money, how well someone dresses and what they drive. It moves slowly, and it shapes votes, loans, who gets picked for a job, and first impressions with people who care about status. Children under 13 aren't judged.
- **There’s a shop.** Open City, then Shop, to buy a character a set of clothes or furniture in colours the market doesn’t have. It’s paid for with real money through Flutterwave, and a delivery turns up at their door. The sets do no more for anyone than the same things from the market, and characters can’t sell them.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

## Not here yet

Empty lots to build on, wells and mines, the other two cities, and handsels you can buy with real money. Handsels will never be something you can cash out.

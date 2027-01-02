# Art

The pictures in `client/public/art` are rendered for this game in Blender, in the "Animated film" style.

- `faces/ada.webp`: the icon in the browser tab.
- `looks/`: the parts everyone is made of, one folder for each kind of face. `client/src/components/people/Portrait.tsx` stacks them:
  - `base-<skin>`: the head and neck with round eyes, a small nose and no hair. 320 by 320.
  - `eyes-`, `nose-` and `iris-`: only what changes from the base.
  - `hair-`, `hathair-` and `beard`: plain grey, so the page can colour them in. `hathair-` is what still shows under a hat.
  - `top-`, `jacket-`, `scarf`, `cap` and the rest: clothes, also plain grey, with gaps where skin is in front.
  - `jacket-raincoat` has its hood down. Gloves only show from head to toe.
  - `<build>-…`: the same for a grown-up from head to toe, 285 by 460. `<build>-skin-` and `<build>-arms-` are what the clothes go over. `bodyhair-`, `bodyhathair-`, `bodycap` and `bodyglasses` fit every build.
- `home/`: empty rooms and furniture, seen from above at an angle, 150 pixels to a metre. `client/src/components/property/Inside.tsx` puts them together:
  - `room-<kind>`: an empty room with its door, window and kitchen units.
  - `<thing>-<turn>`: a piece of furniture from each side. 0 has its back to the back wall, and each turn after that is a quarter turn.
  - `…-tint`: the parts that take a colour, in plain grey.
  - `client/src/components/property/sprites.ts` says how big each picture is and where it touches the floor. Rendering makes it, so don't edit it by hand.
- `vehicles/<model>-<colour>.webp`: every bicycle, car and boat, 240 by 208. Models, makers and colours are listed in `shared/src/property/vehicles.ts`.
- `figures/`: everyone and everything that moves in the 3D city. `client/src/city/Figures.ts` puts them together:
  - `baby`, `child`, `soft` and `strong` are the four kinds of body. Each file has the skin, heads, hair and clothes as separate layers, the bones inside them, and every movement. Hair and clothes are plain grey, so the page can colour them in. Every layer has a simpler shape for when it's far away.
  - `vehicles` has every maker's bicycles, cars and boats, and the tram. Car doors are separate, so they can open.
  - Each file is gzipped: a 4-byte length, a description in JSON, and then the lists of numbers it names.
- `saltmere-night.webp`: the city at night, behind the screens before the game.

The streets, buildings, beach and sea aren't pictures. `client/src/city/town/` builds them in the browser when the game opens. Doors, pavements and roads are in `shared/src/city/streets.ts`, so a street that moves has to move there too.

What people can own and the size of each room are listed in `shared/src/property/belongings.ts`. What people can wear is listed in `shared/src/people/clothes.ts`. A new garment needs a picture for every face and every build, and a layer in every body but the baby's. A test checks they're all there.

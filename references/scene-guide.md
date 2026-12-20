# Writing story.js

```js
const STORY = {
  lang: 'bn',                 // language of the voice
  seed: 4127,                 // another number = other faces, houses, wall colours
  mark: '',                   // watermark text, only if the user gave one
  cast: { son: { sex: 'm', age: 'teen' }, mother: { sex: 'f', top: 'saree' } },
  music: [{ row: 1, mood: 'sad' }, { row: 18, mood: 'hope' }],
  rows: [ { say: '...', set: 'room', people: [...], props: [...], cam: 'wide' }, ... ],
};
```

## Space
Units: an adult is 500 tall. `x: 0` is the middle of the place, `y: 0` is the front standing line, negative `y` is up / further back
(the wall meets the floor at `y: -96`). In 9:16 keep people between about `x: -330` and `330`. 16:9 shows more of the place on both sides.

## Rows
A row with `set` starts a **new place**. A row without `set` **stays there**: people, props, time and weather carry over, and the
camera glides. Then write only what changes.

| Field | Meaning |
|---|---|
| `say` | the exact words spoken |
| `set`, `time`, `place` | place, `day morning evening night rain`, and a name. The same `place` name later = the same room again |
| `look` | options of the set: `{ open: 1 }` door open, `{ home: 'mud' }`, `{ sign: '...' }`, `{ col: '#...' }` |
| `by` | who speaks this line (mouth moves, camera goes closer, others look at them). Leave out for plain narration |
| `people` | list, see below. `gone: ['uncle']` removes someone (also props, by `id` or name) |
| `props` | things. Added to the ones already there; `clearProps: true` starts empty |
| `cam` | `'wide'`, a name, `['a','b']`, or `{ on, z, x, y, fit: [left, right] }`. `z: 1.2` = closer. `camWide` = only for 16:9 |
| `bubble` | `{ t: 'যাও!', on: 'যাও' }`, plus `who`, `shout: true`, `think: true`, `off` |
| `text` | big words in the scene: `[{ t: '৳৫০,০০০', y: -560, size: 130, on: 'হাজার', plate: '#fff6df' }]` |
| `fx` | `shake`, `flash`, `dim`: `[{ fx: 'shake', on: 'ভেঙে' }]` |
| `sfx` | `[{ n: 'knock', on: 'দরজায়' }]` |
| `amb` | scene sound: `rain road water birds crickets none` (chosen by itself if left out) |
| `scroll` | the ground moves: for walking, riding, driving. Number = speed |
| `turn` | `true` = a colour sheet sweeps in; use for a jump in time or place |

`on` is always **a word of that row** (its beginning is enough, `'মা#2'` = second time) or seconds from the start of the row.

## People
`{ who: 'son', x: -150, mood: 'sad', act: 'explain' }`

- `mood`: calm happy laugh shy proud sad cry tired worried scared shock angry stern asleep. `tears: true` adds tears to any mood.
- `act`: rest explain point up wave hips phone text hold carry give think shock cry wipe pray fold heart eat work knock hug push reach back
  ride pull umbrella. Own position: `hands: [[x, y], [x, y]]` (front, back hand; shoulder is at `y: -350`, reach about 155).
- `item` (in the hand): phone cup plate book paper letter money bag suitcase gift flowers box umbrella spoon stick broom key pen medicine ring ball baby.
  Low things (`bag suitcase stick broom`) with `act: 'carry'`; `umbrella` with `act: 'umbrella'`; the rest with `hold` or `give`. `item: null` takes it away.
- moving: `enter: 'left'`, `exit: 'right'`, `to: 120`, all with optional `on: 'word'`; `run: true`. On the spot with `scroll`: `walk: true`.
- sitting: `sitOn: 'chair' | 'stool' | 'bench' | 'sofa' | 'bed' | 'cot' | 'rickshaw'` at the same x as the prop. On the ground: `pose: 'floor'`.
- lying: `pose: 'lie', y: -146, z: 5` on a `bed`, `y: -118` on a `cot`; `blanket: '#...'`.
- changes inside a row: `then: [{ on: 'শুনে', mood: 'shock', act: 'shock' }]`.
- `face: 1 | -1` (right / left) and `lookAt: 'name'` only when the automatic choice is wrong. `show` / `hide: 'word'` for sudden appearance.
- `y: -60, s: .9` puts someone further back. `hug: true` allows two people to stand very close.

Acts, moods and items stay on in the next rows of the same place until you change them.

### Cast
`sex: 'm' | 'f'`, `age: toddler child teen adult old`. Everything else is filled in by the seed; set it yourself for the main people:
`skin` (colour), `shape` (oval round square long heart chubby), `hair` (men: side short curly spiky middle bald; women: bun braid long bob pony),
`hairCol`, `top` (shirt tee polo kurta coat vest; saree kameez frock), `topCol`, `trim`, `low` (pants lungi shorts salwar skirt), `lowCol`, `pattern` (stripe check dots),
`cover` (cap veil hijab helmet), `coverCol`, `beard` (true or a colour), `longBeard`, `moustache`, `stubble`, `glasses` (round square), `scarf`, `bindi`, `mole`, `belly: 12`,
`build: 'thin' | 'big'`, `tall: 1.06`, `shoe`. The same person at two ages = two cast entries with the same `skin`, `shape`, `nose` and `brow`.

## Places (`set`)
Outdoors: yard village field river street bazaar roof mosque graveyard school station. Indoors: room tinRoom kitchen mudKitchen hospital office classroom shop bus.
`card` = plain background for icons, numbers and messages.
Home of a family: `look: { home: 'tin' | 'mud' | 'brick' | 'flat' | 'villa', homeCol: '#...' }` for `yard`. `room` options: `wall` (plain stripe panel dots band), `col`, `floorCol`, `wx` / `dx` window and door
position, `curtain: false`, `door: false`. Night room with the light off: `look: { dark: true }`. Keep the same `place` and `look` each time the family is at home.

## Props
`{ p: 'table', x: 120, y: -20, s: 1 }`, options `show: 'word'` (pops in), `hide`, `to`, `enter`, `on`, `front: true` (before the people), `z: -999` (behind everything), `face: -1`, `rot`.
- furniture: table desk chair stool bench sofa bed cot mat rug cupboard shelf fridge tv lamp lantern fan stove pot. On the wall: clock frame calendar (`y: -560`). `frame` takes `who`.
- small: plate cup books laptop bag suitcase sack box gift flowers umbrella
- outside: tree palm bush pole grave well cow hen cat
- vehicles: cycle rickshaw cng car bus boat. `in: ['a', 'b']` seats people in the windows of cng, car and bus. `enter`, `to` or `roll: 5` turns the wheels.
- for `card`: money coin letter envelope phoneBig heart (`broken`) moon ring pill cross tick. Good size: `y: -200, s: 2`.
  `phoneBig`: `title`, `msgs: [{ t: 'কই তুমি?', at: 'word' }, { t: 'আসতেছি', me: true, at: 'word' }]`.

Riders: rickshaw passenger `{ x: -140, y: -78, sitOn: 'rickshaw', face: 1 }`, puller `{ x: 82, y: -86, sitOn: 'rickshaw', seat: 130, act: 'pull', face: 1 }`;
cycle at `s: 1.15`, rider `{ x: -40, y: -82, sitOn: 'chair', seat: 120, act: 'ride', face: 1 }`. Both with `scroll` on the row.

## Sounds (`sfx`)
knock door thud boom slap break ring buzz bell ding coin paper tick heart horn shine thunder. `g` = loudness, `d` = seconds. Bubbles and footsteps have their own small sounds already.
Music moods: warm happy sad tense hope none. `sound --music file.mp3` uses a track the user supplies.

## extra.js: new drawings for this story
```js
SETS.bakery = (v, q, t) => { wall(v, '#f6d9b8', q); tiles(v, '#b98d6a', 'tile'); windowAt(150, -700, 220, 260, q, t, {}); };
PROPS.oven = (o, t) => { box(-120, -260, 240, 260, 14, '#8f5a48'); oval(0, -130, 70, 50, '#3a2c3f'); glow(0, -130, 160, '255,150,70', .3); };
ITEMS.kite = (o, t) => poly([[0, -70], [40, -20], [0, 40], [-40, -20]], '#e0566a');
```
`v` = visible area (`v.l v.r v.t v.b`), always paint all of it because 16:9 is wider. `q` = look, time and seed. Helpers are in `engine/draw.js`
(`box oval poly stroke curve shape at glow words light dark mix`) and at the top of `engine/sets.js` (`sky hills floor wall tiles rep windowAt doorAt house`). Wall and ground line is `-HZ`.
Set `outdoors: true` in a row that uses your own outdoor set.

---
name: add-portfolio-item
description: Add a new project to the Gradiverse 3D portfolio (or update an existing one). Use when the user wants to add, register, showcase or edit a Gradigang Solutions project in the portfolio. Covers the information to collect, the JSON entry, art direction for its 3D representation, and the three.js performance budget.
---

# Add a portfolio item

Gradiverse showcases every **publicly deployed** Gradigang Solutions project in a three.js scene.
One project = one JSON file in `src/data/projects/<id>.json`, validated by `src/data/schema.ts`.

> Keep this skill up to date: whenever the schema, the art direction or the perf conventions change,
> update the matching section below in the same PR.

## 1. Check eligibility

- The project has a **public deployment URL** (https). No deployment → not in the portfolio,
  unless the user asks for it anyway (e.g. an offline Android app with no page yet): then leave
  `url` out and the card opens nothing.
- Look it up in the org: `gh repo view Gradigang-Solutions/<repo> --json description,homepageUrl,visibility,languages`.
  Some projects live on a member's personal account, and many have a local clone next to this
  repo (`../<repo>`): read its README, `package.json` files and git log.
- Deployment URLs are rarely in the repo (`homepageUrl` is often empty): ask the user.
- `repo` is only filled when the repository is **public**. Never link a private repo.

## 2. Collect the information

Ask the user for anything you can't find in the repo (README, package.json, homepage).

**Always ask for visuals too**, before designing anything:

- screenshots of the project (its art direction: palette, typography, mood), and
- inspiration images for its decor slice (places, paintings, prints, photos).

Write down the palette you extract (hex values) as named constants at the top of the decor file.

| Field               | Rule                                                                                                                                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | kebab-case, **equals the file name**                                                                                                                                                                                                                     |
| `name`              | ≤ 40 chars, the product's display name                                                                                                                                                                                                                   |
| `tagline`           | one line, ≤ 90 chars, what it does for the user (not the tech)                                                                                                                                                                                           |
| `description`       | 1–4 sentences, ≤ 600 chars, English (not on the card: accessible description of the list link)                                                                                                                                                           |
| `url`               | public https deployment; optional, only for a project with nothing to open yet                                                                                                                                                                           |
| `repo`              | optional, public repos only                                                                                                                                                                                                                              |
| `status`            | `live` · `beta` · `archived`                                                                                                                                                                                                                             |
| `kind`              | `web` · `game` · `mobile` · `tool` · `bot` · `audio`                                                                                                                                                                                                     |
| `stack`             | 1–8 main technologies, display names (`"Three.js"`, `"NestJS"`)                                                                                                                                                                                          |
| `tags`              | 0–6 lowercase topic tags                                                                                                                                                                                                                                 |
| `featured`          | `true` only for the few flagship projects                                                                                                                                                                                                                |
| `media.cover`       | screenshot of the app, `projects/<id>/cover.webp` in `public/` (see "Cover screenshot" below)                                                                                                                                                            |
| `media.coverMobile` | optional phone screenshot, `projects/<id>/cover-mobile.webp`, shown on portrait screens (see "Cover screenshot")                                                                                                                                         |
| `media.model`       | optional, `projects/<id>/model.glb` in `public/`                                                                                                                                                                                                         |
| `scene.accent`      | `#rrggbb`, the project's signature color (see art direction)                                                                                                                                                                                             |
| `scene.decor`       | a placeholder (`city` · `port` · `forest` · `peaks` · `meadow`) or the project's bespoke decor (e.g. `kanji-harbor`, `melo-city`, `poke-camp`, `meta-map`, `party-screen`, `kringel-shop`, `brain-lab`, `running-track`, `money-pool`, `arena-notebook`) |

Template:

```json
{
  "id": "my-project",
  "name": "My Project",
  "tagline": "What it does, in one line.",
  "description": "A few sentences about the project.",
  "url": "https://my-project.example.com",
  "status": "live",
  "kind": "web",
  "stack": ["TypeScript"],
  "tags": [],
  "featured": false,
  "media": {},
  "scene": { "accent": "#4fd1c5", "decor": "city" }
}
```

All fields are required except `repo` and the keys inside `media` — there are no defaults, the JSON
is the single source of truth.

## 3. Art direction

_Status: initial direction, to be refined as the scene evolves._

The full concept is in `AGENTS.md` ("Visual concept"). In short:

- **Card**: each project is a streaming-style card on a tilted ring around the viewer. The image
  is a **screenshot of the app** (`media.cover`, 16:9). A black arc (an elliptical fade centred on the
  top-right corner) covers the left and bottom of the card and carries the title and
  tagline in the bottom-left; the top-right of the screenshot stays clear. Clicking the front
  card opens `url` directly (no info panel). Without a cover, a placeholder art is drawn from
  the accent.
- **Cover screenshot**: the live site's landing / most representative screen, 16:9, captured at
  1280×720 CSS px with a 1.5 device scale factor, then resized to **1600×900 WebP** (≈ q82).
  Headless Chrome does it in one command:
  `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --window-size=1280,720 --force-device-scale-factor=1.5 --virtual-time-budget=8000 --screenshot=out.png <url>`
  then `magick out.png -resize 1600x900 -quality 82 public/projects/<id>/cover.webp`. Keep the
  hero of the page in the top-right half: the bottom-left gets darkened by the arc.
  If the landing is a sign-in wall, shoot a public page instead (MetaMap: a public
  map). When the shot needs a scroll, a pan or a click first, run Chrome with
  `--remote-debugging-port` and drive it over the DevTools protocol (Node's global `WebSocket`:
  `Emulation.setDeviceMetricsOverride`, `Input.dispatchMouseEvent`, `Page.captureScreenshot`).
- **Phone screenshot** (`media.coverMobile`, optional but recommended): phones show 3:4 poster
  cards. Shoot the live site at **390×520 CSS px, scale 2, `mobile: true`** with an iPhone user
  agent, then `magick out.png -resize 768x1024 -quality 80 public/projects/<id>/cover-mobile.webp`.
  `--window-size` cannot do it (headless Chrome will not go below ~500 px wide and crops the
  page): use `--remote-debugging-port` and `Emulation.setDeviceMetricsOverride` +
  `Emulation.setUserAgentOverride` before `Page.navigate`. Skip it when the phone view is a
  sign-in wall, a loader or a "desktop only" notice: the card then crops `media.cover`.
- **Decor slice**: each project owns one fixed-size slice of the world disc under the cards,
  seen from ~10 m high with a clear blue sky behind. The decor illustrates the project's theme
  (e.g. a Hong-Kong-like city for a Chinese course, an Edo harbour for a Japanese one).
  `scene.decor` picks a builder in `src/scene/decors/` (see "Bespoke decor" below).
- **Accent color**: one saturated color per project (lightness ~60–75 %). Avoid reusing an
  accent already taken — check `grep -h accent src/data/projects/*.json`. It drives the
  placeholder card art, the slice's landmark glow and the UI highlight.
- **Shapes**: low-poly, flat-shaded, stylized. One accent-coloured **landmark** per slice, far
  enough (≥ 40 m) to read as a silhouette; props start ≥ ~15 m from the viewer.
- **One level of stylization everywhere**: everything stays geometric, with visible facets.
  Even an organic subject (Keiko's brain) is a coarse mesh (~30 × 18 segments a sphere) with
  `flatShading` and one colour per face, never a dense smooth surface: a realistic piece next
  to low-poly ones breaks the world. Detail comes from shape and flat colour, not from
  resolution. Textures are for flat surfaces only (paper, carpet, signs).
- **GLB decor** (`media.model`, not wired in yet): stylized GLB laid out in slice space — the viewer at the
  origin, the slice centred on -Z, 60° wide, from 7 m to 95 m, Y up, ground at y = 0. No baked
  lighting that fights the scene lights.
- **Text in the decor** (signs, banners, sails): draw it once on a canvas atlas with a CJK-aware
  font stack (`"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif`) and put the quads
  through `Quads` (one draw call). Nodding to the project's content (game modes, key words) works
  well: Kanji Battle's nobori show 漢字 · かるた · 読み · 戦.
- **Typography / UI**: UI stays in the DOM (`src/ui/`), dark glass panels, accent used sparingly.
- **Motion**: slow and calm. Everything must respect `prefers-reduced-motion`. Each decor gets
  a few small looping animations tied to its story (see "Decor animations" below).

### Bespoke decor (procedural)

Every real project gets its own decor builder: `src/scene/decors/<camelName>.ts`, exported as a
`DecorBuilder`, registered in `src/scene/decors/index.ts` and added to the `scene.decor` enum in
`src/data/schema.ts`. Reference implementations: `kanjiHarbor.ts` (natural shores, a lit dusk
scene), `meloCity.ts` (a night scene made of neon), `pokeCamp.ts` (a daylight scene
whose characters stand right under the front card), `kringelShop.ts` (an indoor-style scene:
a textured floor instead of terrain, furniture and gear at 1.3–1.4× scale, two walls facing
the viewer on either side of the landmark, closing the horizon), `metaMap.ts` (a flat world map: the
slice itself is a map projection, see below) and `partyScreen.ts` (an abstract product turned
into a place: a giant unlit screen showing the game, an audience facing it, chat bubbles as
alpha-tested quads, the site's waves as wavy ground bands) and `brainLab.ts` (a cozy indoor
scene under the sky: a carpet and canvas-textured rugs instead of terrain, giant books standing
and lying as the backdrop, an organic landmark sculpted as one coarse, flat-shaded
displaced sphere with one colour per face rather than a heap of primitives, two-sided flashcards that flip). Tools in `decors/kit.ts`:

- `Kit`: composite props (house, boat, person…) from shared primitives (`box`, `cone`,
  `pyramid`, `gable`, `cylinder`, `ball`, `rock`, and the unlit `glow` (ball), `glowBox`,
  `glowCylinder`, `glowCone` for lanterns, neon strips, lit windows, flames…). `at()` sets an object frame,
  `part()` adds a primitive in it (local coordinates of the current frame, `limb()` too: call
  `at()` for the right frame before a `limb()`). One `InstancedMesh` per primitive for the whole slice, so
  hundreds of objects cost ~10 draw calls. `frame()` lays out a group of objects in one local
  frame; `limb()` stretches a box between two points (arms, oars, ropes).
- `scaled(kit)`: `part`, `bone`, `seg` with every size multiplied by a scale, for people and
  creatures (Pokésino's trainer, Keiko's scientists).
- `pathLine` + `ribbon` (a smoothed path), `disc` (clearings, ponds, plazas), `distanceToLine`.
- `arc` / `arcWall`: flat ground bands and curved walls (quays, shores, water); `polar`,
  `facing` to place things by distance and angle; `washiTexture` for a paper grain.
- `Quads` + a canvas atlas for textured flat things (`build(true)` makes them unlit, for neon
  signs and screens); `mergeParts` + `accentMaterial` for the landmark (one mesh in the accent
  colour; any matrix works, e.g. a shear for MeloMatch's skewed equalizer).
- Night decors: keep the bodies dark and let unlit primitives carry the light; a glowing ground
  pattern goes in an `emissiveMap` (MeloMatch's Tron grid). Even a city must keep the centre
  low: tall towers in the far ring and on the sides, low blocks along the axis, or the slice
  turns into a canyon that hides the landmark and the sky.

Composition rules learned on the first decor (camera 12 m high, pitch 14°):

- The visible ground starts at **r ≈ 16 m**; everything nearer is never seen.
- The front card covers the middle of the screen: **keep the centre open** (low props only) so
  the landmark and the background read through the card. Put bulky foreground props (stalls,
  groves) towards the sides, at a modest size, and use them to frame the view.
- Tall things near the slice edges spill into the neighbours' view: keep them short there.
- Stylised people/animals read better ~1.15–1.5× life size (small creatures much more:
  Pokésino's starters are ~1.5 m tall).
- The ground **just under the front card (r ≈ 17–23)** is the best-seen spot of the slice: a
  scene meant to read through the card (Pokésino's campfire) goes there, below the card's
  bottom edge.
- Layer it, and keep it airy: a composed foreground (r 16–30, the most visible part — put the
  detail there), a middle ground with the landmark (r 35–60), then let the view breathe. An
  open view (sea, plain) to the slice's edge beats a cluttered far shore, and costs less.
- Every slice ends with a **clean cut at `SLICE_OUTER`**: the disc's edge is part of the look,
  never extend a ground past it. Beyond it stands the shared beige stone rim (`Stone.ts`, 1.6 m
  high), which also shows in the seams between slices; keep tall props off the very edge.
- **Every prop needs a reason to be there**: never fill the far ground with a random scatter
  of the same furniture (lamps, plants, amps): it reads as clutter, not as a place. Close or
  frame the space instead (Kringel's two walls facing the viewer carry the shop's records and posters), or let
  it breathe.
- **Restraint**: one or two of each accent prop (lanterns, banners, signs) placed where they
  mean something, not a row of them. No props hiding behind the landmark or big objects.
- **Physical coherence pass** before shipping: nothing floats (hanging things need a rope or
  a cord, flags a pole and rod), supports reach what they hold (posts → awning computed from
  its slope), hulls sit slightly in the water, plants grow from soil rather than pavement.
- **Natural shapes**: never leave coasts, rivers or fields as raw ring sectors with straight
  radial edges. Draw the outline as a smoothed curve (Catmull-Rom through a few hand-placed
  points), extrude the land with the water body as a hole (`ExtrudeGeometry`: its side walls
  become the shore), and test placements against that polygon (`kanjiHarbor.ts`: `land`,
  `walkShore`, `insidePolygon`).
- **Readable foreground**: compose it, don't scatter it. Lay out the near objects in one local
  frame around a clear axis (Kanji Battle: pier → torii), a few distinct groups (2 stalls with
  their customers, one banner row), symmetric-ish. Random scatter is for the far ground only.
- **No overlaps**: keep an occupancy list (position + radius) and check it before placing each
  house/tree/boat; place the big structures first, fillers (trees, rocks, foam) last.
- Thin, flat things that should read in 3D (sails, signs) need an angle to the view, or they
  look like stickers.
- Use the slice's own `ctx.rand` and the `density` multiplier for every scattered count.
- Target **≤ 25 draw calls** per slice.
- **Hills under a path** (`runningTrack.ts`): one height function for the slice; the ground is a
  flat-shaded polar grid sampled from it, and the track is laid on it lane by lane (one strip
  per lane, ~0.2 m above), or the terrain's facets poke through the wide strips on crests.
  Keep the ground flat where the foreground scene stands, and fade the hills to zero at the
  slice edges and the rim. Hills also hide things: a runner can appear behind a crest.
- **Textured grass** (`runningTrack.ts`): a near-white canvas tile (mottled patches, short
  blade strokes) as the ground's `map`, with world-space UVs (x, z / 9 m), so it multiplies the
  vertex colours; plus a small per-vertex lightness jitter and a few cone tufts and flowers
  scattered off the track.
- **A hollow in the slice** (`moneyPool.ts`): the stone disc's floor sits at y = 0 and hides
  anything below it, so a pit cannot be dug down. Raise the whole slice instead: extrude its
  outline to the deck height (3 m) with the pit as a hole (`ExtrudeGeometry`, the hole's
  side walls become the pit's walls), and fill the pit from ~0.3 m up. Keep the filling below
  the rim near the walls that have nothing standing on them, or it spills over the deck.
  Stop the raised deck well before `SLICE_OUTER`: past the stone rim (1.6 m) its edge would
  stick out over the disc. Drop to the disc behind a tall feature and close the view there
  (ScanMyNote: the vault wall, then heaps of giant gold bars reaching the slice edges).
- **A map as the slice** (`metaMap.ts`): longitude → slice angle, latitude → distance with the
  camera's dip angle linear in latitude (`r = EYE / tan(dip)`), so latitudes are spread evenly
  on screen and the whole world reads as a flat rectangular map from r ≈ 16 to the rim. Author
  coastlines as coarse lon/lat lists, smooth them in lon/lat space, then project.

### Decor animations

A few living details per slice, never a busy scene, placed where they are seen (the
foreground under the front card, or the landmark above it): Kanji Battle's sails, pennant and
nobori breathe in the wind and the tanuki bow their heads; Kringel's reels turn, its VU
needles dance, notes float out of the studio monitors in the foreground (not the far
speakers: the card hides them) and the cat swishes its tail; MeloMatch's equalizer plays, its
neons breathe (one in four stutters) and Kask nods, scratches and throws a hand up; MetaMap's
compass needle swings back to north and a few pins drop in and out; Pokésino's fire licks,
sparks and smokes; Twitch Party's cheerers hop, a waver waves and the chat bubbles pop in and
out; Keiko's brain breathes and glows when lights reach it along the cables, its floating
flashcards flip to their answer, and a scientist sips tea; GradiRunning's runners go round the
track and cross the finish line, and a cheetah gallops round the loop overtaking them all (one
`Figure` each: a body, and limb rigs that swing about their own pivot with a phase — two
legs and two arms, or a gallop on four legs), the race clock ticks, the logo flags fly, the
spectators hop and two ducks paddle round the lake; in ScanMyNote's money pool a swimmer walks
out of the vault onto the board, bounces and dives head first into the coins (two rigs, a
walking pose and a diving pose built out of sight under the disc, swapped by scale), coins
splash up, banknotes flutter down from the sky and coins rain into the pool (`Swarm`s, each
fall's spot drawn from a hash of its round), and glints pop on the gold; in Carnet de
l'Arène's clearing a supply crate glides down under a parachute whose canopy folds once landed
(two rigs sharing one path), the campfire smokes and leaves rock their way down.

- Register one tick per slice with `animate(group, (time, dt) => …)`. `World` calls it only for
  visible slices, never with `prefers-reduced-motion`, and stops calling it for good if frames
  stay slow at the lowest pixel ratio (`?motion=off` turns it off too; the dev panel has a
  toggle). A paused decor freezes in place, so every pose must look fine as a still.
- Moving parts stay inside the slice's instanced meshes: `const rig = kit.rig(px, py, pz)` (the
  pivot, in the current frame), then `kit.into(rig, () => { …parts… })`; set `rig.position`,
  `rig.rotation`, `rig.scale` and call `rig.update()` in the tick. `rig.setBrightness(f)` dims
  or boosts glowing parts (neons, flames). Quads follow a rig with `rig.attach(quads,
quads.size)` called just before the `quads.add()`; `Rig.at(x, y, z, rotY)` is a rig with no
  instances (chat bubbles). Rigs must not overlap (one rig per instance). No draw call is added:
  only the rewritten instance ranges are uploaded.
- Things that fly off (notes, smoke, sparks): a `Swarm` (one `InstancedMesh` on a shared
  geometry, `set()` each instance then `commit()`), sized with `density`.
- Helpers: `bump` (0 → 1 → 0 pulse, for a nod), `easeOutBack`, `popCycle` (show / hide
  timing with a pop). Derive randomness from time with a hash, never call `Math.random()` per
  frame; keep the tick free of allocations.

To review a decor: `pnpm dev`, rotate to the project (arrow keys), wait for the disc to settle (it
trails the cards), then press `H` (dev only) to hide the cards and see the slice unobstructed.

## 4. Performance budget (three.js)

Check each item before adding 3D assets:

- **Models**: GLB only, compressed with gltf-transform:
  `npx @gltf-transform/cli optimize in.glb public/projects/<id>/model.glb --compress meshopt --texture-compress webp`
  (KTX2/`--texture-compress ktx2` once the KTX2 loader is wired in).
  Budget: **≤ 300 KB per model, ≤ 20k triangles**, ≤ 2 materials, 1 mesh when possible.
- **Textures**: power-of-two sizes, **≤ 1024 px** (512 px is usually enough at portfolio scale), WebP/KTX2.
- **Covers**: WebP, 1600×900 (phone: 768×1024, ≤ 80 KB), ≤ 150 KB (loaded after the first paint; the placeholder art shows meanwhile).
- **Draw calls**: share geometries and materials between projects; prefer `InstancedMesh` for
  repeated objects; merge static meshes. Watch `renderer.info` in the dev debug panel.
- **Loading**: models load lazily (on focus/approach), never block the first paint. The DOM list
  must work without WebGL.
- **Decor build time**: a slice is built in a single frame, so keep a warm build **≤ 3 ms**
  (measure: import the builder in the dev console and time ~40 builds, median). Placement
  loops dominate: sample only where things can go (not the whole slice then reject), run the
  cheap tests first, use squared distances (`Math.hypot` is slow in hot loops), and keep
  polygons light (~50 points per shore). A bevelled `ExtrudeGeometry` costs about twice a flat
  one: skip the bevel on big outlines. `mergeParts` costs ~20 µs per primitive: past a few
  dozen parts, use an `InstancedMesh` of the shared primitive with the accent material instead
  (`userData.ownMaterial = true` so it is disposed). A low-poly sculpted mesh stays cheap
  (Keiko's brain: ~1 ms); a dense one would not, which is one more reason to keep it coarse.
- **No per-frame allocations** in `update()` or a decor tick (reuse vectors/colors); no raycast
  per pointer event. A decor tick should rewrite at most a few hundred instances per frame.
- **Dispose** geometries, materials and textures when removing an object.
- **Pixel ratio** stays capped at 2; no post-processing pass without measuring its cost on mobile.

## 5. Validate and ship

1. `pnpm validate` — schema, id/file-name match, duplicate ids, missing assets.
2. `pnpm dev` and check: the project appears in the list and in the scene, clicking the
   front card opens the site, its screenshot shows on the card, its slice decor appears under the card, the stats panel shows no big jump in draw calls / triangles.
3. `pnpm build && pnpm lint && pnpm format:check`.
4. Branch `feat/add-<id>`, commit in English (e.g. `Add <name> to the portfolio`), push and open
   the PR right away.

# Gradiverse — agent guide

The 3D portfolio of Gradigang Solutions: every publicly deployed project of the org, shown in a
single three.js scene. Static site (Vite + TypeScript + three.js, no framework), deployed to
GitHub Pages. See `README.md` for scripts and structure, and the `add-portfolio-item` skill
(`.claude/skills/add-portfolio-item/SKILL.md`) to add or edit a project.

## Visual concept

The page is one continuous, rotating panorama made of two layers that turn **together**.

### 1. Floating project cards (foreground)

- One card per project, in a streaming-platform style (Netflix-like): the image is a
  **screenshot of the app** (`media.cover`), with very little text — **a title and a one-line
  tagline**; no kind tag and no date (the tagline says what it is, every project is online). A more saturated copy of the screenshot is blended under the fade so the colours do not go dull.
- The text sits on a **black arc**: an elliptical fade centred on the top-right corner, clear there
  and dark towards the left and bottom edges, so the screenshot shows top-right and the text
  reads bottom-left.
- The cards **surround the viewer**: they sit on a cylinder centred on the camera, so the card
  in front faces us and the neighbours curve away on each side.
- Cards are **big**: on a laptop only ~3 are on screen — the front one (about half the screen
  width) and the two neighbours cut by the screen edges. The ring radius is derived from the
  screen width (`cardScreenWidth`), not fixed.
- On **tall screens (phones)** the cards turn into **3:4 posters** (`CardFormat` in `Cards.ts`):
  a 16:9 card would only fill a fifth of the height and its text would be ~9 px. The poster
  takes ~68 % of the width (`cardScreenWidthPortrait`), sits high so the decor shows
  below (`cardHeightPortrait`), uses a smaller ring tilt (`tiltDegPortrait`), bigger text and a
  higher black arc. It shows the phone screenshot (`media.coverMobile`), or a centre crop of
  `media.cover` when there is none. Rotating the device switches format live.
- The ring is **tilted** for style: cards enter from the **top-right** of the screen and leave
  through the **bottom-left** (and the opposite way when rotating backwards).
- Interaction: **grab and drag** (mouse/touch) along that tilted direction, with an ultra-smooth
  spring-eased rotation that moves **one card at a time**: the ring only follows the pull a
  little (rubber band) until the gesture crosses a threshold, then glides to the next card; a
  long drag walks card after card, a quick flick takes one step. Wheel and arrow keys also
  step (one step per wheel/trackpad gesture). Rotation works in both directions and **loops** forever.
  Each visit **opens on a random project**.
- Cards **deform with speed** (bend / shear in the vertex shader) to sell the motion, and relax
  back to flat when the carousel settles.
- Cards have **sharp corners and no border**, with a very slight resting fold (edges towards
  the viewer, `cardCurve`). The front card is highlighted (bigger, brighter); the others are dimmed.
  They look like **glass panes**: one soft, subtle diagonal reflection that slides as a card
  turns or tilts (`uGlare`); it brightens what is under it rather than adding a white haze.
  No edge glint.
  Cards are opaque; the hovered one grows a touch and turns slightly under the pointer (the side pointed at sinks away, `HOVER_TILT`; off with reduced motion). Clicking it opens the project's
  `url` directly in a new tab (no info panel); clicking a side card rotates to it. A project
  with nothing to open yet (no `url`, e.g. an offline mobile app) keeps a card that opens
  nothing: no pointer, no ↗ badge, and a non-link entry in the DOM list.
- **Viewfinder cursor** (`Cursor.ts`, mouse and pen only; touch keeps the native behaviour):
  four corner brackets around a dot, leaning like the ring. They widen over a side card and
  tighten while dragging; over the front card they leave the pointer and frame the card itself
  (its projected corners, following its tilt and motion), with a white ↗ badge on the top-right
  corner to say the click leaves the page. Each corner is a critically damped spring, so state
  changes glide (snap with reduced motion).

### 2. The world disc (background)

- Below the cards, the viewer stands above a ground split into **slices, one per project**.
  Each slice holds a small **3D decor tied to the project** (e.g. a Hong-Kong-like mini city
  for the Chinese-learning site, an Edo-era Japanese harbour for the Japanese one, a
  Pokémon meadow with a campfire for the Pokémon quiz, an open-air cinema for the Twitch chat
  party game, an analog lo-fi music shop for the Strudel clip launcher, a cozy library under
  the sky where scientists look after a giant brain for the flashcard app, an athletics
  track bent into a loop for the running app, a vault pool full of coins and banknotes for
  the banknote collectors' site, a forest arena on a sheet of squared paper for the
  survival-game simulator…).
- Viewpoint: roughly **10 m above the ground**, looking down at the decor with the **sky
  visible behind** (pitch to fine-tune; 45° was the first idea, the placeholder uses less so
  the horizon shows).
- The disc rotates **with** the cards, but **trails slightly behind** them (`discFollow`): that
  lag between the two layers sells the idea that the world turns around a still viewer, not
  that the camera turns. Once settled, the slice in front belongs to the card in front.
- Slices are **wide** (60°): the front slice fills most of the view, with only part of the two
  neighbouring slices visible on each side.
- The slices sit on an **ancient beige stone disc** (`Stone.ts`): it shows through the thin
  seams between slices and closes the world with a raised, bevelled rim just past
  `SLICE_OUTER` (the rim ignores the fog so the outline stays readable on the horizon).
- Behind it, a **clear blue sky** with a few white low-poly clouds; they turn slowly with
  the disc (parallax) and drift on their own (no drift with reduced motion).
- Each slice has a few **small looping animations** tied to its project (sails in the wind,
  turning tape reels, a playing equalizer, a compass needle looking for north, a crackling
  fire, a hopping audience, flashcards flipping to their answer…). Only visible slices animate; none with reduced motion.
- It does not have to be a true disc. **A slice has a fixed angular size** (`ZONE_ANGLE`);
  adding projects never shrinks the existing slices. Slices are placed relative to the current
  position (a "virtual" disc), so any number of projects works.

### Performance strategy

Smoothness is the priority — the rotation must never stutter.

- **Only render what is visible**: the rotation model tells exactly which slices and cards
  are in view; everything else is hidden (`visible = false`, no draw calls).
- **Progressive loading**: a slice's decor is built lazily, at most one per frame, when it comes
  close to the view, then rises into place. Heavy decors (GLB) will load the same way.
- **Quality tiers** (`src/scene/quality.ts`): weaker devices get fewer props, a lower pixel
  ratio and no MSAA; the pixel ratio also adapts at runtime if frames get slow. If frames
  stay below ~27 fps once it is at 1, the decor animations stop (they freeze in place);
  `?motion=off` turns them off from the start.
- **Decor animations** rewrite instances in place (`Rig` in `kit.ts`): no extra draw call.
- Shared geometries/materials, `InstancedMesh` for repeated props, no per-frame allocations.
  The rest of the three.js budget is in the `add-portfolio-item` skill.

## Code map

```
src/scene/
  Experience.ts   renderer, camera rig, input (drag / wheel / keys), main loop
  Carousel.ts     rotation model: step-by-step (threshold + rubber-band pull), spring easing, looping
  Cards.ts        card ring (canvas textures: screenshot + arc + text; bend shader), parented to the camera
  Cursor.ts       viewfinder cursor (SVG overlay, spring-driven corners, frames the front card)
  World.ts        virtual disc: slices placement, visibility culling, lazy build
  decors/         one builder per `scene.decor` value
    kit.ts        shared primitives, Kit (instanced composite props), Quads, ground helpers,
                  animation tools (Rig: moving parts inside the instances, Swarm: particles)
    placeholders.ts  generic low-poly decors (`city`, `port`, `forest`, `peaks`, `meadow`)
    kanjiHarbor.ts   Kanji Battle's Japanese harbour (reference bespoke decor)
    meloCity.ts      MeloMatch's neon city (Tron grid, equalizer landmark, mascot Kask)
    pokeCamp.ts      Pokésino's meadow (campfire with a trainer and the Kanto starters, Pokémon Center, a gentle swell and soft grassy terraces at the back)
    metaMap.ts       MetaMap's pastel world map (photo pins, light relief, big map pin)
    partyScreen.ts   Twitch Party's open-air cinema (giant quiz screen, audience on bean bags, chat bubbles, purple hills)
    kringelShop.ts   Kringel's analog music shop (parquet floor, listening corner, tape recorder, vinyl and poster walls)
    brainLab.ts      Keiko's cozy library (low-poly pink brain wired to consoles, giant books, carpet and rugs, floating flashcards)
    runningTrack.ts  GradiRunning's athletics track (finish straight towards the viewer, a loop filling the slice over rolling hills — ground and track follow one height field —, accent finish gantry, logo flags, textured grass with tufts and flowers, a lake with ducks in the infield, runners and a cheetah going round)
    moneyPool.ts     ScanMyNote's money pool (a raised riveted deck with the pool as a real hollow, coins as a faceted height field heaping against a green vault wall, accent round vault door with a diving board, the deck stopping behind the wall where heaps of giant gold bars close the view, a swimmer diving into the coins, notes and coins falling from the sky, money bags and a phone scanning a banknote in the foreground)
    arenaNotebook.ts Carnet de l'Arène's field-notebook arena (a clearing that is a sheet of squared paper, supplies amid an arc of starting platforms, giant accent tally marks, taped polaroids on stakes, a pine forest and a lake, a supply crate gliding down under a parachute)
  Stone.ts        the stone disc under the slices (floor showing in the seams + raised rim)
  Sky.ts          blue gradient sky dome, fog colours, low-poly clouds (one InstancedMesh)
  quality.ts      device tier detection
  debug.ts        dev-only stats + lil-gui (camera / ring tunables)
src/ui/           DOM: accessible list of project links (also the no-WebGL fallback)
src/data/         schema + one JSON per project
```

## Status

Real projects: **Kanji Battle** (bespoke decor `kanji-harbor`, an Edo harbour),
**MeloMatch** (bespoke decor `melo-city`, a neon night city), **Pokésino** (bespoke decor
`poke-camp`, a sunny meadow with a campfire) and **MetaMap** (bespoke decor
`meta-map`, a pastel world map with photo pins), **Twitch Party** (bespoke decor
`party-screen`, an open-air cinema where the audience plays the quiz on the big screen) and **Kringel** (bespoke decor
`kringel-shop`, an analog lo-fi music shop on a parquet floor) and **Keiko** (bespoke decor
`brain-lab`, a cozy library under the sky where scientists look after a giant brain) and **GradiRunning** (bespoke decor
`running-track`, an athletics track whose finish straight runs towards the viewer and opens into a loop that climbs over rolling hills; an Android app; its card opens its GitHub Pages site) and **ScanMyNote** (bespoke decor `money-pool`, a vault
pool filled with coins and banknotes where a swimmer dives from the vault door's board) and **Carnet de l'Arène** (bespoke decor `arena-notebook`, a survival arena
drawn in a field notebook; an original game: nothing from the books or films of the genre goes in its text or decor). The other cards show a screenshot of the live site. The generic decors in `placeholders.ts`
stay available for a project without a bespoke decor yet. Next steps: more real projects,
tuning of the camera and ring, loading/unloading of far slices when the project count grows.

## Conventions

- Code, comments, commits and PRs in English. No Claude co-author line in commits.
- Respect `prefers-reduced-motion` (no deformation, no rise animation, snappier easing).
- **One level of stylization**: every 3D element stays geometric — low-poly, flat-shaded, flat
  colours, visible facets — organic subjects included (Keiko's brain). No dense smooth or
  realistic meshes next to low-poly ones.
- The DOM list must keep working without WebGL.
- When the schema, art direction or perf rules change, update the `add-portfolio-item` skill and
  this file in the same PR.

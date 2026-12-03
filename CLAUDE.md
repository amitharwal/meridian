# Meridian — guide for contributors (and future Claude sessions)

(Working title was "GeoTrivia"; the storage key and daily seed still use `geotrivia` — changing them would
wipe saved progress / reshuffle dailies. Repo + site: github.com/amitharwal/meridian → amitharwal.github.io/meridian/.
The display name lives in `src/brand.ts`.)

A free, static geography & geopolitics trivia game with a retro pixel-art game feel.
The homepage is a **title screen** (pixel sky, hot-air balloon, mountains; "SET OFF" starts
the daily expedition). Free play is picked from **Routes** (category + difficulty).
Answering well discovers countries in **your atlas** — a full-screen fog-of-war world map.
Games are played on the same world map with a neon HUD bar on top and an answer dock below.
Vite + vanilla TypeScript, deployed to GitHub Pages. No backend; progress lives in localStorage.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173/meridian/ (draft history questions are playable here only) |
| `npm test` | Vitest unit tests (engine, data, templates) — run before every commit |
| `npm run typecheck` | `tsc --noEmit` over `src/` and `tests/` |
| `npm run build` | Type-check + production build into `dist/` |
| `npm run data` | Rebuild the country dataset from the World Bank API (see Data) |
| `npm run relief` | Rebuild `public/map/relief.png` (mountain shading, pre-projected to the map's Mercator view) from Natural Earth's shaded relief — needs the source raster in `.cache/` (instructions at the top of `scripts/build-relief.mjs`). If you change WORLD_SOUTH/NORTH in WorldMap.ts, change them in the script too and re-run. |

CI (`.github/workflows/deploy.yml`) runs tests and build, then deploys to Pages on every push to `main`.

## Architecture

```
scripts/build-data.mjs     Data pipeline → src/data/generated/countries.json + public/flags/
scripts/build-relief.mjs   Relief pipeline → public/map/relief.png (Mercator, pre-projected; sampled into the pixel shading)
src/
  main.ts                  Entry: creates the shell, then shows title ↔ atlas ↔ game in it
  app/                     Browser glue: storage.ts (localStorage: atlas, dailies, settings, stamps), transfer.ts
                           (transfer codes: copy progress between devices, no accounts), nav.ts (navigation type),
                           stamps.ts (records round tallies, awards passport stamps), motion.ts (reducedMotion())
  brand.ts                 GAME_NAME — the display name ("Meridian")
  engine/                  PURE GAME LOGIC — no DOM. Unit-tested. Everything game-rule related lives here.
    types.ts               Question/Outcome/Category types — start here
    countries.ts           Country database: 193 UN members + Palestine (OBSERVER_STATES), each with a tier;
                           COUNTRY_SINCE + withQuestionEra keep past dailies stable when countries are added
    stats.ts               How each World Bank statistic is asked, compared, formatted and scored
    geo.ts                 Country shapes (Natural Earth), distances, "is the pin inside the country"
    templates/             Question generators — one file per category family; registry in index.ts
    deck.ts                Free-play dealing without repeats (+ cross-session memory)
    daily.ts               Seeded daily challenge
    evaluate.ts            Scores any response → Outcome
    scoring.ts             ALL scoring/timing numbers (Balanced preset)
    answers.ts             Typo-tolerant matching, number shorthand parsing
    share.ts               Spoiler-free share text
    atlas.ts               Discovery rules (a non-MISS answer discovers the question's `about` countries)
    achievements.ts        Passport stamps: STAMPS list + earned rules (append one to add a stamp)
    borderRun.ts           Border Run rules: start countries, typed-name matching, hop/branch judging, points
  map/WorldMap.ts          The one persistent Mercator map, pixel art on a canvas: fog of war, highlights, pins,
                           insets, Border Run trail (setTrail), neighbourhood framing (frameCountries) — see "The map"
  map/raster.ts            Shapes → pixel grid (country per cell, sea distance, coast/border flags); raster.worker.ts runs it
  map/landStyle.ts         Pixel-map colours: forest-cover tints, fog, sea bands, sand coast, highlight tones
  ui/                      DOM: screens and widgets
    shell.ts               Persistent layout: world map + title scenery + `.screen` layer + overlays.
                           Screens call `frameMapAround({top, bottom, left…})` so the map frames the
                           world in the space their panels leave free. Modes: title | atlas | game.
    title.ts               Title screen (homepage): logo, SET OFF (daily), atlas card, footer chips
    routes.ts              Free-play picker dialog (difficulty + category tiles)
    saveDialog.ts          "Save & transfer": show/copy this browser's transfer code, restore (merge) one
    archive.ts             Archive calendar of past dailies: play missed days (recorded `late`), practice replays
    atlas.ts               Atlas screen: fog-of-war map, progress panel, country hover/click cards
    scene.ts, pixel.ts     Pixel-art scenery; sprites are drawn from text rows (pixel.ts). The title sky has
                           four times of day (dawn/day/dusk/night) via <html data-sky>, following the local clock
    settings.ts            Settings dialog (gear button): volume, CRT, motion, colourblind grades, sky, shortcuts.
                           Applied as <html data-motion|crt|cb|sky> attributes that CSS reads
    passport.ts            Passport dialog + in-game "New stamp" toasts
    sound.ts               Retro SFX synthesised with Web Audio (no audio files); `sfx.*` effects,
                           mute toggle (persisted), menu click blips. Effects are timed to the reveal beats.
    game/GameScreen.ts     Round loop: neon HUD (top) + answer dock (bottom), timer, lives, reveal, discoveries.
                           Dailies open with a 3-2-1 countdown and a "STOP n / 5" card per round — the timer
                           starts after the card, so intros never cost answering time
    game/BorderRun.ts      Border Run screen (own HUD/dock/postcard; started from the Routes dialog)
    game/route.ts          The daily's route bar (balloon hopping between stops, finished stops in grade colours)
    game/rounds/*.ts       One RoundView per question type (pin, text, choice, compare, estimate)
    game/postcard.ts       End screen + share
    categories.ts          Category names, colours, pixel icons
  styles/                  CSS: index.css imports tokens → base → scene → title → game → panels → rounds → map → motion
tests/                     Vitest specs
```

Dependency direction: `ui → engine`, `ui → map → engine/geo`, `app → engine`. The engine never imports from `ui`, `map` or `app`.

## Questions are generated, never hard-coded

Every map/capital/flag/number question is built from the country database by a
**template** (`src/engine/templates`). A template enumerates `keys(difficulty)`
(usually country ISO3 codes in that tier) and `make(key)` turns one into a question.
The deck shuffles keys per template, so a question doesn't repeat until its pool
is exhausted, and recently seen questions (stored in localStorage) are dealt last.

- **Difficulty** = the country's `tier`, assigned in `scripts/build-data.mjs`
  (ranked by GDP + population; 50 easy, 60 medium, 83 hard). Override single
  countries with `TIER_OVERRIDES` there.
- **History** is the one exception: curated content in `src/data/history.json`,
  each item with a cited source. `status: "draft"` items only play on the dev
  server; set `"approved"` after a human has checked the fact and source. The first 23 were
  approved by the owner on 2026-12-02.
  `source.checked` records how it was verified (`fact` / `exists` / `none`).
  Never try to get around a site's bot protection when verifying sources — mark it `none` instead.

### Recipes

- **New statistic:** add the World Bank indicator to `INDICATORS` in
  `scripts/build-data.mjs`, run `npm run data`, describe it in `src/engine/stats.ts`.
  Compare + estimate questions appear automatically. Tests check the two lists match.
- **New question template:** write it with `countryTemplate()` in `src/engine/templates/`,
  add it to `TEMPLATES` in `templates/index.ts`. The template test checks every key at every difficulty.
- **New question type:** add it to the `Question` union in `engine/types.ts`, score it in
  `engine/evaluate.ts`, write a `RoundView` in `ui/game/rounds/` and register it in
  `rounds/index.ts` (TypeScript errors until every type has a view).
- **New category:** add to `Category`/`CATEGORIES` in `engine/types.ts`, give it templates,
  and add display info in `ui/categories.ts` (+ emoji in `engine/share.ts`).

## Data

`npm run data` fetches from vetted, openly licensed sources: World Bank Open Data
(CC BY 4.0 — attribution is shown in the home footer), ISO 3166 names via
i18n-iso-countries, Natural Earth shapes via world-atlas (public domain, also used
for land neighbours), flag-icons SVGs (MIT). It fixes dated World Bank capitals
(`CAPITAL_OVERRIDES`) and long official names (`NAME_OVERRIDES`; old names stay
accepted). Figures older than `MIN_STAT_YEAR` (2018) are not asked. The output
JSON is committed; never edit it by hand. The daily is seeded by date, so a data
refresh can change days that haven't happened yet — fine, but don't refresh mid-day.

## The map (pixel art, drawn natively)

Players reported the old SVG map as slow (Firefox stalled 100–200 ms on zooms), so since
2026-12-02 the map is **pixel art on a canvas** (owner's choice: "Classic" pixel size, sand coast):

- `map/raster.ts` turns the Natural Earth 1:50m shapes into a grid `GRID_WIDTH` (2048) cells
  wide — country per cell (exact scanline fill; microstates get ≥1 cell), distance to land,
  coast/border/edge flags. It runs in a Web Worker (`raster.worker.ts`) at load; the main
  thread posts it the topology, so the data isn't bundled twice.
- `WorldMap` paints the grid once into an off-screen image (colours in `landStyle.ts`), then
  each frame is **one `drawImage`** with the pan/zoom transform, nearest-neighbour above one
  cell per screen pixel. Discoveries, highlights and flashes repaint only that country's cells
  (`paintCountry`) — never repaint everything per answer.
- Pins, the guess line and the Border Run trail are light overlays above the canvas.
  Hit-testing for hover/click reads the grid (what the player sees); **scoring never does** —
  it uses exact lat/lon against the real shapes in `engine/geo.ts`.
- Measured on the canvas map: 60 fps with no frame over ~18 ms in Firefox and Chrome during
  zooms and Border Run glides. Verify changes the same way (puppeteer-core can drive the
  installed Firefox) — e.g. avoid per-frame work that scales with the number of cells.

## Product decisions (made with the project owner — keep unless asked)

- Gameplay: 20 s rounds with up to +20% speed bonus; pins score 1000 within 25 km
  then decay; free play has 3 lives (lost beyond 1,500 km, a wrong answer, or an
  estimate ~3× off); daily = 5 rounds from 5 different categories.
- Progress: no accounts (owner's choice, 2026-12-02). localStorage + transfer codes (`MRD1.…`);
  restoring merges and never removes. Real accounts (e.g. Supabase) were discussed for later, with leaderboards.
- Countries: the 193 UN members plus Palestine (UN observer state, added at the owner's request on
  2026-12-02; tier hard; no capital question since it's contested, like Israel's). A country added
  later gets a `COUNTRY_SINCE` date: dailies before it draw from the old list (Palestine from 2026-12-04).
  Templates must read `questionCountries()`, not `COUNTRIES`, for anything that affects a draw.
- Daily stability: a category joins the daily only from a date in `DAILY_CATEGORY_START`
  (engine/daily.ts) — adding one changes how every day is drawn, so never switch one on mid-day.
  History joined from 2026-12-03.
- Archive: missed dailies are playable later and recorded with `late: true` — they count toward
  the average but never toward streaks. Replaying a played day is "practice" and records nothing.
- Border Run (owner-approved 2026-12-02): 90 s clock, +3 s per hop (neighbour of the current
  country), +1 s and half points per branch (neighbour of an earlier stop — the way out of dead
  ends); typed answers only; points 100/150/200 by the named country's tier; UN members only;
  difficulty picks the start country's tier; free play only (a daily version may come later).
- Typed answers are typo-tolerant but must be closer to the target than to any
  other country/capital ("Austria" never passes for "Australia").
- Reveal: line draws guess→answer, numbers count up, grade stamp
  (PERFECT/GREAT/GOOD/MISS), points fly into the score. End screen: postcard with
  an earned title and per-round stamps. Share text: category emoji + colour squares.
- Look (2026-12-02, owner's baseline: a screenshot of the Krillion daily trivia game — "that vibe,
  geography theming"): retro pixel-art **game** feel. Title screen = pixel sky/sun/clouds,
  hot-air balloon, pixel mountains + pines, dark "earth" below with contour lines; big
  **Silkscreen** title with gold/teal chromatic offset; **Space Mono** body; dark night panels
  with **mint neon** (#5cf2c0) borders/glow; CRT scanlines. Map: **Mercator pixel art**
  (2026-12-02: "Classic" pixel size, **sand** coastline), dithered navy sea bands, forest-tinted
  land with dithered relief, hatched fog over undiscovered countries. Keep it inspired-by,
  never a copy of Krillion's name, art, wording or mechanics (no boat/fish/"descent").
- CRT scanlines: full-screen only on the title screen. Over the moving map a full-screen
  overlay halves Firefox's pan frame rate — in game/atlas they're drawn inside panels instead.
- Avoid absolutely-positioned decorations inside scrolling containers (an old "floating grass
  bar" bug came from that).
- Visual/UX changes: the owner usually wants to approve designs (mock up first), but for the
  2026-12-01 redesign they said to just choose — ask if unsure which applies.

## Conventions

- TypeScript strict; no framework. Screens are `mount(app, …) → unmount()` functions.
- Keep the engine pure and tested; put browser APIs in `app/` or `ui/`.
- Escape any data-derived text inserted as HTML with `esc()` (`ui/dom.ts`).
- Respect reduced motion for every animation: use `reducedMotion()` (app/motion.ts) in TS — it honours
  Settings → Motion as well as the device — and the CSS in motion.css covers stylesheet animations.
- Grade colours come from `--grade-great/good/miss` (base.css), never `--neon/--gold/--rose` directly,
  so Settings → Colourblind grades can swap them.

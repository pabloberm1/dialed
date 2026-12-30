# Architecture

Dialed is a static web app (Vite + React + TypeScript, no backend) plus a hand-written Monkey C runtime.

```
design JSON ──► web editor (React)          preview: src/core/render.ts draws on a <canvas>
     │                                       at the watch's real resolution, with the same
     │                                       bitmap glyphs and rounding as the watch
     ▼
src/core/codegen.ts ──► Connect IQ project (zip)
     │                    source/DialedApp.mc, DialedView.mc, DialedData.mc, DialedFormat.mc   (fixed engine)
     │                    source/Design.mc                                                       (generated)
     │                    resources-<size>/fonts/*.fnt+png, images/*.png                         (generated)
     │                    manifest.xml, monkey.jungle, build.sh, build.ps1, INSTALL.md
     ▼
build.sh ──► monkeyc (Garmin SDK, on your machine) ──► .prg ──► GARMIN/APPS on the watch
   or
Dialed Helper (helper/, a local app) ── same zip over http://127.0.0.1 ──► monkeyc ──► .prg ──► MTP ──► GARMIN/APPS
```

The one-click path is [Dialed Helper](helper.md): a Go app on the person's computer that sets up Java and Garmin's SDK,
compiles the exported zip with fixed arguments and copies the `.prg` over MTP. The web side is `src/app/helper/`
(`client.ts` talks to it, `machine.ts` decides what the Export dialog shows, `handoff.ts` is Safari's way in).

## Why a fixed engine

Generating a different Monkey C program per face is fragile: every face becomes its own compiler adventure. Dialed instead
ships **one** renderer (`engine/source/DialedView.mc`), tested against every template on real compilers and the simulator,
and generates only data: `Design.mc` is a module of constants. Low-power, always-on and partial-update handling live
in one place and are right for every face.

## The design format

See [schema.md](schema.md). Coordinates are design units: the screen is 1000 × 1000 with (500, 500) at the center, so one
design fits a 218 px Forerunner 255S and a 454 px Forerunner 965. Both renderers convert units the same way:

```
px = floor(v * W / 1000 + 0.5)        // render.ts unit(), DialedView.mc u()
```

## Design.mc

```monkeyc
module Design {
    const BG = 0x000000;          // background color
    const BG_IMAGE = -1;          // index into bitmaps(), or -1
    const HOUR12 = 0;             // 0 watch setting, 1 = 12h, 2 = 24h
    const UNITS = 0;              // 0 watch setting, 1 metric, 2 statute
    const AOD_SHIFT = true;       // move always-on content each minute
    const AOD_GRID = false;       // checkerboard mask in always-on
    const LP_SECONDS = false;     // MIP: seconds via partial updates
    const HAS_SECONDS = true;
    const FIELDS = [1, 2, 24];    // data codes to read each update
    const FK = [...];             // field kind per field code (formatting)
    const S = [":", " km"];       // strings
    const DF = [[2, " ", 0]];     // date formats: token codes and literals
    const R = [[2, -1.0, 0xFFFF00]]; // color rules: [when, value, color] triples
    const E = [ [type, x, y, aod, color, rules, ruleField, ...params], ... ];
    function fonts() as Array { return [Rez.Fonts.F0, ...]; }
    function bitmaps() as Array { return [Rez.Drawables.I0, ...]; }
}
```

Element header (all types): `[type, x, y, aod (0 hide, 1 show, 2 dim), color, rulesIndex (-1 none), ruleFieldCode]`.
Then, by type:

| code | type | params (from index 7) |
|---|---|---|
| 1 | time | font, align (0 L, 1 C, 2 R), part (0 hm, 1 h, 2 m, 3 s, 4 ampm), sepString, leadZero, case (0 none, 1 upper, 2 lower) |
| 2 | date | font, align, dateFormatIndex, case |
| 3 | text | font, align, string, case |
| 4 | data | font, align, field, fmt (0 plain, 1 short, 2 commas), unitMetric, unitImperial, prefix, suffix, case |
| 5 | icon | iconFont, glyphString (or -1 for weather), weatherGlyphs |
| 6 | circle | r, stroke (0 = fill) |
| 7 | arc | r, start, end, width, roundCap |
| 8 | rect | w, h, radius, stroke |
| 9 | line | x2, y2, width, roundCap |
| 10 | goal ring | field, goal (-1 = watch goal), track (-1 none), segments, r, start, end, width, roundCap, gap |
| 11 | goal bar | field, goal, track, segments, w, h, radius, gap, vertical |
| 12 | goal dots | field, goal, track, segments, dotRadius, spacing, shape (0 dot, 1 star, 2 square) |
| 13 | ticks | r, count, length, width, majorEvery, majorLength, majorWidth, majorColor |
| 14 | hands | style (0 stick, 1 baton, 2 needle), hourLen, hourW, minLen, minW, minColor, seconds, secLen, secW, secColor, centerR, centerColor |
| 15 | image | w, h, bitmapIndex |

Field codes are in `src/core/fields.ts` and `DialedData.mc`.

## Fonts

Connect IQ watch faces can't load TTF files, and vector fonts aren't on every watch. At export, `src/core/atlas.ts`
rasterizes each (font, size, letter spacing) the face uses into an AngelCode BMFont (`.fnt` + `.png`) at the exact pixel
size for each screen size, with only the glyphs the face can print (digits for a clock, day names for a date, …).

Vertical metrics are chosen so the line box is centered on the cap height. Both renderers draw text with its line box
centered on `y` and their own left/center/right alignment from the summed advances, so the preview and the watch place
every glyph on the same pixel. The editor's preview draws from the same glyph atlases.

Icons are Lucide SVGs rasterized into an icon font the same way, so the watch can tint them.

## Always-on and low power

- **AMOLED** (`requiresBurnInProtection`): in low power, only elements set to Show or Dim draw, on black; background
  images are hidden; `AOD_SHIFT` moves everything by up to `W/104` px in a 9-step cycle each minute; `AOD_GRID` overlays a
  64 × 64 checkerboard tile that flips each minute. The editor measures the lit share against Garmin's 10% limit.
  Verified with the simulator's 24-hour burn-in simulation.
- **MIP**: everything stays visible (MIP screens are always on). Seconds hide in low power unless `LP_SECONDS` is on; then
  `onUpdate` draws the face into a `BufferedBitmap` and `onPartialUpdate` restores only the seconds' bounding box from it
  and redraws the seconds, every second.

## Data

`DialedData.read(code)` tries, in order, the most direct source: `Activity.getActivityInfo()`, `ActivityMonitor`,
`Complications.getComplication()` (API 4.2+), `SensorHistory`, `Weather`. Every call is guarded; a missing value shows
`--`. Training readiness isn't exposed to watch faces by Connect IQ, so Dialed doesn't offer it.

## The web app: My Faces, storage, and staying up

```
main.tsx ── Library.open() ── IndexedDB "dialed" (meta: index, session · faces: one design per face)
   │            └─ falls back to memory if IndexedDB is blocked; first run moves the old
   │               localStorage design (dialed:design) in as the first face
   ├─ boot()   ── which tabs open: last session, a share link as a new face, or a starter face
   └─ <ErrorBoundary><App>  ── one EditorDoc per open tab (design, undo/redo, selection, watch, samples)
```

- **Library model** (`src/app/library/model.ts`): pure functions over a small index of folders and faces: unique
  names per folder (auto-suffixed "Untitled face 2"), nested folders and breadcrumbs, move, rename, duplicate,
  Recently Deleted (30 days), search and sort, and `repairIndex` for whatever storage hands back. Unit tested.
- **Library controller** (`library.ts`): the index and designs in memory, written through to storage in order.
  Designs save 300 ms after the last edit, per face. A quota or write error keeps everything in memory, tells the
  person once (with a Save file action) and retries on the next save. Two browser tabs announce index writes to
  each other over a `BroadcastChannel`, so neither overwrites faces the other made.
- **Backup** (`backup.ts`): Export library writes `Dialed faces/<folders>/<name>.dialed.json` into one zip (file names
  made safe for every OS); Import takes that zip or loose `.dialed.json` files, merges folders by name, and gives
  colliding faces new names, so nothing is overwritten.
- **Tabs**: each open face has an `EditorDoc` (`store.ts`) kept for as long as its tab, so switching keeps undo
  history; the open tabs are saved and reopen on load. A face's name is its file name: it's made unique in its folder
  when you finish typing it.
- **Never wedged**: `dialed:boot` is "pending" from load until the editor has drawn; if the previous load never got
  there, nothing reopens by itself and My Faces shows instead. Share links, saved designs and imports all pass
  through `normalizeDesign`, which never throws and clamps everything (ids like `constructor` included). Render
  errors land on an error screen that flushes saves and offers Reload, Copy details and Download design.
- **Storage access** goes through `src/app/storage.ts`, which never throws (Safari with cookies blocked throws on any
  `localStorage` access).
- **Limits**: a face can have up to 64 elements (`MAX_ELEMENTS`): 100 mixed elements trip the watch's watchdog
  ("code executed too long") on a Forerunner 255 in the simulator. Onboarding, the coach, My Faces and the exporter
  (zip writer, engine sources, build scripts) load on demand.

## Checking preview against the watch

```bash
npm run verify:faces                       # compile every template for fr265 + fr255
npm run verify:faces -- --devices fr265,fenix7,venu3 --sim   # macOS: also screenshot the simulator
```

`--sim` writes `<template>-<device>-sim.png` and `-preview.png` pairs to `docs/verification/` (not committed).

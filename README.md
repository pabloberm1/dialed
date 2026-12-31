<p align="center">
  <img src="public/logo.svg" width="64" alt="" />
</p>

<h1 align="center">Dialed</h1>

<p align="center"><b>Get your watch face dialed.</b><br/>
A free, open-source Garmin watch face maker. Design it in your browser, put it on your wrist.</p>

<p align="center">
  <a href="https://pabloberm1.github.io/dialed/"><b>Open Dialed</b></a> ·
  <a href="https://github.com/pabloberm1/dialed/releases/latest">Dialed Helper</a> ·
  <a href="#templates">Templates</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <a href="https://github.com/pabloberm1/dialed/actions/workflows/ci.yml"><img src="https://github.com/pabloberm1/dialed/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Connect%20IQ-SDK%209-0a84ff.svg" alt="Connect IQ SDK 9" />
  <img src="https://img.shields.io/badge/watches-29-d4ff3a.svg" alt="29 Garmin watches" />
</p>

<p align="center">
  <img src="docs/images/editor.png" alt="The Dialed editor: layers on the left, a Forerunner 265 preview in the middle, the inspector on the right" />
</p>

Garmin's Face It gives you a photo and a few fixed fields. The faces people actually want, with your goals, your team,
your data, cost $2–5 each on a $500 watch, or mean learning Monkey C and Garmin's toolchain.

Dialed is a visual editor that runs in your browser and exports a **real Connect IQ project you own**: readable Monkey C,
bitmap fonts, your images, and a one-command build that puts the face on your watch. No account, no server, no limits on
fields.

Works with 29 round Garmin watches: Forerunner 165, 255, 265, 955 and 965, fēnix 7 and 7 Pro, epix Pro, Venu 3,
vívoactive 5, MARQ and D2 ([full list](#supported-watches)).

## Features

- **Start from your current face.** A one-minute guided setup: pick your watch, snap a photo of your current face (or a
  Garmin Connect screenshot), choose what you care about, and get three faces already in your colors. The photo never
  leaves your device.
- **Drag-and-drop editor** with the watch as the centerpiece: drag anything from the library onto the watch (on a phone or tablet, touch and hold, then drag), drag it off
  the edge to remove it, real screen size per model, live ticking time, sample data you can scrub (heart rate, steps,
  Body Battery…), undo/redo, keyboard shortcuts, autosave. Light and dark appearance, and it works on your phone.
- **What you see is what the watch draws.** The preview renders at the watch's real resolution with the same bitmap
  glyphs and math as the on-watch engine. Every template is checked against the Connect IQ simulator.
- **Goals first.** Rings, segmented rings, bars and stars for steps, intensity minutes, floors, calories, and weekly run
  or bike distance against your own target. They change color when you hit the goal.
- **Data that reacts.** Color rules without code: battery red below 20%, heart rate orange above 150, Body Battery bands.
- **30+ data fields** the Connect IQ API really exposes to faces: heart rate, resting HR, Body Battery, stress, Pulse Ox,
  respiration, steps, calories, floors, intensity minutes, distance, weekly run/bike distance, VO2 max, recovery time,
  training status, race predictors, weather, high/low, sunrise/sunset, notifications, next calendar event, battery,
  altitude, barometer, solar.
- **Make it yours.** Upload a photo, team crest or logo (dithered for 64-color watches automatically), your own words,
  24 open-licensed fonts, 48 icons.
- **Always-on done right.** Pick what stays on per element, a live brightness meter against Garmin's 10% limit, a
  burn-in shift and optional pixel grid. Seconds keep ticking on MIP watches with partial updates.
- **My Faces.** Keep as many faces as you like, in folders, and edit several at once in tabs (each keeps its own
  undo history, watch and sample data). Live thumbnails on each face's own watch, search, rename, duplicate, drag onto
  a folder to move, Recently Deleted for 30 days. Everything autosaves in your browser; **Export library** gives you one
  .zip of every face to back up or move to another computer, and Import merges it back without overwriting anything.
- **Share.** The whole design lives in a link; opening one adds it to your faces as a new face. Download a watch mockup PNG for posts. Submit to the gallery with a
  prefilled GitHub pull request.
- **AI-friendly, no backend.** Designs are small JSON with a [published format](docs/schema.md). Copy the
  [prompt](docs/ai.md) into any assistant, paste its answer into Dialed.

<p align="center"><img src="docs/images/library.png" alt="My Faces: folders, live thumbnails of each face on its watch, search and sort" /></p>

<p align="center"><img src="docs/images/welcome.png" width="720" alt="Guided setup: a live watch and 'Make your own Garmin watch face'" /></p>

## Templates

17 starters, from a runner's goal face to a chronograph with live subdials. Each is a JSON file in [templates/](templates).

<p align="center"><img src="docs/images/gallery.png" alt="Template gallery" /></p>

## Quick start

Use it at **https://pabloberm1.github.io/dialed**, or run it locally:

```bash
git clone https://github.com/pabloberm1/dialed && cd dialed
npm install
npm run dev        # http://localhost:5199
```

## Export, build, install

Garmin's compiler is free, but its license doesn't allow anyone to bundle it, so the browser can't produce the final
`.prg`. Two ways:

**One click, with Dialed Helper** (Mac; Windows in preview). A small menu-bar app that gets Java and Garmin's SDK
from their makers for you, compiles the face and copies it to the watch over USB:

1. **Once (about 5 minutes):** Export › **Get Dialed Helper**, open it (the first time: System Settings › Privacy & Security › Open Anyway), click
   **Set up** on its page, and sign in to Garmin once in Garmin's SDK Manager to download your watch's files (Garmin
   gives those only to signed-in developers). Already have the SDK Manager? Nothing to set up.
2. **Every time:** plug in the watch, Dialed shows "FR 265 connected", click **Install on my watch**. About 20 seconds.

How it works and its security model: [docs/helper.md](docs/helper.md).

**Or yourself, with one command:**

1. **Once**: install Java (`brew install openjdk`) and the [Connect IQ SDK Manager](https://developer.garmin.com/connect-iq/sdk/);
   download the SDK and your watch in it.
2. **Export** in Dialed, pick your watches, unzip.
3. **Build and install** with the watch plugged in:

   ```bash
   cd ~/Downloads/Tempo
   ./build.sh fr265 --install      # Mac/Linux; needs `brew install libmtp` for --install
   ```

   It finds the SDK, makes a developer key in `~/.dialed/` the first time, builds `bin/Tempo-fr265.prg`, and copies it to
   `GARMIN/APPS` over USB. Errors tell you exactly what's missing. Windows: `.\build.ps1 fr265`, then copy the `.prg` in
   File Explorer. Mac without libmtp: drag it in with [OpenMTP](https://openmtp.ganeshrvel.com).
4. On the watch: hold UP › Watch Face › pick it.

<p align="center"><img src="docs/images/export.png" width="720" alt="Export dialog with watch picker and checks" /></p>

Sideloaded faces don't show settings in Garmin Connect, so the design is baked in. To change it, export again and copy
the new `.prg` over the old one (the app id is kept, so it updates in place).

The zip is a normal Connect IQ project: open it in VS Code with the Monkey C extension and keep going by hand if you like.
How it works: [docs/architecture.md](docs/architecture.md).

## Supported watches

All built and checked with Connect IQ SDK 9.3.1. Rows marked ✓ were also run in the simulator and compared with the
preview.

<p align="center"><img src="docs/images/preview-vs-simulator.png" alt="Dialed's preview next to Garmin's simulator for three templates" /></p>

| Watch | Screen | Display | Simulator |
|---|---|---|---|
| Forerunner 265 | 416 | AMOLED | ✓ incl. always-on and 24 h burn-in test |
| Forerunner 265S | 360 | AMOLED | |
| Forerunner 965 | 454 | AMOLED | |
| Forerunner 165 / 165 Music | 390 | AMOLED | |
| Forerunner 255 / 255 Music | 260 | MIP, 64 colors | ✓ incl. low-power seconds |
| Forerunner 255S / 255S Music | 218 | MIP | |
| Forerunner 955 / Solar | 260 | MIP | |
| fēnix 7 / 7 Pro / quatix 7 | 260 | MIP | |
| fēnix 7S / 7S Pro | 240 | MIP | |
| fēnix 7X / 7X Pro / tactix 7 / Enduro 2 | 280 | MIP | |
| epix (Gen 2), epix Pro 42 / 47 / 51 mm | 390–454 | AMOLED | |
| Venu 3 / 3S, vívoactive 5 | 390–454 | AMOLED | |
| MARQ (Gen 2), D2 Mach 1 / 2 | 390–454 | AMOLED | |

Adding a round watch takes a few lines ([CONTRIBUTING.md](CONTRIBUTING.md#add-a-device)).

## Roadmap

- Wrist-raise animation (rings that sweep in). Watch faces can't run timers, so this needs care to stay cheap.
- Rectangular watches (Venu Sq 2, Instinct) and their sub-screens.
- Draw your own digits (a kid's handwriting for the clock).
- Settings in Garmin Connect for faces published to the Connect IQ store.
- "Describe it": generate a design from a sentence with your own API key, in the browser.
- More data: sleep score (Connect IQ 6.0.2 watches), moon phase, next sunrise countdown.
- Compiling exported templates in CI (needs a way to fetch Garmin's SDK that its license allows).

## Contributing

Templates, devices, elements and fixes are all welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
npm test               # schema, codegen, formatting, share links
npm run typecheck
npm run verify:faces   # compile every template with Garmin's compiler (needs the SDK)
cd helper && go test ./...   # Dialed Helper
```

## Privacy

Designs and photos never leave your browser. The public site counts visits with [GoatCounter](https://www.goatcounter.com)
(no cookies, no personal data) plus a few anonymous events (setup finished, export, install), so we can see whether
Dialed is useful. Running it yourself or on a fork counts nothing.

## License

MIT © Pablo Bermudez-Canete. Fonts: SIL Open Font License (see `public/fonts/licenses`). Icons: Lucide (ISC).
Garmin, Forerunner, fēnix, epix, Venu, vívoactive, MARQ, Connect IQ and Face It are trademarks of Garmin Ltd.; Dialed is
not affiliated with Garmin.

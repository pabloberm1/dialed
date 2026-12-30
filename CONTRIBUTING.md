# Contributing to Dialed

Thanks for helping. Dialed is small on purpose: a static editor, one Monkey C engine, and JSON templates.

```bash
git clone https://github.com/pabloberm1/dialed && cd dialed
npm install
npm run dev          # http://localhost:5199
npm test             # unit tests (schema, codegen, formatting, share links)
npm run typecheck
```

To compile faces you need Java and Garmin's [Connect IQ SDK](https://developer.garmin.com/connect-iq/sdk/) with the devices
you test downloaded, and a developer key (`DIALED_KEY=/path/to/key.der`, or let an exported `build.sh` make one in
`~/.dialed/`). Then:

```bash
npm run verify:faces                              # every template, Forerunner 265 + 255
npm run verify:faces -- --devices fr265,fenix7 --sim   # macOS: screenshots from the simulator next to the preview
```

## Add a template

1. Design it in Dialed. Put your name in **Author** (face settings: click an empty spot on the stage).
2. **Share > Submit to gallery** opens GitHub with `templates/<name>.json` filled in. Commit, then open the pull request.
   Or save the design file and add it yourself.
3. A good template:
   - shows the time in always-on mode and stays under 10% lit (the editor shows the number);
   - uses MIP-safe colors where it can, so it looks right on a fēnix or Forerunner 255;
   - only contains images you made or that are free to share (everything here is MIT licensed);
   - doesn't copy someone else's face or a brand's artwork.
4. `npm test` checks that every template loads without fixes.

## Add an element type

Both renderers have to agree, so an element touches these places:

1. `src/core/schema.ts`: the type, its defaults in `DEFAULTS`, a label in `TYPE_LABELS`.
2. `src/core/render.ts`: draw it (and set its `bounds` for selection).
3. `src/core/codegen.ts`: a type code in `TYPE_CODES` and its params in `plan()`.
4. `engine/source/DialedView.mc`: draw it in `drawElement()` with the same math.
5. `docs/architecture.md`: document the param layout.
6. The editor: a tile in `src/app/LeftPanel.tsx` and controls in `src/app/Inspector.tsx`.
7. Run `npm run gen:schema`, `npm test`, and `npm run verify:faces -- --sim` with a template that uses it, and compare
   the `-sim.png` and `-preview.png` screenshots.

## Add a data field

`src/core/fields.ts` (with a new stable `code`), `DialedData.read()` in the engine, and if it needs new formatting,
`format.ts` and `DialedFormat.mc` together, with a case in `tests/format.test.ts`. Only add data the Connect IQ API really
exposes to watch faces; check `doc/Toybox/Complications.html` in the SDK.

## Add a device

1. Download it in the SDK Manager and read `Devices/<id>/compiler.json` (resolution, `displayType`, `launcherIcon`).
2. Add it to `src/core/devices.ts`.
3. `npm run verify:faces -- --devices <id> --sim` and look at the screenshots.

Rectangular watches (Venu Sq, Instinct's subscreen) aren't supported yet: the engine assumes a round screen.

## Change the engine

The engine is shared by every face ever exported, so keep it boring: guard every API with `has` checks, never allocate in
`onPartialUpdate`, and keep the math identical to `render.ts`. Run `verify:faces` for MIP and AMOLED devices before you
open the pull request, and check always-on in the simulator (Settings > Display Mode > Always-On, then File > View Screen
Heat Map > Start for the 24-hour burn-in check).

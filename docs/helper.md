# Dialed Helper

Dialed Helper is a small app for Mac (and, in preview, Windows) that makes installing a face one click:
plug in the watch, click **Install on my watch** in Dialed's Export dialog, done.

The browser can't do it alone: Garmin's compiler is Java plus the Connect IQ SDK, and Garmin's license doesn't let
anyone redistribute the SDK. So the helper runs on your computer, gets Garmin's tools from Garmin under your own
acceptance of Garmin's license, compiles the face, and copies it to the watch over USB. Dialed talks to it over
`http://127.0.0.1`.

```
Dialed (browser) ── fetch, http://127.0.0.1:47265 ──► Dialed Helper ── java -cp monkeybrains.jar ──► .prg
   Export › Install on my watch                          │                                        │
   (Safari: opens the helper's page, hands over          │ toolchain: Java, SDK, key, device files │
    the zip with postMessage)                            └──────────────── MTP over USB ◄──────────┘
                                                                         GARMIN/APPS on the watch
```

## Using it

**First time (about 5 minutes):**

1. In Dialed, Export › **Get Dialed Helper**. Open the zip and drag **Dialed Helper** into Applications.
2. Open it. It isn't signed by Apple yet, so the first time macOS says it can't verify it: click **Done**, then
   System Settings › Privacy & Security › scroll down › **Open Anyway**. It lives in the menu bar.
3. Its page opens in your browser. Tick Garmin's license and click **Set up**. It downloads Java (Eclipse Temurin)
   and Garmin's Connect IQ SDK, and makes your developer key, by itself.
4. **One step with your Garmin account.** Garmin hands out watch files ("device files") only to signed-in developers,
   so the helper opens Garmin's own SDK Manager (downloading it if needed): sign in, click Next through its welcome,
   open **Devices**, download your watch. The helper notices the files by itself.
5. Back in Dialed, **Connect**: the helper asks (a Mac dialog) whether this site may install faces; check the code
   matches and click **Allow**.

Already have Garmin's SDK Manager with an SDK and your watch? The helper finds them in
`~/Library/Application Support/Garmin/ConnectIQ` (`%APPDATA%\Garmin\ConnectIQ` on Windows), makes a key, and there's
nothing to set up.

**Every time after:** plug in the watch, Dialed shows "FR 265 connected", click **Install on my watch**:
Building… Copying… then "On the watch: hold UP › Watch Face › pick *name*". About 5–20 seconds.

The zip + `build.sh` path stays in the Export dialog under "Prefer doing it yourself?".

## What Garmin allows without a sign-in (checked Dec 2026)

| What | Where | Sign-in? |
|---|---|---|
| Connect IQ SDK (compiler) | `https://developer.garmin.com/downloads/connect-iq/sdks/sdks.json` lists the zips/dmg | No (accepting Garmin's license on the SDK page) |
| SDK Manager app | `…/connect-iq/sdk-manager/sdk-manager.json` | No |
| Device files (`Devices/<watch>/compiler.json`…) | `api.gcs.garmin.com/ciq-product-onboarding/devices` | **Yes**: answers 401 without a Garmin token |

So the helper downloads the SDK itself (after the person ticks Garmin's license in the helper, recorded in its folder)
and sends people to Garmin's own SDK Manager only for device files. It never asks for or sees a Garmin password,
and Dialed never hosts or relays any Garmin file.

## Errors, each with one fix

| Code | What the person sees | Fix offered |
|---|---|---|
| `watch_not_found` | No watch found | Plug in with the Garmin cable, straight into the computer (charge-only cables and some hubs hide it) |
| `watch_busy` | Garmin Express is using your watch | Quit it (names the app it found running: Garmin Express, Android File Transfer, OpenMTP) |
| `watch_locked` | Your watch isn't letting the computer in yet | Wake it, unlock with its PIN |
| `model_mismatch` | Your Forerunner 255 is plugged in | **Install for the FR 255** (Dialed re-exports for it) |
| `watch_unsupported` | Dialed doesn't support the Venu Sq 2 yet | Ask on GitHub |
| `no_space` | Your watch is out of space | Remove music/apps; says how many KB the face needs |
| `device_files` | One step with your Garmin account | **Open Garmin's SDK Manager** |
| `license` | Garmin's license | **Accept and set up** |
| `build_failed` | Garmin's compiler couldn't build this face | Try again / open an issue; compiler output under Details |
| `bad_project` | That isn't a Dialed project the helper can build | Export again |

## API

All on `127.0.0.1`, first free port of 47265–47272 (Dialed probes them all at once, 0.9 s timeout).

| | | Who |
|---|---|---|
| `GET /api/status` | `{helper:"dialed-helper", version, port, paired}`; paired callers also get `setup` (Java, SDK, key, device files, SDK Manager) and `watch` (model, free space, problem) | anyone allowed; details paired |
| `POST /api/pair` → `{id, code}` | asks the person to allow this origin (native dialog + the helper page) | allowed origin |
| `GET /api/pair/{id}` → `{state, token}` | token handed over once, to the origin that asked | that origin |
| `POST /api/pair/{id}/approve\|deny` | | helper page only |
| `POST /api/setup {device?, acceptLicense?}` → `{job}` | Java, SDK, key; stops at `license` or `device_files` | paired |
| `POST /api/sdkmanager/open` | downloads Garmin's SDK Manager if needed, opens it | paired |
| `POST /api/install?device=fr265[&copy=0]` body: the exported zip (`application/zip`) → `{job}` | check → build → copy; `copy=0` builds only | paired |
| `GET /api/jobs/{id}` | steps (`pending/running/done/skipped/failed/needs_user`, progress), `problem {code,title,fix,action,data,log}`, `result` | paired |
| `GET /api/watch`, `POST /api/watch/refresh` | | paired |
| `POST /api/autostart`, `/api/sites/forget`, `/api/open` | | helper page only |

Paired calls send `Authorization: Bearer <token>`; Dialed keeps it in localStorage per port.

### Safari

Safari blocks `fetch` from an https page to `http://127.0.0.1` as mixed content (verified with WebKit on macOS 27:
`TypeError: Load failed`, the request never reaches the server). Chrome and Firefox treat loopback as secure and allow
it (Chrome's Local Network Access may ask once; the helper answers its preflight with
`Access-Control-Allow-Private-Network: true`). So in Safari, **Install on my watch** opens the helper's own page
(`http://127.0.0.1:47265/handoff`) in a small window; Dialed sends the zip there with `postMessage`, and the person
clicks **Install on my watch** in the helper's page, which shows progress and reports it back to the Dialed tab.

## Threat model

The helper is a local server that compiles code and writes to a USB device, so it assumes **any web page the person
visits may try to talk to it**, and that other programs on the computer are already as trusted as the person.

- **Only 127.0.0.1.** It binds the loopback interface only.
- **DNS rebinding:** requests whose `Host` isn't `127.0.0.1:<port>` or `localhost:<port>` are refused (421), so a
  site that resolves its own name to 127.0.0.1 gets nothing.
- **Origins:** only `https://pabloberm1.github.io` and `http(s)://localhost|127.0.0.1:<any port>` (people running
  Dialed themselves) get CORS headers or any answer; everything else gets 403 (`--allow-origin` adds forks).
  `POST`s without an `Origin` (forms, some cross-site requests) are refused. CORS is never `*`.
- **Pairing, per origin, approved by the person:** an allowed origin that hasn't paired sees only
  `{helper, version, paired:false}`. Pairing shows a native dialog (and the helper's page) naming the site and a
  4-digit code that Dialed also shows; only the person can approve (`/approve` accepts only the helper's own origin).
  Approval issues a random 256-bit token, bound to that origin, stored only as a SHA-256 hash. Sites can be removed
  on the helper's page. Origin plus token means another allowed origin (any `localhost` port) can't use a pairing it
  didn't get.
- **The helper's page** sends `X-Frame-Options: DENY` and a CSP with `frame-ancestors 'none'`, so it can't be
  clickjacked; its only cross-origin input is the Safari handoff, which accepts a zip only from allowed origins and
  installs only after a click in the helper's page.
- **Nothing from the request runs.** The zip is held to the exact shape Dialed exports: one root folder; only
  `manifest.xml`, `monkey.jungle`, `source/*.mc`, `resources*/<kind>/<name>.(xml|png|fnt)` and the scripts/docs Dialed
  adds (`build.sh`, `build.ps1`, `INSTALL.md`, `design.dialed.json`, `.gitignore`, which are never unpacked or run). No
  `..`, absolute paths, backslashes, links or duplicates; 32 MB zipped, 64 MB unpacked, 16 MB per file, 2,000 files
  (a zip bomb stops at the limit). `monkey.jungle` may contain only the lines Dialed writes (a jungle can point the
  compiler at any folder); XML may not contain DTDs, entities or XInclude; resource references must be plain
  `name.png`/`name.fnt`. The manifest must be a watch face with a valid id and product ids. The only program started
  is `java -cp <sdk>/bin/monkeybrains.jar com.garmin.monkeybrains.Monkeybrains -d <id> -f monkey.jungle -o … -y <key>
  -r` with fixed arguments, in a fresh temp folder that's deleted after. Monkey C compiles; it doesn't run on the
  computer.
- **Downloads** come only from Garmin (`developer.garmin.com`) and Adoptium (`api.adoptium.net`, SHA-256 checked)
  over HTTPS; archives are unpacked with the same path checks.
- **The watch:** it writes one file, `GARMIN/APPS/<App>-<watch>.prg`, replacing only a file of that exact name (an
  older version of the same face). It never changes the active face.
- **The developer key** stays in the helper's folder (`0600`), never leaves the computer, and is never replaced.

Not covered: malware already running as the person (it can do all of this anyway), and a compromised
`pabloberm1.github.io` (it could install a face, after pairing, but nothing more: no file reads, no code execution).

## Files

| | Mac | Windows |
|---|---|---|
| Helper folder | `~/Library/Application Support/Dialed Helper/` | `%LOCALAPPDATA%\Dialed Helper\` |
| In it | `java/` (Temurin 21), `sdk/` (Garmin SDK), `SdkManager.app`, `developer_key.der`, `pairings.json`, `garmin-license-accepted`, `helper.log` | same |
| Garmin's device files | `~/Library/Application Support/Garmin/ConnectIQ/Devices` (shared with the SDK Manager) | `%APPDATA%\Garmin\ConnectIQ\Devices` |
| Open at login (off by default) | `~/Library/LaunchAgents/io.github.pabloberm1.dialed-helper.plist` | `HKCU\…\Run\DialedHelper` |

Uninstall: quit it from the menu bar, delete the app and the helper folder.

## USB

- **Mac/Linux:** MTP is implemented in Go (`internal/mtp`: sessions, storage info, list, delete, send) over libusb
  (`internal/usbmtp`, gousb). The Mac app bundles libusb 1.0.27 (LGPL-2.1, dynamically linked, in
  `Contents/Frameworks`, built from source by `scripts/build-mac.sh`), so nothing needs installing. A watch is
  recognized from its USB product id (Garmin's MTP ids are `0x4000` + the part number: the FR 265, `006-B4257-00`, is
  `0x50A1`), else from the model name it reports over MTP. Listing reads descriptors only, so it never fights Garmin
  Express; when another app holds the interface, the claim fails and the helper names the app.
- **Older watches that mount as a drive** (`/Volumes/GARMIN`, a drive letter): a plain file copy.
- **Windows:** the system's MTP driver owns the watch, so the helper copies through the Windows Shell (This PC ›
  watch › Internal Storage › GARMIN › APPS) with PowerShell (`internal/winmtp`). No driver changes.

## Building

```bash
cd helper
go test ./...                          # unit tests: origins, pairing, zip checks, build with a fake SDK, MTP with a fake watch
go run . --no-tray                     # run it (needs `brew install libusb pkgconf` to build on a Mac)
go run . --no-tray --fake-watch "Forerunner 265"         # a pretend watch, to try the whole flow
go run . --no-tray --fake-watch "Forerunner 265:busy"    # …or a problem: busy, locked, full
go run . --no-tray --no-detect --data-dir /tmp/fresh     # first-run setup, ignoring Java/SDKs already installed
scripts/build-mac.sh 0.1.0             # dist/Dialed Helper.app + Dialed-Helper-mac.zip (universal)
scripts/build-windows.sh 0.1.0         # dist/Dialed-Helper-windows.zip (x64 + ARM)
```

Releases: publishing a GitHub Release runs `.github/workflows/helper-release.yml`, which builds both and attaches
`Dialed-Helper-mac.zip` and `Dialed-Helper-windows.zip`; Dialed links to `releases/latest/download/…`, so the newest
release must carry them.

**Signing (needs an Apple Developer account):** set `DEVELOPER_ID` (and `NOTARY_PROFILE`) for `build-mac.sh`, or the
`MACOS_CERT_P12`, `MACOS_CERT_PASSWORD`, `MACOS_DEVELOPER_ID`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_PASSWORD`
secrets for the workflow. It signs with the hardened runtime and notarizes; then the Open Anyway step goes
away (update the text in `src/app/helper/HelperInstall.tsx` and above). Unsigned builds are ad-hoc signed, which Apple
silicon needs to run them at all.

## Status

| | |
|---|---|
| Mac (Apple silicon) | Built, run and tested end to end with a pretend watch; real Garmin compile verified |
| Mac (Intel) | Built into the universal app; not run (no Intel Mac/Rosetta at hand) |
| Real watch copy over MTP | Implemented and tested against a simulated MTP device; **not yet run against a real watch** |
| Windows | Builds; **untested** on a Windows PC |
| Menu-bar icon | In the app; to be checked on a less crowded menu bar |

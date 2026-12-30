# Install "__NAME__" on your watch

This folder is a complete Connect IQ project made with [Dialed](https://github.com/pabloberm1/dialed).
It's yours: read it, change it, keep it in git. Built for: __PRODUCTS__.

**Easiest:** [Dialed Helper](https://github.com/pabloberm1/dialed/blob/main/docs/helper.md) installs faces from
Dialed in one click (Export › Install on my watch). The steps below are the do-it-yourself way.

## 1. One-time setup (about 10 minutes)

Garmin's compiler is free but Garmin's license doesn't allow anyone to bundle it, so you install it once:

1. **Java.** Mac: `brew install openjdk` (or [Temurin](https://adoptium.net)). Windows/Linux: [Temurin](https://adoptium.net).
2. **Connect IQ SDK Manager**: download it from <https://developer.garmin.com/connect-iq/sdk/>, open it, sign in
   with your Garmin account, and download the latest SDK.
3. In the SDK Manager's **Devices** tab, download your watch.

A developer key (it signs the face) is made for you on the first build, in `~/.dialed/developer_key.der`.
Keep it: future versions of the same face must be signed with the same key.

## 2. Build

Mac / Linux, in this folder:

```bash
./build.sh                # every watch listed above
./build.sh fr265          # just one
```

Windows (PowerShell):

```powershell
.\build.ps1 fr265
```

If Windows says running scripts is disabled on this system, run it this way instead (it changes nothing system-wide):

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1 fr265
```

The face lands in `bin/__APP__-<device>.prg`.

## 3. Put it on the watch

### Mac, the one-command way

```bash
brew install libmtp       # once
./build.sh --install      # builds for the plugged-in watch and copies it over
```

Quit Garmin Express first if it's open: only one app can talk to the watch at a time.

### Mac, by hand with OpenMTP

Newer Garmins (Forerunner 265/965, fēnix 7, epix…) don't show up in Finder: they use MTP, like Android phones.

1. Install [OpenMTP](https://openmtp.ganeshrvel.com) (free). Quit Garmin Express.
2. Plug the watch in with its data cable. In OpenMTP, the watch is on the right.
3. Open `GARMIN` > `APPS`, and drag `bin/__APP__-<device>.prg` into it.
4. Unplug the watch.

### Windows

1. Plug the watch in. Open File Explorer > This PC > your watch > Internal Storage > `GARMIN` > `APPS`.
2. Copy `bin\__APP__-<device>.prg` into it. Unplug.

### Linux

`./build.sh --install` copies it if the watch is mounted (GNOME/KDE do this) or if `mtp-tools` is installed.

## 4. Pick the face

On the watch, hold **UP** (or touch and hold the face) > **Watch Face**, scroll to "__NAME__" and select it.

Notes:

- Faces copied over USB ("sideloaded") don't show settings in Garmin Connect: the design is baked in.
  To change it, edit it in Dialed, export again and copy the new `.prg` over the old one.
- To remove it, delete the `.prg` from `GARMIN/APPS`, or remove it from the watch's face list.
- Something not right? Open an issue: <https://github.com/pabloberm1/dialed/issues>

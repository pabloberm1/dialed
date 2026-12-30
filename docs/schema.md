# Design format

A Dialed design is JSON. It's what links encode, what `.dialed.json` files hold, what `templates/*.json` are, and what an
AI assistant writes ([ai.md](ai.md)). The JSON Schema is [public/schema.json](../public/schema.json); the source of truth
is [src/core/schema.ts](../src/core/schema.ts).

```json
{
  "v": 1,
  "id": "5d8c7c0e-…",
  "name": "Tempo",
  "author": "You",
  "bg": { "color": "#000000", "image": "data:image/png;base64,…", "imageDim": 0.25 },
  "settings": { "hour12": "system", "units": "system", "aodShift": true, "aodGrid": false, "lowPowerSeconds": false },
  "elements": [ … ]
}
```

- **Coordinates**: 1000 × 1000 design units, (500, 500) is the center, on every watch.
- **Angles**: degrees clockwise from 12 o'clock. A ring from -150 to 150 is open at the bottom.
- **Colors**: `#rrggbb`. MIP watches show 64 colors (each channel 00, 55, aa, ff); others snap to the nearest.
- **Order**: elements draw first to last; the last is on top.
- **id**: the app id in `manifest.xml`. Keep it to update a face already on a watch instead of installing a second copy.

Every element has `type`, `x`, `y`, `color`, `aod` (`show` | `dim` | `hide`), and optionally `id`, `name`, `hidden`,
`locked`, `rules`, `ruleField`.

| type | properties |
|---|---|
| `time` | font, size, align, case, tracking, `part` (`hm` `h` `m` `s` `ampm`), `sep`, `lead` |
| `date` | font, size, align, case, tracking, `format` (tokens `d dd ddd dddd m mm mmm mmmm yy yyyy`) |
| `text` | font, size, align, case, tracking, `text` |
| `data` | font, size, align, case, tracking, `field`, `fmt` (`plain` `short` `commas`), `unit`, `prefix`, `suffix` |
| `icon` | `icon` (an icon id or `weather`), `size`, `weight`, `solid` |
| `circle` | `r`, `stroke` (0 = filled) |
| `arc` | `r`, `start`, `end`, `width`, `cap` |
| `rect` | `w`, `h`, `radius`, `stroke` (x, y is the center) |
| `line` | `x2`, `y2`, `width`, `cap` |
| `gaugeArc` | `field`, `goal`, `track`, `segments`, `r`, `start`, `end`, `width`, `cap`, `gap` (degrees) |
| `gaugeBar` | `field`, `goal`, `track`, `segments`, `w`, `h`, `radius`, `gap`, `vertical` |
| `gaugeDots` | `field`, `goal`, `track`, `segments` (how many dots), `dot`, `spacing`, `shape` (`dot` `star` `square`) |
| `ticks` | `r`, `count`, `length`, `width`, `major`, `majorLength`, `majorWidth`, `majorColor` |
| `hands` | `style` (`stick` `baton` `needle`), `hourLength`, `hourWidth`, `minuteLength`, `minuteWidth`, `minuteColor`, `seconds`, `secondLength`, `secondWidth`, `secondColor`, `center`, `centerColor` (`color` is the hour hand) |
| `image` | `w`, `h`, `src` (a `data:` URL) |

**Goals** are in canonical units: steps, meters, minutes, %. Leave `goal` out to use the watch's own goal (steps, floors,
intensity minutes) or the field's natural maximum (100 for battery).

**Color rules** make data react:

```json
"rules": [
  { "when": "below", "value": 20, "color": "#ff0000" },
  { "when": "goal", "color": "#ffd23f" }
]
```

The first match wins. Values are in display units (%, bpm, km or mi, hours). `goal` matches once the value reaches the goal.
Elements that don't show data themselves (text, shapes) can name the data they react to with `ruleField`.

## Fields

| id | what | units | notes |
|---|---|---|---|
| heartRate | Heart rate | bpm | |
| restingHR | Resting heart rate | bpm | |
| bodyBattery | Body Battery | 0–100 | |
| stress | Stress | 0–100 | |
| pulseOx | Pulse Ox | % | |
| respiration | Respiration | brpm | |
| steps | Steps | | goal from the watch |
| calories | Calories | kcal | |
| floors | Floors climbed | | goal from the watch |
| activeMinutes | Intensity minutes, this week | min | goal from the watch |
| distance | Distance today | km / mi | |
| weeklyRun | Weekly run distance | km / mi | |
| weeklyBike | Weekly bike distance | km / mi | |
| vo2max | VO2 max (running) | | |
| recoveryTime | Recovery time | h | |
| trainingStatus | Training status | text | |
| race5k, race10k, raceHalf, raceMarathon | Race predictor | h:mm:ss | |
| temperature | Temperature | ° | from the phone's weather |
| weather | Weather condition | | 9 groups; icon `weather` follows it |
| highLow | Today's high / low | ° | |
| sunrise, sunset, nextSun | Sun times | time | |
| battery | Battery | % | |
| batteryDays | Battery days left | d | |
| notifications | Notifications | | |
| nextEvent | Next calendar event | text | |
| altitude | Altitude | m / ft | |
| pressure | Barometer | hPa | |
| solar | Solar intensity | % | solar models only |

All of these are available on every watch Dialed supports (Connect IQ 5.2); a value the watch doesn't have shows `--`.

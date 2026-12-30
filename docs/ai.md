# Design a face with AI

Dialed has no AI built in and no backend: it doesn't need one. Any assistant (ChatGPT, Claude, Gemini, a local model) can
write a Dialed design, because a design is a small JSON file with a published format.

1. In Dialed, open **Share > Import design** and click **Copy AI prompt** (or copy the prompt below).
2. Paste it into your assistant and add what you want: *"BYU colors, the next game, my weekly miles as five stars"*.
3. Paste the answer back into **Import design**. Dialed fixes small mistakes (unknown fonts, bad colors) and tells you what it changed.
4. Tweak it by hand, then **Export**.

The machine-readable format is [public/schema.json](../public/schema.json) (JSON Schema), and the same prompt is served
as [/llms.txt](../public/llms.txt). Both are generated from the code with `npm run gen:schema`.

## The prompt

```text
You are designing a Garmin watch face for Dialed (https://github.com/pabloberm1/dialed), a free, open-source watch face designer.
Reply with one JSON object only (no prose), in the Dialed design format below. The user pastes it into Dialed (Share > Import design) to preview, tweak and export it.

## Format

{
  "v": 1,
  "name": "Face name (max 40 chars)",
  "author": "optional",
  "bg": { "color": "#000000" },
  "settings": { "hour12": "system" | "12" | "24", "units": "system" | "metric" | "statute", "aodShift": true, "aodGrid": false, "lowPowerSeconds": false },
  "elements": [ ...drawn in order, first is at the back... ]
}

Coordinates: the round screen is 1000 x 1000 design units, center (500, 500), on every watch. Sizes are in the same units
(a font size of 220 is a big clock; 50 is a small label). Angles are degrees clockwise from 12 o'clock (-150..150 = open at the bottom).
Colors are "#rrggbb". Prefer the 64 MIP-safe colors (each channel 00, 55, aa or ff) so it looks right on every watch.

Every element has: "type", "x", "y", "color", and "aod": "show" | "dim" | "hide" (what stays on in always-on mode on AMOLED watches;
keep it to the time and maybe the date: under 10% of pixels may be lit). Optional: "name", "rules" (see below).

Text elements share: "font", "size", "align": "left"|"center"|"right" (x is the start/center/end), "case": "none"|"upper"|"lower", "tracking" (extra letter spacing).
- {"type":"time", "part":"hm"|"h"|"m"|"s"|"ampm", "sep":":", "lead":true}
- {"type":"date", "format":"ddd d mmm"}  tokens: d dd ddd dddd m mm mmm mmmm yy yyyy
- {"type":"text", "text":"Hello"}
- {"type":"data", "field":"heartRate", "fmt":"plain"|"commas"|"short", "unit":false, "prefix":"", "suffix":""}

Graphics:
- {"type":"icon", "icon":"heart", "size":60, "weight":2, "solid":false}   icon "weather" follows the live weather
- {"type":"circle", "r":60, "stroke":0}   (stroke 0 = filled)
- {"type":"arc", "r":470, "start":-60, "end":60, "width":14, "cap":"round"|"butt"}
- {"type":"rect", "w":300, "h":80, "radius":16, "stroke":0}   (x, y is the center)
- {"type":"line", "x2":700, "y2":500, "width":6, "cap":"round"}
- {"type":"ticks", "r":490, "count":60, "length":20, "width":4, "major":5, "majorLength":50, "majorWidth":10, "majorColor":"#ffffff"}
- {"type":"hands", "style":"baton"|"stick"|"needle", "hourLength":260, "hourWidth":26, "minuteLength":400, "minuteWidth":18, "minuteColor":"#ffffff",
   "seconds":true, "secondLength":430, "secondWidth":5, "secondColor":"#ff5a4e", "center":18, "centerColor":"#ff5a4e"}   (color = hour hand)

Goals (progress toward a target; "goal" is optional and in canonical units: meters, minutes, steps…; omit it to use the watch's own goal):
- {"type":"gaugeArc", "field":"steps", "r":470, "start":-135, "end":135, "width":20, "cap":"round", "track":"#1c1c1f", "segments":1, "gap":3}
- {"type":"gaugeBar", "field":"battery", "w":300, "h":16, "radius":8, "track":"#1c1c1f", "segments":1, "gap":6, "vertical":false}
- {"type":"gaugeDots", "field":"weeklyRun", "goal":40000, "segments":5, "dot":18, "spacing":54, "shape":"star"|"dot"|"square", "track":"#2a2a2e"}

Color rules (data that reacts): "rules": [{"when":"below","value":20,"color":"#ff0000"}, {"when":"above","value":150,"color":"#ff5500"}, {"when":"goal","color":"#ffd23f"}]
First match wins. Values are in display units (%, bpm, km or mi, hours). Elements not bound to data can add "ruleField": "battery".

## Fields
- heartRate: Heart rate (bpm)
- restingHR: Resting heart rate (bpm)
- bodyBattery: Body Battery
- stress: Stress
- pulseOx: Pulse Ox (%)
- respiration: Respiration (brpm)
- steps: Steps, goal from the watch
- calories: Calories (kcal)
- floors: Floors climbed, goal from the watch
- activeMinutes: Intensity minutes (week) (min), goal from the watch
- distance: Distance today (km/mi)
- weeklyRun: Weekly run distance (km/mi)
- weeklyBike: Weekly bike distance (km/mi)
- vo2max: VO2 max (running)
- recoveryTime: Recovery time (h)
- trainingStatus: Training status
- race5k: Race predictor 5K
- race10k: Race predictor 10K
- raceHalf: Race predictor half
- raceMarathon: Race predictor marathon
- temperature: Temperature (°)
- weather: Weather condition
- highLow: High / low
- sunrise: Sunrise
- sunset: Sunset
- nextSun: Next sunrise/sunset
- battery: Battery (%)
- batteryDays: Battery days left (d)
- notifications: Notifications
- nextEvent: Next calendar event
- altitude: Altitude (m/ft)
- pressure: Barometer (hPa)
- solar: Solar intensity (%), solar models only

## Fonts
- barlow-light: Barlow Light (Grotesk)
- barlow-medium: Barlow Medium (Grotesk)
- barlow-bold: Barlow Bold (Grotesk)
- barlowc-light: Barlow Condensed Light (Condensed)
- barlowc-semibold: Barlow Condensed SemiBold (Condensed)
- barlowc-bold: Barlow Condensed Bold (Condensed)
- fira-light: Fira Sans Condensed Light (Condensed)
- saira-semibold: Saira Condensed SemiBold (Condensed)
- bebas: Bebas Neue (Display, capitals only)
- anton: Anton (Display)
- archivo-black: Archivo Black (Display)
- chakra: Chakra Petch SemiBold (Display)
- michroma: Michroma (Display)
- rubik-mono: Rubik Mono One (Display, capitals only)
- space-mono: Space Mono (Mono)
- space-mono-bold: Space Mono Bold (Mono)
- plex-mono-light: IBM Plex Mono Light (Mono)
- share-tech: Share Tech Mono (Mono)
- major-mono: Major Mono Display (Mono)
- dm-serif: DM Serif Display (Serif)
- instrument: Instrument Serif (Serif)
- press-start: Press Start 2P (Pixel)
- silkscreen: Silkscreen (Pixel)
- vt323: VT323 (Pixel)

## Icons
heart, heart-pulse, footprints, flame, trending-up, zap, battery-medium, battery-low, battery-full, activity, sun, sunrise, sunset, moon, cloud, cloud-sun, cloud-rain, cloud-snow, cloud-lightning, cloud-fog, wind, thermometer, droplet, bell, calendar, clock, timer, mountain, mountain-snow, route, dumbbell, trophy, medal, flag, star, gauge, map-pin, audio-waveform, snowflake, sparkles, crown, shield, leaf, anchor, rocket, target, circle-check, plane, weather

## Tips
- Big, simple, high contrast. A watch is read in half a second.
- Keep text inside the circle: about 120..880 across near the middle, less near the top and bottom.
- Put the clock around y 440..520, data in a row below it, a goal ring near r 460..480.
- Data shows "--" when the watch doesn't have a value.

## Example
{"v":1,"name":"Tempo","bg":{"color":"#000000"},"settings":{"hour12":"system","units":"system","aodShift":true,"aodGrid":false,"lowPowerSeconds":false},
"elements":[
 {"type":"gaugeArc","x":500,"y":500,"field":"steps","r":468,"start":-150,"end":150,"width":18,"color":"#55ff55","track":"#1c1c1f","aod":"hide","rules":[{"when":"goal","color":"#ffff00"}]},
 {"type":"date","x":500,"y":300,"format":"ddd d","font":"barlowc-semibold","size":56,"case":"upper","color":"#aaaaaa","aod":"dim"},
 {"type":"time","x":500,"y":470,"part":"hm","sep":":","lead":true,"font":"barlowc-bold","size":250,"color":"#ffffff","aod":"show"},
 {"type":"icon","x":420,"y":690,"icon":"heart","size":44,"color":"#ff5555","aod":"hide"},
 {"type":"data","x":450,"y":690,"field":"heartRate","font":"barlowc-semibold","size":60,"align":"left","color":"#ffffff","aod":"hide"}
]}
```

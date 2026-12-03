# LOTUS mobile

The mobile design for every LOTUS role: patient, guardian, public pack check, manufacturer, distributor, pharmacy, prescriber, safety authority, operator and auditor, on phones and tablets.

## Layout

| Path                     | Contents                                                                    |
| ------------------------ | --------------------------------------------------------------------------- |
| `design/build.py`        | Shared design kit: themes, components, haptics and icons. Builds the frames |
| `design/src/`            | One source file per app or flow                                             |
| `design/project/`        | Built frames, one `.dc.html` per screen set, plus `canvas.json`             |
| `design/preview/`        | Local renderer and screenshot script                                        |
| `design/preview/shots/`  | Rendered screenshots                                                        |

## Build and preview

```bash
cd mobile/design
python3 build.py Main Onboarding Patient Verify Guardian Manufacturer Distributor \
  Pharmacy Prescriber Regulator Consortium RegulatorTablet System

cd ../..
node mobile/design/preview/shoot.mjs mobile/design/preview/shots-2.json
```

`shoot.mjs` takes a list of screens with their starting state and writes PNGs and a contact sheet to `design/preview/shots/`. It needs Chromium (`CHROMIUM_PATH`, default `/usr/bin/chromium`).

## Design rules

- Themes: Light (default), Dark and High contrast. Brand teal `#0F766E` for every action; each role has a soft tint for its avatar and chips.
- Type: Inter, JetBrains Mono for lot numbers and codes, Noto Sans for Hindi, Kannada and Telugu.
- Touch targets 44 pt minimum, main buttons 52 pt. Text 4.5:1 contrast or better in every theme.
- Haptics: eight patterns (tap, selection, tick, success, warning, error, heavy, ledger commit), each with one meaning. Android plays them through the Vibration API. iOS needs the native haptic engine through an app shell, because Safari has no vibration API.
- Recalls and guardian share release need press-and-hold. Receiving stock is slide-to-accept.
- Layout by window width: bottom tabs under 600 px, navigation rail with list and detail from 600 to 1,024 px, the web console above that.

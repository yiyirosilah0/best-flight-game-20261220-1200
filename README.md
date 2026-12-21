# Lentera Senja — Karst Sea Courier

![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261220-1200/yiyirosilah0/best-flight-game-20261220-1200/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261220-1200/yiyirosilah0/best-flight-game-20261220-1200/reward.svg)

A sunset seaplane mail run over a limestone archipelago, built for the
[make.fun flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).

Thread eight glowing lantern rings above karst towers, fishing villages,
lighthouses and sailboats, then bring the festival cargo home to the island
runway before the light fades.

## Play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts
# http://localhost:8080
```

No build step, no network requests, no assets — the whole game is drawn and
sounded in code (canvas + WebAudio).

## Controls

- Arrow keys / A,D — bank, climb, descend
- W / S — throttle
- Shift or Space — boost (burns fuel)
- Hold the mouse — steer toward the pointer
- P pause · M mute · R restart · H help

## The flight

- Chase view over recognisable terrain: karst islands, villages with lit
  windows, lighthouses, boats, clouds and birds under a setting sun.
- The aircraft stays in frame with a lit canopy, lantern wingtips and a
  blurred propeller.
- HUD shows airspeed (kt), altitude (ft), heading, a compass tape, three
  round gauges, an artificial horizon, throttle/fuel/hull bars and a
  minimap of the whole route.
- Eight named target rings in order, wind gusts, stall warning, hull damage
  from peaks and sea, then a judged landing: aligned, slow and gentle on
  the strip with chasing edge lights, a windsock and a hangar.

## Layout

- `game/` — the playable static game (`index.html` + `game.js`)
- `screenshots/` — four real renders of the game's own code
- `main.ts` — hand-in program: copies the game out and writes the dossier
- `vendor/makefun-game.ts` — the kit library, copied unchanged
- `shots.json` — the screenshot scenes (`?shot=1` … `?shot=4`)

MIT licensed.

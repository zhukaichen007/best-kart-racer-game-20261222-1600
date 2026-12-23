# Lantern Loop Grand Prix

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/zhukaichen007/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/zhukaichen007/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Entered in the make.fun bounty [best-kart-racer-game-20261222-1600](https://make.fun/bounty/best-kart-racer-game-20261222-1600?ref=keen-badger-89-8798).

![Lantern Loop Grand Prix — lap 2, running third in the pack](screenshots/1-cover.jpg)

Eight karts, three laps of a lantern-lit night market, one cobbled shortcut
alley. Drift the corners to charge a mini-turbo, grab the glowing lantern
crates strung across the road, and cross the finish line first. Everything —
art, names, music and sound — is original and generated in code: no image or
audio files, no libraries, no network requests. It plays offline in desktop
Chrome straight from `game/index.html`.

## The race

- **The field** — you (Pip, teal, #7) start fifth on the grid against seven
  named rivals, each in their own colours with their own pace, lane habits
  and appetite for the shortcut.
- **The track** — a closed spline circuit around market stalls, houses, a
  lily pond and strings of coloured lanterns: a fast south straight, a
  climbing east side, a tight hairpin, S-curves across the top, and the
  western bulge. A narrow cobbled **alley** cuts that bulge — slower under
  the wheels, but shorter, with a boost pad and crates for the brave. The
  rivals know it too.
- **Driving** — a velocity-vector model, so the nose can point one way while
  the kart slides another. Hold **Shift** through a corner to drift; the
  charge bar fills through three tiers (blue, orange, violet) and releasing
  cashes it in as a mini-turbo. Chevron pads boost, kerbs rumble, and the
  grass beyond is slow. Wrong-way and off-road warnings keep you honest.
- **Items** — lantern crates respawn across the road. What is inside depends
  on where you are running: leaders get defence, the back of the pack gets
  comebacks.
  - ▲ **Ember Boost** — a burst of festival fire
  - ● **Bubble Shield** — blocks one hit
  - ◆ **Ink Slick** — dropped behind you; one exact spin for whoever finds it
  - ✦ **Firefly Seeker** — homes on the kart ahead (a sharp corner or a
    shield can shake it off)
  - ★ **Star Lantern** — fast, glowing, untouchable, and bumps send rivals
    spinning
- **Race furniture** — countdown start lights, lap counter with best lap,
  position, live standings with gaps, a minimap with every kart, speedometer,
  drift charge bar, final-lap call, confetti at the line and a results table
  with times and best laps. Rival pace (Cozy / Spicy / Blazing) and race
  length (2 / 3 / 5 laps) are chosen on the title screen.
- **Sound** — all synthesised live with WebAudio: a puttering two-stroke
  engine that follows your speed, drift hiss, item chimes, countdown beeps
  and a pentatonic market tune. **M** mutes.

## Controls

| Input | Action |
| --- | --- |
| W A S D / arrow keys | drive, steer, brake / reverse |
| Shift (hold through a corner) | drift — release for mini-turbo |
| Space / E / mouse click | use item |
| Mouse | title, pause and results buttons |
| P / Esc | pause |
| R | restart race |
| M | mute |
| Enter | start / race again |

## Layout

```
game/index.html        page shell; loads the classic scripts below
game/css/style.css     page styling around the canvas
game/js/track.js       circuit spline, surface queries, pads, crates, scenery
game/js/karts.js       roster, driving model, drifting, rival drivers, contact
game/js/items.js       item draw, crates, ink slicks, firefly seekers, particles
game/js/audio.js       synthesised engine, effects and market tune
game/js/render.js      painted market, karts, HUD, minimap, screens
game/js/main.js        race direction: states, standings, laps, camera, input
main.ts                hands game/ + screenshots/ + dossier.json to the output
serve.ts               tiny static server for local play (node serve.ts)
shots.json             the staged scenes the screenshots were taken from
screenshots/           1-cover (the pack), 2-grid, 3-items, 4-finish
vendor/makefun-game.ts the kit's dossier library, unchanged
```

The game is static files with no build step. Open `game/index.html` in a
browser, or run `node serve.ts` and visit http://localhost:8080.
`node main.ts` writes the entry to `/output` (or `MAKEFUN_OUTPUT_DIR`).

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 zhukaichen007.

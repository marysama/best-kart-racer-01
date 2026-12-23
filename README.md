# Lentera Dermaga GP

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

**Drift the lantern-lit dock, thread the night market, cross the line first.**
Eight karts race three laps around a harbour circuit that wraps a glowing
pasar malam — striped food stalls, string lights, moored sailboats and crate
stacks — grabbing item crates for rocket boosts, bubble shields and sambal
slicks, and charging drift boosts through the harbour hairpin.

A complete, original kart racer that runs in a desktop browser from static
files: no network, no build step, no image or audio assets. Every kart,
stall, lantern and particle is drawn with canvas, and every sound — engine,
pickups, drift screech, countdown, fanfare — is synthesised with WebAudio.

## How to play

Open `game/index.html` in desktop Chrome (or serve `game/` with
`node serve.ts` and visit the printed address). Press **Enter** to race.

- **Grid start:** you line up 3rd of 8 under the start lights. Three laps,
  live position and standings, a minimap, and a lap counter keep the race
  readable at a glance.
- **Drift:** hold **Space** while steering at speed to slide; the drift
  charge meter fills, and releasing past halfway fires a mini-boost.
- **Item crates:** glowing `?` crates spin a roulette — **Rocket Boost**
  (▲), **Bubble Shield** (●, blocks one slick or bump) or **Sambal Slick**
  (◆, dropped behind you to spin rivals). Racers further back draw stronger
  items, so nobody is ever out of the race.
- **Rivals:** seven named drivers with their own lines, drift habits and
  item timing, plus mild rubber-banding that keeps the pack honest but
  beatable. Finish first for the champion confetti and standings table.

## Controls

| Input | Action |
| --- | --- |
| ↑ / W | Gas |
| ← → / A D | Steer |
| Space / Shift | Drift (hold + steer, release for boost) |
| E / Enter / click | Use item |
| ↓ / S | Brake / reverse |
| M | Sound on/off |
| R | Restart race |

## Screenshots

Real renders of the game's own code, staged deterministically with
`?shot=1..4`: `1-midrace-boost.jpg` (cover: rocket boost on lap 2, shield
up, item in hand), `2-grid-start.jpg` (eight karts under the countdown
lights), `3-drift-hairpin.jpg` (final-lap drift, smoke and charge meter),
`4-champion.jpg` (first-place finish, confetti and standings).
`?test=1` runs the built-in self-test (grid, lap counting, item roulette,
boost/slick, three-lap finish).

## Tech & credits

Static HTML/CSS/ES modules under `game/` (`src/game.js` simulation +
rendering, `src/audio.js` synth SFX, `src/juice.js` trauma shake /
particles / confetti). `main.ts` (Node 22) hands in `game/`,
`screenshots/` and `dossier.json` via `vendor/makefun-game.ts`.
MIT licensed; all art, names and sounds are original to this entry.

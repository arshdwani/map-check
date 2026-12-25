# Map Check

**A 90-second booth game about split attention. Hands on the lane. Eyes on the map.**

**Play:** https://map-check-five.vercel.app · **Video:** https://youtu.be/9W-HqAG_9tA · **How it was built with WebStorm and AI agents:**
[AI_SHOWCASE.md](AI_SHOWCASE.md)

![Map Check: a gold drone ready for the last hit on the lane, a hunter inbound on the minimap](docs/gameplay.jpg)

Pros look at the minimap every few seconds while they farm. Most players don't, and they die to the player they
never saw coming. Map Check trains that habit in 90 seconds:

- **Hands:** enemy drones fight your allies in the lane. Click each one **the moment it glows gold** to land the
  last hit. Click too early and the drone is spoiled: no points, and your combo is gone.
- **Eyes:** Nab, the hunter, sneaks out of the clouds on the minimap, bottom right, and heads for you. **Click him (or
  press SPACE) before he reaches you.** The sooner you see him, the more it pays. Miss him and you're nabbed: −100, and
  he fills the lane, very pleased with himself. Look first: a call with no hunter there costs points and eyes rating.

The day turns to dusk and then to storm for the last 30 seconds: points count double, and ten of the 17 hunters come then.

You can't do both by staring at one of them. The game is to glance at the map, then back to the lane, over and over.

Built for the Cloud9 x JetBrains *Sky's The Limit 2026* hackathon (Category 3: event mini-game), with WebStorm.

## Judge it in 3 minutes

1. Open https://map-check-five.vercel.app. Watch the bot's live demo for a few seconds, then click to play one 90-second run.
2. Read your score card. White diamonds on the timeline show where a pro bot looked on **your exact run**. Enter
   initials, then scan the QR with your phone to take the card home.
3. Open `board.html` in a second window and play again: the board follows your run live. Then turn off Wi-Fi and
   reload: it still works.

![The score card: hunters seen, last hits, a timeline against the pro bot, coach lines and the take-home QR](docs/score-card.jpg)

## The score card

Every run ends on a card that tells you how you split your attention, not just your score:

- **EYES:** hunters seen out of all hunters, and how fast you saw them on average.
- **HANDS:** last hits out of all drones that came.
- **Timeline:** your 90 seconds as one strip: every last hit, every miss, every hunter and when you saw it.
- **Coach lines:** "You saw 14 of 17 hunters, 2.2 s after they appeared on average." "At 1:12 a hunter got
  you: he crossed the whole map in 1.9 s, unseen." "Last hits: 88% on a clear map, 68% while a hunter was out. That gap
  is the cost of looking."
- **The pro bot:** the game replays your exact run (same drones, same hunters) with a sharp bot and marks on your
  timeline where it saw each hunter: "On this exact run, the pro bot saw 16 of 17 hunters, 1.0 s after they
  appeared." It is good, not perfect: you can beat it.
- **A title:** Head Down → Lane Locked → Glancer → Map Reader → Shotcaller → **Cloud9 Eyes**.

Top 10 of the day enter initials (keyboard or the on-screen keys) and go on the board. Then a **QR code** on the card
opens a take-home copy on the player's phone (`card.html`): their numbers, the pro bot's, and a link to play again.
The numbers travel inside the link itself. No server, no accounts, nothing stored anywhere else.

## Beat the player before you

The next run is a duel against whoever just played. Same drones, same hunter moments, same travel times, but every
hunter comes from a different cloud, so watching the last player tells you nothing about where to look. Each time a
hunter is seen or lands, the map header shows how they did on him ("KAY 0.9 s"), their score at that second runs under
yours, and the card settles it: "You saw 9 hunters sooner than KAY, KAY saw 6 sooner." A player who left no initials is
known by their place today ("#14"), so the duel keeps going when the top 10 is full. Guessing on SPACE can't win one.

## Made for a booth

- **One loop, no staff:** attract mode (title card, then a bot playing a live annotated demo) → any key or tap →
  3-2-1 → 90 s run → score card → initials → back to attract. Idle at any step returns to attract by itself.
- **Second screen:** open `board.html` in another window on a second monitor. It shows *High score today*,
  *Sharpest eyes today* and a live panel for the current run, with a big **HUNTER INBOUND** banner so the
  queue can watch the player get tested. The two windows talk over `BroadcastChannel`: no server and no network.
- **Works without Wi-Fi:** after one load the game and board are cached by a service worker and run with the
  network unplugged. Scores live in the browser's `localStorage` on that machine; the day's boards reset at local
  midnight.
- **Operator tools:** `board.html?operator` adds *Export CSV* and a two-step *Clear today*.
- **Keyboard, mouse and touch.** M mutes (or the button bottom-left), F goes full screen, Esc returns to attract.
  On a phone, turn it sideways.
- **Fair and repeatable:** every run uses the same wave plan, shuffled by a seed, so no player gets an easy run.
- **Take-home QR:** on a public site the QR points at that site's `card.html`. A booth PC serving from `localhost`
  shows no QR unless you build with `VITE_PUBLIC_URL=https://your-public-site/`, because a phone can't open
  `localhost`.

## Run it

```bash
npm install
npm run dev        # http://localhost:5181  ·  board: http://localhost:5181/board.html
npm run build      # offline bundle in dist/ (game, board, service worker)
npm run preview    # serve dist/ on http://localhost:5182
```

For a booth, run `npm run build`, serve `dist/` from the booth PC (or any static host), open the game full screen
(F) on the player's monitor and `board.html` on the crowd's monitor, then unplug the network if you like.

## How it's built

TypeScript, Vite and Canvas 2D. No runtime dependencies: all art is drawn in code and all sound is synthesized
with Web Audio.

```
src/core/     game rules: seeded RNG, wave and hunter schedule, 60 Hz fixed-step simulation,
              stats + coach lines, and a bot with an attention model. No DOM, no clock, no Math.random.
src/render/   canvas renderer: Nab (nab.ts), the drones (units.ts), the sky from day to storm (world.ts), the run
              and its HUD (scene.ts), and the title, countdown and score-card screens (screens.ts).
src/booth/    local leaderboard, the BroadcastChannel link to the board, the share link, a QR encoder
              (no dependency), the soak recorder.
src/main.ts   the booth state machine and input.
board.html    the second-screen leaderboard.
card.html     the take-home card a phone opens from the QR.
```

- **Deterministic core.** The same seed and the same inputs replay the same run. A test enforces it, and another
  test fails the build if anything in `src/core` reaches for `Math.random`, a clock or the DOM.
- **Bots as playtesters.** The bot plays with a set glance interval and reaction time. `npm run balance` shows
  that a bot that never looks at the map still lands 76% of its last hits but ends near 0, because every hunter it
  misses costs 100 points. An average bot sees 13 to 14 of the 17 hunters and scores about 2,500; the sharp one
  sees 16 and scores about 4,350. Spam bots play too, and mashing the drones or SPACE loses (see `AI_SHOWCASE.md`).
- **Booth soak.** `npm run soak` plays 2,000 runs (50 hours of booth time) through the core in a few seconds and
  fails if memory grows. Open `/?soak&speed=8` and a bot plays run after run through the real app, the full booth
  loop included; `window.__soak` in the console has the frame times and heap. `npm run soak:browser` does this in
  headless Chrome at 1920×1080: 19 runs in 5 minutes (about 29 minutes of play at 8× speed), 17,996 frames, p50
  16.7 ms, p99 17.7 ms, heap 2–4 MB. Two frames went over 50 ms (worst 62 ms), both while the page loads and paints its
  backdrops, before anyone plays.

## Booth checks

```bash
npm run check:booth    # builds, then in headless Chrome: offline (server killed), board, touch, QR decode
npm run soak:browser   # builds, then a bot plays the real app for 5 minutes; frame times and heap
```

`tools/booth-check.mjs` drives Chrome over the DevTools Protocol (`tools/cdp.mjs`, no dependencies; set `CHROME=` if
Chrome isn't found).
- **offline:** serves the build, loads the game and the board, stops the server and reloads. Both must come back
  from the service worker with no errors.
- **board:** the board in one window, a bot playing in another. The live panel must follow the run, and the
  HUNTER INBOUND banner must fire.
- **touch:** a tap on a phone-sized landscape view must start a run, and portrait must show the "turn sideways"
  hint.
- **qr:** Chrome's own barcode reader must decode our QR codes (versions 1–10). This check needs a Chrome that has
  `BarcodeDetector`, as macOS Chrome does.

## Tests

```bash
npm test             # Vitest: 118 tests
npm run ide:check    # the same tests in WebStorm's runner, plus every WebStorm inspection
```

The tests cover the schedule, the scoring rules (last hits, early-click spoils, hunters, false calls, the map jam, the storm),
replay determinism, bot balance, the pro bot, the score card and coach lines, the leaderboard (ties, local midnight,
corrupt storage, storage-full fallback, CSV), the share link (malformed links never make a fake card), the QR
encoder (an independent decoder in the tests reads every code back, versions 1–10 at their exact byte limits),
and the core's purity rule. Separately, QR codes across versions 1–10 were decoded by Chrome's own barcode
reader, and so was the QR as drawn on the score card.

## Built with JetBrains tools

WebStorm was the IDE and the coding agent's checker: through WebStorm's MCP server, the changes of the main build were
inspected with WebStorm's inspections and tested in WebStorm's test runner before they were committed. Last full check, December 25: 0 problems in 45 files, 118/118 tests. The duel mode was built by a Claude
session in JetBrains Air, inside WebStorm. The shared run
configurations in `.idea/runConfigurations` (dev server, unit tests, soak test, balance table, build) are the
project's whole toolbox. The full story: [AI_SHOWCASE.md](AI_SHOWCASE.md).

This repository is published as a single commit, so the agent workflow is documented in `docs/`. The full log of
the second agent session is in [docs/agent-session.md](docs/agent-session.md): the exact brief, every tool call and
the agent's own summary.

## Credits

Original game, art and sound. "Cloud9" is used only to frame the event; no Cloud9 or third-party logos or assets
are included. MIT licensed, see [LICENSE](LICENSE).

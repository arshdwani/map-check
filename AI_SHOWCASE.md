# How Map Check was built: JetBrains tools and an AI workflow

Map Check was built by one person working with a coding agent (Claude Code). The JetBrains IDE did not sit beside
that agent: it was the agent's **checker**. Every change was inspected and tested by WebStorm itself, through
WebStorm's built-in MCP server, before it was committed. Bots did the playtesting, and headless browser scripts
did the booth testing.

## Who did what

| Tool | Job in this project |
|---|---|
| **WebStorm 2026.3** | The project's IDE (TypeScript, Vite, Vitest). The project settings are committed in `.idea/`, including five shared run configurations that are the project's whole toolbox: *Dev server (game + board)*, *Unit tests (Vitest)*, *Soak test (2,000 runs)*, *Balance table (bots)* and *Build (offline bundle)*. |
| **WebStorm MCP server** | Lets the coding agent use the IDE's own checks. `lint_files` runs WebStorm's full inspection set on every source file, and `execute_run_configuration` runs the test suite in WebStorm's test runner. `npm run ide:check` (`tools/ide-check.mjs`) does both in one command. |
| **WebStorm test runner** | Runs the 76 Vitest tests: scoring rules, replay determinism, bot balance, the pro bot, the score card, the leaderboard, the share link, the QR encoder, and the purity rule for the game core. |
| **Claude Code** | The coding agent. It wrote the code, the tests, the bots and the QA scripts, working through the IDE above. |

## The loop

1. The agent writes or changes code.
2. `tsc` and Vitest run from the command line.
3. **WebStorm checks it.** The agent calls `lint_files` through the MCP server and fixes every finding, then runs
   the *Unit tests (Vitest)* configuration in WebStorm's runner.
4. The bots and the headless booth checks run (below).
5. Only then is the change committed.

Current result: **0 inspection problems in 36 files, and 76/76 tests passing in WebStorm's runner.**

## What WebStorm caught that the compiler did not

The first `ide:check` found **23 problems** in code that `tsc` passed. Every one was fixed; none was suppressed or
switched off:

- **A possibly-null target in the bot.** The bot tested `bot.target?.kind` and then used `bot.target.id`, a
  property of a mutable object. TypeScript accepted it; WebStorm flagged it as possibly null
  (`JSObjectNullOrUndefined`). The bot now reads the target once into a local constant, so the null check and the
  use are about the same value.
- **CSS classes WebStorm couldn't see used.** The leaderboard screen built its rows as HTML strings, so WebStorm
  reported its CSS classes as unused. The board now builds its rows with DOM calls (`textContent`, `classList`),
  with its styles in `src/board.css`. That also means player-entered initials never go through `innerHTML`.
- **Links to files WebStorm couldn't find.** The icon and the web manifest live in Vite's `public/` folder, which
  is served from the site root. Marking `public/` as a web resource root in the committed project settings taught
  the IDE how the site is served, instead of suppressing the warning.
- **A helper named `$`** that WebStorm read as jQuery. It was renamed to `byId`, so the code says what it is.
- **Arithmetic that does nothing** (`r * 1.0`) left in the minimap artwork, and a redundant escape in a regular
  expression, both caught on later passes.

## Bots as playtesters

The game core is deterministic (seeded RNG, 60 Hz fixed step, no clock and no DOM), so a bot can play thousands of
runs in seconds. The bot has an **attention model**: it glances at the map every few seconds and reacts after a
delay, like a person. Four skill levels, 40 runs each (`npm run balance`):

| Bot | Glances at the map | Score | Hunters seen | Last hits |
|---|---|---|---|---|
| Never looks | never | **0** | 0 / 17 | 75% |
| Average | every 3.2 s | 2,493 | 16.1 / 17 | 81% |
| Demo (attract mode) | every 2.2 s | 3,135 | 17 / 17 | 87% |
| Sharp | every 1.6 s | 3,806 | 17 / 17 | 97% |

A bot that never checks the map still lands 75% of its last hits, but every hunter it misses costs 100 points, so
it ends at 0. The average bot lands 90% of its last hits on a clear map but only 69% while a hunter is flying. The score card shows each player that gap, because it is the
skill.

**The bots caught a design bug.** In the first build, clicking every drone over and over (no timing at all) landed
**45.8** last hits a run against **44.9** for careful clicking on the glow. Spam was as good as skill. The fix is a
rule: a click more than 0.1 s before the glow **spoils** that drone (no points, the combo resets, the lane locks
for a moment). Spam now lands **24.7** last hits against **42.0** for careful play (`npm run balance` prints both rows), and a
test keeps it that way.

## Booth testing without a booth

A booth game has to survive a whole day of strangers, so the booth itself is tested by scripts. All of them ship in
`tools/`: `npm run check:booth` runs the offline, board, touch and QR checks in headless Chrome, and
`npm run soak:browser` runs the real-app soak.

- **Soak, core:** `npm run soak` plays 2,000 bot runs (50 hours of booth time) in about 5 seconds. Heap stayed flat
  at 8.1–8.3 MB (+0.01 MB over the run), and no simulation step took longer than 1 ms.
- **Soak, real app:** `npm run soak:browser` makes a bot play run after run through the real game: attract,
  countdown, play, score card, saving to the board. It runs in headless Chrome at 1920×1080 for 5 minutes. The
  result: 19 runs (about 29 minutes of play at 8× speed), 18,001 frames, frame time p50 16.7 ms, p95 17.3 ms, p99
  17.6 ms, worst 29.3 ms, no frame over 50 ms, heap 2–4 MB. The first version of this check counted only 7 runs:
  Chrome was throttling the page as a background tab, so the check now drives Chrome's own first tab, with
  throttling turned off.
- **Offline:** a headless browser loads the built game and the board, then the script **kills the server** and
  reloads. Both still run. This check found a real bug: the first offline build loaded a blank screen. The cached
  JavaScript was stored with `Vary: Origin`, and module scripts send an `Origin` header, so the cache never
  matched them. The service worker now ignores `Vary` when it reads its own cache.
- **Second screen:** the board and a bot-played game open in two tabs. The script confirms the live panel updates
  over `BroadcastChannel` and the HUNTER INBOUND banner fires.
- **Phone:** a touch tap in a phone-sized landscape view starts a run, and portrait shows a "turn sideways" hint.

- **The take-home QR:** the game draws its own QR codes (`src/booth/qr.ts`, no dependency). Unit tests check the
  fixed patterns and the format bits, and a script has Chrome's own barcode reader (`BarcodeDetector`) decode codes
  from version 1 to 10. Then the QR as drawn on a real score card was cut from a screenshot and decoded: it
  returned the exact link.

## A guard for the game rules

The game is only fair, and the bots only meaningful, if the rules in `src/core` are deterministic. A test
(`test/core-rules.test.ts`) fails the build if any file there uses `Math.random`, reads a clock (`Date.now`,
`performance.now`) or touches the browser (`window`, `document`, `localStorage`). Another test replays a run from
its seed and its inputs and checks the result is identical.

Determinism also made the **pro bot** possible. When a run ends, the game replays the same seed with a sharp bot
(a few milliseconds), so the score card can show where a sharp player would have looked on *your* drones and *your*
hunters, and say how much sooner.

## How the concept was picked

Before any code: the agent read the official rules and turned them into a scorecard, then scanned about 75 public
entries in this category. About 40 of them were aim or reflex trainers, and none trained split attention. It wrote
eight concepts, scored them against the five judging criteria, and a separate reviewer agent judged the top three
blind. Map Check scored 8.2/10 and the reviewer's notes shaped the build: lead with "split attention", make ripe
drones glow, make the minimap big, and end on a timeline instead of a death screen.

## A second agent, given only a brief

To test the newest code (the share link, the QR encoder and the pro-bot lines), a second Claude Code session was
started from the command line with a one-paragraph brief: write edge-case tests for these three modules, and if a
test exposes a real bug, *fix the code, not the test*. Its edits and read-only commands were auto-accepted, and the
only build tools it was allowed to run were `npx vitest` and `npx tsc`. It ran for about 4 minutes (15 turns) and:

- added **19 tests**, including its own small QR **decoder** inside the test file. The decoder unmasks the code,
  checks every error-correction block and reads the text back, so the tests prove the codes decode, not just that
  they have the right size. It checked every version from 1 to 10 at its exact byte limit and one byte over.
- found **3 real bugs**, none in the QR encoder:
  1. The take-home link reader used `Number()`, so an empty field (`,,`) read as 0 and a broken link still made a
     card. It also accepted `1e3` and `0x10`. It now accepts only the plain numbers the game writes.
  2. When no hunter finished its flight, the score card's first coach line was missing. The booth always swaps the
     first line for the pro-bot line, so a real tip was silently dropped.
  3. The pro-bot line compared a spotting time of 0 ("saw no one") as if it were a time. It could say "you matched
     the pro bot" when nobody saw anything. Speed is now compared only when both of you saw a hunter.

Then the main agent checked the work: 73/73 tests from the command line, and 0 inspection problems with 73/73
tests through WebStorm's MCP server. All three bugs are edge cases a normal run rarely hits (a hand-edited link, a
run where no hunter finishes, a player who sees nothing); the point is that tests found them before a player did.
The full record (the exact brief, every tool call and its own summary) is in
[docs/agent-session.md](docs/agent-session.md).

## A reviewer agent in the loop

After the first complete build, a separate reviewer agent judged the entry against the official criteria, as a
skeptical judge would. It ran the tests, the soak and `ide:check` itself, read every claim in these docs against
the code, and scored the build 7.3/10. It found:
- two overlapping labels on the attract screen;
- an EYES tile that showed "56%" next to "17/17 hunters seen" (two numbers that read as a contradiction);
- a soak figure in this document that the soak no longer printed;
- nothing for a player to take home, where last year's winning game gave players QR cards.

Each of those was fixed. The tile now shows hunters seen, the labels moved, the figure was re-measured, and the
pro bot and the take-home QR card answer the last point.

## Reproduce it

```bash
npm install
npm test               # Vitest from the command line
npm run balance        # the bot table above
npm run soak           # 2,000 runs through the core
npm run ide:check      # every WebStorm inspection + the tests in WebStorm's runner, via its MCP server
npm run check:booth    # offline, second screen, touch and QR decode, in headless Chrome
npm run soak:browser   # a bot plays the real app for 5 minutes: frame times and heap
```

`ide:check` needs WebStorm open on this folder with *Settings → Tools → MCP Server* enabled. Set `WS_MCP_URL` if
your port differs from the default in the script.

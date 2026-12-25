# The second agent session

After the share link, the QR encoder and the pro-bot lines were written, a **second Claude Code session** got one
brief and nothing else: no conversation history and no plan. This page is its record, taken from the session's own
transcript (Claude Code `--output-format stream-json`). Absolute paths are shortened; nothing else is changed.

## How it was run

```bash
claude -p "<the brief below>" --permission-mode acceptEdits \
  --allowedTools "Bash(npx vitest:*)" "Bash(npx tsc:*)" --output-format stream-json --verbose
```

- **Model:** claude-opus-5-5. **Claude Code:** 2.1.328. **Folder:** this repository.
- **Permissions:** edits and read-only commands (`cat`, `grep`, `sed -n`, `ls`, `git status`) were auto-accepted. The
  only build tools it was allowed to run were `npx vitest` and `npx tsc`.
- **Cost of the run:** 238 s, 15 turns.

## The brief (verbatim)

> You are working on Map Check, a browser booth game (TypeScript, Vitest). Add edge-case tests for three recent modules, then make them pass.
> 1. src/booth/share.ts (parseShare/shareHash): zero hunters, initials '???' or empty, a title at the 24-character limit and beyond, extra or missing commas, numbers like '1e3' or ' 5', and a hash with no '#'.
> 2. src/booth/qr.ts (qrEncode): the empty string, the exact byte capacity of a version and one byte past it (level M byte capacities: v1 14, v2 26, v3 42, v4 62), multi-byte UTF-8 text, and a version-7+ code (check the version information blocks are present and mirrored).
> 3. src/core/stats.ts (versusPro and summarize): a run where no hunter was resolved, and a player who matches the pro bot exactly.
> Put the tests in test/share-qr.test.ts and test/stats-bot.test.ts. If a test exposes a real bug in src/, fix the code in src/, not the test, and say what the bug was. Do not touch any other files. Run npx vitest run and npx tsc --noEmit until both are clean. End with a short summary: tests added, bugs found and fixed.

## What it did (14 tool calls)

| # | Tool | Call (first line) |
|---|---|---|
| 1 | Bash | `cat src/booth/share.ts src/core/stats.ts && wc -l src/booth/qr.ts && ls test` |
| 2 | Bash | `cat src/booth/qr.ts test/share-qr.test.ts test/stats-bot.test.ts; git status --short` |
| 3 | Bash | `grep -n "versusPro\\|parseShare\\|shareHash\\|qrEncode" -r src \| grep -v "^src/booth/qr.ts\\|^src/booth/share.t...` |
| 4 | Bash | `sed -n 95,150p src/main.ts; cat src/card.ts \| head -60; grep -n "initials" src/main.ts \| head` |
| 5 | Bash | `grep -n "^export" src/core/sim.ts src/core/bot.ts; grep -n "HunterState\\|DroneState" src/core/sim.ts \| head -4` |
| 6 | Bash | `cat >> test/share-qr.test.ts <<'EOF'` (refused by Claude Code's safety check: a heredoc it couldn't verify) |
| 7 | Write | `<scratch>/share-qr-add.ts` |
| 8 | Write | `<scratch>/stats-add.ts` |
| 9 | Bash | `S=<scratch> && cat $S/share-qr-add.ts >> test/share-qr.test.ts && cat $S/stats-add.ts >> test/stats-bot.tes...` (refused: a shell variable it couldn't check before running) |
| 10 | Bash | `cat <scratch>/share-qr-add.ts >> test/share-qr.test.ts && cat <scratch>/stats-add.ts >> test/stats-bot.test...` |
| 11 | Edit | `src/booth/share.ts` |
| 12 | Edit | `src/core/stats.ts` |
| 13 | Edit | `src/core/stats.ts` |
| 14 | Bash | `npx vitest run 2>&1 \| grep -E "×\|FAIL\|Test Files\|Tests \|Error" \| head -20; npx tsc --noEmit && echo TSC_OK;...` |

It read the three modules and their callers first (calls 1–5). It wrote the tests (6–10): Claude Code's own safety
checks refused two of its shell commands, so it wrote the tests to scratch files and appended them. Then it fixed
the source (11–13) and ran the checks (14).

## Its summary (verbatim)

Both checks are clean: `npx vitest run` passes all 73 tests in 5 files, and `npx tsc --noEmit` reports no errors. I changed only the two test files and the two source files that had bugs, and committed nothing.

## Tests added (19)

**`test/share-qr.test.ts`**
- **Share link (6 tests):** zero hunters round-trips; `???` and empty initials; a 24-character title is kept and a 27-character one is cut to 24; a title containing a comma round-trips; extra, missing or doubled commas and empty fields are rejected; `1e3`, ` 5`, `5 `, `0x10`, `+5`, `.5`, `Infinity` and fractional counts are rejected; the hash parses with or without `#` but not with `##`.
- **QR encoder (6 tests):** I added a separate decoder inside the test file. It uses the official QR standard's tables, removes the mask, checks every error-correction block and reads the text back, so these tests prove the codes decode rather than just checking their size.
  - The empty string makes a valid version 1 code.
  - Every version from 1 to 10 holds exactly its byte limit (14, 26, 42, 62, 84, 106, 122, 152, 180, 213), and one byte more moves it up a version. 214 bytes throws an error.
  - Multi-byte text is sized by bytes, not characters: 7 × `é` is 14 bytes and fits version 1, and adding `a` makes it version 2. Japanese, Cyrillic, emoji and curly-quote text all decode correctly, and 54 emoji (216 bytes) throws.
  - Versions 7 to 10 have both version-information blocks, they mirror each other, and they match the standard's values (0x07C94 and so on).

**`test/stats-bot.test.ts` (7 tests)**
- **No hunter resolved:** checked with an empty hunter list and with every hunter still in flight. There are no NaN values and the title is computed correctly.
- **Pro-bot comparison:** when the pro saw nobody, or neither of you saw anybody, the line is sensible.
- **Matching the pro exactly:** you get the "matched" line word for word. Being up to 0.3 s slower still counts as a match, and beyond that the line names the gap.

## The QR encoder had no bugs
Everything passed on the first run, including the check against the independent decoder.

## Bugs found and fixed
1. **`src/booth/share.ts`: the link reader accepted malformed numbers.** It used `Number()`, so an empty field like `,,` was read as **0** and the card still loaded. It also accepted `' 5'`, `'1e3'`, `'0x10'` and fractional counts. Now counts must be whole numbers and the two time fields plain decimals, the same format the link writer produces.
2. **`src/core/stats.ts`, `summarize`: a coach line went missing when no hunter was resolved.** The first line about hunters was simply left out. `main.ts` always replaces `lines[0]` with the pro-bot line, so the next line, such as a last-hits tip, was silently dropped. Now `lines[0]` is always about the hunters ("No hunter finished its flight this run.").
3. **`src/core/stats.ts`, `versusPro`: a spotting time of 0, which means "saw no one", was compared as if it were a real time.** That produced wrong lines:
   - no hunters at all gave "You matched the pro bot … 0/0 seen";
   - a pro that saw no one gave "the pro bot saw 0 of N hunters … X s sooner than you";
   - when neither of you saw anyone it said you matched.

   Now there are separate lines for "no hunters to compare", "you beat the pro" and "neither of you saw any", and speed is compared only when both of you saw at least one hunter. The normal lines are unchanged.

## What the main agent checked afterwards

- `npx vitest run`: 73/73. `npx tsc --noEmit`: clean.
- `npm run ide:check`: 0 WebStorm inspection problems in 34 files, and 73/73 tests in WebStorm's test runner.
- The diff touched only the four files the brief allowed.

**How much these bugs matter:** all three are edge cases that a normal run rarely hits. They are a hand-edited or
truncated link, a run where no hunter finishes, and a player who sees no hunters at all. The point is that tests
found them before a player at the booth did.

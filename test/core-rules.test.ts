// The game core (src/core) must stay a pure, deterministic simulation: same seed + same inputs = same run. That is
// what makes booth scores fair (every player gets the same work), lets tests replay runs exactly, and lets the
// attract bot and the soak test exercise the real game. This test fails the build if anything sneaks in.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const CORE = join(import.meta.dirname, '..', 'src', 'core');
const files = readdirSync(CORE).filter((f) => f.endsWith('.ts'));

const RULES: [RegExp, string][] = [
  [/\bMath\.random\s*\(/, 'Math.random() (use the seeded Rng)'],
  [/\bDate\.now\s*\(|\bnew Date\s*\(|\bperformance\.now\s*\(/, 'wall-clock time (use run.t)'],
  [/\b(window|document|localStorage|sessionStorage|navigator)\b\s*[.[]/, 'a browser global (keep the core DOM-free)'],
  [/from\s+['"](?!\.\/)/, 'an import from outside src/core'],
];

describe('game core rules', () => {
  it.each(files)('%s is deterministic and DOM-free', (f) => {
    const code = readFileSync(join(CORE, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [re, what] of RULES) expect(re.test(code), `${f} uses ${what}`).toBe(false);
  });
});

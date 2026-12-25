// Balance check: play many seeded runs with each bot skill and print the averages, then the spam exploit the bots
// found (click every drone that isn't ripe yet, no timing at all) for comparison with careful hands.
import { SKILLS, botAct, newBot, playBot, playSpammer, type Spam } from '../src/core/bot.ts';
import { dronePos, newRun, pointer, step, type Run } from '../src/core/sim.ts';
import { summarize, type Result } from '../src/core/stats.ts';

const N = Number(process.argv[2] ?? 40);
const seeds = Array.from({ length: N }, (_, i) => (i + 1) * 7919);

function play(seed: number, act: (run: Run) => void): Result {
  const run = newRun(seed);
  while (!run.over) { act(run); step(run); run.events = []; }
  return summarize(run);
}

/** The most common titles, e.g. "Glancer 27, Map Reader 13". */
function titles(rs: Result[]): string {
  const n = new Map<string, number>();
  for (const r of rs) n.set(r.title, (n.get(r.title) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([t, k]) => `${t} ${k}`).join(', ');
}

function print(name: string, rs: Result[]): void {
  const avg = (f: (r: Result) => number) => (rs.reduce((a, r) => a + f(r), 0) / rs.length).toFixed(1);
  console.log(`${name.padEnd(13)} score ${avg((r) => r.score)}  cs ${avg((r) => r.csPct)}% (${avg((r) => r.lastHits)}/${avg((r) => r.ripeTotal)})  spotted ${avg((r) => r.spotted)}/${avg((r) => r.hunters)}  avgSpot ${avg((r) => r.avgSpot)}s  aware ${avg((r) => r.awareness)}  whiffs ${avg((r) => r.whiffs)}  false ${avg((r) => r.falseCalls)}  hunted/clear ${avg((r) => r.csWhileHunted ?? 0)}/${avg((r) => r.csWhileClear ?? 0)}  ${titles(rs)}`);
}

for (const [name, skill] of Object.entries(SKILLS)) {
  print(name, seeds.map((seed, i) => { const bot = newBot(skill, i + 1); return play(seed, (run) => botAct(bot, run)); }));
}
// The habit alone: the average bot's hands every time, and only how often it looks at the map changes.
for (const every of [Infinity, 8, 5, 3.2, 1.6, 1]) {
  print(every === Infinity ? 'look never' : `look ${every} s`, seeds.map((seed) => summarize(playBot({ ...SKILLS.average, glanceEvery: every }, seed))));
}
// Spam: every 0.1 s, click every drone that is fighting or ripe. Its eyes match headDown (it never looks at the map).
print('spam drones', seeds.map((seed) => play(seed, (run) => {
  if (run.tick % 6 !== 0) return;
  for (const d of run.drones) {
    if (d.state === 'fighting' || d.state === 'ripe') { const p = dronePos(d, run.t); pointer(run, p.x, p.y); }
  }
})));
// Map cheats: the average and the sharp bot's hands, but they hammer the map instead of looking at it.
for (const kind of ['space', 'click', 'rhythm'] satisfies Spam[]) {
  print(`${kind} (avg)`, seeds.map((seed) => summarize(playSpammer(kind, SKILLS.average, seed))));
  print(`${kind} (pro)`, seeds.map((seed) => summarize(playSpammer(kind, SKILLS.sharp, seed))));
}

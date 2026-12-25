// Core soak test: a booth day in a few seconds. Plays N full runs back to back with every bot skill and checks that
// nothing leaks between players (heap after GC stays flat) and that a run always ends cleanly at 90 s.
// Usage: node --expose-gc tools/soak.ts [runs]
import { SKILLS, botAct, newBot } from '../src/core/bot.ts';
import { HZ, RUN_SECONDS } from '../src/core/config.ts';
import { drain, newRun, step } from '../src/core/sim.ts';
import { summarize } from '../src/core/stats.ts';

const N = Number(process.argv[2] ?? 2000);
const gc = (globalThis as { gc?: () => void }).gc;
const skills = Object.values(SKILLS);
const heap: number[] = [];
const t0 = performance.now();
let worstStepUs = 0;
for (let i = 0; i < N; i++) {
  const run = newRun(i * 2654435761 >>> 0);
  const bot = newBot(skills[i % skills.length], i);
  while (!run.over) {
    const s = performance.now();
    botAct(bot, run);
    step(run);
    drain(run);
    worstStepUs = Math.max(worstStepUs, (performance.now() - s) * 1000);
  }
  if (run.tick !== RUN_SECONDS * HZ) throw new Error(`run ${i} ended at tick ${run.tick}`);
  summarize(run);
  if (i % Math.max(1, Math.floor(N / 10)) === 0) {
    gc?.();
    heap.push(process.memoryUsage().heapUsed / 1048576);
  }
}
const secs = (performance.now() - t0) / 1000;
const growth = heap.length > 2 ? heap[heap.length - 1] - heap[1] : 0;
console.log(JSON.stringify({
  runs: N,
  simulatedHours: +((N * RUN_SECONDS) / 3600).toFixed(1),
  wallSeconds: +secs.toFixed(1),
  worstStepMs: +(worstStepUs / 1000).toFixed(3),
  heapMB: heap.map((h) => +h.toFixed(1)),
  heapGrowthMB: +growth.toFixed(2),
  gc: !!gc,
}));
if (gc && growth > 5) process.exit(1);

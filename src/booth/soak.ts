// Booth soak test (open the game with ?soak&speed=4): a bot plays run after run through the real app loop
// (countdown, run, score card, save, reset) while this records frame times and memory. Results go to the console
// and to window.__soak, so a headless browser can read them after an hour.

import type { Result } from '../core/stats.ts';

export interface SoakReport {
  runs: number;
  seconds: number;
  frames: number;
  p50: number;
  p95: number;
  p99: number;
  worst: number;
  longFrames: number; // frames over 50 ms
  heapMB: number[]; // JS heap after each run (Chrome only)
  scores: number[];
}

export interface Soak {
  frame(dt: number): void;
  runDone(r: Result): void;
}

export function startSoak(): Soak {
  const started = performance.now();
  const times: number[] = [];
  const report: SoakReport = { runs: 0, seconds: 0, frames: 0, p50: 0, p95: 0, p99: 0, worst: 0, longFrames: 0, heapMB: [], scores: [] };
  (window as unknown as { __soak: SoakReport }).__soak = report;
  const q = (s: number[], k: number) => s[Math.min(s.length - 1, Math.floor(k * s.length))] ?? 0;
  return {
    frame(dt) {
      if (dt <= 0) return;
      report.frames++;
      times.push(dt * 1000);
      if (times.length > 20000) times.splice(0, times.length - 20000);
      if (dt > 0.05) report.longFrames++;
    },
    runDone(r) {
      report.runs++;
      report.scores.push(r.score);
      report.seconds = Math.round((performance.now() - started) / 1000);
      const s = [...times].sort((a, b) => a - b);
      report.p50 = +q(s, 0.5).toFixed(1);
      report.p95 = +q(s, 0.95).toFixed(1);
      report.p99 = +q(s, 0.99).toFixed(1);
      report.worst = +(s[s.length - 1] ?? 0).toFixed(1);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (mem) report.heapMB.push(+(mem.usedJSHeapSize / 1048576).toFixed(1));
      console.log('[soak]', JSON.stringify({ ...report, heapMB: report.heapMB.slice(-5), scores: report.scores.slice(-5) }));
    },
  };
}

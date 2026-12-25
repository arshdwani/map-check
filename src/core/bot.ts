// A simulated player with a moving cursor and an attention model: it farms the lane and every few seconds glances at
// the map. It plays the attract-mode demo, drives the soak test and lets the tests check balance (a player who never
// looks must lose to one who does).

import { DT, MAP } from './config.ts';
import { createRng, type Rng } from './rng.ts';
import { callKey, dronePos, hunterPos, mapToScreen, newRun, pointer, step, type Run } from './sim.ts';
import type { Schedule } from './schedule.ts';
import type { Pt } from './skymap.ts';

export interface BotSkill {
  /** Seconds between glances at the map (Infinity = never looks). */
  glanceEvery: number;
  /** Seconds before reacting to what it sees. */
  reaction: number;
  /** Cursor speed, logical px per second. */
  cursorSpeed: number;
  /** Chance per ripe drone of clicking it a little too early (a whiff). */
  earlyClick: number;
  /** Call hunters with the Space key instead of clicking them. */
  useKey: boolean;
}

export const SKILLS = {
  demo: { glanceEvery: 2.2, reaction: 0.28, cursorSpeed: 2600, earlyClick: 0.06, useKey: false },
  sharp: { glanceEvery: 1.6, reaction: 0.22, cursorSpeed: 3400, earlyClick: 0.02, useKey: true },
  average: { glanceEvery: 3.2, reaction: 0.35, cursorSpeed: 2000, earlyClick: 0.1, useKey: false },
  beginner: { glanceEvery: 5, reaction: 0.5, cursorSpeed: 1400, earlyClick: 0.2, useKey: false },
  headDown: { glanceEvery: Infinity, reaction: 0.3, cursorSpeed: 2600, earlyClick: 0.05, useKey: false },
} satisfies Record<string, BotSkill>;

export interface Bot {
  skill: BotSkill;
  rng: Rng;
  cursor: Pt;
  attention: 'lane' | 'map';
  nextGlance: number;
  glanceUntil: number;
  keyAt: number;
  target: { kind: 'drone' | 'hunter'; id: number; early: boolean } | null;
}

export function newBot(skill: BotSkill, seed: number): Bot {
  const rng = createRng(seed ^ 0x9e3779b9);
  return {
    skill, rng, cursor: { x: 700, y: 480 }, attention: 'lane',
    nextGlance: skill.glanceEvery === Infinity ? Infinity : rng.range(0.5, skill.glanceEvery),
    glanceUntil: 0, keyAt: Infinity, target: null,
  };
}

/** Let the bot look, move and maybe click, at the run's current time. Call once per step, before `step`. */
export function botAct(bot: Bot, run: Run): void {
  if (run.over) return;
  const t = run.t;
  const s = bot.skill;

  if (bot.attention === 'lane' && t >= bot.nextGlance && t >= run.caughtUntil) {
    bot.attention = 'map';
    bot.glanceUntil = t + 0.3 + s.reaction;
    bot.target = null;
  }

  if (bot.attention === 'map') {
    const seen = run.hunters.filter((h) => h.state === 'active' && t - h.spawnT >= s.reaction);
    if (seen.length && bot.target?.kind !== 'hunter') {
      const h = seen.reduce((a, b) => (a.spawnT + a.travel <= b.spawnT + b.travel ? a : b));
      bot.target = { kind: 'hunter', id: h.id, early: false };
      if (s.useKey) bot.keyAt = t + s.reaction * 0.5;
    }
    if (bot.target?.kind === 'hunter') {
      const h = run.hunters[bot.target.id];
      if (h.state !== 'active') {
        bot.target = null;
      } else if (s.useKey) {
        if (t >= bot.keyAt) {
          callKey(run);
          bot.keyAt = Infinity;
          bot.target = null;
        }
      } else if (moveTo(bot, mapToScreen(hunterPos(h, t)))) {
        const p = mapToScreen(hunterPos(h, t));
        pointer(run, p.x, p.y);
        bot.target = null;
      }
    }
    if (!bot.target && t >= bot.glanceUntil) {
      bot.attention = 'lane';
      bot.nextGlance = t + s.glanceEvery * bot.rng.range(0.7, 1.3);
    }
    return;
  }

  // Farming: go for the ripe drone that will be finished by allies soonest.
  const current = bot.target;
  if (current && current.kind === 'drone') {
    const d = run.drones[current.id];
    const live = current.early ? d.state === 'fighting' || d.state === 'ripe' : d.state === 'ripe';
    if (!live) bot.target = null;
  }
  if (!bot.target) {
    const ripe = run.drones.filter((d) => d.state === 'ripe' && !d.spoiled && t - d.ripeT >= s.reaction);
    if (ripe.length) {
      const d = ripe.reduce((a, b) => (a.dieT <= b.dieT ? a : b));
      bot.target = { kind: 'drone', id: d.id, early: false };
    } else {
      const soon = run.drones.filter((d) => d.state === 'fighting' && !d.spoiled && d.ripeT - t < 0.4 && d.ripeT - t > 0.15);
      if (soon.length && bot.rng.chance(s.earlyClick * DT * 8)) bot.target = { kind: 'drone', id: soon[0].id, early: true };
    }
  }
  const aim = bot.target;
  if (aim && aim.kind === 'drone') {
    const d = run.drones[aim.id];
    const p = dronePos(d, t);
    if (moveTo(bot, p)) {
      pointer(run, p.x, p.y);
      bot.target = null;
    }
  } else {
    moveTo(bot, { x: 960, y: 580 }); // drift back to the middle of the fight
  }
}

/** Move the cursor toward p; true once it is on target. */
function moveTo(bot: Bot, p: Pt): boolean {
  const dx = p.x - bot.cursor.x, dy = p.y - bot.cursor.y;
  const dist = Math.hypot(dx, dy);
  const stepLen = bot.skill.cursorSpeed * DT * (dist > 300 ? 1 : 0.6 + (0.4 * dist) / 300);
  if (dist <= Math.max(10, stepLen)) {
    bot.cursor = { x: p.x, y: p.y };
    return true;
  }
  bot.cursor = { x: bot.cursor.x + (dx / dist) * stepLen, y: bot.cursor.y + (dy / dist) * stepLen };
  return false;
}

/**
 * Cheaters for the balance check: careful hands on the lane, but instead of looking they hammer the map. `space`
 * taps SPACE nonstop, `click` clicks all over the map nonstop, `rhythm` taps SPACE on a slow beat.
 */
export type Spam = 'space' | 'click' | 'rhythm';
const SPAM_EVERY: Record<Spam, number> = { space: 6, click: 6, rhythm: 120 }; // steps between tries

export function playSpammer(kind: Spam, hands: BotSkill, seed: number, schedule?: Schedule): Run {
  const run = newRun(seed, schedule);
  const bot = newBot({ ...hands, glanceEvery: Infinity }, seed);
  const rng = createRng(seed ^ 0x51ed270b);
  while (!run.over) {
    botAct(bot, run);
    if (run.tick % SPAM_EVERY[kind] === 0) {
      if (kind === 'click') pointer(run, MAP.x + rng.range(0, MAP.size), MAP.y + rng.range(0, MAP.size));
      else callKey(run);
    }
    step(run);
    run.events = [];
  }
  return run;
}

export const MAP_CENTER: Pt = { x: MAP.x + MAP.size / 2, y: MAP.y + MAP.size / 2 };

/**
 * Play a whole run with a bot and no other input. Deterministic: the same skill and seed give the same run, so the
 * score card can show what a sharp player would have done on the player's exact run (the "pro bot"). Pass the
 * run's schedule for a duel, whose script is not the one its seed alone builds.
 */
export function playBot(skill: BotSkill, seed: number, schedule?: Schedule): Run {
  const run = newRun(seed, schedule);
  const bot = newBot(skill, seed);
  while (!run.over) {
    botAct(bot, run);
    step(run);
    run.events = [];
  }
  return run;
}

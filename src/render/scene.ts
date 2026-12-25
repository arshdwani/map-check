// Draws one run: the sky bridge and the fight on it, the HUD, the minimap, and Nab. Holds only visual state
// (particles, floating text, shots); the game state is the sim's `Run`.

import {
  BIG_R, CAUGHT_SECONDS, DRONE_R, FALSE_CALL_EYES, H, MAP, OVERTIME_AT, RUN_SECONDS, SCORE, W, depthAt,
} from '../core/config.ts';
import { dronePos, hunterPos, mapToScreen, multiplier, type Drone, type GameEvent, type Run } from '../core/sim.ts';
import { BANKS, BRIDGES, ISLANDS, PLAYER, ROUTES, along, type Pt } from '../core/skymap.ts';
import { clock } from '../core/stats.ts';
import { hunterEdge, rivalOnHunter, rivalScoreAt, type Rival } from '../core/duel.ts';
import { drawMini, drawNab, drawPaws } from './nab.ts';
import { C, INK, circle, clamp, cloud, ease, glow, inked, roundRect, text, type Ctx } from './paint.ts';
import { drawAlly, drawBug, shadow, type AllyMood } from './units.ts';
import { curtain, drawFront, drawWorld, fluff, lightAt, warmWorld } from './world.ts';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number; spin: number }
interface Floater { x: number; y: number; s: string; color: string; born: number; px: number }
interface Bolt { from: Pt; to: Pt; born: number; ally: number }
interface Ring { x: number; y: number; born: number; color: string; r: number }

const ALLIES: readonly Pt[] = [{ x: 330, y: 440 }, { x: 180, y: 610 }, { x: 350, y: 800 }];
const allyScale = (y: number): number => depthAt(y) * 1.05;
const MAX_PARTICLES = 260;
const BOLT = 0.16; // s a shot takes to cross the lane
const GOLD_BITS = ['#ffcb1f', '#fff3a6', '#ffffff', '#ff9d00'];

/** What Nab says when he gets you. One per catch, in turn. */
const TAUNTS: readonly [string, string][] = [
  ['Psst. The map is', 'over there.'],
  ['Nice farming.', "I'll take 100."],
  ['I walked. The', 'whole way.'],
  ['You blinked.', "I didn't."],
  ['Was I too quiet?', 'I can wave.'],
  ['Eyes on the gold,', 'huh? Classic.'],
];

export interface DrawOpts {
  now: number; // real seconds, for idle animation
  hints: boolean;
  still: boolean; // the player asked for reduced motion
  cursor?: Pt | null; // the attract bot's cursor
  rival?: Rival | null; // a duel: the player before, whose run this one replays
}

/** s the map header shows how the rival did on a hunter that just resolved. */
const RIVAL_FLASH = 1.6;

export class Scene {
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private bolts: Bolt[] = [];
  private rings: Ring[] = [];
  private gone = new Map<number, { t: number; taken: boolean }>();
  private hurt = new Map<number, number>();
  private recoil = [-9, -9, -9];
  private mapBg: HTMLCanvasElement | null = null;
  private vignette: HTMLCanvasElement | null = null;
  private sign: HTMLCanvasElement | null = null;
  private firstHunterSeen = false;
  private cheerUntil = 0;
  private scoreBump = -9;
  private shake = { t: -9, amp: 0 };
  private caught = { from: -9, line: 0, count: 0 };
  private eep = { t: -9, at: PLAYER as Pt, gain: 0 };
  /** The last hunter that resolved on this run (for the duel's "KAY 0.9 s"); mine is null when he got you. */
  private resolved = { t: -9, hunter: -1, mine: null as number | null };

  /** Paint every cached picture now, in the attract screen, so nothing hitches in the middle of a run. */
  warm(ctx: Ctx): void {
    warmWorld(ctx);
    ctx.drawImage(this.mapLayer(), 0, 0);
    ctx.drawImage(this.nabbedSign(), 0, 0);
    for (const mood of ['sneak', 'smug', 'startled'] as const) {
      drawNab(ctx, 400, 500, 470, { mood, t: 0, grip: 86 });
      for (const look of [-1, 0, 1]) drawMini(ctx, 200, 200, 100, mood, look);
    }
    for (const px of [48, 56, 58, 68, 74]) inked(ctx, 'SPOTTED! +0123456789 Wait for one to turn GOLD… CLICK IT NOW!', 0, 200, px, '#ffffff');
  }

  reset(): void {
    this.particles = [];
    this.floaters = [];
    this.bolts = [];
    this.rings = [];
    this.gone.clear();
    this.hurt.clear();
    this.recoil = [-9, -9, -9];
    this.firstHunterSeen = false;
    this.cheerUntil = 0;
    this.scoreBump = -9;
    this.shake = { t: -9, amp: 0 };
    this.caught = { from: -9, line: 0, count: 0 };
    this.eep = { t: -9, at: PLAYER, gain: 0 };
    this.resolved = { t: -9, hunter: -1, mine: null };
  }

  onEvent(e: GameEvent, run: Run): void {
    switch (e.type) {
      case 'allyHit': {
        const d = run.drones[e.drone];
        const ally = (e.drone + d.hitIdx) % ALLIES.length;
        this.recoil[ally] = e.t;
        this.hurt.set(e.drone, e.t);
        this.bolts.push({ from: ALLIES[ally], to: dronePos(d, e.t), born: e.t, ally });
        break;
      }
      case 'lastHit': {
        this.gone.set(e.drone, { t: e.t, taken: true });
        this.burst(e.x, e.y, e.big ? 44 : 26, GOLD_BITS, e.big ? 820 : 640, e.big ? 13 : 10);
        this.float(e.x, e.y - 70, `+${e.gain}`, '#ffe14d', e.t, e.big ? 92 : 68);
        const m = multiplier(e.combo);
        if (e.combo >= 3 && e.combo % 3 === 0 && m > multiplier(e.combo - 1)) this.float(e.x, e.y - 140, `×${m} COMBO`, '#ffffff', e.t, 42);
        this.rings.push({ x: e.x, y: e.y, born: e.t, color: '#ffffff', r: e.big ? 190 : 140 });
        this.cheerUntil = e.t + 0.5;
        this.scoreBump = e.t;
        this.shake = { t: e.t, amp: e.big ? 9 : 4 };
        break;
      }
      case 'missed':
        this.gone.set(e.drone, { t: e.t, taken: false });
        this.burst(e.x, e.y, 9, ['#8e97b5', '#c3cae0'], 260, 9);
        this.float(e.x, e.y - 60, 'missed', '#dfe6f7', e.t, 34);
        break;
      case 'whiff':
        this.float(e.x, e.y - 60, 'TOO EARLY!', '#ff9db0', e.t, 48);
        this.burst(e.x, e.y, 8, ['#8e97b5'], 240, 8);
        break;
      case 'spot': {
        const p = mapToScreen(e.at);
        this.rings.push({ x: p.x, y: p.y, born: e.t, color: C.good, r: 90 });
        this.burst(p.x, p.y, 14, [C.good, '#ffffff'], 320, 8);
        this.eep = { t: e.t, at: e.at, gain: e.gain };
        this.resolved = { t: e.t, hunter: e.hunter, mine: e.delay };
        this.firstHunterSeen = true;
        this.scoreBump = e.t;
        break;
      }
      case 'caught':
        // Two hunters landing together make one catch on screen, not two flashes.
        if (e.t - this.caught.from > CAUGHT_SECONDS) this.caught = { from: e.t, line: this.caught.count % TAUNTS.length, count: this.caught.count + 1 };
        this.resolved = { t: e.t, hunter: e.hunter, mine: null };
        this.shake = { t: e.t, amp: 14 };
        this.firstHunterSeen = true;
        break;
      case 'falseCall':
        this.float(MAP.x + MAP.size / 2, MAP.y + 70, 'NO HUNTER THERE', '#ff9db0', e.t, 44);
        this.float(MAP.x + MAP.size / 2, MAP.y + 124, e.cost ? `−${e.cost} points` : `−${FALSE_CALL_EYES} eyes rating`, '#ffffff', e.t, 40);
        if (e.at) this.rings.push({ ...mapToScreen(e.at), born: e.t, color: C.dim, r: 44 });
        break;
      case 'jam':
        // The jam notice takes over the map: no leftover text on top of it.
        this.floaters = this.floaters.filter((f) => f.x < MAP.x || f.y < MAP.y);
        break;
      case 'nearMiss':
        this.float(mapToScreen(e.at).x, mapToScreen(e.at).y - 30, 'close!', '#ffffff', e.t, 32);
        break;
      default:
        break;
    }
  }

  private burst(x: number, y: number, n: number, colors: readonly string[], speed: number, size: number): void {
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, life: 0, max: 0.45 + Math.random() * 0.4,
        color: colors[i % colors.length], r: size * (0.6 + Math.random() * 0.8), spin: Math.random() * 6,
      });
    }
  }

  private float(x: number, y: number, s: string, color: string, born: number, px: number): void {
    this.floaters.push({ x, y, s, color, born, px });
  }

  /** Advance particles by real frame time (they are cosmetic, so they don't need the fixed step). */
  tick(dt: number): void {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 1100 * dt;
      p.vx *= 0.98;
      p.spin += dt * 9;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
  }

  draw(ctx: Ctx, run: Run, o: DrawOpts): void {
    const t = run.t;
    // The lane shakes a little on a hit; the map and the HUD stay still so they stay readable.
    const sk = o.still ? 0 : this.shake.amp * Math.max(0, 1 - (t - this.shake.t) / 0.22);
    ctx.save();
    if (sk > 0) ctx.translate(Math.sin(t * 95) * sk, Math.cos(t * 83) * sk * 0.7);
    drawWorld(ctx, t, o.now, o.still);
    this.drawLane(ctx, run, t, o);
    drawFront(ctx, t, o.now, o.still);
    ctx.restore();
    this.drawHeat(ctx, t, o);
    this.drawCaught(ctx, run, t, o);
    this.drawMap(ctx, run, t, o);
    this.drawEep(ctx, t, o);
    this.drawFx(ctx, t, t < run.caughtUntil);
    this.drawHud(ctx, run, t, o);
    if (o.hints) this.drawHints(ctx, run, t, o);
    if (run.overtime && t - OVERTIME_AT < 1.8) this.stormBanner(ctx, t - OVERTIME_AT, o);
    if (o.cursor) this.drawCursor(ctx, o.cursor);
    // Drop old visual state so a long booth day never accumulates.
    this.floaters = this.floaters.filter((f) => t - f.born < 1.1 && t >= f.born);
    this.bolts = this.bolts.filter((b) => t - b.born < BOLT && t >= b.born);
    this.rings = this.rings.filter((r) => t - r.born < 0.5 && t >= r.born);
  }

  private drawLane(ctx: Ctx, run: Run, t: number, o: DrawOpts): void {
    const nabbed = t < run.caughtUntil;
    ALLIES.forEach((a, i) => {
      const s = allyScale(a.y);
      const y = a.y + (o.still ? 0 : Math.sin(o.now * 2.2 + i * 1.9) * 8);
      const mood: AllyMood = nabbed ? 'scared' : t < this.cheerUntil ? 'cheer' : 'fight';
      shadow(ctx, a.x, a.y + 96 * s, 62 * s);
      drawAlly(ctx, a.x, y, s, { t: o.still ? 0 : o.now + i, mood: o.still && mood === 'cheer' ? 'fight' : mood, recoil: clamp(1 - (t - this.recoil[i]) / 0.16) });
    });

    // Enemy drones, back to front; a taken one bursts, a missed one drops away.
    const shown = run.drones.filter((d) => d.state === 'walking' || d.state === 'fighting' || d.state === 'ripe' || (this.gone.has(d.id) && t - this.gone.get(d.id)!.t < 0.3));
    shown.sort((a, b) => dronePos(a, t).y - dronePos(b, t).y);
    // The gold one goes on top: "hit now" is never hidden behind another drone.
    const ripe = shown.filter((d) => d.state === 'ripe' && !d.spoiled);
    for (const d of shown) if (!ripe.includes(d)) this.drawDrone(ctx, d, t, o);
    for (const b of this.bolts) {
      const k = clamp((t - b.born) / BOLT), s = allyScale(b.from.y);
      const x0 = b.from.x + 96 * s, y0 = b.from.y + 14 * s;
      const x = x0 + (b.to.x - x0) * k, y = y0 + (b.to.y - y0) * k;
      const len = Math.hypot(b.to.x - x0, b.to.y - y0) || 1, ux = (b.to.x - x0) / len, uy = (b.to.y - y0) / len;
      ctx.lineCap = 'round';
      for (const [w, c] of [[20, '#1d8df0'], [9, '#ffffff']] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x - ux * 46, y - uy * 46);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    for (const d of ripe) this.drawDrone(ctx, d, t, o);
  }

  private drawDrone(ctx: Ctx, d: Drone, t: number, o: DrawOpts): void {
    const p = dronePos(d, t);
    const flown = clamp((t - d.spawnT) / (d.arriveT - d.spawnT));
    const r = (d.big ? BIG_R : DRONE_R) * 0.8 * depthAt(p.y) * (0.45 + 0.55 * ease.out(flown));
    const gone = this.gone.get(d.id);
    ctx.save();
    if (gone) {
      const k = clamp((t - gone.t) / 0.3);
      if (gone.taken) {
        // A comic starburst for a few frames, then only the bits are left.
        this.pow(ctx, p.x, p.y, r * (1.3 + 1.1 * ease.out(k)), 1 - k);
        ctx.restore();
        return;
      }
      ctx.globalAlpha = 1 - k;
      ctx.translate(0, 60 * k * k);
    } else {
      shadow(ctx, p.x, p.y + r * 1.32, r * 0.78);
    }
    const ripe = d.state === 'ripe' && !d.spoiled;
    drawBug(ctx, p.x, p.y, r * (ripe && !o.still ? 1.08 + 0.05 * Math.sin(o.now * 14) : ripe ? 1.08 : 1), {
      t: o.now, id: d.id, big: d.big, hp: Math.max(0, d.hp) / d.maxHp, hpMax: d.maxHp, ripe, spoiled: d.spoiled,
      left: ripe ? clamp((d.dieT - t) / (d.dieT - d.ripeT)) : 1,
      hurt: clamp(1 - (t - (this.hurt.get(d.id) ?? -9)) / 0.2), still: o.still,
    });
    ctx.restore();
  }

  private pow(ctx: Ctx, x: number, y: number, r: number, a: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.min(1, a * 1.6);
    for (const [k, c] of [[1, '#ff9d00'], [0.82, '#ffe14d'], [0.55, '#ffffff']] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const an = (i / 20) * Math.PI * 2 + 0.2, rr = r * k * (i % 2 ? 0.66 : 1.08);
        ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** The storm closes in: a red edge that breathes slowly, well under one pulse a second. */
  private drawHeat(ctx: Ctx, t: number, o: DrawOpts): void {
    const { storm } = lightAt(t);
    if (storm <= 0) return;
    if (!this.vignette) {
      this.vignette = document.createElement('canvas');
      this.vignette.width = 480;
      this.vignette.height = 270;
      const v = this.vignette.getContext('2d')!;
      v.scale(1, 270 / 480);
      const g = v.createRadialGradient(240, 240, 130, 240, 240, 290);
      g.addColorStop(0, 'rgba(255, 40, 80, 0)');
      g.addColorStop(1, 'rgba(255, 40, 80, 0.6)');
      v.fillStyle = g;
      v.fillRect(0, 0, 480, 480);
    }
    ctx.globalAlpha = storm * (o.still ? 0.5 : 0.5 + 0.18 * Math.sin(o.now * 3.2));
    ctx.drawImage(this.vignette, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  private drawMap(ctx: Ctx, run: Run, t: number, o: DrawOpts): void {
    const { x, y, size } = MAP;
    ctx.save();
    // A solid dark frame: the map is the calm, high-contrast corner of a busy screen.
    ctx.fillStyle = INK;
    roundRect(ctx, x - 20, y - 62, size + 40, size + 82, 34);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.stroke();
    text(ctx, 'MAP', x + 4, y - 30, 38, '#ffffff', 'left', 900);
    // In a duel the header briefly says how the player before did on the hunter that just resolved. It sits in the
    // frame, outside the map square and far from the lane, so it never covers a hunter or a glowing drone.
    const r = o.rival, since = t - this.resolved.t;
    if (r && this.resolved.hunter >= 0 && since >= 0 && since < RIVAL_FLASH) {
      const edge = hunterEdge(this.resolved.mine, r.seen[this.resolved.hunter] ?? null);
      ctx.globalAlpha = o.still ? 1 : clamp((RIVAL_FLASH - since) / 0.25) * clamp(since / 0.08);
      text(ctx, rivalOnHunter(r, this.resolved.hunter), x + size - 4, y - 30, 30, edge > 0 ? C.good : edge < 0 ? '#ff9db0' : '#ffffff', 'right', 900);
      ctx.globalAlpha = 1;
    } else {
      text(ctx, 'click the hunter, or SPACE', x + size - 4, y - 29, 23, '#a9d4ff', 'right', 700);
    }
    roundRect(ctx, x, y, size, size, 20);
    ctx.clip();
    ctx.drawImage(this.mapLayer(), x, y, size, size);
    const S = (p: Pt) => ({ x: x + p.x * size, y: y + p.y * size });
    // You.
    const me = S(PLAYER);
    const pulse = o.still ? 0.4 : (o.now * 1.1) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - pulse)})`;
    ctx.lineWidth = 4;
    circle(ctx, me.x, me.y, 18 + pulse * 26);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    circle(ctx, me.x, me.y, 16);
    ctx.fill();
    ctx.fillStyle = '#1d8df0';
    circle(ctx, me.x, me.y, 9);
    ctx.fill();
    inked(ctx, 'YOU', me.x, me.y + 36, 24, '#ffffff', 'center');
    // Hunters: Nab on tiptoe, with his route ahead of him.
    for (const h of run.hunters) {
      if (h.state !== 'active') continue;
      const k = (t - h.spawnT) / h.travel;
      const route = ROUTES[h.bank];
      ctx.setLineDash([10, 12]);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 110, 125, 0.75)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const q = S(along(route, k + ((1 - k) * i) / 12));
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const p = S(hunterPos(h, t));
      const appear = o.still ? 1 : ease.outBack(clamp((t - h.spawnT) / 0.25));
      const hop = o.still ? 0 : Math.abs(Math.sin((t - h.spawnT) * 7)) * 6;
      glow(ctx, p.x, p.y, 74, 'rgba(255, 60, 80, 0.95)');
      drawMini(ctx, p.x, p.y - hop, 92 * appear, 'sneak', Math.sign(PLAYER.x - hunterPos(h, t).x));
    }
    // The one you just spotted, for a blink.
    const e = t - this.eep.t;
    if (e >= 0 && e < 0.35) {
      const p = S(this.eep.at);
      ctx.globalAlpha = 1 - clamp((e - 0.2) / 0.15);
      drawMini(ctx, p.x, p.y - (o.still ? 0 : 40 * ease.out(e / 0.35)), 104, 'startled');
      ctx.globalAlpha = 1;
    }
    if (t < run.jamUntil) {
      ctx.fillStyle = 'rgba(11, 20, 48, 0.88)';
      ctx.fillRect(x, y, size, size);
      drawMini(ctx, x + size / 2, y + 96, 150, 'smug');
      text(ctx, 'MAP JAMMED', x + size / 2, y + 216, 56, '#ff9db0', 'center', 900);
      text(ctx, 'Too many guesses.', x + size / 2, y + 278, 32, '#ffffff', 'center');
      text(ctx, 'Hands off, look,', x + size / 2, y + 322, 32, '#ffffff', 'center');
      text(ctx, 'then call once.', x + size / 2, y + 362, 32, '#ffffff', 'center');
    }
    ctx.restore();
  }

  /** Spotted! Nab pops up behind the map, ears up, and ducks. */
  private drawEep(ctx: Ctx, t: number, o: DrawOpts): void {
    const e = t - this.eep.t;
    if (e < 0 || e > 0.95) return;
    const top = MAP.y - 62;
    const up = o.still ? 1 : e < 0.7 ? ease.outBack(clamp(e / 0.16)) : 1 - clamp((e - 0.7) / 0.25);
    ctx.save();
    ctx.beginPath();
    ctx.rect(1400, 0, W - 1400, top);
    ctx.clip();
    drawNab(ctx, 1700, top + 150 - 200 * up, 170, { mood: 'startled', t: o.still ? 0 : t, look: 0, grip: 86 });
    ctx.restore();
    ctx.globalAlpha = 1 - clamp((e - 0.7) / 0.25);
    inked(ctx, 'SPOTTED!', 1700, top - 222, 48, '#ffffff', 'center');
    inked(ctx, `+${this.eep.gain}`, 1838, top - 60, 58, C.good, 'center');
    ctx.globalAlpha = 1;
  }

  /** The still part of the minimap (sky, bridges, floating islands, cloud banks), painted once at 2x. */
  private mapLayer(): HTMLCanvasElement {
    if (this.mapBg) return this.mapBg;
    const Z = MAP.size * 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = Z;
    const m = cv.getContext('2d')!;
    const g = m.createLinearGradient(0, 0, Z, Z);
    g.addColorStop(0, '#0a1f45');
    g.addColorStop(1, '#0f3768');
    m.fillStyle = g;
    m.fillRect(0, 0, Z, Z);
    m.strokeStyle = 'rgba(127, 208, 255, 0.05)';
    m.lineWidth = 2;
    for (let i = 1; i < 8; i++) {
      m.beginPath();
      m.moveTo((i * Z) / 8, 0);
      m.lineTo((i * Z) / 8, Z);
      m.moveTo(0, (i * Z) / 8);
      m.lineTo(Z, (i * Z) / 8);
      m.stroke();
    }
    for (let i = 0; i < 9; i++) cloud(m, ((i * 211) % Z) - 40, (i * 137) % Z, 1.1, '#cfe6ff', 0.035);
    const P = (p: Pt) => ({ x: p.x * Z, y: p.y * Z });
    // Rope bridges: two rails with planks between, drawn first so the islands cover their ends.
    m.lineCap = 'round';
    for (const [a, b] of BRIDGES) {
      const p = P(ISLANDS[a]), q = P(ISLANDS[b]);
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const nx = (-(q.y - p.y) / len) * 7, ny = ((q.x - p.x) / len) * 7;
      m.strokeStyle = 'rgba(160, 200, 240, 0.45)';
      m.lineWidth = 9;
      m.setLineDash([5, 7]);
      m.beginPath();
      m.moveTo(p.x, p.y);
      m.lineTo(q.x, q.y);
      m.stroke();
      m.setLineDash([]);
      m.strokeStyle = 'rgba(200, 228, 255, 0.5)';
      m.lineWidth = 2;
      for (const sgn of [1, -1]) {
        m.beginPath();
        m.moveTo(p.x + nx * sgn, p.y + ny * sgn);
        m.lineTo(q.x + nx * sgn, q.y + ny * sgn);
        m.stroke();
      }
    }
    // Floating islands: rock underside, grass top, a rim of light.
    ISLANDS.forEach((isl, i) => {
      const p = P(isl), r = isl.r * Z;
      const enemy = isl.home === 'enemy', ally = isl.home === 'ally';
      m.fillStyle = 'rgba(0, 0, 0, 0.22)';
      m.beginPath();
      m.ellipse(p.x + r * 0.15, p.y + r * 1.05, r * 0.75, r * 0.2, 0, 0, Math.PI * 2);
      m.fill();
      m.fillStyle = enemy ? '#2a1c47' : '#22406e';
      m.beginPath();
      m.moveTo(p.x - r, p.y);
      m.quadraticCurveTo(p.x - r * 0.55, p.y + r * 0.75, p.x - r * 0.05, p.y + r * 1.15);
      m.quadraticCurveTo(p.x + r * 0.5, p.y + r * 0.7, p.x + r, p.y);
      m.closePath();
      m.fill();
      const top = m.createLinearGradient(0, p.y - r * 0.7, 0, p.y + r * 0.5);
      top.addColorStop(0, enemy ? '#8a5ac4' : ally ? '#7fd8ff' : '#6fc3e8');
      top.addColorStop(1, enemy ? '#4a2e6e' : ally ? '#1e8fd6' : '#2c79b0');
      m.fillStyle = top;
      m.beginPath();
      const lobes = 5;
      for (let k = 0; k < lobes; k++) {
        const a = (k / lobes) * Math.PI * 2 + i;
        m.moveTo(p.x + Math.cos(a) * r * 0.45 + r * 0.55, p.y + Math.sin(a) * r * 0.22);
        m.arc(p.x + Math.cos(a) * r * 0.45, p.y + Math.sin(a) * r * 0.22, r * 0.55, 0, Math.PI * 2);
      }
      m.fill();
      m.strokeStyle = enemy ? 'rgba(255, 138, 61, 0.55)' : 'rgba(220, 244, 255, 0.55)';
      m.lineWidth = 3;
      m.beginPath();
      m.ellipse(p.x, p.y - r * 0.08, r * 0.82, r * 0.42, 0, Math.PI * 1.08, Math.PI * 1.92);
      m.stroke();
      if (ally || enemy) {
        // A home spire: a white tower with a sky-blue flag, or a storm spire.
        m.fillStyle = ally ? '#f4f8ff' : '#1a1030';
        roundRect(m, p.x - 9, p.y - r * 0.75, 18, r * 0.7, 6);
        m.fill();
        m.fillStyle = ally ? C.c9 : C.ember;
        m.beginPath();
        m.moveTo(p.x + 2, p.y - r * 0.75);
        m.lineTo(p.x + 2, p.y - r * 1.15);
        m.lineTo(p.x + 30, p.y - r);
        m.closePath();
        m.fill();
      }
    });
    // Cloud banks: the fog the hunters come out of.
    for (const b of BANKS) {
      const p = P(b.at);
      cloud(m, p.x - 60, p.y, 0.85, '#e6f2ff', 0.2);
    }
    this.mapBg = cv;
    return cv;
  }

  private drawHud(ctx: Ctx, run: Run, t: number, o: DrawOpts): void {
    const chip = (x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = INK;
      roundRect(ctx, x, y, w, h, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 4;
      ctx.stroke();
    };
    // Score and combo, top left.
    chip(30, 26, 310, 116);
    text(ctx, 'SCORE', 58, 54, 24, '#a9d4ff', 'left');
    const bump = o.still ? 0 : clamp(1 - (t - this.scoreBump) / 0.2);
    text(ctx, run.score.toLocaleString('en-US'), 58, 102, 62 + 10 * bump, bump > 0 ? '#ffe14d' : '#ffffff', 'left', 900);
    const m = multiplier(run.combo);
    if (m > 1) {
      ctx.fillStyle = '#ffcb1f';
      roundRect(ctx, 356, 44, 128, 76, 24);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke();
      text(ctx, `×${m}`, 420, 84, m % 1 && m > 1 && String(m).length > 3 ? 40 : 48, INK, 'center', 900);
    }
    // A duel: the rival's score at this same second, under yours (green while you're ahead).
    if (o.rival) {
      const theirs = rivalScoreAt(o.rival, t);
      inked(ctx, `${o.rival.initials} ${theirs.toLocaleString('en-US')}`, 58, 172, 32, run.score > theirs ? C.good : run.score < theirs ? '#ff9db0' : '#ffffff', 'left');
    }
    // Clock, top centre: it grows and turns red as the storm runs out.
    const left = Math.max(0, RUN_SECONDS - t);
    const hot = left <= 10;
    const beat = hot && !o.still ? Math.max(0, 1 - ((RUN_SECONDS - left) % 1) / 0.35) : 0;
    chip(W / 2 - 150, 20, 300, 128);
    text(ctx, clock(Math.ceil(left)), W / 2, 74, 84 + 14 * beat, hot ? '#ff7a8a' : '#ffffff', 'center', 900);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, W / 2 - 124, 122, 248, 12, 6);
    ctx.fill();
    ctx.fillStyle = run.overtime ? '#ff5d74' : '#5cc8ff';
    roundRect(ctx, W / 2 - 124, 122, Math.max(12, 248 * (left / RUN_SECONDS)), 12, 6);
    ctx.fill();
    if (run.overtime && t - OVERTIME_AT > 1.6 && t >= run.caughtUntil) inked(ctx, 'STORM · POINTS ×2', W / 2, 178, 36, '#ffe14d', 'center');
    // Counts, top right: the two jobs, each with its picture.
    const seen = run.hunters.filter((h) => h.state === 'spotted').length;
    const done = run.hunters.filter((h) => h.state === 'spotted' || h.state === 'caught').length;
    chip(1330, 26, 260, 116);
    drawBug(ctx, 1402, 92, 31, { t: 0, id: 0, big: false, hp: 1, hpMax: 100, ripe: true, left: 0, spoiled: false, hurt: 0, still: true, badge: true });
    text(ctx, 'LAST HITS', 1568, 54, 22, '#a9d4ff', 'right');
    text(ctx, String(run.lastHits), 1568, 102, 58, '#ffe14d', 'right', 900);
    chip(1606, 26, 284, 116);
    drawMini(ctx, 1668, 88, 104, 'sneak');
    text(ctx, 'HUNTERS SEEN', 1868, 54, 20, '#a9d4ff', 'right');
    text(ctx, `${seen}/${done}`, 1868, 102, done > 9 ? 48 : 58, C.good, 'right', 900);
  }

  private drawFx(ctx: Ctx, t: number, nabbed: boolean): void {
    // While Nab fills the lane, only what happens on the map is worth showing.
    const hidden = (x: number) => nabbed && x < MAP.x;
    for (const r of this.rings) {
      if (hidden(r.x)) continue;
      const k = (t - r.born) / 0.5;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 16 * (1 - k) + 2;
      circle(ctx, r.x, r.y, r.r * (0.3 + ease.out(k)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const p of this.particles) {
      if (hidden(p.x)) continue;
      const s = p.r * (1 - (p.life / p.max) ** 2), a = Math.cos(p.spin) * s, b = Math.sin(p.spin) * s;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.x + a, p.y + b);
      ctx.lineTo(p.x - b, p.y + a);
      ctx.lineTo(p.x - a, p.y - b);
      ctx.lineTo(p.x + b, p.y - a);
      ctx.fill();
    }
    for (const f of this.floaters) {
      if (hidden(f.x)) continue;
      const k = (t - f.born) / 1.1;
      ctx.globalAlpha = 1 - k * k * k;
      const pop = 0.7 + 0.3 * ease.outBack(clamp(k * 6));
      inked(ctx, f.s, f.x, f.y - 56 * ease.out(k), f.px * pop, f.color, 'center');
    }
    ctx.globalAlpha = 1;
  }

  /** Nabbed: clouds swallow the lane and Nab pops up, very pleased with himself. */
  private drawCaught(ctx: Ctx, run: Run, t: number, o: DrawOpts): void {
    if (t >= run.caughtUntil) return;
    const age = t - this.caught.from, rest = run.caughtUntil - t;
    const close = o.still ? 1 : ease.out(clamp(age / 0.2)) * ease.out(clamp(rest / 0.25));
    const up = o.still ? 1 : ease.outBack(clamp((age - 0.06) / 0.26)) * ease.out(clamp(rest / 0.22));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 150, W, H);
    ctx.clip();
    // The curtain: rays and cloud, up from below.
    ctx.globalAlpha = Math.min(1, close * 2);
    ctx.drawImage(curtain(), 0, 150 + (1 - close) * 900);
    ctx.globalAlpha = 1;
    const nx = 440, sink = (1 - up) * 760;
    drawNab(ctx, nx, 660 + sink, 470, { mood: 'smug', t: o.still ? 0 : t, look: 0.15, grip: 1000 });
    // He leans on a bank of cloud, paws over the edge.
    const puff = fluff();
    for (const [dx, y, w] of [[-620, 800, 760], [-200, 830, 760], [240, 810, 760], [660, 830, 760], [1080, 820, 760]]) ctx.drawImage(puff, nx + dx, y + (1 - close) * 500, w, w / 2);
    drawPaws(ctx, nx, 868 + sink, 470);
    // What he has to say.
    const talk = o.still ? 1 : ease.outBack(clamp((age - 0.22) / 0.2)) * clamp(rest / 0.2);
    if (talk > 0.02) {
      ctx.save();
      ctx.translate(850, 640);
      ctx.scale(talk, talk);
      ctx.translate(-850, -640);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#3d0a24';
      ctx.lineWidth = 9;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(900, 640);
      ctx.lineTo(800, 676);
      ctx.lineTo(900, 700);
      ctx.lineTo(900, 716);
      ctx.arcTo(900, 756, 940, 756, 40);
      ctx.lineTo(1370, 756);
      ctx.arcTo(1410, 756, 1410, 716, 40);
      ctx.lineTo(1410, 550);
      ctx.arcTo(1410, 510, 1370, 510, 40);
      ctx.lineTo(940, 510);
      ctx.arcTo(900, 510, 900, 550, 40);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const [a, b] = TAUNTS[this.caught.line];
      text(ctx, a, 1155, 600, 54, '#3d0a24', 'center', 900);
      text(ctx, b, 1155, 668, 54, '#3d0a24', 'center', 900);
      ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(985, 350);
    ctx.rotate(-0.05);
    const slam = o.still ? 1 : 1 + 0.7 * (1 - ease.out(clamp(age / 0.18)));
    ctx.globalAlpha = clamp(age / 0.08) * clamp(rest / 0.2);
    ctx.scale(slam, slam);
    ctx.drawImage(this.nabbedSign(), -470, -150);
    ctx.restore();
  }

  /** The big word, painted once: thick outlines are the slowest thing here to draw every frame. */
  private nabbedSign(): HTMLCanvasElement {
    if (this.sign) return this.sign;
    this.sign = document.createElement('canvas');
    this.sign.width = 940;
    this.sign.height = 330;
    const g = this.sign.getContext('2d')!;
    inked(g, 'NABBED!', 470, 140, 178, '#ff4a55', 'center', '#ffffff', 46);
    inked(g, 'NABBED!', 470, 140, 178, '#ff4a55', 'center', '#3d0a24', 16);
    inked(g, `−${-SCORE.caught} points`, 640, 272, 62, '#ffffff', 'center', '#3d0a24');
    return this.sign;
  }

  private drawHints(ctx: Ctx, run: Run, t: number, o: DrawOpts): void {
    const bob = o.still ? 0 : Math.sin(o.now * 6) * 10;
    if (run.lastHits < 2 && t < 14 && t >= run.caughtUntil) {
      const ripe = run.drones.find((d) => d.state === 'ripe' && !d.spoiled);
      if (ripe) {
        const p = dronePos(ripe, t), top = p.y - 190 + bob;
        inked(ctx, 'CLICK IT NOW!', clamp(p.x, 330, 1100), top - 74, 74, '#ffe14d', 'center');
        ctx.fillStyle = '#ffe14d';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 8;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - 34, top - 22);
        ctx.lineTo(p.x + 34, top - 22);
        ctx.lineTo(p.x, top + 30);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      } else {
        inked(ctx, 'Wait for one to turn GOLD…', 760, 250, 56, '#ffffff', 'center');
      }
    }
    const first = run.hunters[0];
    if (first && first.state === 'active' && !this.firstHunterSeen) {
      const ax = MAP.x - 60 + bob, ay = 950;
      inked(ctx, 'HUNTER ON THE MAP!', ax - 150, ay - 14, 72, '#ff6a75', 'right', '#ffffff', 22);
      inked(ctx, 'click him before he gets you', ax - 150, ay + 50, 36, '#ffffff', 'right');
      ctx.fillStyle = '#ff4a55';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 12;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ax - 120, ay - 26);
      ctx.lineTo(ax - 50, ay - 26);
      ctx.lineTo(ax - 50, ay - 62);
      ctx.lineTo(ax + 20, ay);
      ctx.lineTo(ax - 50, ay + 62);
      ctx.lineTo(ax - 50, ay + 26);
      ctx.lineTo(ax - 120, ay + 26);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
  }

  /** Thirty seconds left: a slanted band across the sky, above the fight so it hides nothing. */
  private stormBanner(ctx: Ctx, age: number, o: DrawOpts): void {
    const k = o.still ? clamp(age / 0.2) : ease.out(clamp(age / 0.25)), out = clamp((1.8 - age) / 0.25);
    ctx.save();
    ctx.globalAlpha = out;
    if (!o.still) ctx.translate((1 - k) * -W, 0);
    ctx.fillStyle = '#ff4a55';
    ctx.beginPath();
    ctx.moveTo(0, 196);
    ctx.lineTo(1440, 176);
    ctx.lineTo(1400, 316);
    ctx.lineTo(0, 336);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.translate(760, 258);
    ctx.rotate(-0.014);
    drawMini(ctx, -590, 0, 170, 'smug');
    inked(ctx, 'STORM! POINTS ×2', 20, 4, 104, '#ffffff', 'center', '#3d0a24', 18);
    ctx.restore();
  }

  private drawCursor(ctx: Ctx, p: Pt): void {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#06122b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y + 34);
    ctx.lineTo(p.x + 9, p.y + 26);
    ctx.lineTo(p.x + 16, p.y + 40);
    ctx.lineTo(p.x + 22, p.y + 37);
    ctx.lineTo(p.x + 15, p.y + 23);
    ctx.lineTo(p.x + 26, p.y + 23);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

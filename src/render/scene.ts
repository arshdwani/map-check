// Draws one run: sky, the lane fight, the HUD and the minimap. Holds only visual state (particles, floating text,
// bolts); the game state is the sim's `Run`.

import { BIG_R, DRONE_R, H, LANE, LAST_HIT_DMG, MAP, OVERTIME_AT, RUN_SECONDS, W } from '../core/config.ts';
import { dronePos, hunterPos, mapToScreen, multiplier, type Drone, type GameEvent, type Run } from '../core/sim.ts';
import { BANKS, BRIDGES, ISLANDS, PLAYER, ROUTES, along, type Pt } from '../core/skymap.ts';
import { clock } from '../core/stats.ts';
import { C, circle, clamp, cloud, ease, glow, roundRect, text, type Ctx } from './paint.ts';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number }
interface Floater { x: number; y: number; s: string; color: string; born: number; px: number }
interface Bolt { from: Pt; to: Pt; born: number }
interface Ring { x: number; y: number; born: number; color: string; r: number }

const ALLIES: readonly Pt[] = [{ x: 330, y: 410 }, { x: 230, y: 530 }, { x: 330, y: 650 }];
const MAX_PARTICLES = 400;

export interface DrawOpts {
  now: number; // real seconds, for idle animation
  hints: boolean;
  cursor?: Pt | null; // the attract bot's cursor
}

export class Scene {
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private bolts: Bolt[] = [];
  private rings: Ring[] = [];
  private gone = new Map<number, { t: number; taken: boolean }>();
  private bg: HTMLCanvasElement | null = null;
  private mapBg: HTMLCanvasElement | null = null;
  private firstHunterSeen = false;

  reset(): void {
    this.particles = [];
    this.floaters = [];
    this.bolts = [];
    this.rings = [];
    this.gone.clear();
    this.firstHunterSeen = false;
  }

  onEvent(e: GameEvent, run: Run): void {
    switch (e.type) {
      case 'allyHit': {
        const d = run.drones[e.drone];
        this.bolts.push({ from: ALLIES[(e.drone + d.hitIdx) % ALLIES.length], to: dronePos(d, e.t), born: e.t });
        break;
      }
      case 'lastHit': {
        this.gone.set(e.drone, { t: e.t, taken: true });
        this.burst(e.x, e.y, e.big ? 34 : 22, C.gold, 520);
        this.float(e.x, e.y - 56, `+${e.gain}`, C.goldHot, e.t, e.big ? 54 : 44);
        const m = multiplier(e.combo);
        if (e.combo >= 3 && e.combo % 3 === 0) this.float(e.x, e.y - 104, `×${m} COMBO`, C.c9Soft, e.t, 30);
        this.rings.push({ x: e.x, y: e.y, born: e.t, color: C.gold, r: e.big ? 90 : 70 });
        break;
      }
      case 'missed':
        this.gone.set(e.drone, { t: e.t, taken: false });
        this.burst(e.x, e.y, 10, '#7d8db0', 220);
        this.float(e.x, e.y - 50, 'missed', C.dim, e.t, 26);
        break;
      case 'whiff':
        this.float(e.x, e.y - 40, 'TOO EARLY · spoiled', C.hunterGlow, e.t, 30);
        this.burst(e.x, e.y, 8, '#6b7795', 200);
        break;
      case 'spot': {
        const p = mapToScreen(e.at);
        this.rings.push({ x: p.x, y: p.y, born: e.t, color: C.good, r: 60 });
        this.float(p.x, p.y - 36, `+${e.gain}`, C.good, e.t, 34);
        this.burst(p.x, p.y, 14, C.good, 260);
        this.firstHunterSeen = true;
        break;
      }
      case 'caught': {
        const p = mapToScreen(PLAYER);
        this.rings.push({ x: p.x, y: p.y, born: e.t, color: C.hunter, r: 90 });
        this.firstHunterSeen = true;
        break;
      }
      case 'falseCall':
        if (e.at) this.float(mapToScreen(e.at).x, mapToScreen(e.at).y - 24, 'nothing there', C.hunterGlow, e.t, 24);
        else this.float(MAP.x + MAP.size / 2, MAP.y - 70, 'no hunter on the map', C.hunterGlow, e.t, 26);
        break;
      default:
        break;
    }
  }

  private burst(x: number, y: number, n: number, color: string, speed: number): void {
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 0, max: 0.5 + Math.random() * 0.4, color, r: 3 + Math.random() * 4 });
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
      p.vy += 900 * dt;
      p.vx *= 0.98;
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
  }

  draw(ctx: Ctx, run: Run, o: DrawOpts): void {
    const t = run.t;
    this.drawSky(ctx, o.now);
    this.drawLane(ctx, run, t, o.now);
    this.drawMap(ctx, run, t, o.now);
    this.drawHud(ctx, run, t);
    this.drawFx(ctx, t);
    this.drawCaught(ctx, run, t);
    if (o.hints) this.drawHints(ctx, run, t, o.now);
    if (run.overtime && t - OVERTIME_AT < 1.6) this.banner(ctx, 'OVERTIME · POINTS ×2', t - OVERTIME_AT, C.gold);
    if (o.cursor) this.drawCursor(ctx, o.cursor);
    // Drop old visual state so a long booth day never accumulates.
    this.floaters = this.floaters.filter((f) => t - f.born < 1.1 && t >= f.born);
    this.bolts = this.bolts.filter((b) => t - b.born < 0.14 && t >= b.born);
    this.rings = this.rings.filter((r) => t - r.born < 0.6 && t >= r.born);
  }

  private drawSky(ctx: Ctx, now: number): void {
    if (!this.bg) {
      this.bg = document.createElement('canvas');
      this.bg.width = W;
      this.bg.height = H;
      const b = this.bg.getContext('2d')!;
      const g = b.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, C.skyTop);
      g.addColorStop(0.55, C.skyMid);
      g.addColorStop(1, C.skyLow);
      b.fillStyle = g;
      b.fillRect(0, 0, W, H);
      for (let i = 0; i < 70; i++) {
        b.globalAlpha = 0.25 + (i % 5) * 0.1;
        b.fillStyle = '#ffffff';
        b.fillRect((i * 397) % W, (i * 211) % 260, 2, 2);
      }
      b.globalAlpha = 1;
    }
    ctx.drawImage(this.bg, 0, 0);
    // Slow parallax clouds.
    for (let i = 0; i < 7; i++) {
      const speed = 8 + i * 3;
      const x = ((i * 331 + now * speed) % (W + 400)) - 300;
      cloud(ctx, x, 160 + ((i * 137) % 700), 0.9 + (i % 3) * 0.5, '#cfe6ff', 0.05 + (i % 3) * 0.025);
    }
  }

  private drawLane(ctx: Ctx, run: Run, t: number, now: number): void {
    // The sky bridge the fight happens on.
    ctx.save();
    const g = ctx.createLinearGradient(0, LANE.y + 120, 0, LANE.y + LANE.h - 40);
    g.addColorStop(0, 'rgba(127, 208, 255, 0.10)');
    g.addColorStop(1, 'rgba(127, 208, 255, 0.02)');
    ctx.fillStyle = g;
    roundRect(ctx, LANE.x, LANE.y + 110, LANE.w, LANE.h - 150, 60);
    ctx.fill();
    ctx.strokeStyle = 'rgba(127, 208, 255, 0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Ally drones on the left, firing.
    for (let i = 0; i < ALLIES.length; i++) {
      const a = ALLIES[i];
      this.drawAlly(ctx, a.x, a.y + Math.sin(now * 2 + i) * 6);
    }
    for (const b of this.bolts) {
      const k = (t - b.born) / 0.14;
      ctx.strokeStyle = `rgba(127, 208, 255, ${0.9 * (1 - k)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.from.x + 30, b.from.y);
      ctx.lineTo(b.from.x + 30 + (b.to.x - b.from.x - 30) * Math.min(1, k * 2.2), b.from.y + (b.to.y - b.from.y) * Math.min(1, k * 2.2));
      ctx.stroke();
    }

    // Enemy drones, back to front.
    const shown = run.drones.filter((d) => d.state === 'walking' || d.state === 'fighting' || d.state === 'ripe' || (this.gone.has(d.id) && t - this.gone.get(d.id)!.t < 0.35));
    shown.sort((a, b) => dronePos(a, t).y - dronePos(b, t).y);
    for (const d of shown) this.drawDrone(ctx, d, t, now);
  }

  private drawAlly(ctx: Ctx, x: number, y: number): void {
    glow(ctx, x, y, 60, 'rgba(30,167,242,0.35)');
    ctx.fillStyle = C.ally;
    roundRect(ctx, x - 34, y - 26, 68, 52, 24);
    ctx.fill();
    ctx.fillStyle = C.c9;
    roundRect(ctx, x - 4, y - 10, 34, 16, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(127, 208, 255, 0.8)';
    ctx.fillRect(x - 30, y + 26, 18, 6);
    ctx.fillRect(x + 12, y + 26, 18, 6);
  }

  private drawDrone(ctx: Ctx, d: Drone, t: number, now: number): void {
    const p = dronePos(d, t);
    const r = d.big ? BIG_R - 12 : DRONE_R - 12;
    const gone = this.gone.get(d.id);
    let scale = 1, alpha = 1;
    if (gone) {
      const k = clamp((t - gone.t) / 0.35);
      scale = gone.taken ? 1 + 0.5 * ease.out(k) : 1 - 0.4 * k;
      alpha = 1 - k;
    }
    const ripe = d.state === 'ripe' && !d.spoiled;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.scale(scale, scale);
    if (ripe) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 14);
      glow(ctx, 0, 0, r * 2.6, 'rgba(255, 201, 60, 0.75)', 0.6 + 0.4 * pulse);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 5;
      circle(ctx, 0, 0, r + 14 + pulse * 6);
      ctx.stroke();
    }
    // Thruster.
    ctx.fillStyle = C.ember;
    ctx.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(now * 30 + d.id));
    ctx.beginPath();
    ctx.moveTo(-8, r * 0.75);
    ctx.lineTo(8, r * 0.75);
    ctx.lineTo(0, r * 0.75 + 16);
    ctx.fill();
    ctx.globalAlpha = alpha;
    // Body.
    ctx.fillStyle = ripe ? '#6a4a1c' : C.storm;
    roundRect(ctx, -r, -r * 0.8, r * 2, r * 1.6, r * 0.7);
    ctx.fill();
    ctx.strokeStyle = ripe ? C.gold : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (d.big) {
      ctx.fillStyle = C.stormDark;
      ctx.fillRect(-r * 0.8, -r * 0.95, r * 1.6, 10);
    }
    // Visor and eye (looking left, at the allies).
    ctx.fillStyle = C.stormDark;
    roundRect(ctx, -r * 0.8, -r * 0.3, r * 1.3, r * 0.6, r * 0.3);
    ctx.fill();
    ctx.fillStyle = ripe ? C.goldHot : C.ember;
    circle(ctx, -r * 0.35, 0, r * 0.2);
    ctx.fill();
    // Health bar with the last-hit line.
    const bw = d.big ? 110 : 80, bh = 12, bx = -bw / 2, by = -r - 30;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx, bx - 3, by - 3, bw + 6, bh + 6, 6);
    ctx.fill();
    const k = Math.max(0, d.hp) / d.maxHp;
    ctx.fillStyle = d.spoiled ? '#6b7795' : ripe ? C.gold : '#ff6b5e';
    roundRect(ctx, bx, by, Math.max(2, bw * k), bh, 4);
    ctx.fill();
    const lx = bx + bw * (LAST_HIT_DMG / d.maxHp);
    ctx.fillStyle = ripe ? C.goldHot : 'rgba(255, 241, 184, 0.9)';
    ctx.fillRect(lx - 1.5, by - 5, 3, bh + 10);
    ctx.restore();
  }

  private drawMap(ctx: Ctx, run: Run, t: number, now: number): void {
    const { x, y, size } = MAP;
    ctx.save();
    // Panel.
    ctx.fillStyle = C.panel;
    roundRect(ctx, x - 14, y - 52, size + 28, size + 66, 26);
    ctx.fill();
    ctx.strokeStyle = C.panelLine;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, 'MAP', x + 4, y - 26, 28, C.c9Soft, 'left');
    text(ctx, 'click a hunter · or SPACE', x + size - 2, y - 26, 20, C.dim, 'right', 600);
    roundRect(ctx, x, y, size, size, 18);
    ctx.clip();
    ctx.drawImage(this.mapLayer(), x, y, size, size);
    const S = (p: Pt) => ({ x: x + p.x * size, y: y + p.y * size });
    // You.
    const me = S(PLAYER);
    const pulse = (now * 1.4) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - pulse)})`;
    ctx.lineWidth = 3;
    circle(ctx, me.x, me.y, 14 + pulse * 26);
    ctx.stroke();
    ctx.fillStyle = C.ink;
    circle(ctx, me.x, me.y, 11);
    ctx.fill();
    ctx.fillStyle = C.c9;
    circle(ctx, me.x, me.y, 6);
    ctx.fill();
    text(ctx, 'YOU', me.x, me.y + 30, 18, C.ink, 'center');
    // Hunters.
    for (const h of run.hunters) {
      if (h.state !== 'active') continue;
      const k = (t - h.spawnT) / h.travel;
      const route = ROUTES[h.bank];
      // Route ahead, faint.
      ctx.setLineDash([6, 10]);
      ctx.strokeStyle = 'rgba(255, 77, 94, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const q = S(along(route, k + ((1 - k) * i) / 12));
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const p = S(hunterPos(h, t));
      const appear = ease.outBack(clamp((t - h.spawnT) / 0.3));
      glow(ctx, p.x, p.y, 46, 'rgba(255, 77, 94, 0.55)', 0.8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(appear, appear);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = C.hunter;
      roundRect(ctx, -15, -15, 30, 30, 6);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      text(ctx, '!', p.x, p.y + 1, 24, '#ffffff', 'center', 900);
    }
    // Caught flash.
    if (t < run.caughtUntil) {
      ctx.fillStyle = `rgba(255, 77, 94, ${0.25 * clamp((run.caughtUntil - t) / 0.8)})`;
      ctx.fillRect(x, y, size, size);
    }
    ctx.restore();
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

  private drawHud(ctx: Ctx, run: Run, t: number): void {
    // Score and combo, top left.
    text(ctx, 'SCORE', 70, 58, 22, C.dim, 'left');
    text(ctx, String(run.score), 70, 108, 64, C.ink, 'left', 900);
    const m = multiplier(run.combo);
    if (m > 1) text(ctx, `×${m}  combo ${run.combo}`, 72, 152, 26, C.gold, 'left');
    // Clock, top centre.
    const left = Math.max(0, RUN_SECONDS - t);
    const hot = left <= 10;
    text(ctx, clock(Math.ceil(left)), W / 2, 84, 72, hot ? C.hunter : C.ink, 'center', 900);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, W / 2 - 220, 136, 440, 8, 4);
    ctx.fill();
    ctx.fillStyle = run.overtime ? C.gold : C.c9;
    roundRect(ctx, W / 2 - 220, 136, 440 * (left / RUN_SECONDS), 8, 4);
    ctx.fill();
    if (run.overtime) text(ctx, 'OVERTIME ×2', W / 2, 166, 22, C.gold, 'center');
    // Counts, top right.
    const seen = run.hunters.filter((h) => h.state === 'spotted').length;
    const gone = run.hunters.filter((h) => h.state === 'spotted' || h.state === 'caught').length;
    text(ctx, 'LAST HITS', W - 400, 58, 22, C.dim, 'left');
    text(ctx, String(run.lastHits), W - 400, 104, 52, C.gold, 'left', 900);
    text(ctx, 'HUNTERS SEEN', W - 210, 58, 22, C.dim, 'left');
    text(ctx, `${seen}/${gone}`, W - 210, 104, 52, C.good, 'left', 900);
  }

  private drawFx(ctx: Ctx, t: number): void {
    for (const r of this.rings) {
      const k = (t - r.born) / 0.6;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 6 * (1 - k) + 1;
      circle(ctx, r.x, r.y, r.r * (0.3 + ease.out(k)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const p of this.particles) {
      ctx.globalAlpha = 1 - p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r);
    }
    ctx.globalAlpha = 1;
    for (const f of this.floaters) {
      const k = (t - f.born) / 1.1;
      ctx.globalAlpha = 1 - k * k;
      text(ctx, f.s, f.x, f.y - 50 * ease.out(k), f.px, f.color, 'center', 900);
    }
    ctx.globalAlpha = 1;
  }

  private drawCaught(ctx: Ctx, run: Run, t: number): void {
    if (t >= run.caughtUntil) return;
    const started = run.caughtUntil - 1.6;
    const k = clamp((t - started) / 0.25), out = clamp((run.caughtUntil - t) / 0.35);
    const a = Math.min(k, out);
    ctx.save();
    ctx.beginPath();
    ctx.rect(LANE.x - 40, LANE.y, LANE.w + 160, LANE.h);
    ctx.clip();
    ctx.fillStyle = `rgba(226, 238, 255, ${0.82 * a})`;
    ctx.fillRect(LANE.x - 40, LANE.y, LANE.w + 160, LANE.h);
    for (let i = 0; i < 9; i++) {
      const cx = LANE.x - 200 + ((i * 173 + (t - started) * 700) % (LANE.w + 300));
      cloud(ctx, cx, LANE.y + 80 + ((i * 97) % (LANE.h - 120)), 1.6, '#ffffff', 0.7 * a);
    }
    ctx.restore();
    ctx.globalAlpha = a;
    text(ctx, 'CAUGHT!', LANE.x + LANE.w / 2, LANE.y + LANE.h / 2 - 30, 120, C.hunter, 'center', 900);
    text(ctx, 'A hunter reached you unseen. Check the map!', LANE.x + LANE.w / 2, LANE.y + LANE.h / 2 + 50, 34, '#2b3d66', 'center');
    ctx.globalAlpha = 1;
  }

  private drawHints(ctx: Ctx, run: Run, t: number, now: number): void {
    const pulse = 0.65 + 0.35 * Math.sin(now * 8);
    if (run.lastHits < 2 && t < 14) {
      const ripe = run.drones.find((d) => d.state === 'ripe' && !d.spoiled);
      ctx.globalAlpha = pulse;
      text(ctx, ripe ? 'CLICK IT NOW' : 'Click a drone when it glows gold', LANE.x + LANE.w / 2 - 40, LANE.y + 70, 38, C.gold, 'center');
      ctx.globalAlpha = 1;
      if (ripe) {
        const p = dronePos(ripe, t);
        ctx.strokeStyle = C.gold;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x, LANE.y + 100);
        ctx.lineTo(p.x, p.y - 80);
        ctx.stroke();
      }
    }
    const first = run.hunters[0];
    if (first && first.state === 'active' && !this.firstHunterSeen) {
      const ax = MAP.x - 210, ay = MAP.y + MAP.size / 2;
      ctx.globalAlpha = pulse;
      text(ctx, 'MAP!', ax - 20, ay - 30, 72, C.hunter, 'center', 900);
      text(ctx, 'hunter coming', ax - 20, ay + 26, 26, C.hunterGlow, 'center');
      ctx.strokeStyle = C.hunter;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(ax + 70, ay);
      ctx.lineTo(ax + 170, ay);
      ctx.lineTo(ax + 145, ay - 22);
      ctx.moveTo(ax + 170, ay);
      ctx.lineTo(ax + 145, ay + 22);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  banner(ctx: Ctx, s: string, age: number, color: string): void {
    const k = clamp(age / 0.25), out = clamp((1.6 - age) / 0.3);
    ctx.globalAlpha = Math.min(k, out);
    ctx.fillStyle = 'rgba(6, 18, 43, 0.75)';
    ctx.fillRect(0, H / 2 - 70, W, 140);
    text(ctx, s, W / 2, H / 2, 72, color, 'center', 900);
    ctx.globalAlpha = 1;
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

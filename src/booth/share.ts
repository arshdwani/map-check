// The take-home card: a run's numbers packed into the hash of a static page (card.html), so a phone can open it from
// the QR on the score card. Nothing is sent anywhere: the numbers live in the link itself.

export interface Share {
  initials: string;
  score: number;
  title: string;
  spotted: number;
  hunters: number;
  avgSpot: number; // s
  proAvgSpot: number; // s, the pro bot on the same run
  lastHits: number;
  ripeTotal: number;
  bestCombo: number;
  day: string; // YYYY-MM-DD, local
}

const VERSION = 'v1';

/** The hash part of the share link, e.g. `v1,SKY,2757,Map%20Reader,17,17,2.2,1.0,46,56,19,2026-12-16`. */
export function shareHash(s: Share): string {
  const f = [VERSION, s.initials, s.score, s.title, s.spotted, s.hunters, s.avgSpot.toFixed(1), s.proAvgSpot.toFixed(1),
    s.lastHits, s.ripeTotal, s.bestCombo, s.day];
  return f.map((x) => encodeURIComponent(String(x))).join(',');
}

/** Read a share link's hash back. Anything malformed gives null (the page then just invites you to play). */
export function parseShare(hash: string): Share | null {
  const f = hash.replace(/^#/, '').split(',').map((x) => {
    try {
      return decodeURIComponent(x);
    } catch {
      return '';
    }
  });
  if (f.length !== 12 || f[0] !== VERSION) return null;
  // Only the plain decimals shareHash writes: Number() alone would read '' as 0 and accept ' 5', '1e3' or '0x10'.
  const COUNT = /^\d+$/, SECONDS = /^\d+(\.\d+)?$/;
  if (![2, 4, 5, 8, 9, 10].every((i) => COUNT.test(f[i])) || ![6, 7].every((i) => SECONDS.test(f[i]))) return null;
  const n = (i: number) => Number(f[i]);
  const s: Share = {
    initials: f[1].replace(/[^A-Z?]/g, '').slice(0, 3), score: n(2), title: f[3].slice(0, 24), spotted: n(4), hunters: n(5),
    avgSpot: n(6), proAvgSpot: n(7), lastHits: n(8), ripeTotal: n(9), bestCombo: n(10), day: f[11],
  };
  const nums = [s.score, s.spotted, s.hunters, s.avgSpot, s.proAvgSpot, s.lastHits, s.ripeTotal, s.bestCombo];
  if (nums.some((x) => !Number.isFinite(x) || x < 0) || s.spotted > s.hunters || s.lastHits > s.ripeTotal) return null;
  if (!s.title || !/^\d{4}-\d{2}-\d{2}$/.test(s.day)) return null;
  return s;
}

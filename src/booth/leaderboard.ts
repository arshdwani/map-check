// The booth leaderboard. Scores live on the booth machine only (localStorage), so the board works with no Wi-Fi.
// The pure functions here (ranking, day boundaries, pruning, CSV) are what the tests pin down; `LocalBoard` is the
// thin storage layer used by the game and by board.html.

export interface Entry {
  id: string;
  initials: string;
  score: number;
  /** Local calendar day the run finished on, YYYY-MM-DD: the "daily top score" resets at local midnight. */
  day: string;
  /** Epoch ms when the run finished. */
  at: number;
  /** Skill stats shown on the board (e.g. awareness %, reaction ms). */
  stats: Record<string, number>;
}

export interface BoardStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const BOARD_KEY = 'mapcheck.board.v1';
export const MAX_ENTRIES = 4000;
const INITIALS = /^[A-Z0-9]{1,3}$/;

export function localDay(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Upper-case, strip anything that isn't A–Z/0–9, and fall back to "???" so the board never shows blanks. */
export function cleanInitials(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return INITIALS.test(s) ? s : '???';
}

/**
 * Made-up players (the recording scripts fill an empty board with entries whose ids are seed0, seed1, …). Every screen
 * that shows one says "sample scores", so nobody takes them for real visitors.
 */
export const isSample = (e: Entry): boolean => /^seed\d+$/.test(e.id);
export const SAMPLE_LABEL = 'sample scores';

/** Higher score first; ties go to whoever got there first (earlier finish). */
export function rank(entries: readonly Entry[]): Entry[] {
  return [...entries].sort((a, b) => b.score - a.score || a.at - b.at);
}

export function topForDay(entries: readonly Entry[], day: string, n = 10): Entry[] {
  return rank(entries.filter((e) => e.day === day)).slice(0, n);
}

export function topAllTime(entries: readonly Entry[], n = 10): Entry[] {
  return rank(entries).slice(0, n);
}

/** 1-based place a score would take today (before it is saved). */
export function placeFor(entries: readonly Entry[], day: string, score: number): number {
  return entries.filter((e) => e.day === day && e.score >= score).length + 1;
}

/** Today's "Sharpest eyes": best map awareness, ties to the higher score, then the earlier run. */
export function eyesForDay(entries: readonly Entry[], day: string, n = 5): Entry[] {
  return entries
    .filter((e) => e.day === day && typeof e.stats.awareness === 'number')
    .sort((a, b) => b.stats.awareness - a.stats.awareness || b.score - a.score || a.at - b.at)
    .slice(0, n);
}

export function eyesPlaceFor(entries: readonly Entry[], day: string, awareness: number): number {
  return entries.filter((e) => e.day === day && (e.stats.awareness ?? -1) >= awareness).length + 1;
}

/**
 * Keep the store bounded during a long event: drop the oldest entries past `max`, but never an entry that is in the
 * all-time top 50 or today's top 50.
 */
export function prune(entries: readonly Entry[], max: number, today: string): Entry[] {
  if (entries.length <= max) return [...entries];
  const keep = new Set<string>([...topAllTime(entries, 50), ...topForDay(entries, today, 50)].map((e) => e.id));
  const rest = [...entries].filter((e) => !keep.has(e.id)).sort((a, b) => b.at - a.at);
  const room = Math.max(0, max - keep.size);
  const kept = new Set([...keep, ...rest.slice(0, room).map((e) => e.id)]);
  return entries.filter((e) => kept.has(e.id));
}

/** Parse what is in storage, dropping anything malformed instead of crashing the booth. */
export function parseEntries(raw: string | null): Entry[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.filter(
    (e): e is Entry =>
      !!e && typeof e === 'object' &&
      typeof e.id === 'string' && typeof e.initials === 'string' &&
      typeof e.score === 'number' && Number.isFinite(e.score) &&
      typeof e.day === 'string' && typeof e.at === 'number' &&
      !!e.stats && typeof e.stats === 'object',
  );
}

export function toCsv(entries: readonly Entry[]): string {
  const statKeys = [...new Set(entries.flatMap((e) => Object.keys(e.stats)))].sort();
  const head = ['day', 'time', 'initials', 'score', ...statKeys].join(',');
  const rows = rank(entries).map((e) =>
    [e.day, new Date(e.at).toISOString(), e.initials, e.score, ...statKeys.map((k) => e.stats[k] ?? '')].join(','),
  );
  return [head, ...rows].join('\n') + '\n';
}

export class LocalBoard {
  private readonly store: BoardStore;
  private readonly key: string;

  constructor(store: BoardStore, key = BOARD_KEY) {
    this.store = store;
    this.key = key;
  }

  all(): Entry[] {
    return parseEntries(this.store.get(this.key));
  }

  add(entry: Omit<Entry, 'id' | 'day'> & { id?: string }): Entry {
    const full: Entry = {
      ...entry,
      id: entry.id ?? `${entry.at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      initials: cleanInitials(entry.initials),
      day: localDay(entry.at),
    };
    const next = prune([...this.all(), full], MAX_ENTRIES, full.day);
    this.write(next);
    return full;
  }

  /** Operator action: forget today's scores (e.g. after a staff test run). */
  clearDay(day: string): number {
    const all = this.all();
    const left = all.filter((e) => e.day !== day);
    this.write(left);
    return all.length - left.length;
  }

  clearAll(): void {
    this.store.remove(this.key);
  }

  private write(entries: Entry[]): void {
    try {
      this.store.set(this.key, JSON.stringify(entries));
    } catch {
      // Storage full: keep the top of the board and today's runs, drop the rest, try once more.
      const today = entries.length ? entries[entries.length - 1].day : '';
      this.store.set(this.key, JSON.stringify(prune(entries, 500, today)));
    }
  }
}

export function browserStore(): BoardStore {
  return {
    get: (k) => localStorage.getItem(k),
    set: (k, v) => localStorage.setItem(k, v),
    remove: (k) => localStorage.removeItem(k),
  };
}

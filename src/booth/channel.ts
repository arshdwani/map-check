// Live link from the game window to the booth's second monitor (board.html). BroadcastChannel works between windows
// of the same browser on one machine, with no network at all.

export type Phase = 'attract' | 'countdown' | 'play' | 'results';

/** A duel in progress, as the board shows it: the rival's initials, their score at this moment, hunters seen sooner. */
export interface DuelLive { rival: string; rivalScore: number; sooner: number; later: number }

export type BoardMsg =
  | { type: 'phase'; phase: Phase }
  | { type: 'live'; t: number; score: number; lastHits: number; seen: number; resolved: number; hunting: number; duel?: DuelLive }
  | { type: 'hunter' }
  | { type: 'spot'; delay: number; rival?: string }
  | { type: 'caught'; rival?: string }
  | { type: 'result'; score: number; awareness: number; spotted: number; hunters: number; title: string; initials: string | null; place: number; duel?: { rival: string; rivalScore: number; winner: 'you' | 'rival' | 'draw'; sooner: number; later: number } }
  | { type: 'saved'; initials?: string }
  /** Who the next player will duel (null: nobody, a normal run). */
  | { type: 'rival'; rival: { initials: string; score: number } | null };

export const CHANNEL = 'mapcheck-booth';

export function openChannel(onMsg?: (m: BoardMsg) => void): { post: (m: BoardMsg) => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') return { post: () => {}, close: () => {} };
  const ch = new BroadcastChannel(CHANNEL);
  if (onMsg) ch.onmessage = (e: MessageEvent<BoardMsg>) => onMsg(e.data);
  return { post: (m) => ch.postMessage(m), close: () => ch.close() };
}

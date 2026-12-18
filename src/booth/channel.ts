// Live link from the game window to the booth's second monitor (board.html). BroadcastChannel works between windows
// of the same browser on one machine, with no network at all.

export type Phase = 'attract' | 'countdown' | 'play' | 'results';

export type BoardMsg =
  | { type: 'phase'; phase: Phase }
  | { type: 'live'; t: number; score: number; lastHits: number; seen: number; resolved: number; hunting: number }
  | { type: 'hunter' }
  | { type: 'spot'; delay: number }
  | { type: 'caught' }
  | { type: 'result'; score: number; awareness: number; spotted: number; hunters: number; title: string; initials: string | null; place: number }
  | { type: 'saved' };

export const CHANNEL = 'mapcheck-booth';

export function openChannel(onMsg?: (m: BoardMsg) => void): { post: (m: BoardMsg) => void; close: () => void } {
  if (typeof BroadcastChannel === 'undefined') return { post: () => {}, close: () => {} };
  const ch = new BroadcastChannel(CHANNEL);
  if (onMsg) ch.onmessage = (e: MessageEvent<BoardMsg>) => onMsg(e.data);
  return { post: (m) => ch.postMessage(m), close: () => ch.close() };
}

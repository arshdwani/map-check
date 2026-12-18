// The take-home card: rebuilds a run's score card from the link's hash. Text only, never HTML.

import './card.css';
import { parseShare } from './booth/share.ts';

const byId = (id: string): HTMLElement => document.getElementById(id)!;
const s = parseShare(location.hash);

if (s) {
  const set = (id: string, text: string) => (byId(id).textContent = text);
  set('ini', s.initials || '???');
  set('day', new Date(`${s.day}T12:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }));
  set('title', s.title);
  set('score', s.score.toLocaleString('en-US'));
  set('eyes', `${s.spotted}/${s.hunters}`);
  set('eyes-s', s.spotted ? `seen ${s.avgSpot.toFixed(1)} s after they appeared` : 'none seen: look bottom-right');
  set('hands', `${s.lastHits}/${s.ripeTotal}`);
  set('hands-s', `best combo ${s.bestCombo}`);
  set('pro', s.spotted && s.avgSpot > s.proAvgSpot + 0.3
    ? `The pro bot played your exact run and saw each hunter ${s.proAvgSpot.toFixed(1)} s in. Next time: glance ${(s.avgSpot - s.proAvgSpot).toFixed(1)} s sooner.`
    : s.spotted
      ? `The pro bot played your exact run and saw each hunter ${s.proAvgSpot.toFixed(1)} s in. You kept up.`
      : 'The pro bot played your exact run and saw the hunters coming. Next time, check the map every few seconds.');
  document.title = `${s.initials || 'My'} Map Check card: ${s.title}, ${s.score}`;
  byId('card').hidden = false;
  const share = byId('share');
  if ('share' in navigator) {
    share.hidden = false;
    share.addEventListener('click', () => {
      void navigator.share({ title: document.title, text: `I scored ${s.score} in Map Check (${s.title}). Can you check the map faster?`, url: location.href }).catch(() => {});
    });
  }
}

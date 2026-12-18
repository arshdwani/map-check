import { describe, expect, it } from 'vitest';
import { qrEncode } from '../src/booth/qr.ts';
import { parseShare, shareHash, type Share } from '../src/booth/share.ts';

const card: Share = {
  initials: 'SKY', score: 2757, title: 'Map Reader', spotted: 16, hunters: 17, avgSpot: 2.24, proAvgSpot: 1.02,
  lastHits: 46, ripeTotal: 56, bestCombo: 19, day: '2026-12-16',
};

describe('the take-home link', () => {
  it('round-trips a score card through the hash', () => {
    const hash = shareHash(card);
    expect(hash).toBe('v1,SKY,2757,Map%20Reader,16,17,2.2,1.0,46,56,19,2026-12-16');
    expect(parseShare(`#${hash}`)).toEqual({ ...card, avgSpot: 2.2, proAvgSpot: 1.0 });
  });

  it('turns anything malformed into null, never into a fake card', () => {
    const ok = shareHash(card);
    expect(parseShare('')).toBeNull();
    expect(parseShare('#v2,' + ok.slice(3))).toBeNull(); // unknown version
    expect(parseShare('#' + ok.replace(',16,17,', ',18,17,'))).toBeNull(); // more seen than there were
    expect(parseShare('#' + ok.replace(',2757,', ',-5,'))).toBeNull();
    expect(parseShare('#' + ok.replace('2026-12-16', 'tomorrow'))).toBeNull();
    expect(parseShare('#' + ok.replace('%20', '%E0%A4%A'))).toBeNull(); // broken escape
  });

  it('keeps only letters in initials, so a crafted link cannot smuggle text', () => {
    const s = parseShare('#' + shareHash({ ...card, initials: '<B>' }));
    expect(s?.initials).toBe('B');
  });
});

describe('the QR encoder', () => {
  const finderAt = (m: boolean[][], x0: number, y0: number) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
        if (m[y0 + y][x0 + x] !== (d !== 2)) return false;
      }
    }
    return true;
  };

  it('picks the smallest version that fits and draws the fixed patterns', () => {
    for (const [text, version] of [['HELLO', 1], ['x'.repeat(60), 4], ['https://map-check.example.app/card.html#' + shareHash(card), 6]] as const) {
      const m = qrEncode(text);
      const n = m.length;
      expect(n).toBe(version * 4 + 17);
      expect(m.every((row) => row.length === n)).toBe(true);
      expect(finderAt(m, 0, 0) && finderAt(m, n - 7, 0) && finderAt(m, 0, n - 7)).toBe(true);
      for (let i = 8; i < n - 8; i++) {
        expect(m[6][i]).toBe(i % 2 === 0); // timing patterns
        expect(m[i][6]).toBe(i % 2 === 0);
      }
      expect(m[n - 8][8]).toBe(true); // the dark module
    }
  });

  it('writes valid level-M format bits, the same in both copies', () => {
    const m = qrEncode('Map Check');
    const n = m.length;
    const b = (x: number, y: number): number => (m[y][x] ? 1 : 0);
    const a = [0, 1, 2, 3, 4, 5, 7, 8].map((y) => b(8, y)).concat([7, 5, 4, 3, 2, 1, 0].map((x) => b(x, 8)));
    const c = [...Array(8)].map((_, i) => b(n - 1 - i, 8)).concat([...Array(7)].map((_, i) => b(8, n - 7 + i)));
    expect(c).toEqual(a);
    const bits = a.reduce((acc: number, v, i) => acc | (v << i), 0) ^ 0x5412;
    let rem = bits;
    for (let i = 14; i >= 10; i--) if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    expect(rem).toBe(0); // BCH(15,5) codeword
    expect(bits >>> 13).toBe(0b00); // level M
  });

  it('is deterministic and refuses text that does not fit', () => {
    expect(qrEncode('same text')).toEqual(qrEncode('same text'));
    expect(() => qrEncode('x'.repeat(300))).toThrow(/too long/);
  });
});

// ---- Edge cases: the share link -----------------------------------------------------------------------------------

describe('the take-home link: edge cases', () => {
  const ok = shareHash(card);
  const fields = ok.split(',');
  const withField = (i: number, v: string) => fields.map((f, j) => (j === i ? v : f)).join(',');

  it('round-trips a run with zero hunters', () => {
    const none: Share = { ...card, spotted: 0, hunters: 0, avgSpot: 0, proAvgSpot: 0 };
    expect(parseShare(shareHash(none))).toEqual(none);
  });

  it('keeps "???" initials and accepts empty initials', () => {
    expect(parseShare(shareHash({ ...card, initials: '???' }))?.initials).toBe('???');
    expect(parseShare(shareHash({ ...card, initials: '' }))?.initials).toBe('');
  });

  it('keeps a title at the 24-character limit and cuts a longer one to 24', () => {
    const at = 'A'.repeat(23) + 'Z';
    expect(parseShare(shareHash({ ...card, title: at }))?.title).toBe(at);
    expect(parseShare(shareHash({ ...card, title: at + 'xyz' }))?.title).toBe(at);
    expect(parseShare(shareHash({ ...card, title: 'Eyes, Ears & Map' }))?.title).toBe('Eyes, Ears & Map'); // comma escaped
  });

  it('rejects extra or missing commas and empty fields', () => {
    expect(parseShare(ok + ',')).toBeNull();
    expect(parseShare(ok + ',extra')).toBeNull();
    expect(parseShare(fields.slice(0, 11).join(','))).toBeNull();
    expect(parseShare(ok.replace(',16,17,', ',16,17'))).toBeNull();
    expect(parseShare(ok.replace(',16,17,', ',16,,17,'))).toBeNull();
    for (const i of [2, 4, 5, 6, 7, 8, 9, 10]) expect(parseShare(withField(i, ''))).toBeNull(); // '' is not 0
    expect(parseShare(withField(3, ''))).toBeNull(); // no title
  });

  it('accepts only plain decimal numbers, as shareHash writes them', () => {
    expect(parseShare(withField(2, '1e3'))).toBeNull();
    expect(parseShare(withField(2, '%205'))).toBeNull(); // ' 5'
    expect(parseShare(withField(2, '5%20'))).toBeNull(); // '5 '
    expect(parseShare(withField(2, '0x10'))).toBeNull();
    expect(parseShare(withField(2, '+5'))).toBeNull();
    expect(parseShare(withField(2, '2757.5'))).toBeNull(); // counts are whole
    expect(parseShare(withField(5, '17.0'))).toBeNull();
    expect(parseShare(withField(6, '1e0'))).toBeNull();
    expect(parseShare(withField(6, '.5'))).toBeNull();
    expect(parseShare(withField(6, 'Infinity'))).toBeNull();
    expect(parseShare(withField(6, '3'))?.avgSpot).toBe(3); // a whole number of seconds is fine
    expect(parseShare(withField(2, '0'))?.score).toBe(0);
  });

  it('reads a hash with or without the leading #, but only one #', () => {
    expect(parseShare(ok)).not.toBeNull();
    expect(parseShare(ok)).toEqual(parseShare(`#${ok}`));
    expect(parseShare(`##${ok}`)).toBeNull();
  });
});

// ---- Edge cases: the QR encoder, checked by an independent decoder ------------------------------------------------

// ISO/IEC 18004 tables, level M: [blocks, data codewords per block] groups, ECC codewords per block, alignment centres.
const SPEC_M: Record<number, { groups: [number, number][]; ecc: number; align: number[] }> = {
  1: { groups: [[1, 16]], ecc: 10, align: [] },
  2: { groups: [[1, 28]], ecc: 16, align: [6, 18] },
  3: { groups: [[1, 44]], ecc: 26, align: [6, 22] },
  4: { groups: [[2, 32]], ecc: 18, align: [6, 26] },
  5: { groups: [[2, 43]], ecc: 24, align: [6, 30] },
  6: { groups: [[4, 27]], ecc: 16, align: [6, 34] },
  7: { groups: [[4, 31]], ecc: 18, align: [6, 22, 38] },
  8: { groups: [[2, 38], [2, 39]], ecc: 22, align: [6, 24, 42] },
  9: { groups: [[3, 36], [2, 37]], ecc: 22, align: [6, 26, 46] },
  10: { groups: [[4, 43], [1, 44]], ecc: 26, align: [6, 28, 50] },
};
// Version information words from the standard's table.
const VERSION_INFO: Record<number, number> = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3 };

const EXP: number[] = [], LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++, x = (x << 1) ^ (x & 0x80 ? 0x11d : 0)) {
  EXP[i] = x;
  LOG[x] = i;
}
const mul = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

const SPEC_MASKS: ((i: number, j: number) => boolean)[] = [ // i = row, j = column
  (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (_i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0,
];

/** Decode a level-M byte-mode QR matrix back to text, checking every Reed–Solomon block on the way. */
function decodeQr(m: boolean[][]): { text: string; version: number } {
  const n = m.length;
  const version = (n - 17) / 4;
  const spec = SPEC_M[version];
  if (!spec) throw new Error(`bad size ${n}`);
  const b = (x: number, y: number): number => (m[y][x] ? 1 : 0);
  const fmt = [0, 1, 2, 3, 4, 5, 7, 8].map((y) => b(8, y)).concat([7, 5, 4, 3, 2, 1, 0].map((x) => b(x, 8)))
    .reduce((acc: number, v, i) => acc | (v << i), 0) ^ 0x5412;
  if (fmt >>> 13 !== 0) throw new Error('not level M');
  const mask = SPEC_MASKS[(fmt >>> 10) & 7];

  const isFunction = (x: number, y: number): boolean => {
    if ((x < 9 && y < 9) || (x >= n - 8 && y < 9) || (x < 9 && y >= n - 8)) return true; // finders, separators, format
    if (x === 6 || y === 6) return true;
    if (version >= 7 && ((x >= n - 11 && x < n - 8 && y < 6) || (y >= n - 11 && y < n - 8 && x < 6))) return true;
    const a = spec.align, last = a.length - 1;
    return a.some((cx, i) => a.some((cy, j) => !((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0))
      && Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2));
  };

  const bits: number[] = [];
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < n; v++) {
      const y = upward ? n - 1 - v : v;
      for (const x of [right, right - 1]) if (!isFunction(x, y)) bits.push(b(x, y) ^ (mask(y, x) ? 1 : 0));
    }
  }
  const words: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, v) => (a << 1) | v, 0));

  const lens = spec.groups.flatMap(([count, len]) => Array<number>(count).fill(len));
  if (words.length !== lens.reduce((a, l) => a + l + spec.ecc, 0)) throw new Error(`codeword count ${words.length}`);
  const blocks = lens.map(() => [] as number[]);
  let k = 0;
  for (let i = 0; i < Math.max(...lens); i++) lens.forEach((l, j) => { if (i < l) blocks[j].push(words[k++]); });
  for (let i = 0; i < spec.ecc; i++) blocks.forEach((blk) => blk.push(words[k++]));
  for (const blk of blocks) {
    for (let r = 0; r < spec.ecc; r++) {
      if (blk.reduce((acc, w) => mul(acc, EXP[r]) ^ w, 0) !== 0) throw new Error('Reed–Solomon syndrome is not zero');
    }
  }
  const data = blocks.flatMap((blk, j) => blk.slice(0, lens[j]));
  const stream = data.flatMap((w) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (w >>> i) & 1));
  let p = 0;
  const read = (len: number) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | stream[p++];
    return v;
  };
  if (read(4) !== 0b0100) throw new Error('not byte mode');
  const count = read(version <= 9 ? 8 : 16);
  const bytes = Uint8Array.from({ length: count }, () => read(8));
  if (p + 4 <= stream.length && read(4) !== 0) throw new Error('no terminator');
  p = Math.ceil(p / 8) * 8;
  for (let pad = 0xec; p < stream.length; pad ^= 0xec ^ 0x11) if (read(8) !== pad) throw new Error('bad padding');
  return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), version };
}

describe('the QR encoder: edge cases', () => {
  const versionOf = (text: string) => (qrEncode(text).length - 17) / 4;

  it('round-trips the existing fixtures through the independent decoder', () => {
    for (const text of ['HELLO', 'x'.repeat(60), 'Map Check']) expect(decodeQr(qrEncode(text)).text).toBe(text);
  });

  it('encodes the empty string as a valid version 1 code', () => {
    expect(decodeQr(qrEncode(''))).toEqual({ text: '', version: 1 });
  });

  it('fills each version to its exact byte capacity and moves up one byte past it', () => {
    const capacity: [number, number][] = [[1, 14], [2, 26], [3, 42], [4, 62], [5, 84], [6, 106], [7, 122], [8, 152], [9, 180], [10, 213]];
    for (const [version, bytes] of capacity) {
      const full = 'k'.repeat(bytes);
      expect(decodeQr(qrEncode(full))).toEqual({ text: full, version });
      if (version < 10) expect(decodeQr(qrEncode(full + 'k'))).toEqual({ text: full + 'k', version: version + 1 });
    }
    expect(() => qrEncode('k'.repeat(214))).toThrow(/too long/);
  });

  it('counts UTF-8 bytes, not characters, for multi-byte text', () => {
    const accents = 'é'.repeat(7); // 14 bytes
    expect(decodeQr(qrEncode(accents))).toEqual({ text: accents, version: 1 });
    expect(versionOf(accents + 'a')).toBe(2); // 8 characters, 15 bytes
    for (const text of ['日本語のマップ', 'Карта', '🗺️👀 SKY 2757', 'naïve – “quoted” ✓']) expect(decodeQr(qrEncode(text)).text).toBe(text);
    expect(versionOf('🗺'.repeat(16))).toBe(5); // 64 bytes
    expect(() => qrEncode('👀'.repeat(54))).toThrow(/too long/); // 216 bytes, though only 54 characters
  });

  it('draws the version information on version 7 and up, the same in both mirrored blocks', () => {
    for (const [text, version] of [['v'.repeat(107), 7], ['v'.repeat(140), 8], ['v'.repeat(160), 9], ['v'.repeat(200), 10]] as const) {
      const m = qrEncode(text);
      const n = m.length;
      expect(n).toBe(version * 4 + 17);
      let topRight = 0, bottomLeft = 0;
      for (let i = 0; i < 18; i++) {
        const a = n - 11 + (i % 3), c = Math.floor(i / 3);
        topRight |= (m[c][a] ? 1 : 0) << i;
        bottomLeft |= (m[a][c] ? 1 : 0) << i;
      }
      expect(topRight).toBe(bottomLeft);
      expect(topRight).toBe(VERSION_INFO[version]);
      expect(topRight >>> 12).toBe(version);
      let rem = topRight;
      for (let i = 17; i >= 12; i--) if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
      expect(rem).toBe(0); // BCH(18,6) codeword
      expect(decodeQr(m)).toEqual({ text, version });
    }
  });

  it('uses version 6, with no version information, one byte below the version 7 range', () => {
    expect(decodeQr(qrEncode('v'.repeat(106)))).toEqual({ text: 'v'.repeat(106), version: 6 });
  });
});

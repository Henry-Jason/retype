// Marathon: a long galley measured in characters, where a character is a metre. The words keep
// coming until the line, then stop; it ends when you type across it. Kilometre markers in the
// text, splits on the way, and a fatigue chart after. Pure functions; the desk (ui/app.js)
// keeps the running state.

export const MARATHON = {
  km: 1000, // characters in a kilometre
  distances: [
    { id: "5k", chars: 5000, label: "5K", menu: "5K run", name: "5K" },
    { id: "10k", chars: 10000, label: "10K", menu: "10K run", name: "10K" },
    { id: "half", chars: 21098, label: "Half · 21.1K", menu: "Half marathon", name: "Half marathon" },
    { id: "full", chars: 42195, label: "Full · 42.2K", menu: "Full marathon", name: "Marathon" }
  ]
};

export const distanceById = (id) => MARATHON.distances.find((d) => d.id === id) || MARATHON.distances[0];
export const distanceByChars = (n) => MARATHON.distances.find((d) => d.chars === n) || null;

/** 3125.4 seconds -> "52:06"; an hour or more -> "1:04:09". */
export function fmtTime(secs) {
  const a = Math.max(0, Math.round(secs)), h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = a % 60;
  const p = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}

/** 12,345 characters -> "12.3 km" (or "850 m" under a kilometre). */
export const fmtKm = (chars, dp = 1) => (chars < MARATHON.km ? `${Math.round(chars)} m` : `${(chars / MARATHON.km).toFixed(dp)} km`);

/**
 * Add words to a course without going past the line. covered: characters from the start to the
 * end of the last word so far (spaces between words included), n: words so far.
 * Returns the words to add, the new covered and whether the last of them crosses the line.
 */
export function toTheLine(words, { covered, n }, distance) {
  const out = [];
  for (const w of words) {
    if (covered >= distance) break;
    covered += (n ? 1 : 0) + w.length; n++;
    out.push(w);
  }
  return { words: out, covered, n, done: covered >= distance };
}

/** Where each word starts, in characters from the start (spaces between words counted). */
export function offsets(targets) {
  const off = new Array(targets.length);
  let c = 0;
  for (let i = 0; i < targets.length; i++) { off[i] = c; c += targets[i].length + 1; }
  return off;
}

/** The marker to show above word i, given where it starts: "1 km", "halfway", or null. */
export function markerAt(i, off, distance) {
  if (!i) return null;
  const at = off[i], prev = off[i - 1];
  const half = distance / 2;
  if (distance >= 20000 && prev < half && at >= half) return "halfway";
  const k = Math.floor(at / MARATHON.km);
  return k > Math.floor(prev / MARATHON.km) ? `${k} km` : null;
}

/**
 * Splits from a packed keystroke log ([word, pos, char, ok, ms, flags]): the moment the typing
 * first reached each kilometre, and the line. Returns [{ km, at, secs, wpm }], where km is the
 * distance at the end of the split, secs that split's own time and wpm the pace over it (ground
 * covered, five characters a word). The last split is the short one to the line.
 */
export function splitsFrom(keys, targets, distance, totalSecs = null) {
  if (!Array.isArray(keys) || !Array.isArray(targets) || !targets.length) return [];
  const off = offsets(targets), marks = [];
  for (let m = MARATHON.km; m < distance; m += MARATHON.km) marks.push(m);
  marks.push(distance);
  const out = [];
  let i = 0, prevAt = 0, prevM = 0;
  for (const k of keys) {
    if (!Array.isArray(k) || k[5] === 2 || k[5] === 4 || k[0] < 0 || k[0] >= targets.length) continue;
    const reach = off[k[0]] + k[1] + 1;
    const at = k[4] / 1000;
    while (i < marks.length && reach >= marks[i]) {
      const m = marks[i];
      // the line is the end of the galley: its last letter, which may come a touch after reaching it
      const t = m === distance && totalSecs != null ? Math.max(totalSecs, at) : at;
      const secs = Math.max(t - prevAt, 0.001);
      out.push({ km: m / MARATHON.km, at: t, secs, wpm: (m - prevM) / 5 / (secs / 60) });
      prevAt = t; prevM = m; i++;
    }
    if (i >= marks.length) break;
  }
  // the finish is the end of the galley, if the log stopped a touch short of it (a last space isn't typed)
  if (i === marks.length - 1 && totalSecs != null && reachEnd(keys, off, targets) >= distance - 1) {
    const secs = Math.max(totalSecs - prevAt, 0.001);
    out.push({ km: distance / MARATHON.km, at: totalSecs, secs, wpm: (distance - prevM) / 5 / (secs / 60) });
  }
  return out;
}
function reachEnd(keys, off, targets) {
  let r = 0;
  for (const k of keys) if (Array.isArray(k) && k[5] !== 2 && k[5] !== 4 && k[0] >= 0 && k[0] < targets.length) r = Math.max(r, off[k[0]] + k[1] + 1);
  return r;
}

/**
 * How the pace held up: first half against second half (by distance, from the splits).
 * Negative split: the second half was quicker. fade: percent slower in the second half.
 */
export function paceShape(splits) {
  if (!splits || splits.length < 2) return null;
  const total = splits[splits.length - 1].km, half = total / 2;
  let t1 = 0, t2 = 0, prevKm = 0;
  for (const s of splits) {
    const len = s.km - prevKm, perKm = s.secs / len;
    const a = Math.max(0, Math.min(s.km, half) - prevKm), b = len - a;
    t1 += a * perKm; t2 += b * perKm; prevKm = s.km;
  }
  if (!(t1 > 0 && t2 > 0)) return null;
  const fade = ((t2 - t1) / t1) * 100;
  // fastest and slowest of the whole kilometres (the short run-in to the line doesn't count)
  const whole = splits.filter((s, i) => s.km - (i ? splits[i - 1].km : 0) >= 0.999);
  const pool = whole.length ? whole : splits;
  const fastest = pool.reduce((a, b) => (b.wpm > a.wpm ? b : a), pool[0]);
  const slowest = pool.reduce((a, b) => (b.wpm < a.wpm ? b : a), pool[0]);
  return { first: t1, second: t2, fade, negative: t2 < t1, fastest, slowest };
}

/** The splits to keep with the galley: the time at each kilometre and the line, in seconds. */
export const packSplits = (splits) => (splits || []).map((s) => Math.round(s.at * 100) / 100);

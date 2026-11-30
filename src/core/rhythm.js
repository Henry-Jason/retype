// Rhythm: how even your typing is, 0 to 100. Keys are counted second by second, and the more
// those counts wander, the lower the score: steady typing scores high however fast it is, while
// bursts and stalls pull it down. The spread (as a share of the average) is squashed onto 0–100
// the way Monkeytype's "consistency" is, so the numbers feel familiar.

const squash = (cov) => 100 * (1 - Math.tanh(cov + cov ** 3 / 3 + cov ** 5 / 5));

/** From the times of each key, in seconds. Null with fewer than 5 whole seconds to go on. */
export function rhythmScore(times) {
  if (!times.length) return null;
  const secs = Math.floor(Math.max(...times));
  if (secs < 5) return null;
  const per = new Array(secs).fill(0);
  for (const t of times) if (t < secs) per[Math.floor(t)]++;
  const mean = per.reduce((a, b) => a + b, 0) / secs;
  if (!mean) return null;
  const sd = Math.sqrt(per.reduce((a, b) => a + (b - mean) ** 2, 0) / secs);
  return Math.round(squash(sd / mean) * 10) / 10;
}

/** Key times from a live keystroke log (at is in seconds). Backspaces don't count. */
export const liveTimes = (keys) => keys.filter((k) => !k.bs && !k.life && k.at != null).map((k) => k.at);

/** Key times from a stored galley's packed keys: [w, pos, ch, ok, ms, flags]. */
export const packedTimes = (keys) => (keys || []).filter((k) => k[5] !== 2 && k[5] !== 4).map((k) => k[4] / 1000);

/** One tick per word at this pace: the gap between ticks in ms. */
export const beatMs = (wpm) => 60000 / Math.max(1, wpm);

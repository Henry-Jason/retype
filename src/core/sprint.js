// Sprint intervals, by words: an easy stretch, then a stretch flat out, round after round. The
// stretches are marked in the text itself, so you see a sprint coming rather than hearing it.
// Pure: which stretch a word is in, and how the two kinds compared once it's over.

export const SPRINT = { lengths: [8, 12, 20], rounds: [3, 6, 9] };

/** The stretch word i is in: { kind: "easy" | "sprint", left (words, this one included), round, start, first }. Easy first. */
export function stretchOf(i, len) {
  const seg = Math.floor(i / len), start = seg * len;
  return { kind: seg % 2 ? "sprint" : "easy", left: len - (i - start), round: Math.floor(seg / 2) + 1, start, first: i === start };
}
/** Words in a galley of this many rounds: an easy stretch before each sprint. */
export const sprintWords = (rounds, len) => rounds * 2 * len;

/**
 * Speed and accuracy in the sprints and in the easy stretches.
 * keys: the live log ({ w, ok, at, space, bs }), at in seconds. A word's time runs from the end of
 * the word before to its own last key; it counts towards wpm only if it was typed right.
 */
export function splitStretches(keys, targets, typed, len) {
  const end = [];
  for (const k of keys) if (!k.bs && !k.life && k.at != null && k.w != null) end[k.w] = Math.max(end[k.w] ?? 0, k.at);
  const s = { sprint: { chars: 0, secs: 0, ok: 0, all: 0 }, easy: { chars: 0, secs: 0, ok: 0, all: 0 } };
  let prev = 0;
  for (let w = 0; w < targets.length; w++) {
    if (end[w] == null) continue;
    const st = s[stretchOf(w, len).kind];
    st.secs += Math.max(0, end[w] - prev); prev = end[w];
    if (typed[w] === targets[w]) st.chars += targets[w].length + 1;
  }
  for (const k of keys) {
    if (k.bs || k.life || k.w == null) continue;
    const st = s[stretchOf(k.w, len).kind];
    st.all++; if (k.ok) st.ok++;
  }
  const out = (x) => ({ wpm: x.secs > 0.5 ? x.chars / 5 / (x.secs / 60) : null, acc: x.all ? (x.ok / x.all) * 100 : null, secs: x.secs });
  return { sprint: out(s.sprint), easy: out(s.easy) };
}

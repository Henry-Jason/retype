// Sprint intervals: flat out, then easy, round after round, like interval training on a bike.
// Pure: the phase at any moment, and how the two kinds of stretch compared once it's over.

export const SPRINT = { on: 10, off: 10, rounds: [3, 6, 9] };

/** Where t seconds in falls: { kind: "sprint" | "easy", left, round } (rounds count from 1). */
export function phaseAt(t, { on = SPRINT.on, off = SPRINT.off } = {}) {
  const cycle = on + off, round = Math.floor(Math.max(0, t) / cycle) + 1, into = Math.max(0, t) % cycle;
  return into < on ? { kind: "sprint", left: on - into, round } : { kind: "easy", left: cycle - into, round };
}

/**
 * Speed and accuracy in the sprints and in the easy stretches.
 * keys: the live log ({ w, ok, at, space, bs }), at in seconds. A word counts towards the stretch
 * its closing space fell in, and only if it was typed right (like wpm everywhere else).
 */
export function splitPhases(keys, targets, typed, secs, opts = {}) {
  const on = opts.on ?? SPRINT.on, off = opts.off ?? SPRINT.off;
  const s = { sprint: { chars: 0, ok: 0, all: 0, secs: 0 }, easy: { chars: 0, ok: 0, all: 0, secs: 0 } };
  // time spent in each
  for (let t = 0; t < secs; ) {
    const p = phaseAt(t, { on, off }), step = Math.min(p.left, secs - t);
    s[p.kind].secs += step; t += step;
  }
  for (const k of keys) {
    if (k.bs || k.life || k.at == null) continue;
    const ph = s[phaseAt(k.at, { on, off }).kind];
    ph.all++; if (k.ok) ph.ok++;
    if (k.space && typed[k.w] === targets[k.w]) ph.chars += targets[k.w].length + 1;
  }
  const out = (x) => ({ wpm: x.secs > 0.5 ? x.chars / 5 / (x.secs / 60) : null, acc: x.all ? (x.ok / x.all) * 100 : null, secs: x.secs });
  return { sprint: out(s.sprint), easy: out(s.easy) };
}

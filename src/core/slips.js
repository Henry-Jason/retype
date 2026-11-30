// Slip types: what kind of mistake each one was, so a drill can go after the habit rather than
// the word. Pure, and works on stored galleys (packed keys, see result.js) as well as live ones.
import { LISTS, decorate } from "./words.js";
import { pick } from "./rng.js";

export const SLIPS = {
  swap: { label: "swapped letters", short: "swaps", eg: "teh for the" },
  double: { label: "doubled letters", short: "doubles", eg: "leter, accross" },
  skip: { label: "dropped letters", short: "drops", eg: "wich, or a space too soon" },
  extra: { label: "extra letters", short: "extras", eg: "typing past the end of a word" },
  near: { label: "next-door keys", short: "next-door", eg: "a key beside the right one" },
  caps: { label: "capitals", short: "capitals", eg: "Shift missed or held too long" },
  other: { label: "other slips", short: "other", eg: "" }
};
export const SLIP_TYPES = Object.keys(SLIPS);

// QWERTY neighbours (same row either side, and the keys above and below)
const ROWS = ["1234567890-=", "qwertyuiop[]", "asdfghjkl;'", "zxcvbnm,./"];
const POS = new Map();
ROWS.forEach((r, y) => [...r].forEach((c, x) => POS.set(c, [x + (y === 2 ? 0.25 : y === 3 ? 0.75 : 0), y])));
export function nextDoor(a, b) {
  const p = POS.get(a.toLowerCase()), q = POS.get(b.toLowerCase());
  if (!p || !q || a.toLowerCase() === b.toLowerCase()) return false;
  return Math.abs(p[1] - q[1]) <= 1 && Math.abs(p[0] - q[0]) <= 1.01;
}

/** Packed keys ([w, pos, ch, ok, ms, flags]) to the shape the classifier reads. */
export function unpack(keys, targets) {
  return (keys || []).map(([w, pos, ch, ok, , flags]) => flags === 2 ? { bs: true } : flags === 4 ? { life: true }
    : flags === 1 ? { w, pos, ch: " ", ok: !!ok, space: true, missed: Math.max(0, (targets[w] || "").length - pos) }
    : { w, pos, ch, ok: !!ok });
}

/**
 * Name each slip in a keystroke log. Only the first wrong key of a run counts: what follows
 * before a backspace is usually the same slip spreading. Returns [{ type, at: what to drill }].
 */
export function classify(keys, targets) {
  const out = [];
  let armed = true;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k.bs) { armed = true; continue; }
    if (k.life) continue;
    if (k.space) {
      if (k.missed && armed) out.push({ type: "skip", at: targets[k.w]?.[k.pos] || "" });
      armed = true; continue;
    }
    if (k.ok || !armed) continue;
    armed = false;
    const tgt = targets[k.w] || "", p = k.pos, ch = k.ch, exp = tgt[p];
    if (exp == null) { out.push({ type: "extra", at: tgt.slice(-1) }); continue; }
    if (ch.toLowerCase() === exp.toLowerCase()) { out.push({ type: "caps", at: exp }); continue; }
    const next = keys[i + 1];
    if (p > 0 && exp === tgt[p - 1] && ch === tgt[p + 1]) { out.push({ type: "double", at: exp }); continue; } // leter
    if (p > 0 && ch === tgt[p - 1] && exp !== tgt[p - 1]) { out.push({ type: "double", at: ch }); continue; } // accross
    if (ch === tgt[p + 1]) {
      const swapped = next && !next.bs && !next.space && next.w === k.w && next.ch === exp;
      out.push(swapped ? { type: "swap", at: (exp + tgt[p + 1]).toLowerCase() } : { type: "skip", at: exp });
      continue;
    }
    if (nextDoor(ch, exp)) { out.push({ type: "near", at: exp.toLowerCase() }); continue; }
    out.push({ type: "other", at: exp.toLowerCase() });
  }
  return out;
}

/**
 * Your slips over recent galleys: counts per type, the letters or pairs behind each, and the
 * share of all keys. results: stored galleys, newest first.
 */
export function slipProfile(results, { n = 30 } = {}) {
  const counts = Object.fromEntries(SLIP_TYPES.map((t) => [t, 0])), at = Object.fromEntries(SLIP_TYPES.map((t) => [t, {}]));
  let keys = 0, galleys = 0;
  for (const r of (results || []).filter((r) => r && r.kind !== "code" && Array.isArray(r.keys) && r.targets).slice(0, n)) {
    galleys++;
    keys += r.keyCount || r.keys.length;
    for (const s of classify(unpack(r.keys, r.targets), r.targets)) {
      counts[s.type]++;
      if (s.at) at[s.type][s.at] = (at[s.type][s.at] || 0) + 1;
    }
  }
  const total = SLIP_TYPES.reduce((t, k) => t + counts[k], 0);
  const ranked = SLIP_TYPES.filter((t) => t !== "other" && counts[t]).sort((a, b) => counts[b] - counts[a]);
  const top = (t, m = 4) => Object.entries(at[t]).sort((a, b) => b[1] - a[1]).slice(0, m).map(([x]) => x);
  return { counts, total, keys, galleys, ranked, worst: ranked[0] || null, top };
}

/** A galley aimed at one kind of slip. Returns { words, about } or null when there's nothing to go on. */
export function slipDrill(type, profile, { rand, list = "1k", n = 50 }) {
  const base = (LISTS[list] || LISTS["1k"]).words;
  const pool = [...new Set([...base, ...LISTS["1k"].words])];
  const has = (sets) => (w) => sets.some((s) => w.includes(s));
  const top = profile ? profile.top(type) : [];
  let words = [], about = "";
  if (type === "swap") {
    const pairs = top.length ? top : ["he", "er", "re", "ie"];
    words = pool.filter((w) => w.length > 2 && has(pairs)(w));
    about = `words with ${pairs.join(", ")}`;
  } else if (type === "double") {
    words = pool.filter((w) => /(.)\1/.test(w));
    about = "words with double letters";
  } else if (type === "skip") {
    const long = pool.filter((w) => w.length >= 7);
    const aimed = top.length ? long.filter(has(top)) : [];
    words = aimed.length >= 15 ? aimed : long;
    about = "long words, every letter in place";
  } else if (type === "extra") {
    words = pool.filter((w) => w.length >= 4 && w.length <= 7);
    about = "short words, a clean stop at the end of each";
  } else if (type === "near") {
    const ks = top.length ? top : ["e", "r", "i", "o"];
    words = pool.filter((w) => w.length > 2 && has(ks)(w));
    about = `words leaning on ${ks.join(", ")}`;
  } else if (type === "caps") {
    words = base.filter((w) => w.length > 1);
    about = "capitals and punctuation";
  } else return null;
  if (words.length < 8) return null;
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 20) { const w = pick(rand, words); if (w !== out[out.length - 1]) out.push(w); }
  if (type === "caps") {
    // every other word capitalised, on top of sentence punctuation
    const dec = decorate(out, { rand, punct: true });
    return { words: dec.map((w, i) => (i % 2 && /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)), about };
  }
  return { words: out, about };
}

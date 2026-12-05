// The keystroke log as the cloud stores it. Firestore can't hold arrays inside arrays, so the
// packed log ([word, pos, char, ok, ms, flags], see result.js) travels as a string. Version 1 was
// plain JSON, about 23 characters a key, which filled a document at around 2,500 words.
// Version 2 ("K2") stores it in columns, each as small as it can be:
//   dw    word index, as the change from the last typed key (almost always 0 or 1)
//   dp    position, as the change from where the next letter would be (almost always 0)
//   chars the typed characters, one code point each, run together
//   code  ok | flags << 1   (0-3 for a typed key; 4 a backspace, 8 a life lost to the floor)
//   dms   time, as the gap since the last key
// That's about 10 characters a key, so a 5,000-word galley or a full marathon fits with room.
// Backspaces and lost lives carry no word, position or character, so they only have code and dms.
// Anything that doesn't fit the pattern is stored as version 1, which every reader still takes.

export const KEYLOG_V2 = "K2";
/** The security rules turn away a log this long (firestore.rules); the galley is then kept without it. */
export const KEYLOG_MAX = 880000;

/** packed keys -> string for the cloud */
export function encodeKeys(keys) {
  if (!Array.isArray(keys)) return "[]";
  const dw = [], dp = [], code = [], dms = [];
  let chars = "", lastW = 0, lastPos = -1, lastMs = 0;
  for (const k of keys) {
    if (!Array.isArray(k) || k.length !== 6) return JSON.stringify(keys);
    const [w, pos, ch, ok, ms, flags] = k;
    if (!Number.isInteger(ms)) return JSON.stringify(keys);
    if (flags === 2 || flags === 4) {
      if (w !== -1 || pos !== -1 || ch !== "" || ok !== 0) return JSON.stringify(keys);
      code.push(flags << 1);
    } else {
      if ((flags !== 0 && flags !== 1) || (ok !== 0 && ok !== 1) || !Number.isInteger(w) || w < 0 || !Number.isInteger(pos) || pos < 0) return JSON.stringify(keys);
      if (typeof ch !== "string" || [...ch].length !== 1) return JSON.stringify(keys);
      const d = w - lastW;
      dw.push(d); dp.push(pos - (d === 0 ? lastPos + 1 : 0));
      chars += ch; code.push(ok | (flags << 1));
      lastW = w; lastPos = pos;
    }
    dms.push(ms - lastMs); lastMs = ms;
  }
  return KEYLOG_V2 + JSON.stringify([dw, dp, chars, code, dms]);
}

/** string (either version) or array -> packed keys, or null if it can't be read */
export function decodeKeys(x) {
  if (Array.isArray(x)) return x;
  if (typeof x !== "string") return null;
  if (!x.startsWith(KEYLOG_V2)) {
    try { const k = JSON.parse(x); return Array.isArray(k) ? k : null; } catch { return null; }
  }
  let cols;
  try { cols = JSON.parse(x.slice(KEYLOG_V2.length)); } catch { return null; }
  if (!Array.isArray(cols) || cols.length !== 5) return null;
  const [dw, dp, chars, code, dms] = cols;
  if (![dw, dp, code, dms].every(Array.isArray) || typeof chars !== "string" || code.length !== dms.length) return null;
  const cs = [...chars];
  if (dw.length !== dp.length || dw.length !== cs.length) return null;
  const out = new Array(code.length);
  let t = 0, w = 0, lastPos = -1, ms = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i], g = dms[i];
    if (!Number.isInteger(c) || !Number.isInteger(g)) return null;
    ms += g;
    if (c === 4 || c === 8) { out[i] = [-1, -1, "", 0, ms, c >> 1]; continue; }
    if (c < 0 || c > 3 || t >= cs.length) return null;
    const d = dw[t], p = dp[t];
    if (!Number.isInteger(d) || !Number.isInteger(p)) return null;
    w += d;
    const pos = (d === 0 ? lastPos + 1 : 0) + p;
    out[i] = [w, pos, cs[t], c & 1, ms, c >> 1];
    lastPos = pos; t++;
  }
  return t === cs.length ? out : null;
}

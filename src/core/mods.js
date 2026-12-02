// Modifiers: optional rules you stack on a galley, after osu!'s mods. Some make it harder
// (Lockout, No backspace, Deadline), some hide things (Blind, Fog, Hidden), some change the words
// (Long words, Homophones, one hand), some only change the feel (Typewriter, Night shift).
//
// Pure functions only: the browser and the server (functions/pp.js, through pp.js) use this same
// file, so a modifier's PP bonus is only paid when the keystroke log proves it was kept to.
// Sudden death is older than this file and lives in its own setting (r.sudden); it's listed here
// so the picker can show it with the rest, but it's never stored in r.mods.
import W200 from "../data/words-200.js";
import W1K from "../data/words-1k.js";
import W5K from "../data/words-5k.js";
import W10K from "../data/words-10k.js";
import { pick } from "./rng.js";
import { decorate } from "./words.js";

/**
 * group: pressure | sight | text | feel. pp: the multiplier when it's proved from the keys (1 = none).
 * proof: how the server checks it. ranked: false means a galley with it earns no PP at all.
 * Text modifiers replace the words, so only one at a time; nobs, ink and proof all rule on backspace.
 */
export const MODS = {
  lockout: { group: "pressure", label: "Lockout", short: "LCK", pp: 1.02, blurb: "No restart, no Esc, no leaving until it's done. Arms on your first key. Click away or go idle for 10 seconds and it's a forfeit." },
  nobs: { group: "pressure", label: "No backspace", short: "NB", pp: 1.06, blurb: "Mistakes stay on the page. The most honest accuracy test there is." },
  sudden: { group: "pressure", label: "Sudden death", short: "SD", pp: 1, blurb: "One mistake ends the galley. Keeps its own bests, and earns no PP (as before)." },
  ink: { group: "pressure", label: "Ink limit", short: "INK", pp: 1.03, blurb: "A few backspaces per galley (one per ten words, at least three), shown as an ink pot that drains." },
  proof: { group: "pressure", label: "Proofread", short: "PR", pp: 1, blurb: "No fixing a word while you're in it. Finish the word, then step back into it and correct it, like a proofreader." },
  deadline: { group: "pressure", label: "Deadline", short: "DL", pp: 1.05, blurb: "Each word gets a short window. Miss it and the caret moves on without you, whatever you've typed." },
  blind: { group: "sight", label: "Blind", short: "BL", pp: 1, blurb: "No red or green until the end. You find out at the reveal." },
  fog: { group: "sight", label: "Fog", short: "FOG", pp: 1, blurb: "Only the next two words are visible, and the ones behind you fade too." },
  hidden: { group: "sight", label: "Hidden", short: "HD", pp: 1, blurb: "Each word fades as you reach it, so you type it from memory." },
  nocaret: { group: "sight", label: "Faded caret", short: "FC", pp: 1, blurb: "No pencil at all. Keep track of where you are yourself." },
  mirror: { group: "sight", label: "Mirror", short: "MR", pp: 1, ranked: false, blurb: "The galley is shown back to front; type it normally. Pure chaos, so it's unranked." },
  nightmare: { group: "text", label: "Typesetter's nightmare", short: "TN", pp: 1, blurb: "Random capitals, stray punctuation, the odd number." },
  long: { group: "text", label: "Long words only", short: "LW", pp: 1, blurb: "Eight letters or more. Shows up weak stretches quickly." },
  homo: { group: "text", label: "Near-misses", short: "NM", pp: 1, blurb: "Their, there, form, from, quiet, quite: words one slip away from another." },
  left: { group: "text", label: "Left hand", short: "LH", pp: 1, blurb: "Words typed entirely with the left hand: were, after, great, street." },
  right: { group: "text", label: "Right hand", short: "RH", pp: 1, blurb: "Words typed entirely with the right hand: you, only, look, pull." },
  typewriter: { group: "feel", label: "Typewriter", short: "TW", pp: 1, blurb: "A clack for every key and a bell at the end of each line. Turns on No backspace too (take it off if you have correction tape)." },
  night: { group: "feel", label: "Night shift", short: "NS", pp: 1, blurb: "A dim galley, a warm lamp and softer sounds, for late practice." },
  press: { group: "feel", label: "Deadline press", short: "DP", pp: 1, blurb: "A pretend editor's countdown to print on the paper. Same rules, more drama." }
};
export const GROUPS = [["pressure", "Pressure"], ["sight", "Sight"], ["text", "The words"], ["feel", "Feel"]];
const TEXT = ["nightmare", "long", "homo", "left", "right"];
const BACKSPACE = ["nobs", "ink", "proof"];
/** Feel modifiers change nothing about the typing, so they don't split bests. */
const COSMETIC = new Set(["typewriter", "night", "press"]);

/** Named combinations, with their own stamp. Bigger ones are checked first. */
export const COMBOS = [
  { id: "hotmetal", name: "Hot Metal", mods: ["nobs", "blind", "lockout"], dek: "No backspace, no feedback, no way out." },
  { id: "deadlineday", name: "Deadline Day", mods: ["deadline", "lockout", "press"], dek: "Every word on the clock, and no going back." },
  { id: "graveyard", name: "Graveyard Shift", mods: ["night", "nobs", "fog"], dek: "Late, dim, and nothing to fix with." },
  { id: "ghostwriter", name: "Ghost Writer", mods: ["hidden", "nocaret"], dek: "No words to read and no pencil to follow." }
];

export const DEADLINE = { paces: [30, 40, 50, 60, 80], pace: 40, minMs: 800, slackMs: 250 };
export const LOCKOUT = { forfeitMs: 10000 };

/** The ids, cleaned: known ones only, in catalogue order, sudden death left out, clashes resolved (later wins). */
export function cleanMods(ids = []) {
  const want = new Set();
  for (const id of ids || []) {
    if (!MODS[id] || id === "sudden") continue;
    if (TEXT.includes(id)) TEXT.forEach((t) => want.delete(t));
    if (BACKSPACE.includes(id)) BACKSPACE.forEach((t) => want.delete(t));
    want.add(id);
  }
  return Object.keys(MODS).filter((id) => want.has(id));
}

/** Turn one on or off, keeping the set consistent. Typewriter brings No backspace with it. */
export function toggleMod(ids, id) {
  const cur = cleanMods(ids);
  if (cur.includes(id)) return cur.filter((x) => x !== id);
  const next = [...cur, id];
  if (id === "typewriter" && !cur.some((x) => BACKSPACE.includes(x))) next.push("nobs");
  return cleanMods(next);
}

/**
 * Which of these modifiers apply to a galley. where: { kind, mode, code, quote, race }.
 * Not in races or the dailies (everyone has to type the same thing); the words modifiers only
 * where the words are generated; Lockout not in flow (it has no end); Deadline not in code.
 */
export function modsFor(ids, where) {
  const { kind, mode } = where;
  if (where.race || kind === "room" || kind === "daily" || kind === "dsurv" || kind === "duo") return [];
  const plain = (kind === "normal" || kind === "challenge") && (mode === "words" || mode === "time" || mode === "flow") && !where.code && !where.quote;
  return cleanMods(ids).filter((id) => {
    if (TEXT.includes(id)) return plain;
    if (id === "lockout") return mode !== "flow";
    if (id === "deadline") return !where.code;
    return true;
  });
}

/** The words modifier in a set, if any. */
export const textMod = (ids = []) => ids.find((id) => TEXT.includes(id)) || null;
/** The part of a set that splits personal bests. */
export const keyMods = (ids = []) => cleanMods(ids).filter((id) => !COSMETIC.has(id));

/** The named combo a set makes, if any. */
export function comboOf(ids = []) {
  const set = new Set(ids);
  return COMBOS.find((c) => c.mods.every((m) => set.has(m))) || null;
}

/** Short labels, for the stamp and the tag. */
export const modLabels = (ids = [], sudden = false) => [...(sudden ? ["sudden"] : []), ...cleanMods(ids)].map((id) => MODS[id].label);

/* ---------- the rules, as numbers ---------- */

/** Backspaces allowed under Ink limit: one per ten words, at least three; a timed galley gets one per ten seconds. */
export function inkFor({ mode, length, words }) {
  if (mode === "time") return Math.max(3, Math.ceil((length || 30) / 10));
  if (mode === "survival" || mode === "flow") return 10;
  return Math.max(3, Math.ceil((words || length || 25) / 10));
}

/** How long a word may take under Deadline, in ms: its letters and its space at the given pace. */
export const deadlineMs = (word, pace = DEADLINE.pace) => Math.max(DEADLINE.minMs, Math.round(((word.length + 1) * 12000) / pace));

/* ---------- words ---------- */

const ONE = { left: new Set("qwertasdfgzxcvb"), right: new Set("yuiophjklnm") };
const HOMOPHONES = [
  ["their", "there"], ["then", "than"], ["were", "where", "wear"], ["whether", "weather"], ["your", "you"], ["its", "it"],
  ["loose", "lose"], ["accept", "except"], ["affect", "effect"], ["quite", "quiet", "quit"], ["form", "from"], ["trail", "trial"],
  ["lead", "led"], ["advice", "advise"], ["breath", "breathe"], ["dairy", "diary"], ["angel", "angle"], ["desert", "dessert"],
  ["later", "latter"], ["past", "passed"], ["principal", "principle"], ["through", "though", "thorough", "thought", "tough"],
  ["casual", "causal"], ["bear", "bare"], ["brake", "break"], ["buy", "by"], ["cite", "site", "sight"], ["course", "coarse"],
  ["complement", "compliment"], ["council", "counsel"], ["fair", "fare"], ["hear", "here"], ["hole", "whole"], ["knew", "new"],
  ["know", "now", "no"], ["meat", "meet"], ["pair", "peer"], ["peace", "piece"], ["plain", "plane"], ["right", "write"],
  ["road", "rode"], ["sea", "see"], ["sole", "soul"], ["son", "sun"], ["steal", "steel"], ["tail", "tale"], ["to", "too", "two"],
  ["wait", "weight"], ["weak", "week"], ["wood", "would"], ["which", "witch"], ["who", "whom", "whose"], ["word", "world", "work"],
  ["sweat", "sweet"], ["barely", "bearly"], ["chose", "choose"], ["calm", "clam"], ["cloth", "clothes"], ["dose", "does"],
  ["field", "filed"], ["lighting", "lightning"], ["morning", "mourning"], ["perfect", "prefect"], ["sing", "sign"],
  ["tired", "tried"], ["united", "untied"], ["silver", "sliver"], ["dear", "deer", "dead"], ["state", "stare", "start"],
  ["county", "country"], ["clam", "calm"], ["bale", "able"], ["unite", "untie"], ["slat", "salt", "last"], ["form", "farm", "firm"]
];
const IN_LISTS = new Set(W10K);
for (const w of [...W200, ...W1K, ...W5K]) IN_LISTS.add(w);
const NEAR = HOMOPHONES.map((g) => [...new Set(g)].filter((w) => IN_LISTS.has(w))).filter((g) => g.length >= 2);

const LISTS = { "200": W200, "1k": W1K, "5k": W5K, "10k": W10K };
const WIDER = { "200": "1k", "1k": "5k", "5k": "10k", "10k": "10k" };
const cache = new Map();
/** The pool a words modifier draws from: the chosen list, widened until there are enough words. */
export function poolFor(mod, list = "200") {
  const k = `${mod}:${list}`;
  if (cache.has(k)) return cache.get(k);
  let l = LISTS[list] ? list : "200", pool = [];
  const fits = mod === "long" ? (w) => w.length >= 8
    : mod === "left" || mod === "right" ? (w) => w.length >= 2 && [...w].every((c) => ONE[mod].has(c))
    : () => true;
  for (let i = 0; i < 4; i++) {
    pool = LISTS[l].filter(fits);
    if (pool.length >= 60 || l === "10k") break;
    l = WIDER[l];
  }
  cache.set(k, pool);
  return pool;
}

/**
 * n words for a words modifier, or null if there isn't one. Never the same word twice in a row,
 * and no word more than about a tenth of the galley, so PP's repetition rule is always kept.
 */
export function modWords(mod, n, { rand, list = "200", punct = false, nums = false }) {
  if (!mod) return null;
  const out = [];
  const count = new Map(), cap = Math.max(2, Math.floor(n * 0.1));
  const push = (w) => {
    if (w === out[out.length - 1] || (n >= 20 && (count.get(w) || 0) >= cap)) return false;
    out.push(w); count.set(w, (count.get(w) || 0) + 1); return true;
  };
  let guard = 0;
  if (mod === "homo") {
    // a near-miss pair or trio, mixed in among each other so the slip is always one key away
    while (out.length < n && guard++ < n * 50) {
      const g = pick(rand, NEAR);
      const want = Math.min(g.length, n - out.length);
      const order = g.slice().sort(() => rand() - 0.5).slice(0, want);
      for (const w of order) push(w);
    }
    return decorate(out, { rand, punct, nums });
  }
  if (mod === "nightmare") {
    const pool = LISTS[list] || W200;
    while (out.length < n && guard++ < n * 50) push(pick(rand, pool));
    // the full works: punctuation and numbers always, then capitals where you don't expect them
    const marks = [",", ";", ":", "!", "?", "."];
    return decorate(out, { rand, punct: true, nums: true }).map((w, i, a) => {
      let x = w;
      if (/^[a-z]/.test(x) && rand() < 0.22) x = rand() < 0.25 && x.length <= 5 ? x.toUpperCase() : x[0].toUpperCase() + x.slice(1);
      if (i < a.length - 1 && /[a-z0-9]$/i.test(x) && rand() < 0.12) x += marks[Math.floor(rand() * marks.length)];
      return x;
    });
  }
  const pool = poolFor(mod, list);
  while (out.length < n && guard++ < n * 50) push(pick(rand, pool));
  return decorate(out, { rand, punct, nums });
}

/* ---------- proving it, from the keystroke log ---------- */

const keysOf = (result) => {
  let k = result.keys;
  if (typeof k === "string") { try { k = JSON.parse(k); } catch { return null; } }
  return Array.isArray(k) ? k : null;
};

/**
 * Was each claimed modifier kept to? Returns { ok: [ids], broken: [ids] }. Only modifiers with a
 * PP bonus are checked; the rest can't be seen in the keys (Blind, Fog...) and earn nothing extra.
 * keys: packed [word, pos, char, ok, ms, flags] (flags 1 space, 2 backspace, 4 survival life).
 */
export function proveMods(result) {
  const ids = cleanMods(result.mods || []);
  const keys = keysOf(result) || [];
  const targets = result.targets || [];
  const backs = keys.filter((k) => k[5] === 2).length;
  const out = { ok: [], broken: [] };
  for (const id of ids) {
    if (!(MODS[id].pp > 1)) continue;
    let kept = false;
    if (id === "nobs") kept = backs === 0;
    else if (id === "ink") kept = backs <= inkFor({ mode: result.mode, length: result.length, words: result.mode === "words" ? result.length : targets.length });
    else if (id === "lockout") kept = !result.forfeit && finished(result);
    else if (id === "deadline") kept = onTime(keys, targets, result.modOpts?.deadline ?? DEADLINE.pace);
    (kept ? out.ok : out.broken).push(id);
  }
  return out;
}

/** A words galley typed to its last word, or a timed one that ran its whole clock. */
function finished(r) {
  if (r.mode === "words") return (r.wordsDone || 0) >= (r.length || Infinity);
  if (r.mode === "time") return (Number(r.secs) || 0) >= (r.length || Infinity) - 0.5;
  return (r.wordsDone || 0) > 0;
}

/** Every key of every word inside that word's window, which opens with the space before it. */
function onTime(keys, targets, pace) {
  if (!DEADLINE.paces.includes(pace)) return false;
  const opens = new Map(); // word → ms its window opened
  let first = null;
  for (const k of keys) {
    const [w, , , , ms, flags] = k;
    if (flags === 2 || flags === 4) continue; // a correction inside the word is fine; stepping back would show up as a late key
    if (first == null) { first = ms; opens.set(0, ms); }
    if (!opens.has(w)) return false; // a word reached without the space before it
    if (ms - opens.get(w) > deadlineMs(targets[w] || "", pace) + DEADLINE.slackMs) return false;
    if (flags === 1) opens.set(w + 1, ms);
  }
  return first != null;
}

/** The PP multiplier a galley has earned from its modifiers, with what it's for. */
export function modBonus(result) {
  const { ok } = proveMods(result);
  return { mult: ok.reduce((m, id) => m * MODS[id].pp, 1), ids: ok };
}

/** Does a galley with these modifiers count for PP at all? */
export const modsRanked = (r) => !r.forfeit && cleanMods(r.mods || []).every((id) => MODS[id].ranked !== false);

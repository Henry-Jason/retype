// Duos: two typists, one galley, taking turns. The rules of a relay and the sums afterwards, pure
// so they can be tested, and shared by hot-seat duos (one keyboard, see ui/app.js) and online ones
// (friend rooms, see core/room.js and ui/app.js).
//
// Swap rules:
//   time   turns of N seconds (the clock decides; a swap mid-word is a hard cut unless "clean handoff")
//   words  turns of N words
//   tag    you type until you make a mistake, then your partner takes over
//   split  hot-seat only: both at once, one on the left-hand keys, one on the right
//   sync   online only: both type the whole galley side by side; the team scores as its worse half
import { score } from "./progress.js";

export const RELAY = {
  rules: {
    time: { label: "Relay", blurb: "Swap every few seconds; the clock doesn't stop for the handover" },
    words: { label: "Word relay", blurb: "Swap every few words" },
    tag: { label: "Tag out", blurb: "Type until you slip, then your partner takes over" },
    split: { label: "Split keyboard", blurb: "Both at once: one types the left-hand keys, one the right", local: true },
    sync: { label: "Sync", blurb: "Both type the whole galley; the team scores as its worse half", online: true }
  },
  turns: [5, 10, 15],
  lengths: { time: [30, 60, 120], words: [50, 100] },
  warnMs: 2000,       // the baton warning: the last two seconds of a timed turn
  graceMs: 1500       // online: keys sent this long after a turn ends still count (they were typed in it)
};

const LEFT = new Set("qwertasdfgzxcvb12345`~!@#$%");
const RIGHT = new Set("yuiophjklnm67890-=[]\\;',./^&*()_+{}|:\"<>?");
/** Split keyboard: which half a key is on (0 left, 1 right), or null for the space bar. */
export function handOf(ch) {
  if (ch === " ") return null;
  const c = ch.toLowerCase();
  return LEFT.has(c) ? 0 : RIGHT.has(c) ? 1 : null;
}

/**
 * Whose turn it is. ms: time since the start; committed: words finished; slips: mistakes so far
 * (tag out); owner: who started the word in hand, kept to the end of it with a clean handoff.
 */
export function turnOf({ rule, turn = 10, ms = 0, committed = 0, slips = 0, clean = false, owner = null }) {
  if (rule === "time") {
    const raw = Math.floor(Math.max(0, ms) / (turn * 1000)) % 2;
    return clean && owner != null ? owner : raw;
  }
  if (rule === "words") return Math.floor(committed / turn) % 2;
  if (rule === "tag") return slips % 2;
  return 0;
}

/** Time left in this timed turn, ms, and whether it's the baton warning. */
export function turnLeft(turn, ms) {
  const T = turn * 1000, left = T - (Math.max(0, ms) % T);
  return { left, warn: left <= RELAY.warnMs };
}

/**
 * The relay strip: one segment per spell at the keys, with that spell's speed and slips, and the
 * same for each player overall. keys: [{ p, ok, at (s), bs?, space?, missed? }], in order.
 * secs: the galley's length. Returns { segs, players: [a, b], dropped } where dropped is the
 * index of the segment with the most slips (null if nobody slipped).
 */
export function relaySummary(keys, secs, { rule = null, turn = 10 } = {}) {
  const segs = [];
  let cur = null;
  if (rule === "split") return splitSummary(keys, secs);
  if (rule === "time") {
    // timed turns are the clock's: one spell per turn, typed in or not (a key from a clean
    // handoff that ran over still belongs to the turn it was started in)
    const T = turn, n = Math.max(1, Math.ceil(secs / T - 0.05)); // a hair over the clock is the same last turn
    for (let i = 0; i < n; i++) segs.push({ p: i % 2, from: i * T, to: Math.min(secs, (i + 1) * T), keys: 0, ok: 0, slips: 0, chars: 0 });
    for (const k of keys) {
      if (k.life || k.bs) continue;
      let i = Math.min(n - 1, Math.floor((k.at || 0) / T));
      if (segs[i].p !== (k.p ?? 0) && i > 0) i--;
      const s = segs[i]; s.keys++;
      if (k.ok) { s.ok++; s.chars++; } else s.slips++;
    }
    return finishSummary(segs);
  }
  for (const k of keys) {
    if (k.life) continue;
    const p = k.p ?? 0;
    if (!cur || cur.p !== p) {
      if (cur) cur.to = k.at;
      cur = { p, from: cur ? k.at : 0, to: null, keys: 0, ok: 0, slips: 0, chars: 0 };
      segs.push(cur);
    }
    if (k.bs) continue;
    cur.keys++;
    if (k.ok) { cur.ok++; cur.chars++; } else cur.slips++;
  }
  if (cur) cur.to = Math.max(cur.from, secs);
  return finishSummary(segs);
}

const rate = (chars, s) => (s > 0.2 ? chars / 5 / (s / 60) : 0);
/** Split keyboard: no spells, just each half's share of the keys, side by side. */
function splitSummary(keys, secs) {
  const segs = [0, 1].map((p) => ({ p, from: 0, to: secs, keys: 0, ok: 0, slips: 0, chars: 0 }));
  for (const k of keys) {
    if (k.life || k.bs) continue;
    const s = segs[k.p ?? 0]; s.keys++;
    if (k.ok) { s.ok++; s.chars++; } else s.slips++;
  }
  const out = finishSummary(segs);
  const all = Math.max(1, segs[0].keys + segs[1].keys);
  for (const s of out.segs) { s.share = s.keys / all; s.secs = secs * s.share; }
  return out;
}
function finishSummary(segs) {
  for (const s of segs) {
    s.secs = Math.max(0, s.to - s.from);
    s.wpm = rate(s.chars, s.secs);
    s.acc = s.keys ? (s.ok / s.keys) * 100 : 100;
  }
  const players = [0, 1].map((p) => {
    const mine = segs.filter((s) => s.p === p);
    const keysN = mine.reduce((t, s) => t + s.keys, 0), ok = mine.reduce((t, s) => t + s.ok, 0), secsN = mine.reduce((t, s) => t + s.secs, 0);
    return { turns: mine.length, keys: keysN, slips: keysN - ok, secs: secsN, wpm: rate(ok, secsN), acc: keysN ? (ok / keysN) * 100 : 100 };
  });
  let dropped = null, most = 0;
  segs.forEach((s, i) => { if (s.slips > most) { most = s.slips; dropped = i; } });
  return { segs, players, dropped };
}

/** Who typed each packed key, as a string of 0s and 1s (stored on the result). */
export const whoString = (keys) => keys.map((k) => (k.p ? "1" : "0")).join("");
/** And back: the players for a stored result's packed keys. */
export const whoOf = (s = "", n = 0) => Array.from({ length: n }, (_, i) => (s[i] === "1" ? 1 : 0));

/** The pair, however the names are typed, for a pair's own bests: "ana & ben" (order doesn't matter). */
export const pairKey = (names = []) => names.map((n) => String(n || "").trim().toLowerCase().replace(/\s+/g, " ")).sort().join(" & ");

/* ---------- online duos, in friend rooms ---------- */

/**
 * Teams for a round, from the players racing, in joining order: { t1: [a, b], t2: [c, d], t3: [e] }.
 * An odd player out types solo (a team of one, every turn theirs).
 */
export function pairUp(uids) {
  const teams = {};
  for (let i = 0; i < uids.length; i += 2) teams[`t${i / 2 + 1}`] = uids.slice(i, i + 2);
  return teams;
}

/** The team a player is on, and which of the two they are (0 or 1). */
export function seatOf(teams = {}, uid) {
  for (const [tid, t] of Object.entries(teams)) {
    const i = (t || []).indexOf(uid);
    if (i >= 0) return { tid, seat: i, team: t };
  }
  return null;
}

/**
 * May this seat type now? Online the server's clock decides timed turns; a partner who has left
 * hands everything to the one still there.
 */
export function mayType({ rule, turn, ms, committed, slips, seat, solo = false }) {
  if (solo || rule === "sync") return true;
  return turnOf({ rule, turn, ms, committed, slips }) === seat;
}

/**
 * Team standings for a round of an online duo race: each team's run is what its members report
 * (they share one galley, so the same numbers; the best report wins). Sync teams score as the
 * worse of the two. Returns rows like room.standings, one per team, named "Ana & Ben".
 */
export function teamStandings(room, round = room?.round, me = null) {
  const runs = room?.runs?.[round] || {}, teams = room?.teams?.[round] || {}, sync = room?.settings?.relay === "sync";
  const rows = Object.entries(teams).map(([tid, uids]) => {
    const reps = uids.map((u) => runs[u]).filter(Boolean);
    const name = uids.map((u) => room.players?.[u]?.name || "Someone").join(" & ");
    const online = uids.some((u) => room.players?.[u]?.online);
    let r;
    if (sync && reps.length) {
      // the worse half: the lower score once both are done, the one further behind while typing
      const done = reps.length === uids.length && reps.every((x) => x.done);
      r = done ? reps.reduce((a, b) => ((a.score ?? 0) <= (b.score ?? 0) ? a : b)) : reps.reduce((a, b) => (a.c <= b.c ? a : b));
      r = { ...r, done };
    } else r = reps.reduce((a, b) => (!a || (b.done && !a.done) || b.c > a.c ? b : a), null);
    r = r || { c: 0, w: 0, wpm: 0, acc: 100, done: false };
    return { uid: tid, tid, uids, name, online, me: uids.includes(me), ...r, done: !!r.done, score: r.done ? (r.score ?? score(r.wpm, r.acc)) : r.score };
  });
  rows.sort((a, b) => (a.done !== b.done ? (a.done ? -1 : 1) : a.done ? (b.score - a.score) || (a.secs - b.secs) : (b.c - a.c) || (b.wpm - a.wpm)));
  rows.forEach((r, i) => { r.place = i + 1; });
  return rows;
}

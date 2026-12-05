// More boards: one per kind of galley (mode boards), online duos, and countries. Pure functions,
// shared by the Cloud Functions (functions/index.js, through functions/shared) and the app, so
// what the server accepts and what the app shows come from the same rules.
//
//   boards/mode-{key}/entries/{uid}     your best galley of that kind (words or time at a preset length,
//                                        a word list, punctuation and numbers; or survival by lives and floor)
//   boards/duo-{key}/entries/{a_b}      a pair's best online relay of that kind (both players' copies checked)
//   boards/nations/entries/{cc}         each country: the sum of its top ten players' PP
// Every entry carries the player's country (if they've set one), so any board can be filtered by it.
import { mulberry32 } from "./rng.js";
import { genWords } from "./words.js";
import { verifyForBoard } from "./verify.js";
import { decodeKeys } from "./keylog.js";
import { survivalSeq, replayLives, SURVIVAL } from "./survival.js";
import { keyMods } from "./mods.js";
import { score as scoreOf } from "./progress.js";

const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;
const HOUR = 3600000;
const fail = (reason, quiet = false) => ({ ok: false, reason, quiet });

export const MODE_BOARDS = {
  words: [25, 50, 100],
  time: [15, 30, 60, 120],
  lists: ["200", "1k", "5k", "10k"],
  lives: SURVIVAL.lives,
  floors: SURVIVAL.floors
};

/* ---------- mode boards ---------- */

/**
 * The mode board a galley belongs on, or null. Ordinary galleys only (not drills, challenges or the
 * daily, whose words are known in advance), at a preset length, without sudden death or any
 * modifier that changes the typing (feel ones like Night shift are fine).
 */
export function modeBoardKey(r) {
  if (r.kind !== "normal" || r.sudden || r.forfeit || keyMods(r.mods || []).length) return null;
  const extra = `${r.punct ? "-p" : ""}${r.nums ? "-n" : ""}`;
  if (r.mode === "survival") {
    const s = r.surv || {};
    if (s.regen || !MODE_BOARDS.lives.includes(s.lives) || !MODE_BOARDS.floors.includes(s.floor)) return null;
    return `surv${s.lives}-f${s.floor}${extra}`;
  }
  if (!MODE_BOARDS.lists.includes(r.list)) return null;
  if (r.mode === "words" && MODE_BOARDS.words.includes(r.length)) return `words${r.length}-${r.list}${extra}`;
  if (r.mode === "time" && MODE_BOARDS.time.includes(r.length)) return `time${r.length}-${r.list}${extra}`;
  return null;
}

/** "60 seconds · top 1,000 · punctuation", for a mode board's key. */
export function modeBoardLabel(key) {
  const m = key.match(/^(words|time|surv)(\d+)-(f?\d+k?|\d+)((?:-[pn])*)$/);
  if (!m) return key;
  const [, kind, n, mid, rest] = m;
  const extras = [rest.includes("-p") ? "punctuation" : "", rest.includes("-n") ? "numbers" : ""].filter(Boolean);
  if (kind === "surv") {
    const floor = +mid.slice(1);
    return ["survival", `${n} ${n === "1" ? "life" : "lives"}`, floor ? `${floor} wpm floor` : "no floor", ...extras].join(" · ");
  }
  const list = mid === "200" ? "top 200" : `top ${mid.replace("k", ",000")}`;
  return [kind === "time" ? `${n} seconds` : `${n} words`, list, ...extras].join(" · ");
}

/** Were these the words the seed deals? (So nobody can pick an easy set and post it.) */
export function dealtWords(r) {
  const t = r.targets || [];
  if (!t.length || !Number.isInteger(r.seed)) return false;
  let words;
  if (r.mode === "survival") words = survivalSeq(r.seed, t.length, { punct: !!r.punct, nums: !!r.nums });
  else {
    const rand = mulberry32(r.seed), opts = { rand, list: r.list, punct: !!r.punct, nums: !!r.nums };
    // a words galley is dealt in one go; a timed one 80 words, then 50 at a time from the same seed
    words = r.mode === "words" ? genWords(r.length, opts) : genWords(80, opts);
    while (r.mode === "time" && words.length < t.length) words = words.concat(genWords(50, opts));
  }
  return t.every((w, i) => w === words[i]);
}

/**
 * The entry for a mode board, checked from the keystrokes: { ok, key, entry } or { ok: false }.
 * Words and time boards go by score; survival by words survived, then score (rank).
 */
export function modeEntry({ uid, rid, result, name, country, now }) {
  if (result.userId !== uid || result.id !== rid) return fail("result filed under the wrong account");
  const key = modeBoardKey(result);
  if (!key) return fail("not a mode board galley", true);
  if (!(result.at < now + HOUR)) return fail("from the future");
  if ((result.wordsDone || 0) < 10) return fail("too short", true);
  if (!dealtWords(result)) return fail("not the words its seed deals");
  let keys = result.keys;
  keys = decodeKeys(keys);
  if (!keys) return fail("unreadable keystroke log");
  let words = null;
  if (result.mode === "survival") {
    const life = replayLives(keys, result.targets, result.surv, Number(result.secs) || null);
    if (!life.ok) return life;
    if (life.words !== result.wordsDone) return fail("words survived don't match the keystrokes");
    words = life.words;
  } else if (result.mode === "words" && result.wordsDone < result.length) return fail("not finished", true);
  else if (result.mode === "time" && (Number(result.secs) || 0) < result.length - 0.5) return fail("stopped before the clock", true);
  const v = verifyForBoard({ ...result, keys });
  if (!v.ok) return v;
  const score = round(Math.min(v.score, 999), 2);
  return {
    ok: true, key,
    entry: {
      uid, name: name || "Anonymous typist", ...(country ? { country } : {}),
      wpm: round(v.wpm, 1), acc: round(v.acc, 2), score, at: result.at, resultId: rid, clean: !!result.clean,
      ...(words != null ? { words, rank: words * 1000 + score } : {})
    }
  };
}

/** Does a new entry beat the one there? (Survival: further, then a better score; otherwise score, then sooner.) */
export const beats = (next, cur) => !cur || (next.rank != null ? next.rank > cur.rank : next.score > cur.score + 1e-9);

/* ---------- online duos ---------- */

export const DUO_BOARDS = { rules: ["time", "words", "tag", "sync"], words: [10, 25, 50, 100], time: [15, 30, 60], lists: ["200", "1k", "5k", "10k"] };

/** The duo board an online relay belongs on, or null: "time-time60-200". */
export function duoBoardKey(r) {
  const d = r.duo, o = d?.online;
  if (r.kind !== "duo" || !o || d.solo || !Array.isArray(o.uids) || o.uids.length !== 2) return null;
  if (!DUO_BOARDS.rules.includes(d.rule) || !DUO_BOARDS.lists.includes(r.list)) return null;
  const turn = d.rule === "time" || d.rule === "words" ? d.turn : "";
  if (r.mode === "words" && DUO_BOARDS.words.includes(r.length)) return `${d.rule}${turn}-words${r.length}-${r.list}${r.punct ? "-p" : ""}${r.nums ? "-n" : ""}`;
  if (r.mode === "time" && DUO_BOARDS.time.includes(r.length)) return `${d.rule}${turn}-time${r.length}-${r.list}${r.punct ? "-p" : ""}${r.nums ? "-n" : ""}`;
  return null;
}

const RULES = { time: "relay", words: "word relay", tag: "tag out", sync: "sync" };
export function duoBoardLabel(key) {
  const m = key.match(/^(time|words|tag|sync)(\d*)-(words|time)(\d+)-(\d+k?)((?:-[pn])*)$/);
  if (!m) return key;
  const [, rule, turn, mode, n, list, rest] = m;
  const every = rule === "time" ? ` every ${turn}s` : rule === "words" ? ` every ${turn} words` : "";
  return [`${RULES[rule]}${every}`, mode === "time" ? `${n} seconds` : `${n} words`, list === "200" ? "top 200" : `top ${list.replace("k", ",000")}`, rest.includes("-p") ? "punctuation" : "", rest.includes("-n") ? "numbers" : ""].filter(Boolean).join(" · ");
}

/** The pair's id on a board: both uids, in order. */
export const pairId = (uids) => [...uids].sort().join("_");
/** Where one player's copy of a relay waits for the other's: duoRuns/{this}/seats/{uid}. */
export const duoRunId = (r) => `${r.duo.online.code}-${r.duo.online.round}-${r.duo.online.team}`;

/**
 * One player's copy of an online relay, checked: the words the seed deals, finished, and the
 * keystrokes re-scored. Returns the seat's numbers for pairing with the partner's, or why not.
 */
export function duoSeat({ uid, rid, result, now }) {
  if (result.userId !== uid || result.id !== rid) return fail("result filed under the wrong account");
  const key = duoBoardKey(result);
  if (!key) return fail("not a duo board relay", true);
  if (!result.duo.online.uids.includes(uid)) return fail("not on that team");
  if (!(result.at < now + HOUR)) return fail("from the future");
  if (result.mode === "words" && (result.wordsDone || 0) < result.length) return fail("not finished", true);
  if (result.mode === "time" && (Number(result.secs) || 0) < result.length - 0.5) return fail("stopped before the clock", true);
  if (!dealtWords(result)) return fail("not the words its seed deals");
  const v = verifyForBoard(result);
  if (!v.ok) return v;
  return { ok: true, key, seat: { uid, rid, key, uids: [...result.duo.online.uids].sort(), wpm: v.wpm, acc: v.acc, score: v.score, keyCount: v.keys, at: result.at, seed: result.seed } };
}

/**
 * Both copies in: the team's entry. They must agree on the board, the team and the seed; a shared
 * relay's two logs must match (to within a key at the bell), and a sync team scores as its worse half.
 */
export function duoEntry(a, b, names = {}, rule = null) {
  if (!a || !b || a.uid === b.uid) return fail("waiting for the other half");
  if (a.key !== b.key || a.seed !== b.seed || pairId(a.uids) !== pairId(b.uids)) return fail("the two copies don't agree");
  if (rule !== "sync" && Math.abs(a.keyCount - b.keyCount) > 1) return fail("the two copies of the relay differ");
  const worse = a.score <= b.score ? a : b;
  return {
    ok: true,
    entry: {
      id: pairId(a.uids), uids: a.uids, names: a.uids.map((u) => names[u] || "Anonymous typist"),
      wpm: round(worse.wpm, 1), acc: round(worse.acc, 2), score: round(Math.min(scoreOf(worse.wpm, worse.acc), 999), 2), at: Math.max(a.at, b.at)
    }
  };
}

/* ---------- countries ---------- */

// ISO 3166-1 alpha-2. Names come from the browser (Intl.DisplayNames), flags from the code.
export const COUNTRIES = ("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ " +
  "DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ " +
  "OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ " +
  "UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW").split(" ");
const CC = new Set(COUNTRIES);
/** A country code as typed or sent, cleaned: "ie" → "IE"; "" if it isn't one. */
export const cleanCountry = (s) => { const c = String(s || "").trim().toUpperCase(); return CC.has(c) ? c : ""; };
/** 🇮🇪 from "IE". */
export const flag = (cc) => (cc && CC.has(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "");

export const NATION_TOP = 10;
/** A country's line on the nations board, from its players' PP entries (best first). */
export function nationEntry(cc, players, count) {
  const top = players.slice(0, NATION_TOP);
  return { cc, pp: round(top.reduce((t, p) => t + (p.pp || 0), 0), 2), players: count, best: top[0] ? { name: top[0].name, pp: top[0].pp } : null };
}

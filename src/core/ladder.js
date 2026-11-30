// The clean ladder: each word stays until you've typed it cleanly three times running (one
// appearance a round), then it's retired. The drill ends when every word is retired, or after
// a round cap so it can't go on for ever.
import { shuffleSpread } from "./words.js";

export const LADDER = { need: 3, sizes: [5, 10, 15], maxRounds: 12 };

export function newLadder(words, need = LADDER.need) {
  return { need, round: 0, left: words.map((word) => ({ word, run: 0 })), retired: [] };
}

/** The next round's words: whatever's left, shuffled (never starting with the word that ended the last round). */
export function nextRound(l, rand, last = null) {
  if (!l.left.length || l.round >= LADDER.maxRounds) return [];
  let words = shuffleSpread(l.left.map((x) => x.word), rand);
  if (words.length > 1 && words[0] === last) words = [...words.slice(1), words[0]];
  l.round++;
  return words;
}

/** A word finished: clean climbs a rung, anything else drops back to the bottom. Returns "retired", "up" or "down". */
export function mark(l, word, clean) {
  const x = l.left.find((y) => y.word === word);
  if (!x) return null;
  if (!clean) { x.run = 0; return "down"; }
  x.run++;
  if (x.run < l.need) return "up";
  l.left = l.left.filter((y) => y !== x); l.retired.push(word);
  return "retired";
}

export const ladderDone = (l) => !l.left.length || l.round >= LADDER.maxRounds;

import { describe, it, expect } from "vitest";
import { MODS, cleanMods, toggleMod, modsFor, textMod, keyMods, comboOf, inkFor, deadlineMs, modWords, poolFor, proveMods, modBonus, modsRanked, DEADLINE } from "../src/core/mods.js";
import { ppFor, difficulty, countsForPp } from "../src/core/pp.js";
import { modeKey, updateBests } from "../src/core/progress.js";
import { encodeChallenge, decodeChallenge } from "../src/core/challenge.js";
import { genWords } from "../src/core/words.js";
import { mulberry32 } from "../src/core/rng.js";
import { bestLabel } from "../src/ui/stats.js";

/** A packed keystroke log typing each word right, gap ms per key; backs: word indexes with one typo fixed by backspace. */
function typeIt(targets, { gap = 150, backs = [], start = 0 } = {}) {
  const keys = []; let ms = start;
  targets.forEach((t, w) => {
    [...t].forEach((ch, p) => {
      if (p === 0 && backs.includes(w)) { keys.push([w, 0, "#", 0, ms += gap, 0]); keys.push([-1, -1, "", 0, ms += gap, 2]); }
      keys.push([w, p, ch, 1, ms += gap, 0]);
    });
    if (w < targets.length - 1) keys.push([w, t.length, " ", 1, ms += gap, 1]);
  });
  return keys;
}
const galley = (n, extra = {}) => {
  const targets = genWords(n, { rand: mulberry32(9), list: "1k" });
  return { id: "g1", at: 1, kind: "normal", mode: "words", length: n, list: "1k", wordsDone: n, wpm: 80, acc: 100, secs: 40, targets, keys: typeIt(targets), ...extra };
};

describe("choosing modifiers", () => {
  it("keeps one words modifier and one backspace rule", () => {
    expect(cleanMods(["long", "homo", "blind"])).toEqual(["blind", "homo"]);
    expect(cleanMods(["nobs", "ink"])).toEqual(["ink"]);
    expect(cleanMods(["bogus", "sudden", "fog"])).toEqual(["fog"]);
  });
  it("typewriter brings no backspace, unless a backspace rule is already on", () => {
    expect(toggleMod([], "typewriter")).toEqual(["nobs", "typewriter"]);
    expect(toggleMod(["ink"], "typewriter")).toEqual(["ink", "typewriter"]);
    expect(toggleMod(["nobs", "typewriter"], "typewriter")).toEqual(["nobs"]);
  });
  it("applies only where it makes sense", () => {
    const all = Object.keys(MODS);
    expect(modsFor(all, { kind: "room", mode: "words" })).toEqual([]);
    expect(modsFor(all, { kind: "daily", mode: "words" })).toEqual([]);
    expect(modsFor(["long", "lockout"], { kind: "normal", mode: "flow" })).toEqual(["long"]);
    expect(modsFor(["long", "deadline", "blind"], { kind: "code", mode: "code", code: true })).toEqual(["blind"]);
    expect(modsFor(["right", "nobs"], { kind: "quote", mode: "quote", quote: true })).toEqual(["nobs"]);
  });
  it("names combos and keeps cosmetic ones out of bests", () => {
    expect(comboOf(["lockout", "blind", "nobs", "night"]).name).toBe("Hot Metal");
    expect(comboOf(["blind"])).toBe(null);
    expect(keyMods(["night", "nobs", "press", "typewriter"])).toEqual(["nobs"]);
    expect(textMod(["blind", "left"])).toBe("left");
  });
});

describe("words modifiers", () => {
  for (const mod of ["long", "homo", "left", "right", "nightmare"]) {
    it(`${mod}: Corratype's words, varied enough to earn PP, on every list`, () => {
      for (const list of ["200", "1k", "5k", "10k"]) {
        for (let seed = 1; seed <= 5; seed++) {
          const w = modWords(mod, 50, { rand: mulberry32(seed), list });
          expect(w).toHaveLength(50);
          for (let i = 1; i < w.length; i++) expect(w[i]).not.toBe(w[i - 1]);
          expect(difficulty(w).ok).toBe(true);
        }
      }
    });
  }
  it("long words are long, one-handed words are one-handed", () => {
    expect(poolFor("long", "200").every((w) => w.length >= 8)).toBe(true);
    expect(modWords("left", 30, { rand: mulberry32(2), list: "1k" }).join("")).toMatch(/^[qwertasdfgzxcvb]+$/);
    expect(modWords("right", 30, { rand: mulberry32(2), list: "1k" }).join("")).toMatch(/^[yuiophjklnm]+$/);
  });
  it("the long words are harder than the list's ordinary ones", () => {
    const plain = difficulty(genWords(100, { rand: mulberry32(1), list: "1k" })).value;
    expect(difficulty(modWords("long", 100, { rand: mulberry32(1), list: "1k" })).value).toBeGreaterThan(plain);
  });
  it("no modifier, no words", () => expect(modWords(null, 10, { rand: mulberry32(1) })).toBe(null));
});

describe("proving modifiers from the keys", () => {
  it("no backspace: none in the log", () => {
    expect(proveMods(galley(30, { mods: ["nobs"] })).ok).toEqual(["nobs"]);
    const g = galley(30, { mods: ["nobs"] }); g.keys = typeIt(g.targets, { backs: [3] });
    expect(proveMods(g).broken).toEqual(["nobs"]);
  });
  it("ink: up to the allowance", () => {
    expect(inkFor({ mode: "words", length: 30 })).toBe(3);
    expect(inkFor({ mode: "words", length: 100 })).toBe(10);
    expect(inkFor({ mode: "time", length: 60 })).toBe(6);
    const g = galley(30, { mods: ["ink"] });
    g.keys = typeIt(g.targets, { backs: [1, 2, 3] }); expect(proveMods(g).ok).toEqual(["ink"]);
    g.keys = typeIt(g.targets, { backs: [1, 2, 3, 4] }); expect(proveMods(g).broken).toEqual(["ink"]);
  });
  it("lockout: finished, and not a forfeit", () => {
    expect(proveMods(galley(30, { mods: ["lockout"] })).ok).toEqual(["lockout"]);
    expect(proveMods(galley(30, { mods: ["lockout"], wordsDone: 20 })).broken).toEqual(["lockout"]);
    expect(proveMods(galley(30, { mods: ["lockout"], forfeit: true })).broken).toEqual(["lockout"]);
    expect(proveMods({ ...galley(30), mods: ["lockout"], mode: "time", length: 30, secs: 30 }).ok).toEqual(["lockout"]);
  });
  it("deadline: every word inside its window", () => {
    const g = galley(30, { mods: ["deadline"], modOpts: { deadline: 40 } });
    expect(proveMods(g).ok).toEqual(["deadline"]); // 150ms a key is 80 wpm, well inside 40
    g.keys = typeIt(g.targets, { gap: 400 }); // 30 wpm: too slow for a 40 wpm deadline
    expect(proveMods(g).broken).toEqual(["deadline"]);
    g.modOpts.deadline = 37; // not a pace you can choose
    g.keys = typeIt(g.targets);
    expect(proveMods(g).broken).toEqual(["deadline"]);
    expect(deadlineMs("cat", 60)).toBe(800);
    expect(deadlineMs("international", 40)).toBe(4200);
  });
  it("pays the bonus only for what's proved, and nothing for what can't be seen", () => {
    const base = ppFor(galley(30)).pp;
    expect(ppFor(galley(30, { mods: ["nobs", "lockout"] })).pp / base).toBeCloseTo(MODS.nobs.pp * MODS.lockout.pp, 6);
    expect(ppFor(galley(30, { mods: ["blind", "fog"] })).pp).toBeCloseTo(base, 6);
    expect(modBonus(galley(30, { mods: ["nobs"], forfeit: true })).mult).toBe(MODS.nobs.pp);
  });
  it("mirror and forfeits earn no PP", () => {
    expect(countsForPp(galley(30, { mods: ["mirror"] }))).toBe(false);
    expect(countsForPp(galley(30, { forfeit: true }))).toBe(false);
    expect(modsRanked(galley(30, { mods: ["hidden"] }))).toBe(true);
  });
  it("works from the cloud copy too (keys as a string)", () => {
    const g = galley(30, { mods: ["nobs"] });
    expect(proveMods({ ...g, keys: JSON.stringify(g.keys) }).ok).toEqual(["nobs"]);
  });
});

describe("bests and links", () => {
  it("modifiers split bests; cosmetic ones and none don't change the key", () => {
    const r = { kind: "normal", mode: "words", length: 25, list: "200" };
    expect(modeKey(r)).toBe("25w 200");
    expect(modeKey({ ...r, mods: ["night"] })).toBe("25w 200");
    expect(modeKey({ ...r, mods: ["nobs", "blind"] })).toBe("25w 200 mods=nobs,blind");
    expect(bestLabel("25w 200 mods=nobs,blind")).toBe("25 words · top 200 · no backspace + blind");
    expect(modeKey({ kind: "quote", length: 30, mods: ["fog"] })).toBe("quote:medium mods=fog");
  });
  it("a forfeit is never a best", () => {
    const r = { kind: "normal", mode: "words", length: 25, list: "200", wordsDone: 25, score: 50, wpm: 50, acc: 100, at: 1, id: "a", forfeit: true };
    expect(updateBests({}, r).isBest).toBe(false);
  });
  it("challenge links carry modifiers and the deadline pace", () => {
    const c = decodeChallenge(encodeChallenge({ seed: 5, mode: "words", length: 25, list: "1k", mods: ["long", "deadline", "x"], deadline: 60 }));
    expect(c.mods).toEqual(["deadline", "long"]);
    expect(c.deadline).toBe(60);
    expect(decodeChallenge(encodeChallenge({ seed: 5, mode: "words", length: 25, list: "1k" })).mods).toBeUndefined();
    expect(DEADLINE.paces).toContain(c.deadline);
  });
});

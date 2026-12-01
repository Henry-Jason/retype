import { describe, it, expect } from "vitest";
import { mulberry32 } from "../src/core/rng.js";
import { classify, unpack, slipProfile, slipDrill, nextDoor } from "../src/core/slips.js";
import { rhythmScore, packedTimes } from "../src/core/rhythm.js";
import { stretchOf, sprintWords, splitStretches } from "../src/core/sprint.js";
import { newLadder, nextRound, mark, ladderDone, LADDER } from "../src/core/ladder.js";
import { coachNote } from "../src/core/coach.js";
import { analyse } from "../src/core/analysis.js";

// a live-style log for one word typed as `typed` (no corrections), then a space
const word = (w, typed, tgt) => [...typed].map((ch, pos) => ({ w, pos, ch, ok: ch === tgt[pos] }))
  .concat([{ w, pos: typed.length, ch: " ", space: true, ok: typed.length >= tgt.length, missed: Math.max(0, tgt.length - typed.length) }]);
const types = (typed, tgt) => classify(word(0, typed, tgt), [tgt]).map((s) => s.type);

describe("slip types", () => {
  it("names the usual slips", () => {
    expect(types("teh", "the")).toEqual(["swap"]);
    expect(types("leter", "letter")).toEqual(["double"]);
    expect(types("accross", "across")).toEqual(["double"]);
    expect(types("wich", "which")).toEqual(["skip"]);
    expect(types("th", "the")).toEqual(["skip"]); // a space too soon
    expect(types("thee", "the")).toEqual(["extra"]);
    expect(types("The", "the")).toEqual(["caps"]);
    expect(types("thr", "the")).toEqual(["near"]);
    expect(types("thq", "the")).toEqual(["other"]);
  });
  it("counts one slip per run until a backspace", () => {
    const keys = [{ w: 0, pos: 0, ch: "x", ok: false }, { w: 0, pos: 1, ch: "y", ok: false }, { bs: true }, { bs: true },
      { w: 0, pos: 0, ch: "t", ok: true }, { w: 0, pos: 1, ch: "j", ok: false }];
    expect(classify(keys, ["the"])).toHaveLength(2);
  });
  it("knows which keys are next door", () => {
    expect(nextDoor("r", "e")).toBe(true);
    expect(nextDoor("f", "r")).toBe(true);
    expect(nextDoor("q", "p")).toBe(false);
  });
  it("reads stored galleys and finds the worst kind", () => {
    const targets = ["the", "the", "letter"];
    const packed = [[0, 0, "t", 1, 100, 0], [0, 1, "e", 0, 200, 0], [0, 2, "h", 0, 300, 0], [0, 3, " ", 1, 400, 1],
      [1, 0, "t", 1, 500, 0], [1, 1, "e", 0, 600, 0], [1, 2, "h", 0, 700, 0], [1, 3, " ", 1, 800, 1],
      [2, 0, "l", 1, 900, 0], [2, 1, "e", 1, 1000, 0], [2, 2, "t", 1, 1100, 0], [2, 3, "e", 0, 1200, 0]];
    expect(unpack(packed, targets)[3]).toMatchObject({ space: true, missed: 0 });
    const p = slipProfile([{ kind: "normal", keys: packed, targets, keyCount: 12 }]);
    expect(p.counts).toMatchObject({ swap: 2, double: 1 });
    expect(p.worst).toBe("swap");
    expect(p.top("swap")).toEqual(["he"]);
  });
  it("builds a drill for each kind", () => {
    const p = slipProfile([]);
    for (const t of ["swap", "double", "skip", "extra", "near", "caps"]) {
      const d = slipDrill(t, p, { rand: mulberry32(3), n: 30 });
      expect(d.words).toHaveLength(30);
    }
    expect(slipDrill("double", p, { rand: mulberry32(1), n: 20 }).words.every((w) => /(.)\1/.test(w))).toBe(true);
    expect(slipDrill("caps", p, { rand: mulberry32(1), n: 20 }).words.some((w) => /^[A-Z]/.test(w))).toBe(true);
  });
});

describe("rhythm", () => {
  const steadyAt = (n, perSec) => Array.from({ length: n }, (_, i) => i / perSec);
  it("scores steady typing high and stop-start typing low", () => {
    expect(rhythmScore(steadyAt(100, 6))).toBeGreaterThan(95);
    // bursts of 10 keys in a second, then a second of nothing
    const lumpy = []; for (let s = 0; s < 16; s += 2) for (let k = 0; k < 10; k++) lumpy.push(s + k / 10);
    expect(rhythmScore(lumpy)).toBeLessThan(30);
    expect(rhythmScore([0.1, 0.5, 1])).toBe(null);
  });
  it("reads stored galleys, leaving out backspaces", () => {
    expect(packedTimes([[0, 0, "a", 1, 100, 0], [-1, -1, "", 0, 300, 2], [0, 1, "b", 1, 900, 0]])).toEqual([0.1, 0.9]);
  });
});

describe("sprint intervals", () => {
  it("knows the stretch, easy first", () => {
    expect(stretchOf(0, 4)).toMatchObject({ kind: "easy", left: 4, round: 1, first: true });
    expect(stretchOf(5, 4)).toMatchObject({ kind: "sprint", left: 3, round: 1, first: false });
    expect(stretchOf(8, 4)).toMatchObject({ kind: "easy", round: 2, first: true });
    expect(sprintWords(3, 12)).toBe(72);
  });
  it("splits speed and accuracy between sprints and easy stretches", () => {
    // len 1: word 0 easy, word 1 sprint, word 2 easy
    const targets = ["abcd", "abcd", "abcd"], typed = ["abcd", "abcd", "abcx"];
    const keys = [{ w: 0, ok: true, at: 1 }, { w: 0, space: true, ok: true, at: 2 }, { w: 1, ok: true, at: 2.5 }, { w: 1, space: true, ok: true, at: 3 },
      { w: 2, ok: false, at: 4 }, { w: 2, space: true, ok: true, at: 5 }];
    const s = splitStretches(keys, targets, typed, 1);
    expect(s.sprint.wpm).toBeCloseTo(5 / 5 / (1 / 60));
    expect(s.sprint.acc).toBe(100);
    expect(s.easy.wpm).toBeCloseTo(5 / 5 / (4 / 60));
    expect(s.easy.acc).toBe(75);
  });
});

describe("clean ladder", () => {
  it("retires a word after three clean rounds and starts it over on a slip", () => {
    const l = newLadder(["one", "two"]);
    expect(nextRound(l, mulberry32(1)).sort()).toEqual(["one", "two"]);
    expect(mark(l, "one", true)).toBe("up");
    expect(mark(l, "one", false)).toBe("down");
    for (let i = 0; i < 2; i++) mark(l, "one", true);
    expect(mark(l, "one", true)).toBe("retired");
    for (let i = 0; i < 3; i++) mark(l, "two", true);
    expect(ladderDone(l)).toBe(true);
    expect(l.retired).toEqual(["one", "two"]);
  });
  it("stops after the round cap", () => {
    const l = newLadder(["x"]);
    for (let i = 0; i < LADDER.maxRounds; i++) expect(nextRound(l, mulberry32(i))).toEqual(["x"]);
    expect(nextRound(l, mulberry32(0))).toEqual([]);
    expect(ladderDone(l)).toBe(true);
  });
});

describe("hesitations", () => {
  it("flags long gaps before a word's first letter", () => {
    const targets = ["aa", "bb", "cc", "dd"];
    const keys = [];
    let at = 0;
    targets.forEach((t, w) => {
      [...t].forEach((ch, pos) => { const dt = w && !pos ? (w === 2 ? 1200 : 120) : pos || w ? 100 : null; at += (dt || 0) / 1000; keys.push({ w, pos, exp: ch, ch, ok: true, dt, at }); });
      at += 0.1; keys.push({ w, pos: 2, exp: " ", ch: " ", ok: true, dt: 100, space: true, missed: 0, at });
    });
    const r = analyse({ keys, targets, typed: targets, cur: 3, total: keys.length, okKeys: keys.length, best: 4 }, at);
    expect(r.hesitations.map((h) => h.word)).toEqual(["cc"]);
    expect(r.hesitation.count).toBe(1);
    expect(r.hesitation.lost).toBeCloseTo(1.1, 1);
  });
});

describe("coach", () => {
  const cfg = { gate: 0, ghost: "best", lookahead: "all", metronome: false };
  const runs = (n, acc, wpm = 60) => Array.from({ length: n }, () => ({ mode: "words", wordsDone: 25, acc, wpm }));
  it("suggests the gate when accuracy is low", () => {
    expect(coachNote({ recent: runs(6, 90), cfg }).action.set).toEqual({ gate: 95 });
  });
  it("suggests a pacer above your speed when accuracy is steady", () => {
    expect(coachNote({ recent: runs(8, 98, 60), cfg }).action.set).toEqual({ ghost: "pacer", pace: 70 });
  });
  it("skips notes shown lately and says nothing when there's nothing to say", () => {
    expect(coachNote({ recent: runs(6, 90), cfg, skip: ["gate"] })).toBe(null);
    expect(coachNote({ recent: runs(2, 99), cfg })).toBe(null);
  });
  it("points at the slip that dominates", () => {
    const slips = { total: 20, worst: "swap", counts: { swap: 12 } };
    expect(coachNote({ recent: [], slips, cfg }).action.drill).toEqual({ drill: "slips", slip: "swap" });
  });
});

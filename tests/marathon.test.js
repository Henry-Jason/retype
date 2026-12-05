import { describe, it, expect } from "vitest";
import { MARATHON, toTheLine, offsets, markerAt, splitsFrom, paceShape, packSplits, fmtTime, fmtKm, distanceByChars } from "../src/core/marathon.js";
import { modeKey, updateBests } from "../src/core/progress.js";
import { countsForPp } from "../src/core/pp.js";
import { checkFeats } from "../src/core/feats.js";
import { buildResult } from "../src/core/result.js";

// a course of five-letter words: each word plus its space is 6 characters
const course = (n) => Array.from({ length: n }, (_, i) => "abcde".slice(0, 4) + String.fromCharCode(97 + (i % 26)));

// typed at an even 100 ms a key, optionally slowing down later on
function typeAll(targets, slowAfter = Infinity) {
  const keys = []; let ms = 0;
  targets.forEach((w, i) => {
    const gap = i >= slowAfter ? 150 : 100;
    for (let p = 0; p < w.length; p++) keys.push([i, p, w[p], 1, (ms += gap), 0]);
    if (i < targets.length - 1) keys.push([i, w.length, " ", 1, (ms += gap), 1]);
  });
  return { keys, secs: ms / 1000 };
}

describe("marathon courses", () => {
  it("are the classic distances, in characters", () => {
    expect(MARATHON.distances.map((d) => d.chars)).toEqual([5000, 10000, 21098, 42195]);
    expect(distanceByChars(42195).name).toBe("Marathon");
  });
  it("stop at the word that crosses the line", () => {
    const words = course(2000);
    let st = { covered: 0, n: 0 }, all = [];
    for (let i = 0; i < words.length; i += 50) {
      const c = toTheLine(words.slice(i, i + 50), st, 5000);
      all = all.concat(c.words); st = c;
      if (c.done) break;
    }
    expect(st.done).toBe(true);
    // 834 words: 833 × 6 - 1 = 4997 < 5000, then the 834th reaches 5003
    expect(all.length).toBe(834);
    expect(st.covered).toBe(834 * 6 - 1);
    expect(toTheLine(["more"], st, 5000).words).toEqual([]);
  });
  it("mark each kilometre, and halfway on the long ones", () => {
    const t = course(4000), off = offsets(t);
    const marks = t.map((_, i) => markerAt(i, off, 21098)).map((m, i) => [i, m]).filter(([, m]) => m);
    expect(marks[0]).toEqual([167, "1 km"]); // 167 × 6 = 1002, the first word to start past 1,000
    expect(marks.find(([, m]) => m === "halfway")[0]).toBe(Math.ceil(10549 / 6));
    expect(markerAt(5, off, 5000)).toBeNull();
  });
});

describe("splits", () => {
  const t = toTheLine(course(1000), { covered: 0, n: 0 }, 5000).words;
  it("time each kilometre and the line, from the keystrokes", () => {
    const { keys, secs } = typeAll(t);
    const sp = splitsFrom(keys, t, 5000, secs);
    expect(sp.map((x) => x.km)).toEqual([1, 2, 3, 4, 5]);
    expect(sp[0].at).toBeCloseTo(100, 0); // 1,000 characters at 100 ms each
    expect(sp[0].wpm).toBeCloseTo(120, 0); // 200 words a minute-and-forty: 120 wpm
    expect(sp[4].at).toBeCloseTo(secs, 5);
    expect(packSplits(sp)).toHaveLength(5);
  });
  it("see the fade, and a negative split", () => {
    const slow = typeAll(t, 450);
    const shape = paceShape(splitsFrom(slow.keys, t, 5000, slow.secs));
    expect(shape.negative).toBe(false);
    expect(shape.fade).toBeGreaterThan(30);
    expect(shape.slowest.km).toBeGreaterThan(shape.fastest.km);
    const even = typeAll(t);
    expect(Math.abs(paceShape(splitsFrom(even.keys, t, 5000, even.secs)).fade)).toBeLessThan(1);
  });
  it("stop where a dropped-out run stopped", () => {
    const { keys } = typeAll(t.slice(0, 400));
    expect(splitsFrom(keys, t, 5000).map((x) => x.km)).toEqual([1, 2]);
  });
  it("read times out loud", () => {
    expect(fmtTime(3125.4)).toBe("52:05");
    expect(fmtTime(3849)).toBe("1:04:09");
    expect(fmtKm(850)).toBe("850 m");
    expect(fmtKm(21098)).toBe("21.1 km");
  });
});

describe("a marathon result", () => {
  const base = { id: "m1", kind: "normal", mode: "marathon", length: 21098, list: "200", wordsDone: 3500, wpm: 120, acc: 97, score: 112.9, at: 1, secs: 2000, keyCount: 22000 };
  it("keeps its own best per distance, but not when it didn't finish", () => {
    expect(modeKey(base)).toBe("marathon21098 200");
    expect(updateBests({}, base).isBest).toBe(true);
    expect(updateBests({}, { ...base, dnf: true }).isBest).toBe(false);
  });
  it("earns no PP, and headlines only at the line", () => {
    expect(countsForPp(base)).toBe(false);
    const ids = (r) => checkFeats({ first: { at: 1 } }, r, { totals: { galleys: 2 }, bestStreak: 0, streak: 1, level: 0, rankIndex: -1, prevWeak: {}, weak: {}, hour: 14 }).map((e) => e.id);
    expect(ids(base)).toEqual(expect.arrayContaining(["run5k", "runhalf"]));
    expect(ids(base)).not.toContain("runfull");
    expect(ids({ ...base, dnf: true })).not.toContain("run5k");
  });
  it("carries its splits and a DNF", () => {
    const r = buildResult({ id: "x", userId: "u", at: 1, session: { targets: ["a"], keys: [] }, stats: { wpm: 1, acc: 1, keys: 0, secs: 1, best: 0, errors: 0, corrections: 0 }, meta: { kind: "normal", mode: "marathon", length: 5000, wordsDone: 1, splits: [100, 200], dnf: true } });
    expect(r.splits).toEqual([100, 200]);
    expect(r.dnf).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { encodeKeys, decodeKeys, KEYLOG_V2 } from "../src/core/keylog.js";
import { toCloud, fromCloud } from "../src/core/sync.js";
import { rescore } from "../src/core/verify.js";
import { mulberry32 } from "../src/core/rng.js";
import { genWords } from "../src/core/words.js";

// A believable run: about 1 slip in 40 keys (half fixed with backspace), ~140 wpm.
function typeRun(words, seed = 7) {
  const rand = mulberry32(seed), keys = [];
  let ms = 0;
  const tick = () => (ms += 40 + Math.floor(rand() * 90));
  words.forEach((word, w) => {
    for (let p = 0; p < word.length; p++) {
      if (rand() < 0.025) {
        keys.push([w, p, "q", 0, tick(), 0]);
        if (rand() < 0.5) { keys.push([-1, -1, "", 0, tick(), 2]); keys.push([w, p, word[p], 1, tick(), 0]); }
        continue;
      }
      keys.push([w, p, word[p], 1, tick(), 0]);
    }
    if (w < words.length - 1) keys.push([w, word.length, " ", 1, tick(), 1]);
  });
  return { keys, secs: ms / 1000 };
}

describe("the compact keystroke log", () => {
  it("round-trips exactly", () => {
    const { keys } = typeRun(genWords(300, { rand: mulberry32(1), list: "10k", punct: true, nums: true }));
    const s = encodeKeys(keys);
    expect(s.startsWith(KEYLOG_V2)).toBe(true);
    expect(decodeKeys(s)).toEqual(keys);
  });
  it("keeps odd characters, extra letters, stepping back a word and lost lives", () => {
    const keys = [[0, 0, "\"", 1, 0, 0], [0, 1, "\\", 0, 90, 0], [0, 2, "é", 1, 180, 0], [0, 3, "x", 0, 250, 0], [0, 4, " ", 0, 300, 1],
      [-1, -1, "", 0, 400, 2], [0, 3, "😀", 0, 480, 0], [1, 0, "a", 1, 560, 0], [-1, -1, "", 0, 600, 4], [0, 4, "b", 1, 610, 0]];
    expect(decodeKeys(encodeKeys(keys))).toEqual(keys);
  });
  it("falls back to plain JSON for anything unusual, and still reads it", () => {
    const odd = [[0, 0, "ab", 1, 0, 0]];
    expect(encodeKeys(odd)).toBe(JSON.stringify(odd));
    expect(decodeKeys(encodeKeys(odd))).toEqual(odd);
    expect(decodeKeys(JSON.stringify([[0, 0, "a", 1, 5, 0]]))).toEqual([[0, 0, "a", 1, 5, 0]]);
  });
  it("rejects broken logs", () => {
    expect(decodeKeys("K2[[1],[0],\"ab\",[1],[3]]")).toBeNull();
    expect(decodeKeys("K2nonsense")).toBeNull();
    expect(decodeKeys("{")).toBeNull();
    expect(decodeKeys(42)).toBeNull();
  });
  it("fits a full marathon (42,195 characters) in a Firestore document, where JSON did not", () => {
    const words = [];
    const rand = mulberry32(3);
    let chars = -1;
    while (chars < 42195) { const w = genWords(1, { rand, list: "5k" })[0]; words.push(w); chars += w.length + 1; }
    const { keys } = typeRun(words, 11);
    const v1 = JSON.stringify(keys).length, v2 = encodeKeys(keys).length;
    expect(words.length).toBeLessThan(8000);
    expect(v1).toBeGreaterThan(800000);
    expect(v2).toBeLessThan(600000);
  });
  it("is what the cloud stores and reads back, and the server can still check it", () => {
    const words = genWords(60, { rand: mulberry32(5), list: "1k" });
    const { keys, secs } = typeRun(words, 2);
    const r0 = rescore({ keys, targets: words });
    expect(r0.ok).toBe(true);
    const doc = toCloud({ id: "a", keys, targets: words, secs }, "u1");
    expect(doc.keys.startsWith(KEYLOG_V2)).toBe(true);
    expect(fromCloud(doc).keys).toEqual(keys);
    expect(rescore({ keys: doc.keys, targets: words })).toEqual(r0);
  });
});

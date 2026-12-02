import { describe, it, expect } from "vitest";
import { modeBoardKey, modeBoardLabel, dealtWords, modeEntry, beats, duoBoardKey, duoBoardLabel, duoSeat, duoEntry, pairId, cleanCountry, flag, nationEntry, COUNTRIES } from "../src/core/boards.js";
import { genWords } from "../src/core/words.js";
import { mulberry32 } from "../src/core/rng.js";
import { survivalSeq } from "../src/core/survival.js";

function typeIt(targets, gap = 150) {
  const keys = []; let ms = 0;
  targets.forEach((t, w) => { [...t].forEach((ch, p) => keys.push([w, p, ch, 1, ms += gap, 0])); if (w < targets.length - 1) keys.push([w, t.length, " ", 1, ms += gap, 1]); });
  return keys;
}
const chars = (t) => t.reduce((s, w) => s + w.length, 0) + t.length - 1;
function galley(extra = {}) {
  const base = { id: "r1", userId: "u1", at: 1000, kind: "normal", mode: "words", length: 25, list: "200", punct: false, nums: false, seed: 77, ...extra };
  const targets = base.targets || genWords(base.length, { rand: mulberry32(base.seed), list: base.list, punct: base.punct, nums: base.nums });
  const keys = typeIt(targets), secs = keys.at(-1)[4] / 1000;
  return { ...base, targets, keys, secs, wordsDone: targets.length, keyCount: keys.length, wpm: chars(targets) / 5 / (secs / 60), acc: 100, clean: true };
}

describe("mode boards", () => {
  it("keys the preset kinds, and nothing else", () => {
    expect(modeBoardKey(galley())).toBe("words25-200");
    expect(modeBoardKey({ ...galley(), mode: "time", length: 60, punct: true })).toBe("time60-200-p");
    expect(modeBoardKey({ ...galley(), length: 37 })).toBe(null);
    expect(modeBoardKey({ ...galley(), kind: "challenge" })).toBe(null);
    expect(modeBoardKey({ ...galley(), sudden: true })).toBe(null);
    expect(modeBoardKey({ ...galley(), mods: ["blind"] })).toBe(null);
    expect(modeBoardKey({ ...galley(), mods: ["night"] })).toBe("words25-200");
    expect(modeBoardKey({ kind: "normal", mode: "survival", surv: { lives: 3, floor: 30, regen: false } })).toBe("surv3-f30");
    expect(modeBoardKey({ kind: "normal", mode: "survival", surv: { lives: 3, floor: 30, regen: true } })).toBe(null);
  });
  it("labels them", () => {
    expect(modeBoardLabel("time60-1k-p")).toBe("60 seconds · top 1,000 · punctuation");
    expect(modeBoardLabel("surv1-f30")).toBe("survival · 1 life · 30 wpm floor");
  });
  it("only takes the words the seed deals", () => {
    expect(dealtWords(galley())).toBe(true);
    const g = galley(); g.targets = [...g.targets]; g.targets[3] = "a";
    expect(dealtWords(g)).toBe(false);
    // a timed galley: 80 words, then 50 at a time
    const rand = mulberry32(5), opts = { rand, list: "1k" };
    const t = [...genWords(80, opts), ...genWords(50, opts)].slice(0, 100);
    expect(dealtWords({ mode: "time", length: 60, list: "1k", seed: 5, targets: t })).toBe(true);
    expect(dealtWords({ mode: "survival", seed: 9, targets: survivalSeq(9, 70) })).toBe(true);
  });
  it("makes a checked entry", () => {
    const out = modeEntry({ uid: "u1", rid: "r1", result: galley(), name: "Ana", country: "IE", now: 2000 });
    expect(out.ok).toBe(true);
    expect(out.key).toBe("words25-200");
    expect(out.entry).toMatchObject({ uid: "u1", name: "Ana", country: "IE", acc: 100 });
    expect(modeEntry({ uid: "u2", rid: "r1", result: galley(), now: 2000 }).ok).toBe(false);
    expect(modeEntry({ uid: "u1", rid: "r1", result: { ...galley(), wordsDone: 20 }, now: 2000 }).ok).toBe(false);
    expect(beats({ score: 50 }, { score: 49 })).toBe(true);
    expect(beats({ rank: 30050 }, { rank: 31000 })).toBe(false);
  });
});

describe("duo boards", () => {
  const relay = (uid, extra = {}) => {
    const g = galley({ id: `r-${uid}`, userId: uid, kind: "duo", ...extra });
    return { ...g, duo: { rule: "time", turn: 10, names: ["Ana", "Ben"], online: { code: "KXQ7P", round: 2, team: "t1", uids: ["a", "b"], seat: uid === "a" ? 0 : 1 } } };
  };
  it("keys online relays of two", () => {
    expect(duoBoardKey(relay("a"))).toBe("time10-words25-200");
    expect(duoBoardLabel("time10-words25-200")).toBe("relay every 10s · 25 words · top 200");
    expect(duoBoardKey({ ...relay("a"), duo: { ...relay("a").duo, solo: true } })).toBe(null);
    expect(duoBoardKey({ ...relay("a"), duo: { rule: "time", turn: 10 } })).toBe(null); // hot-seat
  });
  it("pairs the two copies into one entry", () => {
    const A = duoSeat({ uid: "a", rid: "r-a", result: relay("a"), now: 5000 }), B = duoSeat({ uid: "b", rid: "r-b", result: relay("b"), now: 5000 });
    expect(A.ok && B.ok).toBe(true);
    const e = duoEntry(A.seat, B.seat, { a: "Ana", b: "Ben" }, "time");
    expect(e.ok).toBe(true);
    expect(e.entry).toMatchObject({ id: pairId(["b", "a"]), names: ["Ana", "Ben"] });
    expect(duoEntry(A.seat, A.seat).ok).toBe(false);
    expect(duoEntry(A.seat, { ...B.seat, seed: 1 }).ok).toBe(false);
    expect(duoEntry(A.seat, { ...B.seat, keyCount: B.seat.keyCount + 5 }, {}, "time").ok).toBe(false);
    expect(duoSeat({ uid: "c", rid: "r-c", result: { ...relay("a"), userId: "c", id: "r-c" }, now: 5000 }).ok).toBe(false);
  });
});

describe("countries", () => {
  it("cleans codes and draws flags", () => {
    expect(cleanCountry(" ie ")).toBe("IE");
    expect(cleanCountry("XX")).toBe("");
    expect(flag("IE")).toBe("🇮🇪");
    expect(COUNTRIES.length).toBeGreaterThan(240);
  });
  it("adds up a nation's top ten", () => {
    const players = Array.from({ length: 12 }, (_, i) => ({ name: `p${i}`, pp: 100 - i }));
    expect(nationEntry("IE", players, 12)).toEqual({ cc: "IE", pp: 955, players: 12, best: { name: "p0", pp: 100 } });
  });
});

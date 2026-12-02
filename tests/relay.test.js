import { describe, it, expect } from "vitest";
import { turnOf, turnLeft, handOf, relaySummary, whoString, whoOf, pairKey, pairUp, seatOf, mayType, teamStandings } from "../src/core/relay.js";

describe("whose turn", () => {
  it("time: every N seconds, hard cut unless clean handoff", () => {
    expect(turnOf({ rule: "time", turn: 10, ms: 0 })).toBe(0);
    expect(turnOf({ rule: "time", turn: 10, ms: 9999 })).toBe(0);
    expect(turnOf({ rule: "time", turn: 10, ms: 10000 })).toBe(1);
    expect(turnOf({ rule: "time", turn: 10, ms: 25000 })).toBe(0);
    expect(turnOf({ rule: "time", turn: 10, ms: 10500, clean: true, owner: 0 })).toBe(0);
    expect(turnOf({ rule: "time", turn: 10, ms: 10500, clean: true, owner: null })).toBe(1);
  });
  it("words, and tag out", () => {
    expect(turnOf({ rule: "words", turn: 5, committed: 4 })).toBe(0);
    expect(turnOf({ rule: "words", turn: 5, committed: 5 })).toBe(1);
    expect(turnOf({ rule: "tag", slips: 0 })).toBe(0);
    expect(turnOf({ rule: "tag", slips: 3 })).toBe(1);
  });
  it("warns in the last two seconds", () => {
    expect(turnLeft(10, 7000)).toEqual({ left: 3000, warn: false });
    expect(turnLeft(10, 8500).warn).toBe(true);
    expect(turnLeft(10, 10000).left).toBe(10000);
  });
  it("split keyboard goes by the key's half", () => {
    expect(handOf("a")).toBe(0);
    expect(handOf("Q")).toBe(0);
    expect(handOf("j")).toBe(1);
    expect(handOf(".")).toBe(1);
    expect(handOf("5")).toBe(0);
    expect(handOf(" ")).toBe(null);
  });
});

describe("the relay strip", () => {
  const key = (p, at, ok = true, extra = {}) => ({ p, at, ok, ...extra });
  it("splits into spells and finds who dropped it", () => {
    const keys = [key(0, 0.1), key(0, 0.2), key(0, 0.3, false), key(1, 10.1), key(1, 10.2, false), key(1, 10.3, false), { bs: true, p: 1, at: 10.4 }, key(0, 20.2)];
    const s = relaySummary(keys, 30);
    expect(s.segs.map((x) => [x.p, x.keys, x.slips])).toEqual([[0, 3, 1], [1, 3, 2], [0, 1, 0]]);
    expect(s.segs[1].from).toBe(10.1);
    expect(s.segs[1].to).toBe(20.2);
    expect(s.segs[2].to).toBe(30);
    expect(s.dropped).toBe(1);
    expect(s.players[0].turns).toBe(2);
    expect(s.players[1].slips).toBe(2);
  });
  it("nobody dropped a clean one", () => expect(relaySummary([key(0, 1), key(1, 2)], 3).dropped).toBe(null));
  it("stores and reads who typed what", () => {
    expect(whoString([{ p: 0 }, { p: 1 }, {}, { p: 1 }])).toBe("0101");
    expect(whoOf("0101", 5)).toEqual([0, 1, 0, 1, 0]);
  });
  it("a pair is the same pair either way round", () => expect(pairKey(["Ben ", "ana"])).toBe(pairKey(["Ana", "ben"])));
});

describe("online duos", () => {
  it("pairs players in order, with an odd one solo", () => {
    expect(pairUp(["a", "b", "c", "d", "e"])).toEqual({ t1: ["a", "b"], t2: ["c", "d"], t3: ["e"] });
    expect(seatOf({ t1: ["a", "b"] }, "b")).toEqual({ tid: "t1", seat: 1, team: ["a", "b"] });
    expect(seatOf({ t1: ["a", "b"] }, "z")).toBe(null);
  });
  it("lets only the right seat type", () => {
    expect(mayType({ rule: "time", turn: 10, ms: 12000, seat: 1 })).toBe(true);
    expect(mayType({ rule: "time", turn: 10, ms: 12000, seat: 0 })).toBe(false);
    expect(mayType({ rule: "time", turn: 10, ms: 12000, seat: 0, solo: true })).toBe(true);
    expect(mayType({ rule: "sync", seat: 1 })).toBe(true);
  });
  it("ranks teams, sync by the worse half", () => {
    const room = {
      settings: { relay: "time" }, players: { a: { name: "Ana", online: true }, b: { name: "Ben", online: true }, c: { name: "Cy", online: true }, d: { name: "Di", online: true } },
      teams: { 1: { t1: ["a", "b"], t2: ["c", "d"] } },
      runs: { 1: { a: { c: 100, w: 20, wpm: 60, acc: 98, done: true, secs: 30, score: 57.6 }, b: { c: 90, w: 18, wpm: 60, acc: 98, done: false }, c: { c: 100, w: 20, wpm: 70, acc: 99, done: true, secs: 30, score: 68.6 } } }
    };
    const rows = teamStandings(room, 1, "a");
    expect(rows.map((r) => [r.name, r.place, r.me])).toEqual([["Cy & Di", 1, false], ["Ana & Ben", 2, true]]);
    const sync = { ...room, settings: { relay: "sync" }, runs: { 1: { ...room.runs[1], b: { ...room.runs[1].a, score: 40, done: true }, d: { ...room.runs[1].c, score: 30, done: true } } } };
    const s = teamStandings(sync, 1);
    expect(s[0].name).toBe("Ana & Ben");
    expect(s[0].score).toBe(40);
  });
});

describe("the relay strip, by rule", () => {
  it("timed relays get one spell per turn, typed in or not", () => {
    const keys = [{ p: 0, at: 1, ok: true }, { p: 0, at: 2, ok: true }, { p: 0, at: 21, ok: true }];
    const s = relaySummary(keys, 30, { rule: "time", turn: 10 });
    expect(s.segs.map((x) => [x.p, x.keys, x.from, x.to])).toEqual([[0, 2, 0, 10], [1, 0, 10, 20], [0, 1, 20, 30]]);
  });
  it("a clean handoff's overrun stays with the turn it began in", () => {
    const s = relaySummary([{ p: 0, at: 10.3, ok: true }], 20, { rule: "time", turn: 10 });
    expect(s.segs[0].keys).toBe(1);
  });
  it("split keyboard shows each half's share", () => {
    const s = relaySummary([{ p: 0, at: 1, ok: true }, { p: 1, at: 1.1, ok: true }, { p: 1, at: 1.2, ok: false }], 10, { rule: "split" });
    expect(s.segs.map((x) => x.keys)).toEqual([1, 2]);
    expect(s.segs[1].share).toBeCloseTo(2 / 3);
    expect(s.dropped).toBe(1);
  });
});

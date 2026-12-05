import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { CHANGELOG, VERSION, unseen } from "../src/data/changelog.js";

describe("changelog", () => {
  it("matches package.json and runs newest first", () => {
    expect(VERSION).toBe(JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version);
    const v = CHANGELOG.map((e) => e.version.split(".").map(Number));
    for (let i = 1; i < v.length; i++) expect(v[i - 1][0] * 1e6 + v[i - 1][1] * 1e3 + v[i - 1][2]).toBeGreaterThan(v[i][0] * 1e6 + v[i][1] * 1e3 + v[i][2]);
  });
  it("shows what you haven't seen", () => {
    expect(unseen(VERSION)).toEqual([]);
    expect(unseen("0.6.0").map((e) => e.version)).toEqual(["0.9.0", "0.8.6", "0.8.5", "0.8.4", "0.8.3", "0.8.2", "0.8.1", "0.8.0", "0.7.0", "0.6.2", "0.6.1"]);
    expect(unseen(null)).toHaveLength(1);
  });
});

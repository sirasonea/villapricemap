import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeRing, encodeRing, estimateRedev, inRing, type RedevStats } from "./types";

const flat = (y: number) => [y, y, y, y, y];
const stats: RedevStats = {
  zone: [
    { from: "zone", to: "union", years: flat(3) },
    { from: "committee", to: "union", years: flat(2) },
    { from: "union", to: "permit", years: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    { from: "permit", to: "dispose", years: flat(2) },
    { from: "dispose", to: "build", years: flat(2) },
    { from: "build", to: "done", years: flat(3) },
  ],
  small: [{ from: "union", to: "permit", years: [1, 2] }],
};
const z = { category: "redevelop" as const, dates: {} };

test("remaining time adds the medians of the steps left", () => {
  assert.equal(estimateRedev({ ...z, stage: "permit" }, stats, "2026-12-31")!.mid, 7);
  assert.equal(estimateRedev({ ...z, stage: "union" }, stats, "2026-12-31")!.mid, 12);
  const plan = estimateRedev({ ...z, stage: "plan" }, stats, "2026-12-31")!;
  assert.equal(plan.fromZone, true);
  assert.equal(plan.mid, 15);
  // 이주 is counted from 관리처분.
  assert.equal(estimateRedev({ ...z, stage: "move" }, stats, "2026-12-31")!.mid, 5);
});

test("time already spent is taken into account, and unusually long stays are flagged", () => {
  // 4 years in: cases lasting 5..9 had 1..5 left → 3, plus 7.
  const e = estimateRedev({ ...z, stage: "union", dates: { union: "2022-12-31" } }, stats, "2026-12-31")!;
  assert.ok(Math.abs(e.mid - 10) < 0.01);
  assert.equal(e.delayed, false);
  const late = estimateRedev({ ...z, stage: "union", dates: { union: "2010-01-01" } }, stats, "2026-12-31")!;
  assert.equal(late.delayed, true);
  assert.equal(late.mid, 12);
});

test("no estimate when finished, when noted as outdated, or with too few cases", () => {
  assert.equal(estimateRedev({ ...z, stage: "done" }, stats, "2026-12-31"), null);
  assert.equal(estimateRedev({ ...z, stage: "permit", note: "x" }, stats, "2026-12-31"), null);
  assert.equal(estimateRedev({ ...z, category: "small", stage: "union" }, stats, "2026-12-31"), null);
});

test("rings survive encoding to about a meter", () => {
  const ring: [number, number][] = [[37.55551, 126.91049], [37.5561, 126.9111], [37.5549, 126.91], [37.55551, 126.91049]];
  decodeRing(encodeRing(ring)).forEach(([a, b], i) => {
    assert.ok(Math.abs(a - ring[i][0]) < 1.1e-5 && Math.abs(b - ring[i][1]) < 1.1e-5);
  });
  assert.equal(inRing(1, 1, [[0, 0], [2, 0], [2, 2], [0, 2]]), true);
  assert.equal(inRing(3, 1, [[0, 0], [2, 0], [2, 2], [0, 2]]), false);
});

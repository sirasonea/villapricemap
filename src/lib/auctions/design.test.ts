import assert from "node:assert/strict";
import { test } from "node:test";
import { designSite, northSetback } from "./design";

const units = (city: "서울" | "인천", landArea: number, zone = "제2종일반주거지역") =>
  designSite({ zone, city, landArea, roadWidth: 6 })!.scenarios.map((s) => s.units);

test("정북 이격: 10m·17m 경계", () => {
  assert.deepEqual([10, 10.1, 17, 17.1].map((h) => northSetback(h, true)), [1.5, 5, 5, 8.55]);
  assert.deepEqual([10, 12, 17].map((h) => northSetback(h, false)), [1.5, 6, 8.5]);
});

test("조례가 개정된 시는 5m, 아닌 시는 옛 기준과 안내", () => {
  assert.deepEqual(units("서울", 250), [8, 12]);
  assert.deepEqual(units("인천", 250), [7, 10]);
  const seoul = designSite({ zone: "제2종일반주거지역", city: "서울", landArea: 250, roadWidth: 6 })!;
  const incheon = designSite({ zone: "제2종일반주거지역", city: "인천", landArea: 250, roadWidth: 6 })!;
  assert.equal(seoul.sunlight5m, true);
  assert.equal(seoul.warnings.some((w) => w.includes("건축조례")), false);
  assert.equal(incheon.sunlight5m, false);
  assert.ok(incheon.warnings.some((w) => w.includes("방3·화2 7 → 8세대, 방2·화1 10 → 12세대")));
});

test("준주거지역은 일조사선이 없다", () => {
  const r = designSite({ zone: "준주거지역", city: "인천", landArea: 250, roadWidth: 6 })!;
  assert.equal(r.sunlight5m, null);
  assert.equal(r.warnings.some((w) => w.includes("건축조례")), false);
});

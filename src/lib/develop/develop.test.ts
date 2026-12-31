import assert from "node:assert/strict";
import { test } from "node:test";
import { zoneRule } from "@/lib/auctions/design";
import { massing } from "./massing";
import { bestUse, breakEvenPrice, compareUses, defaults, maxLandPrice, newBuild, remodel, reviewFar } from "./proforma";
import { PARKING, USE_KEYS, facilityParking, homeParking, permission } from "./rules";
import { makePnu, parseBuilding, parseLand, roadOf, siteFlags } from "./site";

const seoul2 = { zone: "제2종일반주거지역", city: "서울" as const, landArea: 250, roadWidth: 6 };

test("허용 용도: 호텔은 주거·준주거에서 안 되고, 오피스텔은 3종에서 도로 폭을 본다", () => {
  assert.equal(permission("hotel", "준주거지역", "서울", 20).status, "no");
  assert.equal(permission("hotel", "일반상업지역", "서울", 20).status, "check");
  assert.equal(permission("officetel", "제3종일반주거지역", "서울", 20).status, "ok");
  assert.equal(permission("officetel", "제3종일반주거지역", "서울", 8).status, "no");
  assert.equal(permission("multi", "일반상업지역", "서울", 20).status, "no");
});

test("주차: 시별 세대당 대수, 1대 미만은 0, 0.5 이상 올림", () => {
  assert.equal(homeParking("서울", 59), 0.8);
  assert.equal(homeParking("인천", 59), 1);
  assert.equal(facilityParking(130, 134), 0);
  assert.equal(facilityParking(134 * 2.5, 134), 3);
  assert.equal(PARKING.성남.unverified, true);
});

test("규모: 모든 용도가 건폐율·용적률 안이고 층 면적 합이 맞는다", () => {
  for (const [zone, city] of [["제1종일반주거지역", "성남"], ["제2종일반주거지역", "서울"], ["제3종일반주거지역", "인천"], ["준주거지역", "부천"], ["일반상업지역", "수원"]] as const)
    for (const landArea of [170, 300, 700, 1400])
      for (const use of USE_KEYS) {
        for (const tower of [false, true]) {
        const m = massing(use, { zone, city, landArea, roadWidth: 20, tower });
        if (!m) continue;
        const above = m.floors.filter((f) => f.level > 0);
        const sum = above.filter((f) => f.kind !== "parking").reduce((a, f) => a + f.area, 0);
        const where = `${city} ${zone} ${landArea} ${use}`;
        assert.ok(m.farPct <= m.farLimit + 0.5, `${where} 용적률 ${m.farPct}`);
        assert.ok(Math.abs(sum - m.farGfa) <= above.length, `${where} 합계`);
        if (use === "officetel") assert.ok(m.units * 24 <= above.filter((f) => f.kind === "officetel").reduce((a, f) => a + f.area, 0) * 0.5 + 1, `${where} 상가를 세대로 세지 않는다`);
        const cap = (landArea * zoneRule(zone, city)!.bcr) / 100;
        for (const l of new Set(above.map((f) => f.level))) assert.ok(above.filter((f) => f.level === l).reduce((a, f) => a + f.area, 0) <= cap + 1, `${where} ${l}층 건폐율`);
        }
      }
});

test("수지: 비용 합계, 이익 15% 땅값, 추천은 이익이 가장 큰 허용 용도", () => {
  const a = defaults("서울", seoul2.zone, 4000);
  const rows = compareUses(seoul2, 150000, 0, a);
  const best = bestUse(rows)!;
  assert.ok(rows.every((r) => !r.pf || r.permission.status !== "ok" || r.pf.profit <= best.pf!.profit));
  const pf = best.pf!;
  assert.ok(Math.abs(pf.costLines.reduce((s, l) => s + l.amount, 0) - pf.cost) < 1);
  assert.ok(Math.abs(pf.revenue - pf.cost - pf.profit) < 1);
  const max = maxLandPrice((p) => newBuild(best.mass!, p, 0, a), 15);
  assert.ok(Math.abs(newBuild(best.mass!, max, 0, a)!.margin - 15) < 0.1);
  const even = breakEvenPrice(best.mass!, pf, a)!;
  assert.ok(Math.abs(newBuild(best.mass!, 150000, 0, { ...a, salePrice: even })!.profit) < 200);
  assert.equal(newBuild(best.mass!, 1000, 0, { ...a, salePrice: null }), null);
});

test("기존 건물: 한도를 넘으면 증축안이 없고, 남으면 늘릴 면적이 나온다", () => {
  const e = { totalArea: 700, far: 280, bcr: 58, floorsUp: 5, approvedOn: "1990-01-01", home: false };
  const over = reviewFar(e, seoul2.zone, "서울", 250, true, "2026-12-31")!;
  assert.equal(over.room, -75);
  assert.equal(over.age, 36);
  const a = defaults("서울", seoul2.zone, 4000);
  assert.deepEqual(remodel(e, seoul2, 150000, over.room, a).map((o) => o.key), ["keep"]);
  const under = reviewFar({ ...e, totalArea: 300, far: 120 }, seoul2.zone, "서울", 250, true, "2026-12-31")!;
  assert.equal(under.room, 325);
  assert.deepEqual(remodel({ ...e, totalArea: 300, far: 120 }, seoul2, 150000, under.room, a).map((o) => o.added), [0, 150]);
});

test("토지·건축물 자료 해석", () => {
  assert.equal(makePnu("1162010100", false, "1616", "7"), "1162010100116160007");
  assert.equal(makePnu("1162010100", true, "12", ""), "1162010100200120000");
  assert.equal(roadOf("소로한면").width, 8);
  assert.equal(roadOf("맹지").blind, true);
  const land = parseLand(
    [
      { prposAreaDstrcCodeNm: "제2종일반주거지역", cnflcAt: "1" },
      { prposAreaDstrcCodeNm: "지구단위계획구역", cnflcAt: "1" },
      { prposAreaDstrcCodeNm: "일반상업지역", cnflcAt: "3" },
    ],
    [
      { stdrYear: "2025", lndpclAr: "250.5", pblntfPclnd: "5000000", roadSideCodeNm: "세로(가)" },
      { stdrYear: "2026", lndpclAr: "250.5", pblntfPclnd: "5200000", roadSideCodeNm: "세로(가)", lndcgrCodeNm: "대" },
    ],
  )!;
  assert.deepEqual(land.zones, ["제2종일반주거지역"]);
  assert.equal(land.price, 5200000);
  assert.equal(land.roadWidth, 4);
  assert.equal(siteFlags(land.uses, []).length, 1);
  // 대장의 0 은 값 없음: 면적으로 계산한다.
  const b = parseBuilding([{ platArea: "200", archArea: "110", totArea: "420", vlRatEstmTotArea: "360", vlRat: "0", bcRat: 0, useAprDay: "19950301", mainPurpsCdNm: "제2종근린생활시설", grndFlrCnt: "3" }], [])!;
  assert.equal(b.far, 180);
  assert.equal(b.bcr, 55);
  assert.equal(b.approvedOn, "1995-03-01");
  assert.equal(parseBuilding([], []), null);
  // 총괄표제부만 있는 필지
  const r = parseBuilding([], [{ platArea: "21677.4", totArea: "40420", vlRatEstmTotArea: "23383.57", vlRat: "107.87", totPkngCnt: "451", mainPurpsCdNm: "업무시설" }])!;
  assert.equal(r.far, 107.87);
  assert.equal(r.parking, 451);
  assert.equal(r.floorsUp, 0);
  // 대장의 대지면적이 0 인 옛 건물: 용적률은 비우되 산정 연면적은 남긴다
  const o = parseBuilding([{ platArea: "0", totArea: "329.33", vlRatEstmTotArea: "244.97", vlRat: "0" }], [])!;
  assert.equal(o.far, null);
  assert.equal(o.farArea, 244.97);
});

test("토지특성 실제 응답: 지원하지 않는 용도지역, 지정되지않음, 최고높이 제한", () => {
  const c = { stdrYear: "2026", stdrMt: "01", lndcgrCodeNm: "대", lndpclAr: "21677.4", prposArea2Nm: "지정되지않음", tpgrphFrmCodeNm: "지정되지않음", pblntfPclnd: "5799000" };
  const center = parseLand([], [{ ...c, prposArea1Nm: "중심상업지역", roadSideCodeNm: "광대소각" }])!;
  assert.deepEqual(center.zones, []);
  assert.equal(center.otherZone, "중심상업지역");
  assert.equal(center.roadWidth, 25);
  assert.equal(center.shape, null);
  const second = parseLand([], [{ ...c, prposArea1Nm: "제2종일반주거지역", roadSideCodeNm: "지정되지않음" }])!;
  assert.equal(second.otherZone, null);
  assert.equal(second.road, null);
  assert.equal(siteFlags(["가로구역별 최고높이 제한지역"], []).length, 1);
});

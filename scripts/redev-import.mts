/**
 * 재개발·재건축 구역을 합쳐 Firestore(redev_index)에 저장. Inputs and steps: SETUP.md 8-7.
 *   npm run redev:import -- --dir data/redev --at 2026-12-31 [--dry]
 * Seoul projects (projects.json) are joined to zone polygons (seoul/zone.shp, EPSG:5174) by zone id,
 * by the lot number falling inside, then by name; one without a polygon stays a point at its lot number.
 * A project whose address cannot be found is left out and listed, never placed at a district center.
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import proj4 from "proj4";
import { searchAddress } from "@/lib/kakao";
import { adminDb } from "@/lib/firebase/admin";
import { pool } from "@/lib/ingest/write";
import { REDEV_CHUNK } from "@/lib/redev/store";
import {
  REDEV_NEXT,
  REDEV_STAGES,
  encodeRing,
  inRing,
  yearsBetween,
  type RedevCategory,
  type RedevStage,
  type RedevStats,
  type RedevTrack,
  type RedevZone,
} from "@/lib/redev/types";

const { values } = parseArgs({ options: { dir: { type: "string" }, at: { type: "string" }, dry: { type: "boolean" } } });
if (!values.dir || !/^\d{4}-\d\d-\d\d$/.test(values.at ?? "")) {
  console.error("usage: npm run redev:import -- --dir data/redev --at YYYY-MM-DD(수집일) [--dry]");
  process.exit(1);
}
const dir = values.dir;
type XY = [number, number];

// ── Seoul polygons ─────────────────────────────────────────────
const TM =
  "+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs";
const toLngLat = proj4(TM, "WGS84");

interface Shape {
  id: string;
  name: string;
  kind: string;
  /** ㎡ */
  area: number;
  rings: XY[];
  parts: XY[][];
}

function ringArea(r: XY[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
}

async function readShapes(): Promise<Shape[]> {
  const shp = await readFile(`${dir}/seoul/zone.shp`);
  const dbf = await readFile(`${dir}/seoul/zone.dbf`);
  const dec = new TextDecoder("euc-kr");
  const n = dbf.readUInt32LE(4);
  const head = dbf.readUInt16LE(8);
  const rec = dbf.readUInt16LE(10);
  const fields: { name: string; at: number; len: number }[] = [];
  for (let p = 32, at = 1; dbf[p] !== 13; p += 32) {
    fields.push({ name: dbf.toString("latin1", p, p + 11).replace(/\0.*$/, ""), at, len: dbf[p + 16] });
    at += dbf[p + 16];
  }
  const cell = (i: number, name: string) => {
    const f = fields.find((x) => x.name === name)!;
    const o = head + i * rec + f.at;
    return dec.decode(dbf.subarray(o, o + f.len)).trim();
  };
  const out: Shape[] = [];
  let p = 100;
  for (let i = 0; i < n; i++) {
    const len = shp.readUInt32BE(p + 4) * 2;
    const b = p + 8;
    p = b + len;
    if (shp.readInt32LE(b) % 10 !== 5) continue; // polygon types only
    const nParts = shp.readInt32LE(b + 36);
    const nPts = shp.readInt32LE(b + 40);
    const starts = Array.from({ length: nParts }, (_, k) => shp.readInt32LE(b + 44 + 4 * k));
    const pts = b + 44 + 4 * nParts;
    const parts = starts.map((s, k) =>
      Array.from({ length: (starts[k + 1] ?? nPts) - s }, (_, j): XY => [shp.readDoubleLE(pts + 16 * (s + j)), shp.readDoubleLE(pts + 16 * (s + j) + 8)]),
    );
    const outer = parts.reduce((a, r) => (ringArea(r) > ringArea(a) ? r : a));
    out.push({ id: cell(i, "WTNNC_SN"), name: cell(i, "DGM_NM"), kind: cell(i, "ATRB_SE"), area: ringArea(outer), rings: outer, parts });
  }
  // 정비구역 (재개발·재건축·소규모) and 시장정비구역; not 주거환경개선, 재정비촉진지구 as a whole, 택지 etc.
  return out.filter((s) => /^UQ12(0[06]|2|3|4|5|6|7|8|9)/.test(s.kind) || s.kind === "UQ6400");
}

/** Douglas–Peucker, tolerance in meters. */
function simplify(r: XY[], tol: number): XY[] {
  const keep = new Set([0, r.length - 1]);
  const stack: XY[] = [[0, r.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = r[a];
    const dx = r[b][0] - ax;
    const dy = r[b][1] - ay;
    const L = Math.hypot(dx, dy);
    let best = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L < 0.01 ? Math.hypot(r[i][0] - ax, r[i][1] - ay) : Math.abs(dy * (r[i][0] - ax) - dx * (r[i][1] - ay)) / L;
      if (d > best) [best, at] = [d, i];
    }
    if (at > 0) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return [...keep].sort((a, b) => a - b).map((i) => r[i]);
}

function centroid(r: XY[]): XY {
  let a = 0;
  let x = 0;
  let y = 0;
  const [ox, oy] = r[0];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [x1, y1] = [r[j][0] - ox, r[j][1] - oy];
    const [x2, y2] = [r[i][0] - ox, r[i][1] - oy];
    const c = x1 * y2 - x2 * y1;
    a += c;
    x += (x1 + x2) * c;
    y += (y1 + y2) * c;
  }
  return a === 0 ? r[0] : [ox + x / (3 * a), oy + y / (3 * a)];
}

// ── Geocoding (cached in geo.json) ─────────────────────────────
const geoFile = `${dir}/geo.json`;
const geo: Record<string, { lat: number; lng: number } | null> = existsSync(geoFile) ? JSON.parse(await readFile(geoFile, "utf-8")) : {};
/** The match must be a lot (not a whole 동) and its address must contain every word of `must`. */
async function locate(query: string, must: string[]) {
  if (query in geo) return geo[query];
  const find = async (q: string) =>
    (await searchAddress(q, 5)).find((d) => /\d/.test(d.address_name.split(" ").at(-1)!) && must.every((m) => d.address_name.includes(m)));
  let hit = await find(query);
  // A main lot that was split has no match of its own ("전농동 204"): use one of its sub-lots.
  if (/\s\d+$/.test(query)) for (const sub of [1, 2, 3, 4, 5, 7, 10, 15, 20]) hit ??= await find(`${query}-${sub}`);
  return (geo[query] = hit ? { lat: Number(hit.y), lng: Number(hit.x) } : null);
}
/** An apartment complex by name; the 동 in the query must match, since names like 성일아파트 repeat across the city. */
async function locatePlace(query: string) {
  const must = query.split(" ")[1];
  const key = `place:${query}`;
  if (key in geo) return geo[key];
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", query);
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_API_KEY}` } });
  if (!res.ok) throw new Error(`Kakao keyword ${res.status}`);
  const docs = ((await res.json()) as { documents: { x: string; y: string; address_name: string; category_name: string; place_name: string }[] }).documents;
  const hit = docs.find((d) => d.address_name.includes(must) && d.category_name.includes("아파트"));
  if (hit) console.log(`  장소 검색: ${query} → ${hit.place_name} (${hit.address_name})`);
  return (geo[key] = hit ? { lat: Number(hit.y), lng: Number(hit.x) } : null);
}

const dropped: string[] = [];
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as T;

// ── Seoul projects ─────────────────────────────────────────────
interface Project {
  no: string; gu: string; type: string; name: string; jibun: string; stage: string; cafe: string; zone: string | null;
  dates: Partial<Record<RedevStage | "transfer", string>>;
  zoneName?: string; area?: number; members?: number; far?: number; floors?: string; unitsSale?: number; unitsRent?: number;
}
const CATEGORY: Record<string, RedevCategory> = {
  "재개발(주택정비형)": "redevelop",
  "재개발(도시정비형)": "redevelop",
  재건축: "rebuild",
  가로주택정비: "small",
  소규모재건축: "small",
  소규모재개발: "small",
};
function seoulStage(s: string): RedevStage | null {
  if (/해산|청산|이전고시/.test(s)) return null;
  if (/준공/.test(s)) return "done";
  if (/착공|분양/.test(s)) return "build";
  if (/철거|이주/.test(s)) return "move";
  if (/관리처분/.test(s)) return "dispose";
  if (/사업시행|사업계획승인/.test(s)) return "permit";
  if (/조합설립|건축심의|도시계획심의|시공사/.test(s)) return "union";
  if (/추진위|창립총회/.test(s)) return "committee";
  if (/정비구역지정/.test(s)) return "zone";
  return "plan";
}
const rank = (s: RedevStage) => REDEV_STAGES.indexOf(s);

/** "미아제11구역 재개발정비사업조합" → "미아제11구역" */
function shortName(name: string): string {
  const s = name
    .replace(/^\(가칭\)\s*/, "")
    .replace(/\s*(조합\s*)?설립\s*추진\s*위원회|\s*추진\s*위원회|\s*주민대표회의|\s*정비사업위원회/g, "")
    .replace(/\s*조합$/, "")
    .replace(/\s*(주택정비형|도시정비형|주택|공공|민간)?\s*(재개발|재건축|소규모재건축|소규모재개발|가로주택|도시환경)\s*(정비)?\s*(사업)?\s*$/, "")
    .replace(/\s*(주택정비형|도시정비형|주택|공공)\s*$/, "")
    .trim();
  return s.length >= 2 ? s : name;
}
const nameKey = (s: string) =>
  shortName(s).replace(/재정비촉진|주택|정비|구역|사업|재개발|재건축|공공|아파트|일대|일원|번지|제(?=\d)|[\s_()·,-]/g, "");

const shapes = await readShapes();
const byId = Map.groupBy(shapes, (s) => s.id);
const projects = JSON.parse(await readFile(`${dir}/projects.json`, "utf-8")) as Project[];
if (new Set(projects.map((p) => p.cafe)).size !== projects.length) throw new Error("projects.json 에 같은 사업장이 두 번 있습니다");
const listed = JSON.parse(await readFile(`${dir}/list.json`, "utf-8")) as Pick<Project, "type">[];
console.log(`정보몽땅 목록의 대상 ${listed.filter((p) => CATEGORY[p.type]).length}건 중 ${projects.length}건 받음`);
const how = { id: 0, inside: 0, name: 0, point: 0 };
const boundaryOf = new Map<string, Shape>();

const seoulAll = (
  await pool(projects, 3, async (p): Promise<RedevZone | null> => {
    const category = CATEGORY[p.type];
    let stage = seoulStage(p.stage);
    if (!category || !stage || p.dates.transfer || /^test$/i.test(p.name)) return null;
    // The dated history can be ahead of the listed stage (e.g. listed 분양, 준공 already dated).
    if (p.dates.done) stage = "done";
    const dong = p.jibun.split(" ")[0];
    const q = `서울 ${p.gu} ${p.jibun}`;
    const pt = await locate(q, [p.gu, dong.replace(/\d+(가)?$/, "")]);
    const xy = pt ? (toLngLat.inverse([pt.lng, pt.lat]) as XY) : null;
    const fits = (s: Shape) => !p.area || (s.area / p.area > 0.5 && s.area / p.area < 2);
    const closest = (l: Shape[]) => [...l].sort((a, b) => Math.abs(Math.log(a.area / (p.area ?? a.area))) - Math.abs(Math.log(b.area / (p.area ?? b.area))))[0];
    const far = (s: Shape) => (xy ? Math.min(...s.rings.map((v) => Math.hypot(v[0] - xy[0], v[1] - xy[1]))) : 0);
    const kindOk = (s: Shape) => (category === "rebuild" ? /^UQ12(40|06|00|50)/.test(s.kind) : category === "redevelop" ? !/^UQ12(40|06)/.test(s.kind) : true);

    let shape: Shape | undefined;
    let by: keyof typeof how = "point";
    const same = (byId.get(p.zone ?? "") ?? []).filter((s) => far(s) < 500 && fits(s));
    if (same.length) [shape, by] = [closest(same), "id"];
    if (!shape && xy) {
      const inside = shapes.filter((s) => kindOk(s) && fits(s) && inRing(xy[0], xy[1], s.rings));
      if (inside.length) [shape, by] = [closest(inside), "inside"];
    }
    if (!shape && xy) {
      const keys = new Set([nameKey(p.name), nameKey(p.zoneName ?? "")].filter((k) => k.length >= 3 && /\d/.test(k)));
      const named = shapes.filter((s) => kindOk(s) && fits(s) && far(s) < 1000 && keys.has(nameKey(s.name)));
      if (named.length) [shape, by] = [closest(named), "name"];
    }
    if (!shape && !pt) {
      dropped.push(`서울 ${p.gu} ${p.name} (${p.jibun})`);
      return null;
    }
    how[by]++;
    let [lat, lng] = pt ? [pt.lat, pt.lng] : [0, 0];
    let rings: string[] | undefined;
    if (shape) {
      boundaryOf.set(`s-${p.cafe}`, shape);
      rings = shape.parts
        .filter((r) => ringArea(r) > 30)
        .sort((a, b) => ringArea(b) - ringArea(a))
        .map((r) => encodeRing(simplify(r, 1).map((v) => { const [x, y] = toLngLat.forward(v); return [y, x]; })));
      [lng, lat] = toLngLat.forward(centroid(shape.rings));
    }
    const dates = Object.fromEntries(Object.entries(p.dates).filter(([k]) => k !== "transfer" && rank(k as RedevStage) <= rank(stage)));
    return clean<RedevZone>({
      id: `s-${p.cafe}`, region: "seoul", category, name: shortName(p.name), gu: p.gu, address: `${p.gu} ${p.jibun}`,
      type: p.type, stage, stageRaw: p.stage || "정비계획 수립 전", lat: +lat.toFixed(6), lng: +lng.toFixed(6), rings, dates,
      area: p.area ?? (shape ? Math.round(shape.area) : undefined), members: p.members, far: p.far && p.far < 2000 ? p.far : undefined,
      floors: p.floors, unitsSale: p.unitsSale, unitsRent: p.unitsRent,
      url: `https://cleanup.seoul.go.kr/cafe/mainIndx.do?cafeUrl=${encodeURIComponent(p.cafe)}`,
    });
  })
).filter((z) => z !== null);

// The site keeps old registrations: one place can be listed twice (an earlier committee and today's union).
// Same lot number and category → keep the most advanced one.
const newest = (z: RedevZone) => Object.values(z.dates).sort().at(-1) ?? "";
const ahead = (a: RedevZone, b: RedevZone) => rank(b.stage) - rank(a.stage) || newest(b).localeCompare(newest(a));
const seoul = [...Map.groupBy(seoulAll, (z) => `${z.category}|${z.address}`).values()].map((l) => {
  const [first, ...rest] = [...l].sort(ahead);
  for (const z of rest) console.log(`  중복 등록이라 뺌: ${z.name} (${z.stageRaw}) → 남김: ${first.name} (${first.stageRaw}), ${z.address}`);
  return first;
});
// Different lots matched to one polygon → only the one named like it, else the most advanced, keeps it; the rest become points.
for (const [shape, l] of Map.groupBy(seoul.filter((z) => boundaryOf.has(z.id)), (z) => boundaryOf.get(z.id)!)) {
  if (l.length < 2) continue;
  const named = l.filter((z) => nameKey(z.name) === nameKey(shape.name));
  const sorted = [...l].sort(ahead);
  const owner = named.length === 1 ? named[0] : rank(sorted[0].stage) > rank(sorted[1].stage) ? sorted[0] : null;
  console.log(`  같은 경계 "${shape.name}": ${l.map((z) => z.name).join(" / ")} → ${owner?.name ?? "모두 점으로"}`);
  for (const z of l) {
    if (z === owner) continue;
    const at = geo[`서울 ${z.address}`];
    if (at) Object.assign(z, at);
    delete z.rings;
  }
}
const drawn = seoul.filter((z) => z.rings).length;

// ── Completed durations, from every Seoul project including finished ones ──
const stats: RedevStats = { zone: [], small: [] };
for (const track of ["zone", "small"] as RedevTrack[]) {
  for (const [from, to] of Object.entries(REDEV_NEXT[track]) as [RedevStage, RedevStage][]) {
    const years = projects
      .filter((p) => (CATEGORY[p.type] === "small") === (track === "small") && p.dates[from] && p.dates[to])
      .map((p) => +yearsBetween(p.dates[from]!, p.dates[to]!).toFixed(2))
      .filter((y) => y > 0.05 && y < 30)
      .sort((a, b) => a - b);
    stats[track].push({ from, to, years });
  }
}

// ── 인천 (CP949 CSV: 구명, 구역명, 위치, 면적, 사업유형, 진행단계) ──
const INCHEON_STAGE: [RegExp, RedevStage][] = [
  [/부분준공|준공인가 전/, "done"], [/착공/, "build"], [/관리처분/, "dispose"], [/사업시행/, "permit"],
  [/조합설립/, "union"], [/추진위/, "committee"], [/정비구역지정/, "zone"], [/후보지/, "plan"],
];
const csv = new TextDecoder("euc-kr").decode(await readFile(`${dir}/incheon.csv`)).trim().split(/\r?\n/).slice(1);
const incheon = (
  await pool(csv, 3, async (line): Promise<RedevZone | null> => {
    const f = line.match(/("([^"]*)"|[^,]*)(,|$)/g)!.map((x) => x.replace(/,$/, "").replace(/^"|"$/g, "").trim());
    const [gu, name, place, area, type, raw] = f;
    if (/현지개량/.test(type) || raw === "준공") return null; // 현지개량 is street repair, not redevelopment
    const stage = INCHEON_STAGE.find(([re]) => re.test(raw))?.[1];
    const m = place.replace(/\(.*$/, "").match(/([가-힣]+\d*(?:동|리|가))\s*(산?\s*\d+(?:-\d+)?)/);
    // "주안2동 702-9" is an administrative 동: the legal 동 is without the number.
    const dong = m?.[1].replace(/\d+동$/, "동");
    const pt = m && dong ? ((await locate(`인천 ${gu} ${dong} ${m[2]}`, ["인천", dong])) ?? (await locate(`인천 ${dong} ${m[2]}`, ["인천", dong]))) : null;
    if (!stage || !pt) {
      dropped.push(`인천 ${gu} ${name} (${place}) ${raw}`);
      return null;
    }
    return clean<RedevZone>({
      id: `i-${gu}-${name}`.replace(/\s+/g, ""), region: "incheon", category: type === "재건축" ? "rebuild" : "redevelop", name, gu,
      address: `${gu} ${place}`, type, stage, stageRaw: raw, ...pt, dates: {}, area: Number(area.replace(/,/g, "")) || undefined,
      url: "https://www.data.go.kr/data/15055212/fileData.do",
    });
  })
).filter((z) => z !== null);

// ── 경기 (gyeonggi.txt: 시|단계|유형|구역명|위치|면적|기존세대|신축세대|조합원|구역지정|관리처분|착공|) ──
/*
 * The source fills every Suwon address with "영통구 원천동 35, 36, 37…" (wrong), so Suwon uses the lot
 * numbers in the city's own notices, or the apartment complex by name. Its 추진위/조합/사업시행 dates are
 * not used either: checked against Suwon notices, the 조합설립 column holds 사업시행 dates.
 */
const SUWON: Record<string, string> = {
  "115-3": "팔달구 고등동 94-1", "115-10": "팔달구 지동 349-1", "115-12구역": "팔달구 인계동 319-6",
  "113-6": "권선구 세류동 817-72", 영통1구역: "영통구 매탄동 173-50",
};
const SUWON_APT: Record<string, string> = {
  "영통 3구역(원천 주공)": "수원 원천동 주공아파트", "파장1(삼익아파트)": "수원 파장동 삼익아파트", "원천1(아주아파트)": "수원 원천동 아주아파트",
  "우만1(우만주공1,2단지)": "수원 우만동 주공1단지아파트", "망포1(청와아파트)": "수원 망포동 청와아파트", "세류1(미영아파트)": "수원 세류동 미영아파트",
  "구운1(삼환아파트)": "수원 구운동 삼환아파트", "권선 2구역(성일아파트)": "수원 서둔동 성일아파트", "팔달 1구역(현대아파트)": "수원 우만동 현대아파트",
  "권선 1구역(동남아파트)": "수원 서둔동 동남아파트", "영통 2구역(매탄주공 4,5단지)": "수원 매탄동 주공4단지아파트",
};
/** News after the source's reference date (2025-09-30). */
const NOTES: Record<string, string> = {
  "성남:수진1": "2026년 6월 관리처분계획이 인가·고시됐다는 보도가 있습니다. 아래 단계는 그 이전 자료입니다.",
};
const DONE = new Set(["수원:111-1"]); // 공사완료 고시 2026-03 (수원시 고시 제2026-56호)
const GG_STAGE: Record<string, RedevStage> = {
  예정구역: "plan", 정비구역: "zone", 추진위원회: "committee", 조합설립: "union", 사업시행: "permit", 관리처분: "dispose", 착공: "build",
};
const ymd = (s: string) => (s ? `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4)}` : undefined);
const gyeonggi = (
  await pool((await readFile(`${dir}/gyeonggi.txt`, "utf-8")).trim().split("\n"), 3, async (line): Promise<RedevZone | null> => {
    const [si, raw, type, name, place, area, before, after, members, zone, dispose, build] = line.split("|");
    if (DONE.has(`${si}:${name}`)) return null;
    const addr = si === "수원" ? SUWON[name] : place;
    const dong = addr?.match(/([가-힣]+동)\s/)?.[1];
    const pt = addr && dong ? await locate(`경기 ${si}시 ${addr}`, [si, dong]) : SUWON_APT[name] ? await locatePlace(SUWON_APT[name]) : null;
    if (!pt) {
      dropped.push(`경기 ${si} ${name} (${addr ?? "주소 없음"})`);
      return null;
    }
    return clean<RedevZone>({
      id: `g-${si}-${name}`.replace(/\s+/g, ""), region: "gyeonggi", category: type === "재건축" ? "rebuild" : "redevelop", name, gu: `${si}시`,
      address: addr ? `${si}시 ${addr}` : `${si}시`, type, stage: GG_STAGE[raw], stageRaw: raw, ...pt,
      dates: clean({ zone: ymd(zone), dispose: ymd(dispose), build: ymd(build) }),
      area: Number(area) || undefined, unitsBefore: Number(before) || undefined, unitsAfter: Number(after) || undefined, members: Number(members) || undefined,
      note: NOTES[`${si}:${name}`], url: "https://data.gg.go.kr/portal/data/service/selectServicePage.do?infId=S62GFEEN7JMLMA0PH6CF19108891&infSeq=1",
    });
  })
).filter((z) => z !== null);
await writeFile(geoFile, JSON.stringify(geo));

const zones = [...seoul, ...incheon, ...gyeonggi];
const chunks = Array.from({ length: Math.ceil(zones.length / REDEV_CHUNK) }, (_, i) => zones.slice(i * REDEV_CHUNK, (i + 1) * REDEV_CHUNK));
console.log(`서울 ${seoul.length} (경계 ${drawn}, 점 ${seoul.length - drawn}; 연결 방법: 구역번호 ${how.id}, 지번 ${how.inside}, 이름 ${how.name}), 인천 ${incheon.length}, 경기 ${gyeonggi.length}`);
console.log("단계", Object.fromEntries(REDEV_STAGES.map((s) => [s, zones.filter((z) => z.stage === s).length])));
for (const t of ["zone", "small"] as RedevTrack[]) for (const s of stats[t]) console.log(t, s.from, "→", s.to, `n=${s.years.length}`, "중앙값", s.years[s.years.length >> 1]);
console.log("크기(KB)", chunks.map((c) => Math.round(Buffer.byteLength(JSON.stringify(c)) / 1024)));
console.log(`위치를 못 찾아 뺀 곳 ${dropped.length}:`, dropped.slice(0, 60).join(" / "));
await writeFile(`${dir}/zones.json`, JSON.stringify({ collectedAt: values.at, stats, zones }));
if (values.dry) process.exit(0);

const db = adminDb();
const col = db.collection("redev_index");
const old = ((await col.doc("meta").get()).data()?.chunks as number) ?? 0;
await Promise.all(chunks.map((c, i) => col.doc(`zones-${i}`).set({ zones: c })));
await col.doc("meta").set({ chunks: chunks.length, count: zones.length, collectedAt: values.at, stats });
for (let i = chunks.length; i < old; i++) await col.doc(`zones-${i}`).delete();
console.log("저장 완료", zones.length);

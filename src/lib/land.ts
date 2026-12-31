import "server-only";
import { cacheLife } from "next/cache";
import { asList, makePnu, parseBuilding, parseLand, type SiteInfo, type SourceState } from "@/lib/develop/site";
import { requireEnv } from "@/lib/env";
import { searchAddress } from "@/lib/kakao";

/*
 * 주소 → 토지이용계획·토지특성·지구단위계획구역(브이월드) + 건축물대장(건축HUB, data.go.kr).
 * Each source fails on its own: a missing key or an outage leaves that part null and says so in `sources`.
 */

type Result = { state: SourceState; rows: Record<string, unknown>[] };
const TIMEOUT = 12_000;

/** Never let a URL (it holds the key) reach a log or an error message. */
async function getJson(url: URL): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
  try {
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  } catch {
    return { status: res.status, body: null };
  }
}

function vworldUrl(path: string, params: Record<string, string>): URL | null {
  const key = process.env.VWORLD_API_KEY;
  if (!key) return null;
  const url = new URL(path, "https://api.vworld.kr");
  // The service URL registered with the key must be sent as is, or the key is refused.
  for (const [k, v] of Object.entries({ ...params, key, domain: process.env.VWORLD_DOMAIN || "https://villazip.net" })) url.searchParams.set(k, v);
  return url;
}

async function vworldNed(operation: string, root: string, pnu: string): Promise<Result> {
  const url = vworldUrl(`/ned/data/${operation}`, { pnu, format: "json", numOfRows: "200", pageNo: "1" });
  if (!url) return { state: "nokey", rows: [] };
  try {
    const { body } = await getJson(url);
    const box = body?.[root] as Record<string, unknown> | undefined;
    // Errors come back as HTTP 200 with a resultCode.
    if (box?.resultCode) {
      console.error("vworld", operation, String(box.resultCode));
      return { state: "error", rows: [] };
    }
    const rows = asList(box?.field);
    return { state: rows.length ? "ok" : body ? "empty" : "error", rows };
  } catch (e) {
    console.error("vworld", operation, (e as Error).name);
    return { state: "error", rows: [] };
  }
}

async function districtPlans(lng: number, lat: number): Promise<{ state: SourceState; names: string[] }> {
  const url = vworldUrl("/req/data", {
    service: "data", request: "GetFeature", data: "LT_C_UPISUQ161", geomFilter: `POINT(${lng} ${lat})`, geometry: "false", size: "10", format: "json",
  });
  if (!url) return { state: "nokey", names: [] };
  try {
    const { body } = await getJson(url);
    const r = body?.response as { status?: string; result?: { featureCollection?: { features?: { properties?: Record<string, unknown> }[] } }; error?: { code?: string } } | undefined;
    if (r?.status === "NOT_FOUND") return { state: "empty", names: [] };
    if (r?.status !== "OK") {
      console.error("vworld district", r?.error?.code ?? "no status");
      return { state: "error", names: [] };
    }
    const names = (r.result?.featureCollection?.features ?? []).map((f) => String(f.properties?.dgm_nm ?? "").trim() || "이름 없는 구역");
    return { state: names.length ? "ok" : "empty", names: [...new Set(names)] };
  } catch (e) {
    console.error("vworld district", (e as Error).name);
    return { state: "error", names: [] };
  }
}

async function register(operation: string, pnu: string): Promise<Result> {
  const url = new URL(`https://apis.data.go.kr/1613000/BldRgstHubService/${operation}`);
  const params = {
    serviceKey: requireEnv("DATA_GO_KR_API_KEY"), sigunguCd: pnu.slice(0, 5), bjdongCd: pnu.slice(5, 10), platGbCd: pnu[10] === "2" ? "1" : "0",
    bun: pnu.slice(11, 15), ji: pnu.slice(15, 19), _type: "json", numOfRows: "50", pageNo: "1",
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try {
    const { body } = await getJson(url);
    const gate = (body?.OpenAPI_ServiceResponse as { cmmMsgHeader?: { returnReasonCode?: string } } | undefined)?.cmmMsgHeader;
    if (gate) {
      console.error("building register", operation, gate.returnReasonCode);
      // 30 = the key has not been approved for this API (활용신청 필요)
      return { state: gate.returnReasonCode === "30" ? "nokey" : "error", rows: [] };
    }
    const res = body?.response as { header?: { resultCode?: string }; body?: { items?: { item?: unknown } | string } } | undefined;
    if (!res?.body) return { state: "error", rows: [] };
    const rows = asList(typeof res.body.items === "object" ? res.body.items?.item : null);
    return { state: rows.length ? "ok" : "empty", rows };
  } catch (e) {
    console.error("building register", operation, (e as Error).name);
    return { state: "error", rows: [] };
  }
}

/** Address (지번 or 도로명) → lot. "외 2필지" and anything after a comma are dropped: only the first lot is looked up. */
export async function findLot(address: string) {
  const docs = await searchAddress(address.replace(/\s*(,|외\s*\d+\s*(필지|건)).*$/, ""), 5);
  for (const d of docs) {
    const a = d.address;
    const pnu = a?.main_address_no ? makePnu(a.b_code, a.mountain_yn === "Y", a.main_address_no, a.sub_address_no ?? "") : null;
    if (a && pnu) {
      const lot = `${a.region_1depth_name} ${a.region_2depth_name} ${a.region_3depth_name} ${a.mountain_yn === "Y" ? "산 " : ""}${a.main_address_no}${a.sub_address_no ? `-${a.sub_address_no}` : ""}`;
      return { pnu, address: lot, regionCode: a.b_code, lat: Number(d.y), lng: Number(d.x) };
    }
  }
  return null;
}

/** Land and building of one lot. Complete answers are kept for a day, partial ones for a minute. */
export async function getSite(pnu: string, lat: number, lng: number): Promise<Pick<SiteInfo, "land" | "districtPlans" | "building" | "sources">> {
  "use cache";
  const [uses, chars, plans, titles, recaps] = await Promise.all([
    vworldNed("getLandUseAttr", "landUses", pnu),
    vworldNed("getLandCharacteristics", "landCharacteristicss", pnu),
    districtPlans(lng, lat),
    register("getBrTitleInfo", pnu),
    register("getBrRecapTitleInfo", pnu),
  ]);
  const land = parseLand(uses.rows, chars.rows);
  const landState: SourceState = land ? "ok" : [uses.state, chars.state].find((s) => s !== "empty") ?? "empty";
  const building = parseBuilding(titles.rows, recaps.rows);
  const sources = { land: landState, district: plans.state, building: building ? ("ok" as const) : titles.state };
  if (Object.values(sources).some((s) => s === "error" || s === "nokey") || [uses, chars, titles, recaps].some((r) => r.state === "error")) cacheLife("minutes");
  else cacheLife("days");
  return { land, districtPlans: plans.names, building, sources };
}

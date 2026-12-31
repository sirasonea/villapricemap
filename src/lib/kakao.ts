import "server-only";
import { requireEnv } from "@/lib/env";

export interface GeocodeResult {
  lat: number;
  lng: number;
  addressName: string;
}

/** One document of Kakao Local address search (fields this app uses). */
export interface KakaoAddressDoc {
  address_name: string;
  address_type: "REGION" | "ROAD" | "REGION_ADDR" | "ROAD_ADDR";
  x: string; // 경도
  y: string; // 위도
  address: {
    b_code: string; // 10자리 법정동코드
    region_1depth_name: string; // 서울
    region_2depth_name: string; // 마포구
    region_3depth_name: string; // 서교동
    mountain_yn?: "Y" | "N";
    main_address_no?: string;
    sub_address_no?: string;
  } | null;
}

/** Kakao Local API 주소 검색. https://developers.kakao.com/docs/ko/local/dev-guide */
export async function searchAddress(query: string, size = 10): Promise<KakaoAddressDoc[]> {
  const url = new URL("https://dapi.kakao.com/v2/local/search/address.json");
  url.searchParams.set("query", query);
  url.searchParams.set("size", String(size));

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `KakaoAK ${requireEnv("KAKAO_REST_API_KEY")}` },
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.text();
      // Per-second rate limit: 429, or 400 with "API limit has been exceeded" (code -10). Back off and retry.
      const rateLimited = res.status === 429 || body.includes("API limit has been exceeded");
      if (rateLimited && attempt < 6) {
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      throw new Error(`Kakao Local API 오류 ${res.status}: ${body}`);
    }
    const data = (await res.json()) as { documents: KakaoAddressDoc[] };
    return data.documents;
  }
}

/** 주소 → 좌표. Returns null when nothing matches. */
export async function geocodeAddress(query: string): Promise<GeocodeResult | null> {
  const doc = (await searchAddress(query, 1))[0];
  if (!doc) return null;
  return { lat: Number(doc.y), lng: Number(doc.x), addressName: doc.address_name };
}

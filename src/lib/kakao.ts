import "server-only";
import { requireEnv } from "@/lib/env";

export interface GeocodeResult {
  lat: number;
  lng: number;
  addressName: string;
}

/** 주소 → 좌표 (Kakao Local API, address search). Returns null when nothing matches. */
export async function geocodeAddress(query: string): Promise<GeocodeResult | null> {
  const url = new URL("https://dapi.kakao.com/v2/local/search/address.json");
  url.searchParams.set("query", query);
  url.searchParams.set("size", "1");

  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${requireEnv("KAKAO_REST_API_KEY")}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Kakao Local API 오류 ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    documents: { x: string; y: string; address_name: string }[];
  };
  const doc = data.documents[0];
  if (!doc) return null;
  return { lat: Number(doc.y), lng: Number(doc.x), addressName: doc.address_name };
}

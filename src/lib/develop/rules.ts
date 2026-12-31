/*
 * 개발가설계 규정표: 용도지역별로 지을 수 있는 용도, 시별 주차 기준. Pure (no server-only imports).
 * 2026-12-31 국가법령정보센터 확인. 건폐율·용적률·정북일조는 src/lib/auctions/design.ts 의 표를 함께 쓴다.
 * 확인하지 못한 것은 추측해서 채우지 않고 "check"(확인 필요)로 두고 이유를 적는다.
 */
import type { City } from "@/lib/auctions/design";

export type UseKey = "multi" | "mixed" | "retail" | "office" | "officetel" | "hotel";
export const USE_KEYS: UseKey[] = ["multi", "mixed", "retail", "office", "officetel", "hotel"];
export const USE_LABEL: Record<UseKey, string> = {
  multi: "다세대·연립",
  mixed: "상가주택",
  retail: "근린생활시설",
  office: "업무시설",
  officetel: "오피스텔",
  hotel: "호텔",
};

export interface Permission {
  /** ok: 가능, check: 조건이 있거나 확인 필요, no: 불가 */
  status: "ok" | "check" | "no";
  why: string;
  /** 이 용도로 쓸 수 있는 연면적 상한 (㎡) */
  maxGfa?: number;
}

const HOTEL_DISTANCE: Partial<Record<City, string>> = {
  서울: "주거지역에서 50m 안은 금지, 50~200m는 심의로 제한될 수 있습니다",
  인천: "주거지역에서 100m 안은 제한되고 50~100m는 심의 대상입니다",
  수원: "주거지역에서 100m 안은 제한됩니다",
  과천: "주거지역에서 100m 안은 제한됩니다",
  하남: "주거지역에서 100m 안은 제한됩니다",
  부천: "주거지역에서 300m 안은 제한됩니다",
  성남: "주거지역에서 150m(수정·중원) 또는 400m(분당) 안은 제한됩니다",
};

/** 용도지역에서 이 용도를 지을 수 있는지. 서울 조례 별표 기준이며, 다른 시에서 확인하지 못한 조합은 check. */
export function permission(use: UseKey, zone: string, city: City, roadWidth: number | null): Permission {
  const seoul = city === "서울";
  const ok = (why = "", maxGfa?: number): Permission => ({ status: "ok", why, maxGfa });
  const check = (why: string, maxGfa?: number): Permission => ({ status: "check", why, maxGfa });
  const no = (why: string): Permission => ({ status: "no", why });
  /** 서울 조례로만 확인한 조합 */
  const seoulOnly = (why: string, maxGfa?: number) => (seoul ? ok(why, maxGfa) : check(`${why} (서울 기준, ${city}시 조례 확인 필요)`, maxGfa));

  const commercial = zone === "일반상업지역" || zone === "근린상업지역";
  const exclusive = /전용주거/.test(zone);
  const general = zone.match(/제([123])종일반주거/)?.[1];
  const green = /녹지|관리/.test(zone);

  switch (use) {
    case "multi":
      if (zone === "제1종전용주거지역") return seoul ? check("다세대는 19세대 이하만, 심의를 거쳐야 합니다") : check("단독·다가구 중심 지역입니다");
      if (commercial) return no("상업지역은 주거만으로 지을 수 없고 상가 등과 섞어야 합니다");
      if (zone === "준공업지역") return check("공동주택은 원칙적으로 제한되고 예외 요건이 있습니다");
      return ok(green ? "4층 이하" : "");
    case "mixed":
      if (exclusive) return check("상가는 제1종 근린생활시설 1,000㎡ 미만만 가능합니다");
      if (commercial) return check("비주거 비율이 10% 이상이어야 합니다 (서울 기준)");
      if (zone === "준공업지역") return check("공동주택은 원칙적으로 제한되고 예외 요건이 있습니다");
      return ok(green ? "4층 이하" : "");
    case "retail":
      if (exclusive) return check("제1종 근린생활시설 1,000㎡ 미만만 가능합니다", 1000);
      if (general === "1") return ok("4층 이하. 음식점 등은 업종별 1,000㎡ 미만");
      return ok(general === "2" ? "일부 업종은 도로 폭 조건이 있습니다" : "");
    case "office":
      if (exclusive || green) return no("이 용도지역에서는 업무시설을 지을 수 없습니다");
      if (general === "1") return no("업무시설은 안 되고, 작은 사무소는 근린생활시설로 가능합니다");
      if (general) return seoulOnly("사무소 3,000㎡ 미만", 3000);
      return ok();
    case "officetel":
      if (exclusive || green || general === "1") return no("이 용도지역에서는 오피스텔을 지을 수 없습니다");
      if (general === "2") return city === "과천" ? check("과천시 조례를 확인하지 못했습니다") : no("제2종일반주거지역은 오피스텔이 안 됩니다");
      if (general === "3") {
        if (seoul) {
          if (roadWidth == null) return check("폭 20m 도로에 접해야 합니다 (지정구역은 12m)", 3000);
          return roadWidth >= 20 ? ok("폭 20m 도로에 접함", 3000) : roadWidth >= 12 ? check("구청장이 지정한 구역이면 12m 도로에서도 가능합니다", 3000) : no("폭 20m 도로에 접해야 합니다");
        }
        if (city === "인천") return ok("3,000㎡ 미만, 12m 미만 도로는 2,000㎡ 미만", roadWidth != null && roadWidth >= 12 ? 3000 : 2000);
        if (city === "수원" || city === "성남" || city === "부천") return no("제3종일반주거지역은 오피스텔이 안 됩니다");
        return check(`${city}시 조례를 확인하지 못했습니다`);
      }
      return ok();
    case "hotel":
      if (/주거지역/.test(zone)) return no("주거지역은 숙박시설을 지을 수 없습니다 (준주거·생활숙박 포함)");
      if (commercial) return check(`${HOTEL_DISTANCE[city]}. 학교 200m 안이면 교육환경 심의도 필요합니다`);
      if (zone === "준공업지역") return seoul ? no("서울 준공업지역은 숙박시설이 안 됩니다") : check(`${city}시 조례를 확인하지 못했습니다`);
      return no("이 용도지역에서는 숙박시설을 지을 수 없습니다");
  }
}

// ── 주차 ──────────────────────────────────────────────────────
interface ParkingRule {
  /** 시설면적 몇 ㎡마다 1대 */
  retail: number;
  hotel: number;
  office: number;
  /** 세대당 대수: 전용 60㎡ 초과 / 60㎡ 이하 / 30㎡ 이하 */
  home: [number, number, number];
  /** 조례를 확인하지 못해 엄격한 쪽으로 잡은 값 */
  unverified?: boolean;
}
export const PARKING: Record<City, ParkingRule> = {
  서울: { retail: 134, hotel: 134, office: 100, home: [1, 0.8, 0.5] },
  인천: { retail: 134, hotel: 134, office: 100, home: [1, 1, 1] },
  수원: { retail: 135, hotel: 135, office: 100, home: [1, 1, 1] },
  하남: { retail: 134, hotel: 134, office: 100, home: [1, 0.7, 0.7] },
  부천: { retail: 134, hotel: 100, office: 100, home: [1, 1, 1] },
  과천: { retail: 100, hotel: 100, office: 100, home: [1, 0.93, 0.93] },
  성남: { retail: 100, hotel: 100, office: 100, home: [1, 1, 1], unverified: true },
};

export function homeParking(city: City, exclusive: number): number {
  const h = PARKING[city].home;
  return exclusive > 60 ? h[0] : exclusive > 30 ? h[1] : h[2];
}
/** 비주거 주차 대수: 시설 전체가 1대 미만이면 0, 소수점은 0.5 이상 올림 (주차장법 시행령 별표 1 비고). */
export function facilityParking(area: number, per: number): number {
  const n = area / per;
  return n < 1 ? 0 : Math.floor(n + 0.5);
}

/** 주거를 넣으면 용적률이 낮아지는 경우 (%). 확인한 것만. */
export function residentialFar(zone: string, city: City, far: number): number {
  if (city === "인천" && zone === "준주거지역") return Math.min(far, 300);
  if (city === "수원" && /제[23]종일반주거/.test(zone)) return Math.min(far, 230);
  return far;
}

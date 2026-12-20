/** 시도 코드(법정동코드 앞 2자리) → 이름. 51 = 강원특별자치도(2023~), 52 = 전북특별자치도(2024~). */
export const SIDO_NAMES: Record<string, string> = {
  "11": "서울특별시",
  "26": "부산광역시",
  "27": "대구광역시",
  "28": "인천광역시",
  "29": "광주광역시",
  "30": "대전광역시",
  "31": "울산광역시",
  "36": "세종특별자치시",
  "41": "경기도",
  "43": "충청북도",
  "44": "충청남도",
  "46": "전라남도",
  "47": "경상북도",
  "48": "경상남도",
  "50": "제주특별자치도",
  "51": "강원특별자치도",
  "52": "전북특별자치도",
};

export type RegionLevel = "sido" | "sigungu" | "dong";

/** 10자리 지역 코드: 시도 = XX00000000, 시군구 = XXXXX00000, 법정동 = Kakao b_code. */
export const sidoRegionCode = (sggCd: string) => `${sggCd.slice(0, 2)}00000000`;
export const sigunguRegionCode = (sggCd: string) => `${sggCd.slice(0, 5)}00000`;

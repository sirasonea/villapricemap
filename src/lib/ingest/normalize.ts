import { createHash } from "node:crypto";
import type { RawItem } from "@/lib/datagokr";
import { pricePerPyeong } from "@/lib/pricing";

/** 연립다세대 매매 1건 (정규화). 금액 단위는 만원. */
export interface Trade {
  txId: string;
  buildingId: string;
  sggCd: string;
  umdNm: string;
  jibun: string;
  buildingName: string;
  houseType: string; // 연립 | 다세대
  dealDate: string; // YYYY-MM-DD
  dealYm: string; // YYYYMM
  price: number; // 만원
  area: number; // 전용면적 ㎡
  landArea: number | null; // 대지권면적 ㎡
  floor: number | null;
  buildYear: number | null;
  pricePerPyeong: number; // 만원/평 (전용면적 기준)
  dealingGbn: string; // 중개거래 | 직거래
  cancelled: boolean; // 해제 거래
  cancelDate: string | null;
}

const hash = (parts: string[], len: number) =>
  createHash("sha1").update(parts.join("|")).digest("hex").slice(0, len);

const num = (v: string | undefined): number | null => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v.replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
};

const pad2 = (v: string) => v.trim().padStart(2, "0");

/** "26.12.03" or "2026.12.03" → "2026-12-03". */
const toIsoDate = (v: string) => {
  const [y, m, d] = v.split(".").map((p) => p.trim());
  if (!y || !m || !d) return v;
  return `${y.length === 2 ? `20${y}` : y}-${pad2(m)}-${pad2(d)}`;
};

/** 건물 식별자: 시군구 + 법정동 + 지번. */
export const buildingIdOf = (sggCd: string, umdNm: string, jibun: string) =>
  hash([sggCd, umdNm.trim(), jibun.trim()], 20);

/** Raw data.go.kr item → Trade. Returns null for rows missing price or area. */
export function normalizeItem(raw: RawItem): Trade | null {
  const price = num(raw.dealAmount);
  const area = num(raw.excluUseAr);
  if (!price || !area) return null;

  const sggCd = raw.sggCd.trim();
  const umdNm = (raw.umdNm ?? "").trim();
  const jibun = (raw.jibun ?? "").trim();
  const y = raw.dealYear.trim();
  const m = pad2(raw.dealMonth);
  const d = pad2(raw.dealDay);
  const cdealDay = (raw.cdealDay ?? "").trim();

  // Same trade keeps the same id when it is later marked as cancelled, so re-ingesting updates it.
  const txId = hash(
    [sggCd, umdNm, jibun, (raw.mhouseNm ?? "").trim(), raw.floor ?? "", raw.excluUseAr, y, m, d, String(price)],
    24,
  );

  return {
    txId,
    buildingId: buildingIdOf(sggCd, umdNm, jibun),
    sggCd,
    umdNm,
    jibun,
    buildingName: (raw.mhouseNm ?? "").trim(),
    houseType: (raw.houseType ?? "").trim(),
    dealDate: `${y}-${m}-${d}`,
    dealYm: `${y}${m}`,
    price,
    area,
    landArea: num(raw.landAr),
    floor: num(raw.floor),
    buildYear: num(raw.buildYear),
    pricePerPyeong: pricePerPyeong(price, area),
    dealingGbn: (raw.dealingGbn ?? "").trim(),
    cancelled: (raw.cdealType ?? "").trim() !== "",
    cancelDate: cdealDay ? toIsoDate(cdealDay) : null,
  };
}

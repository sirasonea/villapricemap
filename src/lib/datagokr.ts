import "server-only";
import { XMLParser } from "fast-xml-parser";
import { requireEnv } from "@/lib/env";

const DEFAULT_RH_TRADE_URL =
  "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2";

const parser = new XMLParser({ parseTagValue: false, trimValues: true });

export type RawItem = Record<string, string>;

export interface RhTradePage {
  resultCode: string;
  resultMsg: string;
  totalCount: number;
  items: RawItem[];
}

/**
 * 국토교통부 연립다세대 매매 실거래가 (data.go.kr) — one page for one 시군구 and one month.
 * @param lawdCd 법정동코드 앞 5자리 (시군구), e.g. "11440"
 * @param dealYmd 계약년월 YYYYMM, e.g. "202511"
 */
export async function fetchRhTrades(
  lawdCd: string,
  dealYmd: string,
  pageNo = 1,
  numOfRows = 1000,
): Promise<RhTradePage> {
  const url = new URL(process.env.DATA_GO_KR_RH_TRADE_URL || DEFAULT_RH_TRADE_URL);
  // URLSearchParams encodes the key, so DATA_GO_KR_API_KEY must be the *Decoding* key.
  url.searchParams.set("serviceKey", requireEnv("DATA_GO_KR_API_KEY"));
  url.searchParams.set("LAWD_CD", lawdCd);
  url.searchParams.set("DEAL_YMD", dealYmd);
  url.searchParams.set("pageNo", String(pageNo));
  url.searchParams.set("numOfRows", String(numOfRows));

  const res = await fetch(url, { cache: "no-store" });
  const text = await res.text();
  const xml = parser.parse(text);

  // Gateway errors (bad/unregistered key, quota) come back in a different envelope.
  const gatewayError = xml?.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (gatewayError) {
    throw new Error(
      `data.go.kr 오류 ${gatewayError.returnReasonCode}: ${gatewayError.errMsg} (${gatewayError.returnAuthMsg})`,
    );
  }

  const header = xml?.response?.header ?? {};
  const body = xml?.response?.body ?? {};
  const rawItems = body?.items?.item ?? [];
  const items: RawItem[] = Array.isArray(rawItems) ? rawItems : [rawItems];

  return {
    resultCode: String(header.resultCode ?? ""),
    resultMsg: String(header.resultMsg ?? ""),
    totalCount: Number(body.totalCount ?? 0),
    items: items.filter(Boolean),
  };
}

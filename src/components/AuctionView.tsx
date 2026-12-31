"use client";

import { useMemo, useState } from "react";
import { RiskBadge, area } from "@/components/AuctionPanel";
import { useAuctions } from "@/hooks/useAuctions";
import { AUCTION_KINDS, AUCTION_KIND_LABEL, RISK_LABEL, minRate, type AuctionItem, type AuctionKind, type RiskLevel } from "@/lib/auctions/types";
import { formatDate, formatPrice } from "@/lib/format";

/** "서울 마포구 망원동 …" → "서울 마포구"; "경기 수원시 팔달구 …" → "경기 수원시". */
const regionOf = (address: string) => address.split(/\s+/).slice(0, 2).join(" ");

type Sort = "saleDate" | "minPrice" | "rate";

/** 경매검색 탭: 옥션원에서 모은 진행 물건을 종류별로 정리한 목록. */
export default function AuctionView({ onShowOnMap, onDevelop }: { onShowOnMap: (item: AuctionItem) => void; onDevelop: (item: AuctionItem) => void }) {
  const [kind, setKind] = useState<AuctionKind>("villa");
  const [region, setRegion] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("saleDate");
  const [risk, setRisk] = useState<RiskLevel | "">("");
  const { data, isPending, error } = useAuctions(kind);
  const items = useMemo(() => data?.items ?? [], [data]);

  const regions = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) m.set(regionOf(it.address), (m.get(regionOf(it.address)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ko"));
  }, [items]);

  const rows = useMemo(() => {
    const q = query.trim();
    const out = items.filter(
      (it) =>
        (!region || regionOf(it.address) === region) &&
        (!risk || it.risk === risk) &&
        (!q || `${it.address} ${it.caseNo} ${it.usage} ${it.status} ${it.note}`.includes(q)),
    );
    const key: Record<Sort, (a: AuctionItem) => number | string> = {
      saleDate: (a) => a.saleDate ?? "9999",
      minPrice: (a) => a.minPrice ?? Infinity,
      rate: (a) => minRate(a) ?? Infinity,
    };
    return out.sort((a, b) => (key[sort](a) < key[sort](b) ? -1 : key[sort](a) > key[sort](b) ? 1 : 0));
  }, [items, region, query, sort, risk]);

  const failCounts = useMemo(() => {
    const newCount = rows.filter((r) => r.failCount === 0).length;
    return { newCount, failed: rows.length - newCount };
  }, [rows]);

  return (
    <div className="flex h-full flex-col bg-zinc-50">
      <div className="border-b border-zinc-200 bg-white px-4 pt-3">
        <div className="flex gap-1" role="tablist" aria-label="경매 물건 종류">
          {AUCTION_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => {
                setKind(k);
                setRegion("");
              }}
              className={`rounded-t-lg border-b-2 px-3 py-2 text-sm font-medium ${
                kind === k ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"
              }`}
            >
              {AUCTION_KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2 text-sm">
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          aria-label="지역"
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
        >
          <option value="">전체 지역 ({items.length})</option>
          {regions.map(([r, n]) => (
            <option key={r} value={r}>
              {r} ({n})
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label="정렬"
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
        >
          <option value="saleDate">매각기일 빠른 순</option>
          <option value="minPrice">최저가 낮은 순</option>
          <option value="rate">최저가율 낮은 순</option>
        </select>
        <select
          value={risk}
          onChange={(e) => setRisk(e.target.value as RiskLevel | "")}
          aria-label="권리분석"
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
        >
          <option value="">권리분석 전체</option>
          {(["safe", "caution", "danger"] as RiskLevel[]).map((l) => (
            <option key={l} value={l}>
              {RISK_LABEL[l]} ({items.filter((it) => it.risk === l).length})
            </option>
          ))}
        </select>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="주소·사건번호·상태 검색"
          className="min-w-40 flex-1 rounded-md border border-zinc-300 px-2 py-1.5"
        />
        <span className="text-xs text-zinc-500">
          {rows.length.toLocaleString("ko-KR")}건 (신건 {failCounts.newCount} · 유찰 {failCounts.failed})
          {data?.collectedAt && ` · ${new Date(data.collectedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })} 수집`}
        </span>
      </div>

      <div className="flex-1 overflow-auto">
        {error && <p className="p-4 text-sm text-red-600">{(error as Error).message}</p>}
        {isPending && <p className="p-4 text-sm text-zinc-500">불러오는 중…</p>}
        {data && items.length === 0 && (
          <p className="p-6 text-sm text-zinc-500">아직 수집된 물건이 없습니다. 옥션원에서 수집한 뒤 여기에 표시됩니다.</p>
        )}
        {rows.length > 0 && (
          <table className="w-full min-w-[64rem] border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-10 bg-zinc-100 text-left text-xs text-zinc-600">
              <tr>
                {["매각기일", "사건번호", "용도", "소재지", "면적 (건물 / 대지)", "감정가", "최저가", "상태", "권리분석", ""].map((h) => (
                  <th key={h} className="border-b border-zinc-200 px-3 py-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white">
              {rows.map((it) => {
                const rate = minRate(it);
                return (
                  <tr key={it.id} className="align-top hover:bg-zinc-50">
                    <td className="border-b border-zinc-100 px-3 py-2 tabular-nums whitespace-nowrap">
                      {it.saleDate ? formatDate(it.saleDate) : "-"}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 whitespace-nowrap">
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className="font-medium text-blue-700 hover:underline">
                        {it.caseNo}
                        {it.itemNo && it.itemNo !== "1" && ` [${it.itemNo}]`}
                      </a>
                      <div className="text-xs text-zinc-500">{it.court}</div>
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 whitespace-nowrap">{it.usage}</td>
                    <td className="min-w-64 border-b border-zinc-100 px-3 py-2">
                      {it.address}
                      {it.note && <div className="text-xs text-amber-700">{it.note}</div>}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 text-xs tabular-nums whitespace-nowrap">
                      {area(it.buildingArea)}
                      <br />
                      {area(it.landArea)}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 tabular-nums whitespace-nowrap">
                      {it.appraisal != null ? formatPrice(it.appraisal) : "-"}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 tabular-nums whitespace-nowrap">
                      <span className="font-semibold">{it.minPrice != null ? formatPrice(it.minPrice) : "-"}</span>
                      {rate != null && <span className="ml-1 text-xs text-red-600">{rate}%</span>}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 whitespace-nowrap">
                      <span className={it.failCount === 0 ? "text-blue-700" : "text-red-600"}>{it.status}</span>
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 whitespace-nowrap">
                      {it.risk ? <RiskBadge level={it.risk} /> : <span className="text-xs text-zinc-400">-</span>}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={it.lat == null}
                        onClick={() => onShowOnMap(it)}
                        title="지도에서 위치와 등기·임차인·권리분석 보기"
                        className="rounded-md border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 disabled:opacity-40"
                      >
                        지도에서 보기
                      </button>
                      {it.kind === "rebuild" && (
                        <button
                          type="button"
                          onClick={() => onDevelop(it)}
                          title="이 땅의 용도별 규모와 수지 계산"
                          className="ml-1 rounded-md border border-indigo-300 px-2 py-1 text-xs text-indigo-700 hover:bg-indigo-50"
                        >
                          개발가설계
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <p className="border-t border-zinc-200 bg-white px-4 py-1.5 text-[11px] text-zinc-400">
        출처: 옥션원(auction1.co.kr) · 진행 물건만, 수집 시점 기준 · 서울, 인천, 경기 수원·성남·하남·부천·과천
      </p>
    </div>
  );
}
